import crypto from "crypto";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import type { NextFunction, Request, Response } from "express";

const LEGACY_STAFF_CODE_HASHES = [
  "55f1906c8774aad2ce4797c7362915319abfaf74372f0e1430dd1d8781d30819",
  "c1dc2bdd7100a385c86ab49983dbceaa5d30b36f5ae3c1e529c94f5b3e9493a9",
  "839294b509a684751e9938bc0f88e8d0e61d7be0731e3bb3fa370a4169ce2805",
];

const SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const MAX_ATTEMPTS = 5;
const LOCKOUT_MS = 30_000;

interface RateEntry {
  attempts: number;
  lockoutUntil: number;
  lastSeen: number;
}

const loginRateMap = new Map<string, RateEntry>();
const RATE_MAP_HARD_CAP = 10_000;
const RATE_ENTRY_IDLE_MS = 10 * 60 * 1000;
let lastRateMapSweep = 0;
let fallbackEphemeralKey: Buffer | null = null;
let warnedEphemeralKey = false;

// Session tokens are derived ONLY from dedicated auth secrets. Never derive
// them from DATABASE_URL: connection strings leak into logs/dashboards too
// easily, and anyone holding one could forge admin tokens.
function getSessionSigningKey(): Buffer {
  const envSeed =
    process.env.SESSION_SECRET?.trim() ||
    process.env.ADMIN_PASSCODE?.trim();

  if (envSeed) {
    return crypto
      .createHmac("sha256", "neubas-admin-session-key-v1")
      .update(envSeed)
      .digest();
  }

  if (!fallbackEphemeralKey) {
    fallbackEphemeralKey = crypto.randomBytes(32);
    if (!warnedEphemeralKey) {
      warnedEphemeralKey = true;
      console.warn(
        "[segurança] SESSION_SECRET não definido: usando chave de sessão efêmera. " +
          "Tokens admin expiram a cada restart/instância. Defina SESSION_SECRET no ambiente."
      );
    }
  }
  return fallbackEphemeralKey;
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function verifyServerStaffCode(code: string): boolean {
  const normalized = code.trim();
  if (!normalized || normalized.length > 128) return false;

  const envPasscode = process.env.ADMIN_PASSCODE?.trim();
  if (envPasscode && timingSafeStringEqual(normalized, envPasscode)) {
    return true;
  }

  const digest = crypto
    .createHash("sha256")
    .update(`neubas·${normalized}`, "utf8")
    .digest("hex");

  return LEGACY_STAFF_CODE_HASHES.some((expected) =>
    timingSafeStringEqual(digest, expected)
  );
}

function sweepLoginRateMap(now: number): void {
  if (now - lastRateMapSweep < 60_000) return;
  lastRateMapSweep = now;
  for (const [key, entry] of loginRateMap) {
    if (entry.lockoutUntil <= now && now - entry.lastSeen > RATE_ENTRY_IDLE_MS) {
      loginRateMap.delete(key);
    }
  }
  // Safety valve against memory growth from forged source keys
  if (loginRateMap.size > RATE_MAP_HARD_CAP) {
    loginRateMap.clear();
  }
}

export function checkLoginRateLimit(clientKey: string): {
  allowed: boolean;
  lockedSeconds?: number;
} {
  const now = Date.now();
  sweepLoginRateMap(now);
  const entry = loginRateMap.get(clientKey);
  if (!entry) return { allowed: true };

  if (now < entry.lockoutUntil) {
    return {
      allowed: false,
      lockedSeconds: Math.ceil((entry.lockoutUntil - now) / 1000),
    };
  }

  return { allowed: true };
}

export function recordLoginAttempt(clientKey: string, success: boolean): number | undefined {
  const now = Date.now();
  sweepLoginRateMap(now);
  if (success) {
    loginRateMap.delete(clientKey);
    return undefined;
  }

  const entry = loginRateMap.get(clientKey) ?? {
    attempts: 0,
    lockoutUntil: 0,
    lastSeen: 0,
  };
  entry.attempts += 1;
  entry.lastSeen = now;
  if (entry.attempts >= MAX_ATTEMPTS) {
    entry.attempts = 0;
    entry.lockoutUntil = now + LOCKOUT_MS;
    loginRateMap.set(clientKey, entry);
    return Math.ceil(LOCKOUT_MS / 1000);
  }
  loginRateMap.set(clientKey, entry);
  return undefined;
}

export function issueAdminToken(): { token: string; expiresAt: number } {
  const expiresAt = Date.now() + SESSION_TTL_MS;
  const payloadObj = {
    role: "admin",
    exp: expiresAt,
    nonce: crypto.randomBytes(12).toString("hex"),
  };
  const payload = Buffer.from(JSON.stringify(payloadObj), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSessionSigningKey())
    .update(payload)
    .digest("base64url");

  return { token: `${payload}.${sig}`, expiresAt };
}

export function verifyAdminToken(token: string): boolean {
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  if (!payload || !sig) return false;

  const expectedSig = crypto
    .createHmac("sha256", getSessionSigningKey())
    .update(payload)
    .digest("base64url");

  if (!timingSafeStringEqual(sig, expectedSig)) {
    return false;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8")
    ) as { role?: string; exp?: number };
    return (
      parsed.role === "admin" &&
      typeof parsed.exp === "number" &&
      Date.now() < parsed.exp
    );
  } catch {
    return false;
  }
}

export interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  displayName?: string;
}

const FIREBASE_ADMIN_EMAILS = new Set(["alissaarian@gmail.com"]);
const firebaseTokenCache = new Map<
  string,
  { user: VerifiedFirebaseUser; expiresAt: number }
>();
let cachedFirebaseApiKey: string | null | undefined;

function getFirebaseWebApiKey(): string | null {
  if (cachedFirebaseApiKey !== undefined) return cachedFirebaseApiKey;
  const fromEnv =
    process.env.FIREBASE_WEB_API_KEY?.trim() ||
    process.env.VITE_FIREBASE_API_KEY?.trim();
  if (fromEnv) {
    cachedFirebaseApiKey = fromEnv;
    return cachedFirebaseApiKey;
  }

  const candidatePaths: string[] = [
    path.resolve(process.cwd(), "firebase-applet-config.json"),
  ];
  try {
    const currentDir = path.dirname(fileURLToPath(import.meta.url));
    candidatePaths.push(
      path.resolve(currentDir, "../../firebase-applet-config.json")
    );
  } catch {
    // ignore URL resolution edge cases
  }

  for (const configPath of candidatePaths) {
    try {
      if (!fs.existsSync(configPath)) continue;
      const raw = fs.readFileSync(configPath, "utf8");
      const parsed = JSON.parse(raw) as { apiKey?: string };
      if (typeof parsed.apiKey === "string" && parsed.apiKey.trim()) {
        cachedFirebaseApiKey = parsed.apiKey.trim();
        return cachedFirebaseApiKey;
      }
    } catch {
      // try next path
    }
  }

  cachedFirebaseApiKey = null;
  return cachedFirebaseApiKey;
}

export async function verifyFirebaseIdToken(
  idToken: string
): Promise<VerifiedFirebaseUser | null> {
  if (!idToken || idToken.split(".").length !== 3 || idToken.length > 4096) {
    return null;
  }

  const tokenHash = crypto.createHash("sha256").update(idToken).digest("hex");
  const cached = firebaseTokenCache.get(tokenHash);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.user;
  }

  const apiKey = getFirebaseWebApiKey();
  if (!apiKey) return null;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken }),
        signal: controller.signal,
      }
    );
    clearTimeout(timer);

    if (!res.ok) return null;
    const data = (await res.json()) as {
      users?: {
        localId?: string;
        email?: string;
        emailVerified?: boolean;
        displayName?: string;
      }[];
    };
    const u = data.users?.[0];
    const uid = u?.localId?.trim() ?? "";
    const email = u?.email?.toLowerCase().trim() ?? "";
    if (!uid || !email || u?.emailVerified !== true) {
      return null;
    }

    const verified: VerifiedFirebaseUser = {
      uid,
      email,
      emailVerified: true,
      displayName: u.displayName?.trim() || undefined,
    };
    firebaseTokenCache.set(tokenHash, {
      user: verified,
      expiresAt: Date.now() + 5 * 60 * 1000,
    });
    return verified;
  } catch {
    return null;
  }
}

export async function extractFirebaseUserFromRequest(
  req: Request
): Promise<VerifiedFirebaseUser | null> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return null;
  }
  const token = authHeader.slice("Bearer ".length).trim();
  return verifyFirebaseIdToken(token);
}

export async function requireAdmin(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    res.status(401).json({ error: "Autenticação da equipe necessária." });
    return;
  }

  const token = authHeader.slice("Bearer ".length).trim();
  if (verifyAdminToken(token)) {
    next();
    return;
  }

  const fbUser = await verifyFirebaseIdToken(token);
  if (fbUser && fbUser.emailVerified && FIREBASE_ADMIN_EMAILS.has(fbUser.email)) {
    next();
    return;
  }

  res.status(401).json({ error: "Sessão da equipe expirada. Entre novamente." });
}
