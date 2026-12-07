import crypto from "crypto";
import type { NextFunction, Request, Response } from "express";

const LEGACY_STAFF_CODE_HASHES = [
  "c1dc2bdd7100a385c86ab49983dbceaa5d30b36f5ae3c1e529c94f5b3e9493a9",
  "839294b509a684751e9938bc0f88e8d0e61d7be0731e3bb3fa370a4169ce2805",
];

const SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const MAX_ATTEMPTS = 5;
const LOCKOUT_MS = 30_000;

interface RateEntry {
  attempts: number;
  lockoutUntil: number;
}

const loginRateMap = new Map<string, RateEntry>();
let fallbackEphemeralKey: Buffer | null = null;

function getSessionSigningKey(): Buffer {
  const envSeed =
    process.env.SESSION_SECRET?.trim() ||
    process.env.ADMIN_PASSCODE?.trim() ||
    process.env.DATABASE_URL?.trim();

  if (envSeed) {
    return crypto
      .createHmac("sha256", "neubas-admin-session-key-v1")
      .update(envSeed)
      .digest();
  }

  if (!fallbackEphemeralKey) {
    fallbackEphemeralKey = crypto.randomBytes(32);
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
  if (envPasscode) {
    return timingSafeStringEqual(normalized, envPasscode);
  }

  const digest = crypto
    .createHash("sha256")
    .update(`neubas·${normalized}`, "utf8")
    .digest("hex");

  return LEGACY_STAFF_CODE_HASHES.some((expected) =>
    timingSafeStringEqual(digest, expected)
  );
}

export function checkLoginRateLimit(clientKey: string): {
  allowed: boolean;
  lockedSeconds?: number;
} {
  const now = Date.now();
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
  if (success) {
    loginRateMap.delete(clientKey);
    return undefined;
  }

  const entry = loginRateMap.get(clientKey) ?? { attempts: 0, lockoutUntil: 0 };
  entry.attempts += 1;
  if (entry.attempts >= MAX_ATTEMPTS) {
    entry.attempts = 0;
    entry.lockoutUntil = Date.now() + LOCKOUT_MS;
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

export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    res.status(401).json({ error: "Autenticação da equipe necessária." });
    return;
  }

  const token = authHeader.slice("Bearer ".length).trim();
  if (!verifyAdminToken(token)) {
    res.status(401).json({ error: "Sessão da equipe expirada. Entre novamente." });
    return;
  }

  next();
}
