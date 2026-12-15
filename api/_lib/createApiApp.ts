import { readFile } from "node:fs/promises";
import path from "node:path";
import express, { type Express, type Request, type Response, Router } from "express";
import {
  checkLoginRateLimit,
  extractFirebaseUserFromRequest,
  issueAdminToken,
  recordLoginAttempt,
  requireAdmin,
  verifyServerStaffCode,
} from "./auth.ts";
import {
  type BrandRow,
  ensureSchema,
  getPool,
  isDatabaseConfigured,
  mapBrandRow,
  mapProductRow,
  type ProductRow,
} from "./db.ts";
import {
  ALLOWED_MEDIA_MIMES,
  completeChunkedMediaUpload,
  initChunkedMediaUpload,
  isObjectStorageConfigured,
  isValidMediaId,
  MAX_SINGLE_REQUEST_BYTES,
  MAX_STREAM_WINDOW_BYTES,
  normalizeMediaMime,
  readMediaByteRange,
  readMediaMetadata,
  saveMediaBuffer,
  saveMediaChunk,
} from "./storage.ts";

const VALID_CATEGORIES = new Set([
  "Cookies",
  "Bolos & Bakes",
  "Patisserie",
  "Geleias & Doces de Tacho",
  "Direto da Fazenda",
  "Linha Fitness",
  "Saladas de fruta",
]);

const VALID_ILLUSTRATIONS = new Set([
  "cookie-belga",
  "cookie-red",
  "cookie-caramel",
  "cookie-pistache",
  "cookie-limao",
  "cake-pistache",
  "bake-brownie",
  "cake-laranja",
  "bake-roll",
  "patisserie-berry",
  "patisserie-choux",
  "patisserie-mille",
  "patisserie-lemon",
  "fruit-tropical",
  "fruit-yogurt",
  "fruit-citrus",
]);

const HEX_COLOR_RE = /^#[0-9a-f]{6}$/i;
const SAFE_ID_RE = /^[a-zA-Z0-9_-]{2,80}$/;
const INFINITEPAY_HANDLE_RE = /^[a-zA-Z0-9._-]{2,45}$/;
const VALID_ORDER_STATUSES = new Set([
  "novo",
  "agendado",
  "em_preparo",
  "saiu_entrega",
  "entregue",
  "cancelado",
]);
const ALLOWED_ICON_PROXY_HOSTS = new Set(["lh3.googleusercontent.com"]);

interface OrderDbRow {
  code: string;
  customer_name: string;
  customer_email: string;
  customer_whatsapp: string;
  customer_cep: string;
  customer_number: string;
  customer_address: string;
  payment: string;
  subtotal: string | number;
  shipping: string | number;
  total: string | number;
  delivery_zone: string | null;
  delivery_method: string | null;
  scheduled_date?: string | null;
  scheduled_window?: string | null;
  payment_status: string | null;
  payment_url: string | null;
  order_status: string | null;
  cancel_reason: string | null;
  status_updated_at: Date | string | null;
  whatsapp_summary: string;
  items_json: unknown;
  created_at: Date | string;
}

function mapOrderDbRow(r: OrderDbRow) {
  const rawStatus = String(r.order_status || "novo");
  const orderStatus = VALID_ORDER_STATUSES.has(rawStatus) ? rawStatus : "novo";
  return {
    code: r.code,
    createdAt:
      r.created_at instanceof Date
        ? r.created_at.toISOString()
        : String(r.created_at),
    customer: {
      name: r.customer_name,
      email: r.customer_email,
      whatsapp: r.customer_whatsapp,
      cep: r.customer_cep,
      number: r.customer_number,
      address: r.customer_address,
    },
    payment: r.payment,
    subtotal: Number(r.subtotal),
    shipping: Number(r.shipping),
    total: Number(r.total),
    deliveryZone: r.delivery_zone || undefined,
    deliveryMethod: r.delivery_method || undefined,
    scheduledDate: r.scheduled_date || undefined,
    scheduledWindow: r.scheduled_window || undefined,
    paymentStatus: r.payment_status || undefined,
    paymentUrl: r.payment_url || undefined,
    orderStatus,
    cancelReason: r.cancel_reason || undefined,
    statusUpdatedAt:
      r.status_updated_at instanceof Date
        ? r.status_updated_at.toISOString()
        : r.status_updated_at
          ? String(r.status_updated_at)
          : undefined,
    whatsappSummary: r.whatsapp_summary,
    items: Array.isArray(r.items_json) ? r.items_json : [],
    syncedToSheets: true,
  };
}

async function readFallbackAppIconPng(): Promise<Buffer | null> {
  const candidates = [
    path.resolve(process.cwd(), "public", "pwa-512x512.png"),
    path.resolve(process.cwd(), "dist", "pwa-512x512.png"),
  ];
  for (const filePath of candidates) {
    try {
      return await readFile(filePath);
    } catch {
      // Try next fallback location
    }
  }
  return null;
}

function cleanString(value: unknown, maxLen: number): string {
  return String(value ?? "").trim().slice(0, maxLen);
}

function sanitizeInfinitePayHandle(raw: unknown): string | null {
  const cleaned = cleanString(raw, 50).replace(/^\$+/, "");
  if (!cleaned) return null;
  return INFINITEPAY_HANDLE_RE.test(cleaned) ? cleaned : null;
}

function sanitizeStoreConfig(body: Record<string, unknown>) {
  const out: Record<string, unknown> = {};

  if (typeof body.christmasTheme === "boolean") {
    out.christmasTheme = body.christmasTheme;
  }

  if (body.shippingConfig && typeof body.shippingConfig === "object") {
    const s = body.shippingConfig as Record<string, unknown>;
    const num = (v: unknown, fallback: number, max: number) => {
      const n = Number(v);
      return Number.isFinite(n) && n >= 0 && n <= max ? Number(n.toFixed(2)) : fallback;
    };
    out.shippingConfig = {
      pinheirosFee: num(s.pinheirosFee, 5, 500),
      pinheirosFreeThreshold: num(s.pinheirosFreeThreshold, 120, 5000),
      correiosEnabled: Boolean(s.correiosEnabled),
      esFee: num(s.esFee, 29.8, 500),
      esSedexFee: num(s.esSedexFee, 34, 500),
      vitoriaSedex12Fee: num(s.vitoriaSedex12Fee, 48.1, 500),
      esFreeThreshold: num(s.esFreeThreshold, 150, 5000),
      brasilFee: num(s.brasilFee, 36, 500),
      brasilSedexFee: num(s.brasilSedexFee, 71.4, 500),
      brasilFreeThreshold: num(s.brasilFreeThreshold, 180, 5000),
    };
  }

  if (Array.isArray(body.clubPlans)) {
    const plans = body.clubPlans
      .slice(0, 12)
      .map((item, idx) => {
        if (!item || typeof item !== "object") return null;
        const p = item as Record<string, unknown>;
        const id = cleanString(p.id, 60) || `club-${idx + 1}`;
        const name = cleanString(p.name, 80);
        const price = Number(p.price);
        if (!SAFE_ID_RE.test(id) || !name || !Number.isFinite(price) || price <= 0 || price > 10000) {
          return null;
        }
        const perks = Array.isArray(p.perks)
          ? p.perks
              .slice(0, 10)
              .map((pk) => cleanString(pk, 160))
              .filter(Boolean)
          : [];
        const accentRaw = cleanString(p.accentColor, 16);
        return {
          id,
          name,
          price: Number(price.toFixed(2)),
          frequencyLabel: cleanString(p.frequencyLabel, 30) || "mês",
          highlight: cleanString(p.highlight, 40) || undefined,
          accentColor: HEX_COLOR_RE.test(accentRaw) ? accentRaw : "#B81D38",
          summary: cleanString(p.summary, 240),
          perks,
        };
      })
      .filter(Boolean);
    if (plans.length > 0) {
      out.clubPlans = plans;
    }
  }

  if (Array.isArray(body.basketTiers)) {
    const tiers = body.basketTiers
      .slice(0, 10)
      .map((item, idx) => {
        if (!item || typeof item !== "object") return null;
        const t = item as Record<string, unknown>;
        const id = cleanString(t.id, 60) || `cesta-${idx + 1}`;
        const name = cleanString(t.name, 60);
        const capacity = Math.floor(Number(t.capacity));
        const discountPercent = Number(t.discountPercent ?? 0);
        if (
          !SAFE_ID_RE.test(id) ||
          !name ||
          !Number.isFinite(capacity) ||
          capacity < 1 ||
          capacity > 50 ||
          !Number.isFinite(discountPercent) ||
          discountPercent < 0 ||
          discountPercent > 60
        ) {
          return null;
        }
        const accentRaw = cleanString(t.accentColor, 16);
        return {
          id,
          name,
          capacity,
          discountPercent: Number(discountPercent.toFixed(1)),
          subtitle:
            cleanString(t.subtitle, 100) ||
            `${capacity} pacotes ou potes${discountPercent > 0 ? ` · ${discountPercent}% off` : ""}`,
          accentColor: HEX_COLOR_RE.test(accentRaw) ? accentRaw : "#B81D38",
        };
      })
      .filter(Boolean);
    if (tiers.length > 0) {
      out.basketTiers = tiers;
    }
  }

  if (Array.isArray(body.packagingOptions)) {
    const packs = body.packagingOptions
      .slice(0, 10)
      .map((item, idx) => {
        if (!item || typeof item !== "object") return null;
        const pk = item as Record<string, unknown>;
        const id = cleanString(pk.id, 60) || `emb-${idx + 1}`;
        const name = cleanString(pk.name, 80);
        const fee = Number(pk.fee ?? 0);
        if (!SAFE_ID_RE.test(id) || !name || !Number.isFinite(fee) || fee < 0 || fee > 500) {
          return null;
        }
        return {
          id,
          name,
          description: cleanString(pk.description, 160),
          fee: Number(fee.toFixed(2)),
        };
      })
      .filter(Boolean);
    if (packs.length > 0) {
      out.packagingOptions = packs;
    }
  }

  if (Array.isArray(body.inPersonEvents)) {
    const events = body.inPersonEvents
      .slice(0, 20)
      .map((item, idx) => {
        if (!item || typeof item !== "object") return null;
        const ev = item as Record<string, unknown>;
        const id = cleanString(ev.id, 60) || `evento-${idx + 1}`;
        const title = cleanString(ev.title, 100);
        const city = cleanString(ev.city, 80);
        const dateLabel = cleanString(ev.dateLabel, 80);
        if (!SAFE_ID_RE.test(id) || !title || !dateLabel) {
          return null;
        }
        const rawLat = ev.lat !== undefined && ev.lat !== null && ev.lat !== "" ? Number(ev.lat) : NaN;
        const rawLng = ev.lng !== undefined && ev.lng !== null && ev.lng !== "" ? Number(ev.lng) : NaN;
        const hasCoords =
          Number.isFinite(rawLat) &&
          Number.isFinite(rawLng) &&
          rawLat >= -90 &&
          rawLat <= 90 &&
          rawLng >= -180 &&
          rawLng <= 180;
        return {
          id,
          title,
          city: city || "Pinheiros - ES",
          dateLabel,
          timeLabel: cleanString(ev.timeLabel, 60) || undefined,
          location: cleanString(ev.location, 140) || undefined,
          address: cleanString(ev.address, 220) || undefined,
          lat: hasCoords ? Number(rawLat.toFixed(6)) : undefined,
          lng: hasCoords ? Number(rawLng.toFixed(6)) : undefined,
          placeId: cleanString(ev.placeId, 160) || undefined,
          giveawayNote: cleanString(ev.giveawayNote, 200) || undefined,
          note: cleanString(ev.note, 240) || undefined,
          active: ev.active !== false,
        };
      })
      .filter(Boolean);
    out.inPersonEvents = events;
  }

  if (body.homeShowcase && typeof body.homeShowcase === "object") {
    const hs = body.homeShowcase as Record<string, unknown>;
    const cleanCardNotes = (raw: unknown): Record<string, string> => {
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
      const res: Record<string, string> = {};
      for (const [key, val] of Object.entries(raw as Record<string, unknown>).slice(0, 60)) {
        const cleanKey = cleanString(key, 80);
        const cleanVal = cleanString(val, 140);
        if (cleanKey && SAFE_ID_RE.test(cleanKey) && cleanVal) {
          res[cleanKey] = cleanVal;
        }
      }
      return res;
    };
    const cleanIdList = (raw: unknown): string[] => {
      if (!Array.isArray(raw)) return [];
      const seen = new Set<string>();
      const ids: string[] = [];
      for (const entry of raw.slice(0, 24)) {
        const id = cleanString(entry, 80);
        if (id && SAFE_ID_RE.test(id) && !seen.has(id)) {
          seen.add(id);
          ids.push(id);
        }
      }
      return ids;
    };
    const ALLOWED_BENEFIT_ICONS = new Set([
      "ingredientes",
      "recheio",
      "artesanal",
      "entrega",
    ]);

    const rawFav =
      hs.favorites && typeof hs.favorites === "object"
        ? (hs.favorites as Record<string, unknown>)
        : {};
    const rawSea =
      hs.seasonal && typeof hs.seasonal === "object"
        ? (hs.seasonal as Record<string, unknown>)
        : {};
    const rawBen =
      hs.benefits && typeof hs.benefits === "object"
        ? (hs.benefits as Record<string, unknown>)
        : {};

    const cleanBenefitItems = Array.isArray(rawBen.items)
      ? rawBen.items
          .slice(0, 6)
          .map((item, idx) => {
            if (!item || typeof item !== "object") return null;
            const b = item as Record<string, unknown>;
            const id = cleanString(b.id, 60) || `ben-${idx + 1}`;
            const title = cleanString(b.title, 80);
            const text = cleanString(b.text, 180);
            const rawIcon = cleanString(b.icon, 24);
            const icon = ALLOWED_BENEFIT_ICONS.has(rawIcon)
              ? rawIcon
              : "ingredientes";
            if (!SAFE_ID_RE.test(id) || !title) return null;
            return { id, icon, title, text };
          })
          .filter(Boolean)
      : [];

    out.homeShowcase = {
      favorites: {
        enabled: rawFav.enabled !== false,
        kicker: cleanString(rawFav.kicker, 80),
        title: cleanString(rawFav.title, 100) || "Os favoritos da fornada",
        subtitle: cleanString(rawFav.subtitle, 220),
        productIds: cleanIdList(rawFav.productIds),
        cardNotes: cleanCardNotes(rawFav.cardNotes),
      },
      seasonal: {
        enabled: rawSea.enabled !== false,
        kicker: cleanString(rawSea.kicker, 80),
        title: cleanString(rawSea.title, 100) || "Sazonais e sob encomenda",
        subtitle: cleanString(rawSea.subtitle, 240),
        defaultCardLabel: cleanString(rawSea.defaultCardLabel, 60),
        productIds: cleanIdList(rawSea.productIds),
        cardNotes: cleanCardNotes(rawSea.cardNotes),
      },
      benefits: {
        enabled: rawBen.enabled !== false,
        heading:
          cleanString(rawBen.heading, 120) ||
          "O que faz um doce Neubas ser diferente?",
        items: cleanBenefitItems,
      },
    };
  }

  return out;
}

const GOOGLE_MEDIA_RESOLVE_HOSTS = new Set([
  "photos.app.goo.gl",
  "photos.google.com",
  "drive.google.com",
  "lh3.googleusercontent.com",
]);

function extractGoogleDriveFileId(rawUrl: string): string | null {
  const patterns = [
    /drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]{10,120})/i,
    /drive\.google\.com\/open\?(?:[^#]*&)?id=([a-zA-Z0-9_-]{10,120})/i,
    /drive\.google\.com\/uc\?(?:[^#]*&)?id=([a-zA-Z0-9_-]{10,120})/i,
    /drive\.google\.com\/thumbnail\?(?:[^#]*&)?id=([a-zA-Z0-9_-]{10,120})/i,
  ];
  for (const re of patterns) {
    const m = rawUrl.match(re);
    if (m?.[1]) return m[1];
  }
  return null;
}

function sanitizeMediaUrl(
  raw: unknown,
  kind: "image" | "video" = "image"
): string | null {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed || trimmed.length > 2048) return null;

  if (trimmed.startsWith("/api/media/")) {
    const id = trimmed.slice("/api/media/".length);
    return isValidMediaId(id) ? trimmed : null;
  }

  if (trimmed.startsWith("/src/assets/") && !trimmed.includes("..")) {
    return trimmed;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== "https:") return null;

  const driveId = extractGoogleDriveFileId(trimmed);
  if (driveId) {
    return kind === "video"
      ? `https://drive.google.com/uc?export=download&id=${driveId}`
      : `https://lh3.googleusercontent.com/d/${driveId}=w1600`;
  }

  return parsed.toString();
}

function isAllowedGoogleMediaUrl(candidate: URL): boolean {
  if (candidate.protocol !== "https:") return false;
  if (candidate.username || candidate.password) return false;
  if (candidate.port && candidate.port !== "443") return false;
  return GOOGLE_MEDIA_RESOLVE_HOSTS.has(candidate.hostname.toLowerCase());
}

async function resolveGooglePhotosShareUrl(rawUrl: string): Promise<string | null> {
  let currentUrl: URL;
  try {
    currentUrl = new URL(rawUrl);
  } catch {
    return null;
  }
  if (!isAllowedGoogleMediaUrl(currentUrl)) return null;

  if (currentUrl.hostname.toLowerCase() === "lh3.googleusercontent.com") {
    return currentUrl.toString();
  }

  // Strictly follow up to 3 HTTPS redirects within the Google Photos/Content allowlist only
  for (let hop = 0; hop < 4; hop++) {
    if (!isAllowedGoogleMediaUrl(currentUrl)) return null;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    let response: globalThis.Response;
    try {
      response = await fetch(currentUrl.toString(), {
        method: "GET",
        redirect: "manual",
        headers: {
          Accept: "text/html,application/xhtml+xml",
          "User-Agent": "NeubasCatalogResolver/1.0",
        },
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location) return null;
      let nextUrl: URL;
      try {
        nextUrl = new URL(location, currentUrl);
      } catch {
        return null;
      }
      if (!isAllowedGoogleMediaUrl(nextUrl)) return null;
      currentUrl = nextUrl;
      continue;
    }

    if (!response.ok) return null;

    const reader = response.body?.getReader();
    let html = "";
    if (reader) {
      const decoder = new TextDecoder("utf-8");
      let totalBytes = 0;
      const MAX_HTML_BYTES = 512 * 1024;
      while (totalBytes < MAX_HTML_BYTES) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          totalBytes += value.byteLength;
          html += decoder.decode(value, { stream: true });
        }
      }
      reader.cancel().catch(() => {});
    } else {
      html = (await response.text()).slice(0, 512 * 1024);
    }

    const ogMatch =
      html.match(
        /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i
      ) ||
      html.match(
        /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i
      );

    if (!ogMatch?.[1]) return null;
    const decoded = ogMatch[1].replace(/&amp;/g, "&").trim();
    let imgUrl: URL;
    try {
      imgUrl = new URL(decoded);
    } catch {
      return null;
    }
    if (
      imgUrl.protocol !== "https:" ||
      imgUrl.hostname.toLowerCase() !== "lh3.googleusercontent.com"
    ) {
      return null;
    }

    // Upgrade thumbnail dimensions to crisp 1600px wide for product cards & logos
    const cleanStr = imgUrl.toString().replace(/=w\d+-h\d+[^"'&\s]*/i, "=w1600");
    return cleanStr;
  }

  return null;
}

function getClientIp(req: Request): string {
  const fwd = req.headers["x-forwarded-for"];
  if (typeof fwd === "string" && fwd.length > 0) {
    return fwd.split(",")[0].trim();
  }
  return req.socket.remoteAddress || "unknown";
}

function resolvePublicOrigin(req: Request): string {
  const envUrl = process.env.APP_URL?.trim();
  if (envUrl && /^https?:\/\//i.test(envUrl)) {
    return envUrl.replace(/\/+$/, "");
  }
  const protoHeader = req.headers["x-forwarded-proto"];
  const proto =
    typeof protoHeader === "string" && protoHeader.split(",")[0].trim() === "https"
      ? "https"
      : req.protocol || "https";
  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "").split(",")[0].trim();
  if (!host || !/^[a-zA-Z0-9.:-]+$/.test(host)) {
    return "https://www.neubas.com.br";
  }
  return `${proto}://${host}`;
}

function parseProductInput(body: Record<string, unknown>, idOverride?: string) {
  const id = cleanString(idOverride ?? body.id, 80);
  if (!SAFE_ID_RE.test(id)) {
    return { error: "Identificador do produto inválido." };
  }

  const name = cleanString(body.name, 140);
  if (!name) {
    return { error: "Nome do produto é obrigatório." };
  }

  const category = cleanString(body.category, 40);
  if (!VALID_CATEGORIES.has(category)) {
    return { error: "Categoria inválida." };
  }

  const price = Number(body.price);
  if (!Number.isFinite(price) || price <= 0 || price > 100_000) {
    return { error: "Preço inválido." };
  }

  const pidRaw =
    body.pid !== undefined && body.pid !== null && body.pid !== ""
      ? Number(body.pid)
      : null;
  const pid = pidRaw !== null && Number.isInteger(pidRaw) && pidRaw > 0 ? pidRaw : null;

  const weight = cleanString(body.weight, 40) || null;
  const unitLabel = cleanString(body.unitLabel, 60) || null;
  const availability = body.availability === "encomenda" ? "encomenda" : "semanal";
  const tag = cleanString(body.tag, 40) || null;
  const dietaryInfo = cleanString(body.dietaryInfo, 80) || null;
  const localOnlyPinheiros =
    body.localOnlyPinheiros !== undefined
      ? Boolean(body.localOnlyPinheiros)
      : category === "Saladas de fruta" || category === "Direto da Fazenda";
  const description =
    cleanString(body.description, 600) ||
    "Receita artesanal da cozinha Neubas preparada em pequenos lotes.";
  const imageUrl = sanitizeMediaUrl(body.image, "image");
  const videoUrl = sanitizeMediaUrl(body.videoUrl, "video");

  const rawIllustration = cleanString(body.illustration, 40);
  const illustration = VALID_ILLUSTRATIONS.has(rawIllustration)
    ? rawIllustration
    : "cookie-belga";

  const rawAccent = cleanString(body.accentColor, 16);
  const accentColor = HEX_COLOR_RE.test(rawAccent) ? rawAccent : "#B81D38";

  const featuredReel = Boolean(body.featuredReel);
  const visible = body.visible === undefined ? true : Boolean(body.visible);

  return {
    data: {
      id,
      pid,
      name,
      category,
      price: Number(price.toFixed(2)),
      weight,
      unitLabel,
      availability,
      tag,
      dietaryInfo,
      localOnlyPinheiros,
      description,
      imageUrl,
      videoUrl,
      illustration,
      accentColor,
      featuredReel,
      visible,
    },
  };
}

async function resolveActiveInfinitePayHandle(): Promise<string | null> {
  const fromEnv = sanitizeInfinitePayHandle(process.env.INFINITEPAY_HANDLE);
  if (fromEnv) return fromEnv;

  if (!isDatabaseConfigured()) return null;
  try {
    await ensureSchema();
    const pool = getPool();
    const res = await pool.query<{ infinite_pay_handle: string | null }>(
      `SELECT infinite_pay_handle FROM brand_settings WHERE id = 'default'`
    );
    return sanitizeInfinitePayHandle(res.rows[0]?.infinite_pay_handle);
  } catch {
    return null;
  }
}

export function createApiRouter(): Router {
  const router = Router();

  // Health & status check (safe metadata only, never exposes credentials)
  router.get("/health", async (_req: Request, res: Response) => {
    const dbConfigured = isDatabaseConfigured();
    if (!dbConfigured) {
      res.json({
        ok: true,
        database: "unconfigured",
        storage: isObjectStorageConfigured() ? "object-storage" : "none",
        infinitePay: Boolean(sanitizeInfinitePayHandle(process.env.INFINITEPAY_HANDLE)),
      });
      return;
    }

    try {
      await ensureSchema();
      const pool = getPool();
      await pool.query("SELECT 1");
      const ipHandle = await resolveActiveInfinitePayHandle();
      res.json({
        ok: true,
        database: "neon",
        storage: isObjectStorageConfigured() ? "object-storage" : "postgres",
        infinitePay: Boolean(ipHandle),
      });
    } catch (err) {
      console.error("Neon health check failed:", err);
      res.status(503).json({
        ok: false,
        database: "error",
        storage: isObjectStorageConfigured() ? "object-storage" : "postgres",
      });
    }
  });

  // Public bootstrap: returns live catalog + brand/store settings from Neon Postgres
  router.get("/bootstrap", async (_req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store, max-age=0");

    const envHandle = sanitizeInfinitePayHandle(process.env.INFINITEPAY_HANDLE);

    if (!isDatabaseConfigured()) {
      res.json({
        configured: false,
        products: [],
        brand: envHandle ? { infinitePayHandle: envHandle } : {},
        infinitePayConfigured: Boolean(envHandle),
      });
      return;
    }

    try {
      await ensureSchema();
      const pool = getPool();

      const [productsRes, brandRes] = await Promise.all([
        pool.query<ProductRow>(
          `
          SELECT id, pid, name, category, price, weight, unit_label, availability,
                 tag, dietary_info, local_only_pinheiros, description, image_url,
                 video_url, illustration, accent_color, featured_reel, visible
          FROM products
          WHERE visible = true
          ORDER BY sort_order ASC, created_at DESC
          `
        ),
        pool.query<BrandRow>(
          `SELECT logo_url, app_icon_url, brand_name, infinite_pay_handle, store_config_json FROM brand_settings WHERE id = 'default'`
        ),
      ]);

      const brand = mapBrandRow(brandRes.rows[0]);
      res.json({
        configured: true,
        source: "neon",
        products: productsRes.rows.map(mapProductRow),
        brand,
        infinitePayConfigured: Boolean(envHandle || brand.infinitePayHandle),
      });
    } catch (err) {
      console.error("GET /api/bootstrap failed:", err);
      res.status(500).json({ error: "Não foi possível carregar os dados do banco Neon." });
    }
  });

  // Dynamic App Icon for Installed Mobile PWA (Android Chrome, iOS Safari & favicon)
  const serveDynamicAppIcon = async (_req: Request, res: Response) => {
    const sendFallback = async () => {
      const png = await readFallbackAppIconPng();
      if (png) {
        res.setHeader("Content-Type", "image/png");
        res.setHeader("Cache-Control", "public, max-age=300, must-revalidate");
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader("Content-Security-Policy", "default-src 'none'");
        res.status(200).end(png);
        return;
      }
      res.redirect(302, "/pwa-512x512.png");
    };

    if (!isDatabaseConfigured()) {
      await sendFallback();
      return;
    }

    try {
      await ensureSchema();
      const pool = getPool();
      const brandRes = await pool.query<{ app_icon_url: string | null }>(
        `SELECT app_icon_url FROM brand_settings WHERE id = 'default' LIMIT 1`
      );
      const rawIconUrl = brandRes.rows[0]?.app_icon_url?.trim();
      if (!rawIconUrl) {
        await sendFallback();
        return;
      }

      // Case 1: Custom icon uploaded directly to Neon Postgres (/api/media/<uuid>)
      if (rawIconUrl.startsWith("/api/media/")) {
        const mediaId = rawIconUrl.slice("/api/media/".length).split("?")[0];
        if (isValidMediaId(mediaId)) {
          const meta = await readMediaMetadata(mediaId);
          if (
            meta &&
            meta.mimeType.startsWith("image/") &&
            meta.byteSize > 0 &&
            meta.byteSize <= 4 * 1024 * 1024
          ) {
            const bytes = await readMediaByteRange(meta, 0, meta.byteSize - 1);
            if (bytes && bytes.length > 0) {
              res.setHeader("Content-Type", meta.mimeType);
              res.setHeader("Cache-Control", "public, max-age=300, must-revalidate");
              res.setHeader("X-Content-Type-Options", "nosniff");
              res.setHeader("Content-Security-Policy", "default-src 'none'");
              res.setHeader("Content-Length", String(bytes.length));
              res.status(200).end(bytes);
              return;
            }
          }
        }
      }

      // Case 2: Custom icon stored on Google Drive / Google Photos (allowlisted HTTPS proxy)
      try {
        const parsed = new URL(rawIconUrl);
        if (
          parsed.protocol === "https:" &&
          !parsed.username &&
          !parsed.password &&
          ALLOWED_ICON_PROXY_HOSTS.has(parsed.hostname.toLowerCase())
        ) {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 8000);
          try {
            const upstream = await fetch(parsed.toString(), {
              method: "GET",
              redirect: "error",
              signal: controller.signal,
            });
            const contentType = (upstream.headers.get("content-type") || "")
              .split(";")[0]
              .trim()
              .toLowerCase();
            if (upstream.ok && contentType.startsWith("image/")) {
              const arrayBuf = await upstream.arrayBuffer();
              if (arrayBuf.byteLength > 0 && arrayBuf.byteLength <= 4 * 1024 * 1024) {
                const buf = Buffer.from(arrayBuf);
                res.setHeader("Content-Type", contentType);
                res.setHeader("Cache-Control", "public, max-age=300, must-revalidate");
                res.setHeader("X-Content-Type-Options", "nosniff");
                res.setHeader("Content-Security-Policy", "default-src 'none'");
                res.setHeader("Content-Length", String(buf.length));
                res.status(200).end(buf);
                return;
              }
            }
          } finally {
            clearTimeout(timer);
          }
        }
      } catch {
        // Invalid URL or upstream error — fall back cleanly
      }

      await sendFallback();
    } catch (err) {
      console.error("GET /api/app-icon failed:", err);
      await sendFallback();
    }
  };

  router.get("/app-icon", serveDynamicAppIcon);
  router.get("/apple-touch-icon.png", serveDynamicAppIcon);

  // Dynamic Web App Manifest so installed mobile apps always use the custom Admin App Icon
  router.get("/manifest.webmanifest", async (_req: Request, res: Response) => {
    let brandName = "Neubas";
    let customIconUrl: string | null = null;
    let iconMime = "image/png";
    let iconVersion = "default";

    if (isDatabaseConfigured()) {
      try {
        await ensureSchema();
        const pool = getPool();
        const brandRes = await pool.query<{
          brand_name: string | null;
          app_icon_url: string | null;
          updated_at: Date | string | null;
        }>(
          `SELECT brand_name, app_icon_url, updated_at FROM brand_settings WHERE id = 'default' LIMIT 1`
        );
        const row = brandRes.rows[0];
        if (row?.brand_name?.trim()) {
          brandName = row.brand_name.trim().slice(0, 40);
        }
        if (row?.updated_at) {
          const ts = new Date(row.updated_at).getTime();
          if (Number.isFinite(ts)) {
            iconVersion = String(ts);
          }
        }
        const rawIcon = row?.app_icon_url?.trim() || "";
        if (rawIcon.startsWith("/api/media/")) {
          const mediaId = rawIcon.slice("/api/media/".length).split("?")[0];
          if (isValidMediaId(mediaId)) {
            const meta = await readMediaMetadata(mediaId);
            if (meta && meta.mimeType.startsWith("image/")) {
              customIconUrl = `/api/app-icon?v=${iconVersion}`;
              iconMime = meta.mimeType;
            }
          }
        } else if (rawIcon.startsWith("https://")) {
          try {
            const parsed = new URL(rawIcon);
            if (ALLOWED_ICON_PROXY_HOSTS.has(parsed.hostname.toLowerCase())) {
              customIconUrl = `/api/app-icon?v=${iconVersion}`;
              iconMime = "image/png";
            } else {
              customIconUrl = parsed.toString();
              iconMime = rawIcon.toLowerCase().endsWith(".webp")
                ? "image/webp"
                : rawIcon.toLowerCase().endsWith(".jpg") || rawIcon.toLowerCase().endsWith(".jpeg")
                  ? "image/jpeg"
                  : "image/png";
            }
          } catch {
            // Ignore invalid URL
          }
        }
      } catch (err) {
        console.error("GET /api/manifest.webmanifest failed to load brand:", err);
      }
    }

    const shortName = brandName.slice(0, 12);
    const icons = customIconUrl
      ? [
          {
            src: customIconUrl,
            sizes: "192x192",
            type: iconMime,
            purpose: "any",
          },
          {
            src: customIconUrl,
            sizes: "512x512",
            type: iconMime,
            purpose: "any",
          },
          {
            src: customIconUrl,
            sizes: "512x512",
            type: iconMime,
            purpose: "maskable",
          },
        ]
      : [
          {
            src: "/pwa-192x192.png",
            sizes: "192x192",
            type: "image/png",
            purpose: "any",
          },
          {
            src: "/pwa-512x512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "any",
          },
          {
            src: "/pwa-maskable-512x512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
        ];

    const manifest = {
      id: "/",
      name: `${brandName} — Cookies, Bakes e Patisserie`,
      short_name: shortName,
      description:
        "Biscoitos, cookies, bolos caseiros, geleias de tacho, Linha Fitness e cestas artesanais Neubas.",
      start_url: "/",
      scope: "/",
      display: "standalone",
      orientation: "portrait-primary",
      background_color: "#FFFFFF",
      theme_color: "#FFFFFF",
      lang: "pt-BR",
      categories: ["food", "shopping"],
      icons,
    };

    res.setHeader("Content-Type", "application/manifest+json; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, must-revalidate");
    res.status(200).send(JSON.stringify(manifest, null, 2));
  });

  // Public media HEAD metadata check
  router.head("/media/:id", async (req: Request, res: Response) => {
    if (!isDatabaseConfigured()) {
      res.status(404).end();
      return;
    }
    const id = String(req.params.id || "");
    if (!isValidMediaId(id)) {
      res.status(400).end();
      return;
    }
    try {
      const meta = await readMediaMetadata(id);
      if (!meta) {
        res.status(404).end();
        return;
      }
      res.setHeader("Content-Type", meta.mimeType);
      res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Content-Security-Policy", "default-src 'none'");
      res.setHeader("Accept-Ranges", "bytes");
      res.setHeader("Content-Length", String(meta.byteSize));
      res.status(200).end();
    } catch (err) {
      console.error("HEAD /api/media/:id failed:", err);
      res.status(500).end();
    }
  });

  // Public media streaming with windowed HTTP Range support (handles unlimited 4K videos smoothly!)
  router.get("/media/:id", async (req: Request, res: Response) => {
    if (!isDatabaseConfigured()) {
      res.status(404).end();
      return;
    }

    const id = String(req.params.id || "");
    if (!isValidMediaId(id)) {
      res.status(400).json({ error: "Identificador de mídia inválido." });
      return;
    }

    try {
      const meta = await readMediaMetadata(id);
      if (!meta) {
        res.status(404).end();
        return;
      }

      const totalLength = meta.byteSize;
      res.setHeader("Content-Type", meta.mimeType);
      res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Content-Security-Policy", "default-src 'none'");
      res.setHeader("Accept-Ranges", "bytes");

      const rangeHeader = req.headers.range;
      if (rangeHeader && rangeHeader.startsWith("bytes=")) {
        const [startStr, endStr] = rangeHeader.slice("bytes=".length).split("-");
        const start = startStr ? Number.parseInt(startStr, 10) : 0;
        const requestedEnd = endStr
          ? Math.min(Number.parseInt(endStr, 10), totalLength - 1)
          : totalLength - 1;

        if (
          !Number.isFinite(start) ||
          !Number.isFinite(requestedEnd) ||
          start < 0 ||
          start >= totalLength ||
          start > requestedEnd
        ) {
          res.setHeader("Content-Range", `bytes */${totalLength}`);
          res.status(416).end();
          return;
        }

        // Cap each 206 window to <= 2.5 MB so heavy 4K videos stream safely on Vercel serverless
        const clampedEnd = Math.min(
          requestedEnd,
          start + MAX_STREAM_WINDOW_BYTES - 1
        );
        const chunk = await readMediaByteRange(meta, start, clampedEnd);
        if (!chunk || chunk.length === 0) {
          res.status(404).end();
          return;
        }
        const actualEnd = start + chunk.length - 1;
        res.status(206);
        res.setHeader("Content-Range", `bytes ${start}-${actualEnd}/${totalLength}`);
        res.setHeader("Content-Length", String(chunk.length));
        res.end(chunk);
        return;
      }

      // No Range header: if file fits in one window, return 200; otherwise return first 206 window
      if (totalLength <= MAX_STREAM_WINDOW_BYTES) {
        const full = await readMediaByteRange(meta, 0, totalLength - 1);
        if (!full) {
          res.status(404).end();
          return;
        }
        res.setHeader("Content-Length", String(full.length));
        res.status(200).end(full);
        return;
      }

      const firstEnd = Math.min(totalLength - 1, MAX_STREAM_WINDOW_BYTES - 1);
      const firstChunk = await readMediaByteRange(meta, 0, firstEnd);
      if (!firstChunk || firstChunk.length === 0) {
        res.status(404).end();
        return;
      }
      res.status(206);
      res.setHeader(
        "Content-Range",
        `bytes 0-${firstChunk.length - 1}/${totalLength}`
      );
      res.setHeader("Content-Length", String(firstChunk.length));
      res.end(firstChunk);
    } catch (err) {
      console.error("GET /api/media/:id failed:", err);
      res.status(500).end();
    }
  });

  // Server-side Admin login (rate-limited, issues signed Bearer token)
  router.post("/admin/login", express.json({ limit: "16kb" }), (req: Request, res: Response) => {
    const clientKey = getClientIp(req);
    const rate = checkLoginRateLimit(clientKey);
    if (!rate.allowed) {
      res.status(429).json({
        ok: false,
        lockedSeconds: rate.lockedSeconds,
        error: `Muitas tentativas. Aguarde ${rate.lockedSeconds}s.`,
      });
      return;
    }

    const code = typeof req.body?.code === "string" ? req.body.code : "";
    const valid = verifyServerStaffCode(code);
    if (!valid) {
      const lockedSeconds = recordLoginAttempt(clientKey, false);
      res.status(401).json({
        ok: false,
        lockedSeconds,
        error: lockedSeconds
          ? `Muitas tentativas. Aguarde ${lockedSeconds}s.`
          : "Código da equipe inválido.",
      });
      return;
    }

    recordLoginAttempt(clientKey, true);
    const session = issueAdminToken();
    res.json({ ok: true, token: session.token, expiresAt: session.expiresAt });
  });

  // Admin: Single-shot upload for small photos/videos (<= 3 MB) to Neon
  router.post(
    "/admin/media",
    requireAdmin,
    express.raw({ type: () => true, limit: "3200kb" }),
    async (req: Request, res: Response) => {
      if (!isDatabaseConfigured()) {
        res.status(503).json({ error: "Banco Neon não configurado neste ambiente." });
        return;
      }

      const contentTypeHeader = normalizeMediaMime(
        String(req.headers["content-type"] || "")
      );

      if (!ALLOWED_MEDIA_MIMES.has(contentTypeHeader)) {
        res.status(400).json({
          error:
            "Formato não suportado. Envie PNG, JPG, WebP, GIF ou vídeo MP4/WebM/MOV.",
        });
        return;
      }

      const buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      if (buffer.length === 0) {
        res.status(400).json({ error: "Arquivo vazio." });
        return;
      }
      if (buffer.length > MAX_SINGLE_REQUEST_BYTES) {
        res.status(413).json({
          error: "Arquivo maior que 3 MB; envie em partes usando /api/admin/media/init.",
        });
        return;
      }

      try {
        const saved = await saveMediaBuffer(buffer, contentTypeHeader);
        res.status(201).json(saved);
      } catch (err) {
        console.error("POST /api/admin/media failed:", err);
        res.status(500).json({
          error:
            err instanceof Error
              ? err.message
              : "Não foi possível salvar a mídia no banco Neon.",
        });
      }
    }
  );

  // Admin: Start chunked upload for unlimited-size 4K videos & photos into Neon
  router.post(
    "/admin/media/init",
    requireAdmin,
    express.json({ limit: "8kb" }),
    async (req: Request, res: Response) => {
      if (!isDatabaseConfigured()) {
        res.status(503).json({ error: "Banco Neon não configurado neste ambiente." });
        return;
      }

      const body = (req.body ?? {}) as Record<string, unknown>;
      const mimeType = cleanString(body.mimeType, 80);
      const byteSize = Number(body.byteSize);
      const chunkSize = Number(body.chunkSize);
      const totalChunks = Number(body.totalChunks);

      try {
        const created = await initChunkedMediaUpload({
          mimeType,
          byteSize,
          chunkSize,
          totalChunks,
        });
        res.status(201).json(created);
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : "Não foi possível iniciar o envio para o Neon.",
        });
      }
    }
  );

  // Admin: Upload a single chunk (<= 3 MB) of a large 4K video/photo to Neon
  router.post(
    "/admin/media/:id/chunk/:index",
    requireAdmin,
    express.raw({ type: () => true, limit: "3200kb" }),
    async (req: Request, res: Response) => {
      if (!isDatabaseConfigured()) {
        res.status(503).json({ error: "Banco Neon não configurado neste ambiente." });
        return;
      }

      const mediaId = String(req.params.id || "");
      const chunkIndex = Number.parseInt(String(req.params.index || ""), 10);
      const buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);

      try {
        await saveMediaChunk(mediaId, chunkIndex, buffer);
        res.status(200).json({ ok: true, index: chunkIndex });
      } catch (err) {
        console.error("POST /api/admin/media/:id/chunk/:index failed:", err);
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : "Falha ao salvar uma parte do arquivo no Neon.",
        });
      }
    }
  );

  // Admin: Finalize chunked upload in Neon and mark ready for public streaming
  router.post(
    "/admin/media/:id/complete",
    requireAdmin,
    async (req: Request, res: Response) => {
      if (!isDatabaseConfigured()) {
        res.status(503).json({ error: "Banco Neon não configurado neste ambiente." });
        return;
      }

      const mediaId = String(req.params.id || "");
      try {
        const finalized = await completeChunkedMediaUpload(mediaId);
        res.status(201).json(finalized);
      } catch (err) {
        console.error("POST /api/admin/media/:id/complete failed:", err);
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : "Falha ao finalizar o envio da mídia no Neon.",
        });
      }
    }
  );

  // Admin: SSRF-safe resolver for Google Photos & Google Drive share links
  router.post(
    "/admin/resolve-media-link",
    requireAdmin,
    express.json({ limit: "8kb" }),
    async (req: Request, res: Response) => {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const rawUrl = cleanString(body.url, 2048);
      const kind: "image" | "video" = body.kind === "video" ? "video" : "image";

      if (!rawUrl) {
        res.status(400).json({ error: "Cole um link HTTPS válido." });
        return;
      }

      let parsed: URL;
      try {
        parsed = new URL(rawUrl);
      } catch {
        res.status(400).json({ error: "Link inválido. Use um endereço https://." });
        return;
      }

      if (parsed.protocol !== "https:") {
        res.status(400).json({ error: "Apenas links seguros (https://) são permitidos." });
        return;
      }

      const host = parsed.hostname.toLowerCase();

      // Google Drive links normalize directly without outbound fetch
      const driveId = extractGoogleDriveFileId(rawUrl);
      if (driveId) {
        const directUrl =
          kind === "video"
            ? `https://drive.google.com/uc?export=download&id=${driveId}`
            : `https://lh3.googleusercontent.com/d/${driveId}=w1600`;
        res.json({ ok: true, url: directUrl, provider: "google-drive" });
        return;
      }

      // Google Photos share links resolve server-side (allowlisted hosts only)
      if (host === "photos.app.goo.gl" || host === "photos.google.com") {
        if (kind === "video") {
          res.status(400).json({
            error:
              "Links de vídeo do Google Fotos expiram rápido. Envie o vídeo direto do celular (sem limite de tamanho!) ou use um link do Google Drive.",
          });
          return;
        }
        try {
          const directPhoto = await resolveGooglePhotosShareUrl(rawUrl);
          if (!directPhoto) {
            res.status(400).json({
              error:
                "Não foi possível extrair a foto deste link do Google Fotos. Confira se o link está compartilhado como público.",
            });
            return;
          }
          res.json({ ok: true, url: directPhoto, provider: "google-photos" });
          return;
        } catch (err) {
          console.error("Google Photos link resolution failed:", err);
          res.status(502).json({
            error: "Não foi possível abrir o link do Google Fotos agora. Tente novamente.",
          });
          return;
        }
      }

      res.json({ ok: true, url: parsed.toString(), provider: "direct" });
    }
  );

  // Admin: List all products (including hidden ones) from Neon Postgres
  router.get("/admin/products", requireAdmin, async (_req: Request, res: Response) => {
    if (!isDatabaseConfigured()) {
      res.status(503).json({ error: "Banco Neon não configurado neste ambiente." });
      return;
    }

    try {
      await ensureSchema();
      const pool = getPool();
      const result = await pool.query<ProductRow>(
        `
        SELECT id, pid, name, category, price, weight, unit_label, availability,
               tag, dietary_info, local_only_pinheiros, description, image_url,
               video_url, illustration, accent_color, featured_reel, visible
        FROM products
        ORDER BY sort_order ASC, created_at DESC
        `
      );
      res.json({ products: result.rows.map(mapProductRow) });
    } catch (err) {
      console.error("GET /api/admin/products failed:", err);
      res.status(500).json({ error: "Não foi possível carregar os produtos do Neon." });
    }
  });

  // Admin: Create product
  router.post(
    "/admin/products",
    requireAdmin,
    express.json({ limit: "64kb" }),
    async (req: Request, res: Response) => {
      if (!isDatabaseConfigured()) {
        res.status(503).json({ error: "Banco Neon não configurado neste ambiente." });
        return;
      }

      const parsed = parseProductInput((req.body ?? {}) as Record<string, unknown>);
      if ("error" in parsed) {
        res.status(400).json({ error: parsed.error });
        return;
      }

      const p = parsed.data;
      try {
        await ensureSchema();
        const pool = getPool();
        const minOrderRes = await pool.query<{ min_order: number | null }>(
          `SELECT MIN(sort_order) AS min_order FROM products`
        );
        const nextSortOrder = (minOrderRes.rows[0]?.min_order ?? 1) - 1;

        const result = await pool.query<ProductRow>(
          `
          INSERT INTO products (
            id, pid, name, category, price, weight, unit_label, availability,
            tag, dietary_info, local_only_pinheiros, description, image_url,
            video_url, illustration, accent_color, featured_reel, visible,
            sort_order, updated_at
          )
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,now())
          ON CONFLICT (id) DO UPDATE SET
            pid = EXCLUDED.pid,
            name = EXCLUDED.name,
            category = EXCLUDED.category,
            price = EXCLUDED.price,
            weight = EXCLUDED.weight,
            unit_label = EXCLUDED.unit_label,
            availability = EXCLUDED.availability,
            tag = EXCLUDED.tag,
            dietary_info = EXCLUDED.dietary_info,
            local_only_pinheiros = EXCLUDED.local_only_pinheiros,
            description = EXCLUDED.description,
            image_url = EXCLUDED.image_url,
            video_url = EXCLUDED.video_url,
            illustration = EXCLUDED.illustration,
            accent_color = EXCLUDED.accent_color,
            featured_reel = EXCLUDED.featured_reel,
            visible = EXCLUDED.visible,
            updated_at = now()
          RETURNING id, pid, name, category, price, weight, unit_label, availability,
                    tag, dietary_info, local_only_pinheiros, description, image_url,
                    video_url, illustration, accent_color, featured_reel, visible
          `,
          [
            p.id,
            p.pid,
            p.name,
            p.category,
            p.price,
            p.weight,
            p.unitLabel,
            p.availability,
            p.tag,
            p.dietaryInfo,
            p.localOnlyPinheiros,
            p.description,
            p.imageUrl,
            p.videoUrl,
            p.illustration,
            p.accentColor,
            p.featuredReel,
            p.visible,
            nextSortOrder,
          ]
        );

        res.status(201).json({ product: mapProductRow(result.rows[0]) });
      } catch (err) {
        console.error("POST /api/admin/products failed:", err);
        res.status(500).json({ error: "Não foi possível salvar o produto no Neon." });
      }
    }
  );

  // Admin: Update product
  router.put(
    "/admin/products/:id",
    requireAdmin,
    express.json({ limit: "64kb" }),
    async (req: Request, res: Response) => {
      if (!isDatabaseConfigured()) {
        res.status(503).json({ error: "Banco Neon não configurado neste ambiente." });
        return;
      }

      const routeId = String(req.params.id || "");
      const parsed = parseProductInput((req.body ?? {}) as Record<string, unknown>, routeId);
      if ("error" in parsed) {
        res.status(400).json({ error: parsed.error });
        return;
      }

      const p = parsed.data;
      try {
        await ensureSchema();
        const pool = getPool();
        const result = await pool.query<ProductRow>(
          `
          INSERT INTO products (
            id, pid, name, category, price, weight, unit_label, availability,
            tag, dietary_info, local_only_pinheiros, description, image_url,
            video_url, illustration, accent_color, featured_reel, visible, updated_at
          )
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,now())
          ON CONFLICT (id) DO UPDATE SET
            pid = EXCLUDED.pid,
            name = EXCLUDED.name,
            category = EXCLUDED.category,
            price = EXCLUDED.price,
            weight = EXCLUDED.weight,
            unit_label = EXCLUDED.unit_label,
            availability = EXCLUDED.availability,
            tag = EXCLUDED.tag,
            dietary_info = EXCLUDED.dietary_info,
            local_only_pinheiros = EXCLUDED.local_only_pinheiros,
            description = EXCLUDED.description,
            image_url = EXCLUDED.image_url,
            video_url = EXCLUDED.video_url,
            illustration = EXCLUDED.illustration,
            accent_color = EXCLUDED.accent_color,
            featured_reel = EXCLUDED.featured_reel,
            visible = EXCLUDED.visible,
            updated_at = now()
          RETURNING id, pid, name, category, price, weight, unit_label, availability,
                    tag, dietary_info, local_only_pinheiros, description, image_url,
                    video_url, illustration, accent_color, featured_reel, visible
          `,
          [
            p.id,
            p.pid,
            p.name,
            p.category,
            p.price,
            p.weight,
            p.unitLabel,
            p.availability,
            p.tag,
            p.dietaryInfo,
            p.localOnlyPinheiros,
            p.description,
            p.imageUrl,
            p.videoUrl,
            p.illustration,
            p.accentColor,
            p.featuredReel,
            p.visible,
          ]
        );

        res.json({ product: mapProductRow(result.rows[0]) });
      } catch (err) {
        console.error("PUT /api/admin/products/:id failed:", err);
        res.status(500).json({ error: "Não foi possível atualizar o produto no Neon." });
      }
    }
  );

  // Admin: Delete product
  router.delete(
    "/admin/products/:id",
    requireAdmin,
    async (req: Request, res: Response) => {
      if (!isDatabaseConfigured()) {
        res.status(503).json({ error: "Banco Neon não configurado neste ambiente." });
        return;
      }

      const id = cleanString(req.params.id, 80);
      if (!SAFE_ID_RE.test(id)) {
        res.status(400).json({ error: "ID do produto inválido." });
        return;
      }

      try {
        await ensureSchema();
        const pool = getPool();
        await pool.query(`DELETE FROM products WHERE id = $1`, [id]);
        res.json({ ok: true, id });
      } catch (err) {
        console.error("DELETE /api/admin/products/:id failed:", err);
        res.status(500).json({ error: "Não foi possível excluir o produto no Neon." });
      }
    }
  );

  // Admin: Update Brand Settings (Logo, App Icon, InfinitePay, Shipping, Clubs, Baskets & Christmas Theme)
  router.put(
    "/admin/brand",
    requireAdmin,
    express.json({ limit: "128kb" }),
    async (req: Request, res: Response) => {
      if (!isDatabaseConfigured()) {
        res.status(503).json({ error: "Banco Neon não configurado neste ambiente." });
        return;
      }

      const body = (req.body ?? {}) as Record<string, unknown>;
      const logoUrl = body.logoUrl ? sanitizeMediaUrl(body.logoUrl, "image") : null;
      const appIconUrl = body.appIconUrl
        ? sanitizeMediaUrl(body.appIconUrl, "image")
        : null;
      const brandName = cleanString(body.brandName, 80) || null;
      const rawHandle = cleanString(body.infinitePayHandle, 50);
      const infinitePayHandle = rawHandle
        ? sanitizeInfinitePayHandle(rawHandle)
        : null;

      if (body.logoUrl && !logoUrl) {
        res.status(400).json({ error: "URL da logo inválida." });
        return;
      }
      if (body.appIconUrl && !appIconUrl) {
        res.status(400).json({ error: "URL do ícone inválida." });
        return;
      }
      if (rawHandle && !infinitePayHandle) {
        res.status(400).json({
          error:
            "InfiniteTag inválida. Use apenas letras, números, ponto, hífen ou underline (sem $).",
        });
        return;
      }

      const sanitizedConfig = sanitizeStoreConfig(body);

      try {
        await ensureSchema();
        const pool = getPool();

        const existingRes = await pool.query<{ store_config_json: Record<string, unknown> | null }>(
          `SELECT store_config_json FROM brand_settings WHERE id = 'default' LIMIT 1`
        );
        const existingConfig =
          existingRes.rows[0]?.store_config_json &&
          typeof existingRes.rows[0].store_config_json === "object"
            ? existingRes.rows[0].store_config_json
            : {};

        const mergedConfig = {
          ...existingConfig,
          ...sanitizedConfig,
        };

        const result = await pool.query<BrandRow>(
          `
          INSERT INTO brand_settings (
            id, logo_url, app_icon_url, brand_name, infinite_pay_handle, store_config_json, updated_at
          )
          VALUES ('default', $1, $2, $3, $4, $5::jsonb, now())
          ON CONFLICT (id) DO UPDATE SET
            logo_url = EXCLUDED.logo_url,
            app_icon_url = EXCLUDED.app_icon_url,
            brand_name = EXCLUDED.brand_name,
            infinite_pay_handle = EXCLUDED.infinite_pay_handle,
            store_config_json = EXCLUDED.store_config_json,
            updated_at = now()
          RETURNING logo_url, app_icon_url, brand_name, infinite_pay_handle, store_config_json
          `,
          [
            logoUrl,
            appIconUrl,
            brandName,
            infinitePayHandle,
            JSON.stringify(mergedConfig),
          ]
        );

        res.json({ brand: mapBrandRow(result.rows[0]) });
      } catch (err) {
        console.error("PUT /api/admin/brand failed:", err);
        res.status(500).json({
          error: "Não foi possível salvar as configurações no Neon.",
        });
      }
    }
  );

  // Admin: List incoming orders from Neon Postgres (newest first)
  router.get("/admin/orders", requireAdmin, async (req: Request, res: Response) => {
    if (!isDatabaseConfigured()) {
      res.status(503).json({ error: "Banco Neon não configurado neste ambiente." });
      return;
    }

    const rawStatus = typeof req.query.status === "string" ? req.query.status.trim() : "";
    const statusFilter =
      rawStatus && VALID_ORDER_STATUSES.has(rawStatus) ? rawStatus : null;

    try {
      await ensureSchema();
      const pool = getPool();
      const result = statusFilter
        ? await pool.query<OrderDbRow>(
            `
            SELECT code, customer_name, customer_email, customer_whatsapp,
                   customer_cep, customer_number, customer_address,
                   payment, subtotal, shipping, total, delivery_zone, delivery_method,
                   scheduled_date, scheduled_window,
                   payment_status, payment_url, order_status, cancel_reason,
                   status_updated_at, whatsapp_summary, items_json, created_at
            FROM orders
            WHERE order_status = $1
            ORDER BY created_at DESC
            LIMIT 100
            `,
            [statusFilter]
          )
        : await pool.query<OrderDbRow>(
            `
            SELECT code, customer_name, customer_email, customer_whatsapp,
                   customer_cep, customer_number, customer_address,
                   payment, subtotal, shipping, total, delivery_zone, delivery_method,
                   scheduled_date, scheduled_window,
                   payment_status, payment_url, order_status, cancel_reason,
                   status_updated_at, whatsapp_summary, items_json, created_at
            FROM orders
            ORDER BY created_at DESC
            LIMIT 100
            `
          );

      res.json({ orders: result.rows.map(mapOrderDbRow) });
    } catch (err) {
      console.error("GET /api/admin/orders failed:", err);
      res.status(500).json({ error: "Não foi possível carregar os pedidos do Neon." });
    }
  });

  // Admin: Update order status or cancel an order with optional reason
  router.patch(
    "/admin/orders/:code",
    requireAdmin,
    express.json({ limit: "8kb" }),
    async (req: Request, res: Response) => {
      if (!isDatabaseConfigured()) {
        res.status(503).json({ error: "Banco Neon não configurado neste ambiente." });
        return;
      }

      const code = cleanString(req.params.code, 40);
      if (!SAFE_ID_RE.test(code)) {
        res.status(400).json({ error: "Código do pedido inválido." });
        return;
      }

      const body = (req.body ?? {}) as Record<string, unknown>;
      const orderStatus = cleanString(body.orderStatus, 30);
      if (!VALID_ORDER_STATUSES.has(orderStatus)) {
        res.status(400).json({ error: "Status do pedido inválido." });
        return;
      }

      const cancelReason =
        orderStatus === "cancelado"
          ? cleanString(body.cancelReason, 300) || null
          : null;

      try {
        await ensureSchema();
        const pool = getPool();
        const result = await pool.query<OrderDbRow>(
          `
          UPDATE orders
          SET order_status = $1,
              cancel_reason = $2,
              status_updated_at = now()
          WHERE code = $3
          RETURNING code, customer_name, customer_email, customer_whatsapp,
                    customer_cep, customer_number, customer_address,
                    payment, subtotal, shipping, total, delivery_zone, delivery_method,
                    scheduled_date, scheduled_window,
                    payment_status, payment_url, order_status, cancel_reason,
                    status_updated_at, whatsapp_summary, items_json, created_at
          `,
          [orderStatus, cancelReason, code]
        );

        if (result.rows.length === 0) {
          res.status(404).json({ error: "Pedido não encontrado." });
          return;
        }

        res.json({ ok: true, order: mapOrderDbRow(result.rows[0]) });
      } catch (err) {
        console.error("PATCH /api/admin/orders/:code failed:", err);
        res.status(500).json({ error: "Não foi possível atualizar o pedido no Neon." });
      }
    }
  );

  // Authenticated Customer (Firebase Google Sign-In): Load saved profile from Neon
  router.get("/me/profile", async (req: Request, res: Response) => {
    const fbUser = await extractFirebaseUserFromRequest(req);
    if (!fbUser) {
      res.status(401).json({ error: "Faça login com o Google para acessar seu perfil." });
      return;
    }
    if (!isDatabaseConfigured()) {
      res.status(503).json({ error: "Banco Neon não configurado." });
      return;
    }

    try {
      await ensureSchema();
      const pool = getPool();
      const result = await pool.query<{
        name: string;
        email: string;
        whatsapp: string;
        cep: string;
        number: string;
        address: string;
      }>(
        `
        SELECT name, email, whatsapp, cep, number, address
        FROM customer_profiles
        WHERE firebase_uid = $1
        LIMIT 1
        `,
        [fbUser.uid]
      );
      const row = result.rows[0];
      res.json({
        profile: row
          ? {
              name: row.name,
              email: row.email || fbUser.email,
              whatsapp: row.whatsapp,
              cep: row.cep,
              number: row.number,
              address: row.address,
            }
          : null,
      });
    } catch (err) {
      console.error("GET /api/me/profile failed:", err);
      res.status(500).json({ error: "Não foi possível carregar seu perfil." });
    }
  });

  // Authenticated Customer (Firebase Google Sign-In): Save profile in Neon
  router.put(
    "/me/profile",
    express.json({ limit: "16kb" }),
    async (req: Request, res: Response) => {
      const fbUser = await extractFirebaseUserFromRequest(req);
      if (!fbUser) {
        res.status(401).json({ error: "Faça login com o Google para salvar seu perfil." });
        return;
      }
      if (!isDatabaseConfigured()) {
        res.status(503).json({ error: "Banco Neon não configurado." });
        return;
      }

      const body = (req.body ?? {}) as Record<string, unknown>;
      const profile = {
        name: cleanString(body.name, 120) || fbUser.displayName || "",
        email: cleanString(body.email, 160) || fbUser.email,
        whatsapp: cleanString(body.whatsapp, 40),
        cep: cleanString(body.cep, 20),
        number: cleanString(body.number, 20),
        address: cleanString(body.address, 300),
      };

      try {
        await ensureSchema();
        const pool = getPool();
        await pool.query(
          `
          INSERT INTO customer_profiles (
            firebase_uid, name, email, whatsapp, cep, number, address, updated_at
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7, now())
          ON CONFLICT (firebase_uid) DO UPDATE SET
            name = EXCLUDED.name,
            email = EXCLUDED.email,
            whatsapp = EXCLUDED.whatsapp,
            cep = EXCLUDED.cep,
            number = EXCLUDED.number,
            address = EXCLUDED.address,
            updated_at = now()
          `,
          [
            fbUser.uid,
            profile.name,
            profile.email,
            profile.whatsapp,
            profile.cep,
            profile.number,
            profile.address,
          ]
        );
        res.json({ ok: true, profile });
      } catch (err) {
        console.error("PUT /api/me/profile failed:", err);
        res.status(500).json({ error: "Não foi possível salvar seu perfil no Neon." });
      }
    }
  );

  // Authenticated Customer (Firebase Google Sign-In): Load customer's own orders from Neon
  router.get("/me/orders", async (req: Request, res: Response) => {
    const fbUser = await extractFirebaseUserFromRequest(req);
    if (!fbUser) {
      res.status(401).json({ error: "Faça login com o Google para ver seus pedidos." });
      return;
    }
    if (!isDatabaseConfigured()) {
      res.status(503).json({ error: "Banco Neon não configurado." });
      return;
    }

    try {
      await ensureSchema();
      const pool = getPool();
      const result = await pool.query<OrderDbRow>(
        `
        SELECT code, customer_name, customer_email, customer_whatsapp,
               customer_cep, customer_number, customer_address,
               payment, subtotal, shipping, total, delivery_zone, delivery_method,
               scheduled_date, scheduled_window,
               payment_status, payment_url, order_status, cancel_reason,
               status_updated_at, whatsapp_summary, items_json, created_at
        FROM orders
        WHERE firebase_uid = $1
        ORDER BY created_at DESC
        LIMIT 25
        `,
        [fbUser.uid]
      );

      res.json({ orders: result.rows.map(mapOrderDbRow) });
    } catch (err) {
      console.error("GET /api/me/orders failed:", err);
      res.status(500).json({ error: "Não foi possível carregar seus pedidos." });
    }
  });

  // Public (optionally Firebase-authenticated): Save order record to Neon Postgres
  router.post("/orders", express.json({ limit: "64kb" }), async (req: Request, res: Response) => {
    if (!isDatabaseConfigured()) {
      res.status(503).json({ ok: false, configured: false });
      return;
    }

    const fbUser = await extractFirebaseUserFromRequest(req);
    const body = (req.body ?? {}) as Record<string, unknown>;
    const code = cleanString(body.code, 32);
    const customer = (body.customer ?? {}) as Record<string, unknown>;
    const customerName = cleanString(customer.name, 120);
    const payment = cleanString(body.payment, 60);
    const subtotal = Number(body.subtotal);
    const shipping = Number(body.shipping);
    const total = Number(body.total);
    const deliveryZone = cleanString(body.deliveryZone, 32) || null;
    const deliveryMethod = cleanString(body.deliveryMethod, 120) || null;
    const rawScheduledDate = cleanString(body.scheduledDate, 20);
    const scheduledDate = /^\d{4}-\d{2}-\d{2}$/.test(rawScheduledDate) ? rawScheduledDate : null;
    const scheduledWindow = cleanString(body.scheduledWindow, 80) || null;
    const items = Array.isArray(body.items) ? body.items.slice(0, 60) : [];

    if (!code || !customerName || !payment || !Number.isFinite(total) || total < 0) {
      res.status(400).json({ error: "Dados do pedido incompletos." });
      return;
    }

    const todaySaoPaulo = new Date().toLocaleDateString("en-CA", {
      timeZone: "America/Sao_Paulo",
    });
    const initialOrderStatus =
      body.orderStatus === "agendado" ||
      (scheduledDate && scheduledDate > todaySaoPaulo)
        ? "agendado"
        : "novo";

    try {
      await ensureSchema();
      const pool = getPool();
      await pool.query(
        `
        INSERT INTO orders (
          code, firebase_uid, customer_name, customer_email, customer_whatsapp,
          customer_cep, customer_number, customer_address,
          payment, subtotal, shipping, total, delivery_zone, delivery_method,
          scheduled_date, scheduled_window, order_status,
          whatsapp_summary, items_json
        )
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
        ON CONFLICT (code) DO NOTHING
        `,
        [
          code,
          fbUser?.uid ?? null,
          customerName,
          cleanString(customer.email, 160),
          cleanString(customer.whatsapp, 40),
          cleanString(customer.cep, 20),
          cleanString(customer.number, 20),
          cleanString(customer.address, 300),
          payment,
          Number.isFinite(subtotal) ? subtotal : 0,
          Number.isFinite(shipping) ? shipping : 0,
          total,
          deliveryZone,
          deliveryMethod,
          scheduledDate,
          scheduledWindow,
          initialOrderStatus,
          cleanString(body.whatsappSummary, 4000),
          JSON.stringify(items),
        ]
      );

      res.status(201).json({ ok: true, code, orderStatus: initialOrderStatus });
    } catch (err) {
      console.error("POST /api/orders failed:", err);
      res.status(500).json({ error: "Falha ao registrar pedido." });
    }
  });

  // Public safe order status tracking by order code (no PII exposed)
  router.get("/orders/:code/track", async (req: Request, res: Response) => {
    if (!isDatabaseConfigured()) {
      res.status(503).json({ ok: false, configured: false });
      return;
    }

    const code = cleanString(req.params.code, 32).toUpperCase();
    if (!SAFE_ID_RE.test(code)) {
      res.status(400).json({ ok: false, error: "Código do pedido inválido." });
      return;
    }

    try {
      await ensureSchema();
      const pool = getPool();
      const result = await pool.query<OrderDbRow>(
        `
        SELECT code, customer_name, total, delivery_method,
               scheduled_date, scheduled_window, order_status,
               cancel_reason, status_updated_at, items_json, created_at
        FROM orders
        WHERE UPPER(code) = $1
        LIMIT 1
        `,
        [code]
      );

      const row = result.rows[0];
      if (!row) {
        res.status(404).json({
          ok: false,
          error: "Pedido não encontrado. Confira o código (ex.: NB12345).",
        });
        return;
      }

      const rawStatus = String(row.order_status || "novo");
      const orderStatus = VALID_ORDER_STATUSES.has(rawStatus)
        ? rawStatus
        : "novo";
      const firstName =
        String(row.customer_name || "").trim().split(/\s+/)[0] || "Cliente";
      const itemsList = Array.isArray(row.items_json) ? row.items_json : [];

      res.json({
        ok: true,
        tracking: {
          code: row.code,
          customerFirstName: firstName,
          orderStatus,
          cancelReason: row.cancel_reason || undefined,
          scheduledDate: row.scheduled_date || undefined,
          scheduledWindow: row.scheduled_window || undefined,
          deliveryMethod: row.delivery_method || undefined,
          total: Number(row.total),
          itemsCount: itemsList.length,
          createdAt:
            row.created_at instanceof Date
              ? row.created_at.toISOString()
              : String(row.created_at),
          statusUpdatedAt:
            row.status_updated_at instanceof Date
              ? row.status_updated_at.toISOString()
              : row.status_updated_at
                ? String(row.status_updated_at)
                : undefined,
        },
      });
    } catch (err) {
      console.error("GET /api/orders/:code/track failed:", err);
      res.status(500).json({
        ok: false,
        error: "Não foi possível consultar o rastreio agora.",
      });
    }
  });

  // Public: Generate real InfinitePay Checkout Link (Checkout Integrado)
  router.post(
    "/payments/infinitepay",
    express.json({ limit: "32kb" }),
    async (req: Request, res: Response) => {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const orderCode = cleanString(body.orderCode, 40);
      if (!SAFE_ID_RE.test(orderCode)) {
        res.status(400).json({ ok: false, error: "Código do pedido inválido." });
        return;
      }

      const rawItems = Array.isArray(body.items) ? body.items.slice(0, 50) : [];
      const shipping = Number(body.shipping ?? 0);

      const lineItems: { quantity: number; price: number; description: string }[] = [];
      for (const entry of rawItems) {
        if (!entry || typeof entry !== "object") continue;
        const obj = entry as Record<string, unknown>;
        const description = cleanString(obj.description, 120);
        const quantity = Math.floor(Number(obj.quantity));
        const unitPrice = Number(obj.unitPrice);
        if (
          !description ||
          !Number.isFinite(quantity) ||
          quantity < 1 ||
          quantity > 99 ||
          !Number.isFinite(unitPrice) ||
          unitPrice <= 0
        ) {
          continue;
        }
        lineItems.push({
          quantity,
          price: Math.round(unitPrice * 100),
          description,
        });
      }

      if (lineItems.length === 0) {
        res.status(400).json({ ok: false, error: "Nenhum item válido para cobrança." });
        return;
      }

      if (Number.isFinite(shipping) && shipping > 0 && shipping <= 500) {
        lineItems.push({
          quantity: 1,
          price: Math.round(shipping * 100),
          description: cleanString(body.shippingLabel, 80) || "Frete de entrega",
        });
      }

      const handle =
        (await resolveActiveInfinitePayHandle()) ||
        sanitizeInfinitePayHandle(body.fallbackHandle);

      if (!handle) {
        res.status(200).json({
          ok: false,
          configured: false,
          error:
            "A InfiniteTag da loja ainda não foi cadastrada. Cadastre em Painel Admin → Logo & Pagamento.",
        });
        return;
      }

      const origin = resolvePublicOrigin(req);
      const redirectUrl = `${origin}/?pagamento=infinitepay&order_nsu=${encodeURIComponent(orderCode)}`;
      const webhookUrl = origin.startsWith("https://")
        ? `${origin}/api/webhooks/infinitepay`
        : undefined;

      const customerInput = (body.customer ?? {}) as Record<string, unknown>;
      const customerPayload: Record<string, string> = {};
      const cName = cleanString(customerInput.name, 100);
      const cEmail = cleanString(customerInput.email, 140);
      const cPhoneDigits = cleanString(customerInput.phone, 24).replace(/\D/g, "");
      if (cName) customerPayload.name = cName;
      if (cEmail && cEmail.includes("@")) customerPayload.email = cEmail;
      if (cPhoneDigits.length >= 10) {
        customerPayload.phone_number = cPhoneDigits.startsWith("55")
          ? `+${cPhoneDigits}`
          : `+55${cPhoneDigits}`;
      }

      const payload: Record<string, unknown> = {
        handle,
        order_nsu: orderCode,
        redirect_url: redirectUrl,
        items: lineItems,
      };
      if (webhookUrl) {
        payload.webhook_url = webhookUrl;
      }
      if (Object.keys(customerPayload).length > 0) {
        payload.customer = customerPayload;
      }

      const endpoints = [
        "https://api.infinitepay.io/invoices/public/checkout/links",
        "https://api.checkout.infinitepay.io/links",
      ];

      let checkoutUrl: string | null = null;
      let lastStatus = 502;

      for (const endpoint of endpoints) {
        try {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 10_000);
          const apiRes = await fetch(endpoint, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Accept: "application/json",
            },
            body: JSON.stringify(payload),
            signal: controller.signal,
          });
          clearTimeout(timer);
          lastStatus = apiRes.status;

          if (!apiRes.ok) {
            continue;
          }

          const data = (await apiRes.json().catch(() => ({}))) as {
            url?: string;
            checkout_url?: string;
            link?: string;
          };
          const candidate = data.url || data.checkout_url || data.link;
          if (typeof candidate === "string" && candidate.startsWith("https://")) {
            checkoutUrl = candidate;
            break;
          }
        } catch {
          // Try next endpoint
        }
      }

      if (!checkoutUrl) {
        res.status(lastStatus >= 400 && lastStatus < 500 ? 400 : 502).json({
          ok: false,
          configured: true,
          error:
            "Não foi possível gerar o link na InfinitePay agora. Confira se sua InfiniteTag está correta ou finalize pelo WhatsApp.",
        });
        return;
      }

      if (isDatabaseConfigured()) {
        try {
          await ensureSchema();
          const pool = getPool();
          await pool.query(
            `UPDATE orders SET payment_url = $1, payment_status = 'awaiting_payment' WHERE code = $2`,
            [checkoutUrl, orderCode]
          );
        } catch (err) {
          console.error("Failed to store InfinitePay payment URL on order:", err);
        }
      }

      res.status(200).json({ ok: true, configured: true, url: checkoutUrl });
    }
  );

  // Public: InfinitePay Webhook receiver (marks order as paid in Neon Postgres)
  router.post(
    "/webhooks/infinitepay",
    express.json({ limit: "32kb" }),
    async (req: Request, res: Response) => {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const orderNsu = cleanString(body.order_nsu, 40);
      if (!SAFE_ID_RE.test(orderNsu)) {
        res.status(400).json({ ok: false, error: "order_nsu inválido." });
        return;
      }

      if (!isDatabaseConfigured()) {
        res.status(200).json({ ok: true });
        return;
      }

      try {
        await ensureSchema();
        const pool = getPool();
        await pool.query(
          `UPDATE orders SET payment_status = 'paid' WHERE code = $1`,
          [orderNsu]
        );
        res.status(200).json({ ok: true, order_nsu: orderNsu });
      } catch (err) {
        console.error("POST /api/webhooks/infinitepay failed:", err);
        res.status(500).json({ ok: false });
      }
    }
  );

  // Public: Save contact message
  router.post("/messages", express.json({ limit: "32kb" }), async (req: Request, res: Response) => {
    if (!isDatabaseConfigured()) {
      res.status(503).json({ ok: false, configured: false });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const name = cleanString(body.name, 120);
    const contact = cleanString(body.contact, 120);
    const subject = cleanString(body.subject, 120);
    const message = cleanString(body.message, 2000);

    if (!name || !contact || !message) {
      res.status(400).json({ error: "Preencha nome, contato e mensagem." });
      return;
    }

    try {
      await ensureSchema();
      const pool = getPool();
      await pool.query(
        `INSERT INTO contact_messages (name, contact, subject, message) VALUES ($1,$2,$3,$4)`,
        [name, contact, subject || "Contato", message]
      );
      res.status(201).json({ ok: true });
    } catch (err) {
      console.error("POST /api/messages failed:", err);
      res.status(500).json({ error: "Falha ao salvar mensagem." });
    }
  });

  // Public: Save newsletter email
  router.post(
    "/newsletter",
    express.json({ limit: "8kb" }),
    async (req: Request, res: Response) => {
      if (!isDatabaseConfigured()) {
        res.status(503).json({ ok: false, configured: false });
        return;
      }

      const email = cleanString((req.body as Record<string, unknown>)?.email, 180).toLowerCase();
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        res.status(400).json({ error: "E-mail inválido." });
        return;
      }

      try {
        await ensureSchema();
        const pool = getPool();
        await pool.query(
          `INSERT INTO newsletter_subscribers (email) VALUES ($1) ON CONFLICT (email) DO NOTHING`,
          [email]
        );
        res.status(201).json({ ok: true });
      } catch (err) {
        console.error("POST /api/newsletter failed:", err);
        res.status(500).json({ error: "Falha ao cadastrar e-mail." });
      }
    }
  );

  return router;
}

export function createApiApp(): Express {
  const app = express();
  app.disable("x-powered-by");
  const router = createApiRouter();
  app.use("/api", router);
  app.use("/", router);
  return app;
}
