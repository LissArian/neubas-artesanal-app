import { readFile } from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import express, { type Express, type NextFunction, type Request, type Response, Router } from "express";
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
  classifyNeonError,
  ensureSchema,
  getDatabaseUrlDiagnostics,
  getPool,
  isDatabaseConfigured,
  mapBrandRow,
  mapProductRow,
  type ProductRow,
  resetPool,
  withNeonPoolRetry,
} from "./db.ts";
import {
  ALLOWED_MEDIA_MIMES,
  completeChunkedMediaUpload,
  INITIAL_STREAM_WINDOW_BYTES,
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
import {
  BASKET_TIERS,
  CLUB_PLANS,
  DEFAULT_PACKAGING_OPTIONS,
  DEFAULT_SHIPPING_CONFIG,
} from "../../src/data/storeDefaults.ts";
import type {
  BasketTier,
  ClubPlan,
  PackagingOption,
  ShippingConfig,
} from "../../src/types/neubas.ts";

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
const ALLOWED_ICON_PROXY_HOSTS = new Set([
  "lh3.googleusercontent.com",
  "res.cloudinary.com",
]);

const VALID_PAYMENT_METHODS = new Set([
  "InfinitePay (Pix ou Cartão online)",
  "InfinitePay (Link PDV)",
  "Pix",
  "Pix presencial (PDV)",
  "Cartão de crédito",
  "Cartão na maquininha (PDV)",
  "Dinheiro na entrega",
  "Dinheiro (PDV)",
]);

// Hosts allowed to build public redirect/webhook URLs when APP_URL is unset.
// Everything else (including forged x-forwarded-host headers) falls back to
// the canonical storefront domain.
const ALLOWED_PUBLIC_HOSTNAMES = new Set([
  "neubas.com.br",
  "www.neubas.com.br",
]);
const FALLBACK_PUBLIC_ORIGIN = "https://www.neubas.com.br";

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
  video_url?: string | null;
  external_payment_json?: unknown;
  order_status: string | null;
  cancel_reason: string | null;
  status_updated_at: Date | string | null;
  whatsapp_summary: string;
  items_json: unknown;
  created_at: Date | string;
}

function sanitizeOrderVideoUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim().slice(0, 1000);
  if (!trimmed) return null;
  if (trimmed.startsWith("/api/media/")) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
  } catch {
    // invalid URL
  }
  return null;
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
    videoUrl: r.video_url || undefined,
    externalPayment:
      r.external_payment_json && typeof r.external_payment_json === "object"
        ? r.external_payment_json
        : undefined,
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

  if (
    body.seasonalDecor === "ano_novo" ||
    body.seasonalDecor === "natal" ||
    body.seasonalDecor === "nenhum"
  ) {
    out.seasonalDecor = body.seasonalDecor;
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

  if (body.themePalette && typeof body.themePalette === "object") {
    const tp = body.themePalette as Record<string, unknown>;
    const pickHex = (v: unknown, fallback: string) => {
      const s = cleanString(v, 16).toUpperCase();
      return HEX_COLOR_RE.test(s) ? s : fallback;
    };
    const rawPreset = cleanString(tp.preset, 24);
    const preset =
      rawPreset === "ano_novo" ||
      rawPreset === "natal" ||
      rawPreset === "oficial" ||
      rawPreset === "pascoa" ||
      rawPreset === "personalizada"
        ? rawPreset
        : "ano_novo";
    out.themePalette = {
      preset,
      primary: pickHex(tp.primary, "#8F6514"),
      secondary: pickHex(tp.secondary, "#1B2A4A"),
      accent: pickHex(tp.accent, "#D4AF37"),
      ink: pickHex(tp.ink, "#2B2118"),
      surface: pickHex(tp.surface, "#FFFFFF"),
      softSurface: pickHex(tp.softSurface, "#FAF8F3"),
    };
  }

  if (body.analytics && typeof body.analytics === "object") {
    const an = body.analytics as Record<string, unknown>;
    const rawGa4 = cleanString(an.ga4MeasurementId, 32).toUpperCase();
    out.analytics = {
      ga4MeasurementId: /^G-[A-Z0-9]{6,20}$/.test(rawGa4) ? rawGa4 : "",
    };
  }

  if (body.cloudinary && typeof body.cloudinary === "object") {
    const cl = body.cloudinary as Record<string, unknown>;
    const rawCloudName = cleanString(cl.cloudName, 64).toLowerCase();
    const rawPreset = cleanString(cl.uploadPreset, 64);
    out.cloudinary = {
      cloudName: /^[a-z0-9_-]{2,64}$/.test(rawCloudName) ? rawCloudName : "",
      uploadPreset: /^[a-zA-Z0-9_-]{2,64}$/.test(rawPreset) ? rawPreset : "",
    };
  }

  if (body.pixConfig && typeof body.pixConfig === "object") {
    const px = body.pixConfig as Record<string, unknown>;
    const pixKey = cleanString(px.pixKey, 120);
    const merchantName = cleanString(px.merchantName, 40) || "Neubas Confeitaria";
    const merchantCity = cleanString(px.merchantCity, 30) || "Pinheiros";
    out.pixConfig = {
      pixKey,
      merchantName,
      merchantCity,
    };
  }

  if (typeof body.googleReviewUrl === "string") {
    const rawReviewUrl = cleanString(body.googleReviewUrl, 500);
    if (!rawReviewUrl) {
      out.googleReviewUrl = "";
    } else {
      try {
        const parsed = new URL(
          /^https?:\/\//i.test(rawReviewUrl)
            ? rawReviewUrl
            : `https://${rawReviewUrl}`
        );
        if (parsed.protocol === "https:" || parsed.protocol === "http:") {
          out.googleReviewUrl = parsed.toString();
        }
      } catch {
        // ignore invalid URL
      }
    }
  }

  return out;
}

const SAFE_NTFY_TOPIC_RE = /^[a-zA-Z0-9_-]{3,64}$/;

function isSafePublicHttpsWebhookUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    if (
      !host ||
      host === "localhost" ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      host === "::1" ||
      host.startsWith("127.") ||
      host.startsWith("10.") ||
      host.startsWith("169.254.") ||
      host.startsWith("192.168.") ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      host.startsWith("fc") ||
      host.startsWith("fd")
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

interface StoredOwnerAlerts {
  enabled: boolean;
  ownerWhatsapp: string;
  ownerInstagram: string;
  callMeBotApiKey: string;
  ntfyTopic: string;
  customWebhookUrl: string;
  notifyOnNewOrder: boolean;
  notifyOnCheckoutLead: boolean;
}

async function loadOwnerAlerts(pool: ReturnType<typeof getPool>): Promise<StoredOwnerAlerts> {
  const defaults: StoredOwnerAlerts = {
    enabled: false,
    ownerWhatsapp: "5527996405338",
    ownerInstagram: "",
    callMeBotApiKey: "",
    ntfyTopic: "",
    customWebhookUrl: "",
    notifyOnNewOrder: true,
    notifyOnCheckoutLead: true,
  };
  try {
    const res = await pool.query<{ payload_json: Partial<StoredOwnerAlerts> | null }>(
      `SELECT payload_json FROM neubas_admin_state WHERE key = 'alerts' LIMIT 1`
    );
    const saved = res.rows[0]?.payload_json;
    if (!saved || typeof saved !== "object") return defaults;
    return {
      ...defaults,
      enabled: Boolean(saved.enabled),
      ownerWhatsapp: cleanString(saved.ownerWhatsapp, 24) || defaults.ownerWhatsapp,
      ownerInstagram: cleanString(saved.ownerInstagram, 64),
      callMeBotApiKey: cleanString(saved.callMeBotApiKey, 120),
      ntfyTopic: cleanString(saved.ntfyTopic, 64),
      customWebhookUrl: cleanString(saved.customWebhookUrl, 300),
      notifyOnNewOrder: saved.notifyOnNewOrder !== false,
      notifyOnCheckoutLead: saved.notifyOnCheckoutLead !== false,
    };
  } catch {
    return defaults;
  }
}

async function dispatchOwnerAlert(
  pool: ReturnType<typeof getPool>,
  eventKind: "new_order" | "checkout_lead" | "test",
  title: string,
  message: string,
  meta: Record<string, unknown>
): Promise<{ sentChannels: string[]; errors: string[] }> {
  const cfg = await loadOwnerAlerts(pool);
  const sentChannels: string[] = [];
  const errors: string[] = [];

  if (eventKind !== "test") {
    if (!cfg.enabled) return { sentChannels, errors };
    if (eventKind === "new_order" && !cfg.notifyOnNewOrder) {
      return { sentChannels, errors };
    }
    if (eventKind === "checkout_lead" && !cfg.notifyOnCheckoutLead) {
      return { sentChannels, errors };
    }
  }

  const tasks: Promise<void>[] = [];

  // 1. CallMeBot WhatsApp Free API
  const digitsPhone = cfg.ownerWhatsapp.replace(/\D/g, "");
  if (digitsPhone.length >= 10 && cfg.callMeBotApiKey) {
    tasks.push(
      (async () => {
        try {
          const controller = new AbortController();
          const t = setTimeout(() => controller.abort(), 7000);
          const url = `https://api.callmebot.com/whatsapp.php?phone=${encodeURIComponent(
            digitsPhone
          )}&text=${encodeURIComponent(`${title}\n${message}`)}&apikey=${encodeURIComponent(
            cfg.callMeBotApiKey
          )}`;
          const r = await fetch(url, { signal: controller.signal });
          clearTimeout(t);
          if (r.ok) sentChannels.push("WhatsApp (CallMeBot)");
          else errors.push(`CallMeBot retornou HTTP ${r.status}`);
        } catch {
          errors.push("Falha ao contatar CallMeBot WhatsApp");
        }
      })()
    );
  }

  // 2. ntfy.sh instant phone push
  if (cfg.ntfyTopic && SAFE_NTFY_TOPIC_RE.test(cfg.ntfyTopic)) {
    tasks.push(
      (async () => {
        try {
          const controller = new AbortController();
          const t = setTimeout(() => controller.abort(), 7000);
          const r = await fetch(`https://ntfy.sh/${encodeURIComponent(cfg.ntfyTopic)}`, {
            method: "POST",
            headers: {
              Title: title,
              Priority: eventKind === "new_order" ? "high" : "default",
            },
            body: message,
            signal: controller.signal,
          });
          clearTimeout(t);
          if (r.ok) sentChannels.push("Push no celular (ntfy)");
          else errors.push(`ntfy retornou HTTP ${r.status}`);
        } catch {
          errors.push("Falha ao enviar push ntfy");
        }
      })()
    );
  }

  // 3. Custom HTTPS Webhook (Make / Zapier / n8n / Evolution API -> WhatsApp or Instagram)
  if (cfg.customWebhookUrl && isSafePublicHttpsWebhookUrl(cfg.customWebhookUrl)) {
    tasks.push(
      (async () => {
        try {
          const controller = new AbortController();
          const t = setTimeout(() => controller.abort(), 7000);
          const r = await fetch(cfg.customWebhookUrl, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              source: "neubas-store",
              event: eventKind,
              title,
              message,
              ownerWhatsapp: digitsPhone,
              ownerInstagram: cfg.ownerInstagram,
              timestamp: new Date().toISOString(),
              ...meta,
            }),
            signal: controller.signal,
          });
          clearTimeout(t);
          if (r.ok) sentChannels.push("Webhook (WhatsApp/Instagram)");
          else errors.push(`Webhook retornou HTTP ${r.status}`);
        } catch {
          errors.push("Falha ao enviar para o Webhook configurado");
        }
      })()
    );
  }

  await Promise.all(tasks);
  return { sentChannels, errors };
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

  if (
    (trimmed.startsWith("/src/assets/") || trimmed.startsWith("/assets/")) &&
    !trimmed.includes("..")
  ) {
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
  // Behind Vercel/NGINX the edge proxy APPENDS the real client IP as the LAST
  // x-forwarded-for entry; earlier entries are client-spoofable and must not
  // be used as rate-limit keys.
  const fwd = req.headers["x-forwarded-for"];
  if (typeof fwd === "string" && fwd.length > 0) {
    const parts = fwd
      .split(",")
      .map((p) => p.trim())
      .filter(Boolean);
    const last = parts[parts.length - 1];
    if (last) return last;
  }
  return req.socket.remoteAddress || "unknown";
}

// ---------------------------------------------------------------------------
// Lightweight fixed-window rate limiting for public write endpoints.
// In-memory (per instance) — best effort, no external dependency.
// ---------------------------------------------------------------------------
interface PublicRateBucket {
  count: number;
  resetAt: number;
}
const publicRateBuckets = new Map<string, PublicRateBucket>();
const PUBLIC_RATE_MAP_HARD_CAP = 20_000;
let lastPublicRateSweep = 0;

function hitPublicRateLimit(
  key: string,
  limit: number,
  windowMs: number
): { allowed: boolean; retryAfterSeconds: number } {
  const now = Date.now();
  if (now - lastPublicRateSweep > 60_000) {
    lastPublicRateSweep = now;
    for (const [bucketKey, bucket] of publicRateBuckets) {
      if (bucket.resetAt <= now) publicRateBuckets.delete(bucketKey);
    }
    if (publicRateBuckets.size > PUBLIC_RATE_MAP_HARD_CAP) {
      publicRateBuckets.clear();
    }
  }

  const bucket = publicRateBuckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    publicRateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSeconds: 0 };
  }

  bucket.count += 1;
  if (bucket.count > limit) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
    };
  }
  return { allowed: true, retryAfterSeconds: 0 };
}

function publicRateLimit(scope: string, limit: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const decision = hitPublicRateLimit(
      `${scope}:${getClientIp(req)}`,
      limit,
      windowMs
    );
    if (!decision.allowed) {
      res.setHeader("Retry-After", String(decision.retryAfterSeconds));
      res.status(429).json({
        ok: false,
        error: `Muitas requisições. Aguarde ${decision.retryAfterSeconds}s e tente novamente.`,
      });
      return;
    }
    next();
  };
}

function getInfinitePayWebhookSecret(): string | null {
  const secret = process.env.INFINITEPAY_WEBHOOK_SECRET?.trim();
  return secret && secret.length >= 16 ? secret : null;
}

function buildInfinitePayHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json",
  };
  const apiKey = process.env.INFINITEPAY_API_KEY?.trim();
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }
  return headers;
}

function timingSafeTextEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function isAllowedPublicHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (ALLOWED_PUBLIC_HOSTNAMES.has(lower)) return true;
  // Vercel preview/production deployments of this project
  if (lower.endsWith(".vercel.app")) return true;
  // Local development
  if (lower === "localhost" || lower === "127.0.0.1" || lower === "::1") {
    return true;
  }
  return false;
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
  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "")
    .split(",")[0]
    .trim();
  const hostname = host.split(":")[0];
  if (!host || !/^[a-zA-Z0-9.:-]+$/.test(host) || !isAllowedPublicHostname(hostname)) {
    return FALLBACK_PUBLIC_ORIGIN;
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

// ---------------------------------------------------------------------------
// Server-side order total recomputation — client-sent prices, discounts and
// packaging fees are NEVER trusted. Every item, basket tier discount,
// packaging fee and club plan is resolved strictly from live catalog/settings.
// ---------------------------------------------------------------------------
const MAX_ITEM_QTY = 99;
const MAX_BASKET_DISCOUNT_PERCENT = 50;
const MAX_BASKET_PACKAGING_FEE = 200;

function clampMoney(val: number, min: number, max: number): number | null {
  if (!Number.isFinite(val) || val < min || val > max) return null;
  return Math.round(val * 100) / 100;
}

interface NormalizedBasketLine {
  productId: string;
  name: string;
  qty: number;
  unitPrice: number;
}

interface NormalizedOrderItem {
  id: string;
  type: string;
  title: string;
  subtitle: string;
  unitPrice: number;
  quantity: number;
  basketDetails?: {
    tierName: string;
    discountPercent: number;
    subtotalBeforeDiscount: number;
    discountAmount: number;
    packagingLabel: string;
    packagingFee: number;
    cardMessage: string;
    lines: NormalizedBasketLine[];
  };
}

export async function recomputeOrderItems(
  pool: Pick<ReturnType<typeof getPool>, "query">,
  rawItems: unknown[],
  clubPlans: ClubPlan[],
  basketTiers: BasketTier[] = BASKET_TIERS,
  packagingOptions: PackagingOption[] = DEFAULT_PACKAGING_OPTIONS
): Promise<{ items?: NormalizedOrderItem[]; subtotal?: number; error?: string }> {
  // Gather candidate catalog product ids (single items + basket lines)
  const productIds = new Set<string>();
  for (const raw of rawItems) {
    if (!raw || typeof raw !== "object") continue;
    const item = raw as Record<string, unknown>;
    if (item.type === "single" && typeof item.id === "string") {
      productIds.add(item.id);
    }
    const bd = item.basketDetails as Record<string, unknown> | undefined;
    const lines = bd && Array.isArray(bd.lines) ? bd.lines : [];
    for (const line of lines) {
      if (line && typeof line === "object") {
        const pid = (line as Record<string, unknown>).productId;
        if (typeof pid === "string") productIds.add(pid);
      }
    }
  }

  const priceById = new Map<string, number>();
  const ids = [...productIds].filter((id) => SAFE_ID_RE.test(id)).slice(0, 200);
  if (ids.length > 0) {
    const res = await pool.query<{ id: string; price: number | string }>(
      `SELECT id, price FROM products WHERE id = ANY($1::text[])`,
      [ids]
    );
    for (const row of res.rows) priceById.set(row.id, Number(row.price));
  }

  const effectiveClubPlans = clubPlans.length > 0 ? clubPlans : CLUB_PLANS;
  const clubPriceById = new Map<string, number>();
  for (const plan of effectiveClubPlans) {
    if (
      plan &&
      typeof plan.id === "string" &&
      typeof plan.price === "number" &&
      Number.isFinite(plan.price) &&
      plan.price > 0
    ) {
      clubPriceById.set(plan.id, Math.round(plan.price * 100) / 100);
    }
  }

  const effectiveBasketTiers = basketTiers.length > 0 ? basketTiers : BASKET_TIERS;
  const effectivePackagingOptions =
    packagingOptions.length > 0 ? packagingOptions : DEFAULT_PACKAGING_OPTIONS;

  const items: NormalizedOrderItem[] = [];
  let subtotal = 0;

  for (const raw of rawItems) {
    if (!raw || typeof raw !== "object") continue;
    const item = raw as Record<string, unknown>;
    const type =
      item.type === "basket" || item.type === "club" ? item.type : "single";
    const title = cleanString(item.title, 140);
    const quantity = Math.floor(Number(item.quantity));
    if (!title || !Number.isInteger(quantity) || quantity < 1 || quantity > MAX_ITEM_QTY) {
      return { error: "Itens do pedido inválidos." };
    }

    let unitPrice: number | null = null;
    let basketDetails: NormalizedOrderItem["basketDetails"];

    if (type === "basket") {
      const bd = (item.basketDetails ?? {}) as Record<string, unknown>;
      const rawLines = Array.isArray(bd.lines) ? bd.lines.slice(0, 60) : [];
      if (rawLines.length === 0) {
        return { error: "Cesta sem itens." };
      }
      const lines: NormalizedBasketLine[] = [];
      let linesTotal = 0;
      for (const rawLine of rawLines) {
        if (!rawLine || typeof rawLine !== "object") continue;
        const line = rawLine as Record<string, unknown>;
        const productId = cleanString(line.productId, 80);
        const qty = Math.floor(Number(line.qty));
        const price = productId ? priceById.get(productId) : undefined;
        if (
          !productId ||
          !Number.isInteger(qty) ||
          qty < 1 ||
          qty > MAX_ITEM_QTY ||
          price === undefined
        ) {
          return {
            error:
              "Item da cesta fora do cardápio atual. Atualize a página e monte a cesta novamente.",
          };
        }
        linesTotal += price * qty;
        lines.push({
          productId,
          name: cleanString(line.name, 140) || "Item",
          qty,
          unitPrice: price,
        });
      }
      if (lines.length === 0) {
        return { error: "Cesta sem itens válidos." };
      }

      // Resolve tier discount strictly from store basket tiers (never trust client discountPercent)
      const tierName = cleanString(bd.tierName, 60);
      const tierKey = tierName.toLowerCase();
      const matchedTier = effectiveBasketTiers.find(
        (t) =>
          t.name.toLowerCase() === tierKey || t.id.toLowerCase() === tierKey
      );
      const discountPercent =
        clampMoney(
          matchedTier?.discountPercent ?? 0,
          0,
          MAX_BASKET_DISCOUNT_PERCENT
        ) ?? 0;

      // Resolve packaging fee strictly from store packaging options
      const packagingLabel = cleanString(bd.packagingLabel, 80);
      const packagingKey = packagingLabel.toLowerCase();
      const matchedPackaging = effectivePackagingOptions.find(
        (p) =>
          p.name.toLowerCase() === packagingKey ||
          p.id.toLowerCase() === packagingKey
      );
      const packagingFee =
        clampMoney(
          matchedPackaging?.fee ?? 0,
          0,
          MAX_BASKET_PACKAGING_FEE
        ) ?? 0;

      const linesTotalRounded = Math.round(linesTotal * 100) / 100;
      unitPrice =
        Math.round(
          (linesTotalRounded * (1 - discountPercent / 100) + packagingFee) * 100
        ) / 100;
      basketDetails = {
        tierName: matchedTier?.name || tierName,
        discountPercent,
        subtotalBeforeDiscount: linesTotalRounded,
        discountAmount:
          Math.round(linesTotalRounded * (discountPercent / 100) * 100) / 100,
        packagingLabel: matchedPackaging?.name || packagingLabel,
        packagingFee,
        cardMessage: cleanString(bd.cardMessage, 200),
        lines,
      };
    } else if (type === "club") {
      const id = typeof item.id === "string" ? item.id : "";
      const planPrice = clubPriceById.get(id);
      if (planPrice === undefined) {
        return {
          error:
            "Plano do Club fora do catálogo atual. Atualize a página e tente novamente.",
        };
      }
      unitPrice = planPrice;
    } else {
      const id = typeof item.id === "string" ? item.id : "";
      const catalogPrice = priceById.get(id);
      if (catalogPrice === undefined) {
        return {
          error:
            "Produto fora do cardápio atual. Atualize a página e tente novamente.",
        };
      }
      unitPrice = catalogPrice;
    }

    if (unitPrice === null || !Number.isFinite(unitPrice) || unitPrice <= 0) {
      return {
        error: "Preço de item inválido. Atualize a página e tente novamente.",
      };
    }

    subtotal += unitPrice * quantity;
    items.push({
      id: cleanString(item.id, 80),
      type,
      title,
      subtitle: cleanString(item.subtitle, 160),
      unitPrice,
      quantity,
      ...(basketDetails ? { basketDetails } : {}),
    });
  }

  if (items.length === 0) {
    return { error: "Pedido sem itens válidos." };
  }

  return { items, subtotal: Math.round(subtotal * 100) / 100 };
}

interface ServerShippingConfig {
  pinheirosFee: number;
  esFee: number;
  esSedexFee: number;
  vitoriaSedex12Fee: number;
  brasilFee: number;
  brasilSedexFee: number;
  correiosEnabled: boolean;
}

function resolveServerShippingConfig(
  override?: ShippingConfig
): ServerShippingConfig {
  const pick = (val: number | undefined, fallback: number) =>
    typeof val === "number" && Number.isFinite(val) && val >= 0
      ? Math.round(val * 100) / 100
      : fallback;
  const cfg: Partial<ShippingConfig> = override ?? {};
  return {
    pinheirosFee: pick(cfg.pinheirosFee, DEFAULT_SHIPPING_CONFIG.pinheirosFee),
    esFee: pick(cfg.esFee, DEFAULT_SHIPPING_CONFIG.esFee),
    esSedexFee: pick(cfg.esSedexFee, DEFAULT_SHIPPING_CONFIG.esSedexFee ?? 34),
    vitoriaSedex12Fee: pick(
      cfg.vitoriaSedex12Fee,
      DEFAULT_SHIPPING_CONFIG.vitoriaSedex12Fee ?? 48.1
    ),
    brasilFee: pick(cfg.brasilFee, DEFAULT_SHIPPING_CONFIG.brasilFee),
    brasilSedexFee: pick(
      cfg.brasilSedexFee,
      DEFAULT_SHIPPING_CONFIG.brasilSedexFee ?? 71.4
    ),
    correiosEnabled: Boolean(cfg.correiosEnabled),
  };
}

function allowedShippingFees(
  zone: string | null,
  cfg: ServerShippingConfig
): number[] {
  // 0 is always allowed: store pickup, Club Neubas free shipping and
  // "frete a combinar" (quote after checkout) flows.
  const fees = new Set<number>([0]);
  const zoneKey = (zone || "").toLowerCase();
  if (!zoneKey || zoneKey === "pinheiros") {
    fees.add(cfg.pinheirosFee);
  }
  if (cfg.correiosEnabled) {
    if (!zoneKey || zoneKey === "es") {
      fees.add(cfg.esFee);
      fees.add(cfg.esSedexFee);
      fees.add(cfg.vitoriaSedex12Fee);
    }
    if (!zoneKey || zoneKey === "brasil") {
      fees.add(cfg.brasilFee);
      fees.add(cfg.brasilSedexFee);
    }
  }
  return [...fees];
}

function matchAllowedShippingFee(
  clientFee: number,
  allowed: number[]
): number | null {
  for (const fee of allowed) {
    if (Math.abs(fee - clientFee) <= 0.011) return fee;
  }
  return null;
}

async function loadBrandForOrders(pool: ReturnType<typeof getPool>) {
  const res = await pool.query<BrandRow>(
    `SELECT logo_url, app_icon_url, brand_name, infinite_pay_handle, store_config_json
     FROM brand_settings WHERE id = 'default' LIMIT 1`
  );
  return mapBrandRow(res.rows[0]);
}

export function createApiRouter(): Router {
  const router = Router();

  // Baseline security headers on every API response. Admin/customer private
  // endpoints additionally opt out of any caching.
  router.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (req.path.startsWith("/admin") || req.path.startsWith("/me")) {
      res.setHeader("Cache-Control", "no-store");
    }
    next();
  });

  // Health & status check (minimal metadata only, with 1 automatic pool-reset retry)
  router.get("/health", async (_req: Request, res: Response) => {
    const dbConfigured = isDatabaseConfigured();
    if (!dbConfigured) {
      res.json({ ok: true, database: "unconfigured" });
      return;
    }

    const probe = async () => {
      await ensureSchema();
      const pool = getPool();
      await pool.query("SELECT 1");
    };

    try {
      await probe();
      res.json({ ok: true, database: "neon" });
    } catch (firstErr) {
      const firstDiag = classifyNeonError(firstErr);
      if (firstDiag.code === "timeout" || firstDiag.code === "connection_error") {
        resetPool();
        try {
          await probe();
          res.json({ ok: true, database: "neon" });
          return;
        } catch (retryErr) {
          console.error("Neon health check failed after retry:", retryErr);
          const retryDiag = classifyNeonError(retryErr);
          res.status(503).json({
            ok: false,
            database: "error",
            reason: retryDiag.code,
          });
          return;
        }
      }
      console.error("Neon health check failed:", firstErr);
      res.status(503).json({
        ok: false,
        database: "error",
        reason: firstDiag.code,
      });
    }
  });

  // Public bootstrap: returns live catalog + brand/store settings from Neon Postgres
  router.get("/bootstrap", async (req: Request, res: Response) => {
    const forceFresh = req.query.fresh === "1";
    res.setHeader(
      "Cache-Control",
      forceFresh
        ? "no-store, max-age=0"
        : "public, max-age=5, s-maxage=10, stale-while-revalidate=30"
    );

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
      const { productsRes, brandRes } = await withNeonPoolRetry(async () => {
        const pool = getPool();
        const [pRes, bRes] = await Promise.all([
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
        return { productsRes: pRes, brandRes: bRes };
      });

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
      const diag = classifyNeonError(err);
      res.status(500).json({
        error: diag.title,
        hint: diag.hint,
        code: diag.code,
      });
    }
  });

  // Dynamic App Icon for Installed Mobile PWA (Android Chrome, iOS Safari & favicon)
  const serveDynamicAppIcon = async (req: Request, res: Response) => {
    const applyIconCacheHeaders = (etag: string) => {
      res.setHeader("ETag", etag);
      res.setHeader("Cache-Control", "public, max-age=0, must-revalidate");
      res.setHeader("CDN-Cache-Control", "public, max-age=0, must-revalidate");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Content-Security-Policy", "default-src 'none'");
    };

    const isNotModified = (etag: string): boolean => {
      const ifNoneMatch = req.headers["if-none-match"];
      if (typeof ifNoneMatch === "string" && ifNoneMatch.trim() === etag) {
        applyIconCacheHeaders(etag);
        res.status(304).end();
        return true;
      }
      return false;
    };

    const sendFallback = async () => {
      const fallbackTag = `"icon-fallback-v1"`;
      if (isNotModified(fallbackTag)) return;
      const png = await readFallbackAppIconPng();
      if (png) {
        res.setHeader("Content-Type", "image/png");
        applyIconCacheHeaders(fallbackTag);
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
          const mediaTag = `"icon-media-${mediaId}"`;
          if (isNotModified(mediaTag)) return;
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
              applyIconCacheHeaders(mediaTag);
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
          const urlHash = crypto
            .createHash("sha1")
            .update(parsed.toString())
            .digest("hex")
            .slice(0, 16);
          const proxyTag = `"icon-url-${urlHash}"`;
          if (isNotModified(proxyTag)) return;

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
                applyIconCacheHeaders(proxyTag);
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
    res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
    res.setHeader("CDN-Cache-Control", "no-store");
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
      res.setHeader("CDN-Cache-Control", "public, max-age=31536000, immutable");
      res.setHeader("Vercel-CDN-Cache-Control", "public, max-age=31536000, immutable");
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

        // Fast first-frame startup: when the browser probes bytes=0- without an explicit end,
        // send a crisp 768 KB first window so the hero video starts playing ~3x faster on mobile;
        // subsequent windows stream up to 2.2 MB smoothly.
        const isInitialOpenVideoProbe =
          meta.mimeType.startsWith("video/") && start === 0 && !endStr;
        const windowSize = isInitialOpenVideoProbe
          ? INITIAL_STREAM_WINDOW_BYTES
          : MAX_STREAM_WINDOW_BYTES;

        const clampedEnd = Math.min(requestedEnd, start + windowSize - 1);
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
          error: "Não foi possível salvar a mídia. Tente novamente.",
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
        console.error("POST /api/admin/media/init failed:", err);
        res.status(400).json({
          error: "Não foi possível iniciar o envio. Confira o arquivo e tente novamente.",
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
          error: "Falha ao salvar uma parte do arquivo. Tente reenviar esta parte.",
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
          error: "Falha ao finalizar o envio da mídia. Tente novamente.",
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
        // PUT semantics: update only. Creating a product via PUT on a typo'd
        // id silently duplicates the catalog — return 404 instead.
        const result = await pool.query<ProductRow>(
          `
          UPDATE products SET
            pid = $2,
            name = $3,
            category = $4,
            price = $5,
            weight = $6,
            unit_label = $7,
            availability = $8,
            tag = $9,
            dietary_info = $10,
            local_only_pinheiros = $11,
            description = $12,
            image_url = $13,
            video_url = $14,
            illustration = $15,
            accent_color = $16,
            featured_reel = $17,
            visible = $18,
            updated_at = now()
          WHERE id = $1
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

        if (result.rows.length === 0) {
          res.status(404).json({ error: "Produto não encontrado." });
          return;
        }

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
        const result = await pool.query(`DELETE FROM products WHERE id = $1`, [id]);
        if (result.rowCount === 0) {
          res.status(404).json({ error: "Produto não encontrado." });
          return;
        }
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
      const rawLogo =
        typeof body.logoUrl === "string" && !body.logoUrl.startsWith("idb://")
          ? body.logoUrl.trim()
          : "";
      const rawAppIcon =
        typeof body.appIconUrl === "string" && !body.appIconUrl.startsWith("idb://")
          ? body.appIconUrl.trim()
          : "";
      const logoUrl = rawLogo ? sanitizeMediaUrl(rawLogo, "image") : null;
      const appIconUrl = rawAppIcon ? sanitizeMediaUrl(rawAppIcon, "image") : null;
      const brandName = cleanString(body.brandName, 80) || null;
      const rawHandle = cleanString(body.infinitePayHandle, 50);
      const infinitePayHandle = rawHandle
        ? sanitizeInfinitePayHandle(rawHandle)
        : null;

      if (rawLogo && !logoUrl) {
        res.status(400).json({ error: "URL da logo inválida." });
        return;
      }
      if (rawAppIcon && !appIconUrl) {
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

    const runOrdersQuery = async () => {
      const pool = getPool();
      return statusFilter
        ? pool.query<OrderDbRow>(
            `
            SELECT code, customer_name, customer_email, customer_whatsapp,
                   customer_cep, customer_number, customer_address,
                   payment, subtotal, shipping, total, delivery_zone, delivery_method,
                   scheduled_date, scheduled_window,
                   payment_status, payment_url, video_url, external_payment_json,
                   order_status, cancel_reason,
                   status_updated_at, whatsapp_summary, items_json, created_at
            FROM orders
            WHERE order_status = $1
            ORDER BY created_at DESC
            LIMIT 100
            `,
            [statusFilter]
          )
        : pool.query<OrderDbRow>(
            `
            SELECT code, customer_name, customer_email, customer_whatsapp,
                   customer_cep, customer_number, customer_address,
                   payment, subtotal, shipping, total, delivery_zone, delivery_method,
                   scheduled_date, scheduled_window,
                   payment_status, payment_url, video_url, external_payment_json,
                   order_status, cancel_reason,
                   status_updated_at, whatsapp_summary, items_json, created_at
            FROM orders
            ORDER BY created_at DESC
            LIMIT 100
            `
          );
    };

    try {
      const result = await withNeonPoolRetry(async () => {
        try {
          return await runOrdersQuery();
        } catch (queryErr) {
          const pgCode =
            typeof queryErr === "object" && queryErr !== null && "code" in queryErr
              ? String((queryErr as { code?: unknown }).code || "")
              : "";
          if (pgCode === "42703") {
            const pool = getPool();
            await pool.query(`
              ALTER TABLE orders ADD COLUMN IF NOT EXISTS scheduled_date TEXT;
              ALTER TABLE orders ADD COLUMN IF NOT EXISTS scheduled_window TEXT;
              ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'pending';
              ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_url TEXT;
              ALTER TABLE orders ADD COLUMN IF NOT EXISTS video_url TEXT;
              ALTER TABLE orders ADD COLUMN IF NOT EXISTS external_payment_json JSONB;
              ALTER TABLE orders ADD COLUMN IF NOT EXISTS order_status TEXT NOT NULL DEFAULT 'novo';
              ALTER TABLE orders ADD COLUMN IF NOT EXISTS cancel_reason TEXT;
              ALTER TABLE orders ADD COLUMN IF NOT EXISTS status_updated_at TIMESTAMPTZ NOT NULL DEFAULT now();
            `);
            return await runOrdersQuery();
          }
          throw queryErr;
        }
      });

      res.json({ orders: result.rows.map(mapOrderDbRow) });
    } catch (err) {
      console.error("GET /api/admin/orders failed:", err);
      const diag = classifyNeonError(err);
      res.status(500).json({
        error: diag.title,
        hint: diag.hint,
        code: diag.code,
      });
    }
  });

  // Admin: Update order status, payment status, linked video, or cancel an order with optional reason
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
      const rawOrderStatus = cleanString(body.orderStatus, 30);
      const rawPaymentStatus = cleanString(body.paymentStatus, 30);
      const rawPaymentMethod = cleanString(body.payment, 80);
      const hasVideoUrl = Object.prototype.hasOwnProperty.call(body, "videoUrl");
      const hasExternalPayment = Object.prototype.hasOwnProperty.call(
        body,
        "externalPayment"
      );

      const hasOrderStatus = rawOrderStatus.length > 0;
      const hasPaymentStatus = rawPaymentStatus.length > 0;
      const hasPaymentMethod = rawPaymentMethod.length > 0;

      if (
        !hasOrderStatus &&
        !hasPaymentStatus &&
        !hasPaymentMethod &&
        !hasVideoUrl &&
        !hasExternalPayment
      ) {
        res.status(400).json({ error: "Informe o status ou o pagamento do pedido." });
        return;
      }

      if (hasOrderStatus && !VALID_ORDER_STATUSES.has(rawOrderStatus)) {
        res.status(400).json({ error: "Status do pedido inválido." });
        return;
      }

      const validPaymentStatuses = new Set(["pending", "awaiting_payment", "paid"]);
      if (hasPaymentStatus && !validPaymentStatuses.has(rawPaymentStatus)) {
        res.status(400).json({ error: "Status de pagamento inválido." });
        return;
      }

      let sanitizedVideoUrl: string | null = null;
      if (hasVideoUrl) {
        const rawVideo = body.videoUrl;
        if (rawVideo !== null && rawVideo !== "" && rawVideo !== undefined) {
          sanitizedVideoUrl = sanitizeOrderVideoUrl(rawVideo);
          if (!sanitizedVideoUrl) {
            res.status(400).json({
              error:
                "Link do vídeo inválido. Use um link completo (https://...) ou envie o arquivo de vídeo.",
            });
            return;
          }
        }
      }

      let sanitizedExternalPayment: Record<string, unknown> | null = null;
      if (hasExternalPayment && body.externalPayment !== null) {
        if (typeof body.externalPayment !== "object") {
          res.status(400).json({ error: "Dados do pagamento externo inválidos." });
          return;
        }
        const ep = body.externalPayment as Record<string, unknown>;
        const source = cleanString(ep.source, 90);
        const amountNum = Number(ep.amount);
        if (!source || !Number.isFinite(amountNum) || amountNum < 0 || amountNum > 100000) {
          res.status(400).json({
            error: "Informe a origem (ex.: InfinitePay fora do app) e o valor pago.",
          });
          return;
        }
        const reference = cleanString(ep.reference, 240);
        const notes = cleanString(ep.notes, 300);
        const rawReceipt = cleanString(ep.receiptUrl, 1000);
        const receiptUrl =
          rawReceipt.startsWith("/api/media/") ||
          rawReceipt.startsWith("https://")
            ? rawReceipt
            : "";
        const paidAtRaw = cleanString(ep.paidAt, 40);
        const paidAtDate = paidAtRaw ? new Date(paidAtRaw) : new Date();
        const paidAt = Number.isNaN(paidAtDate.getTime())
          ? new Date().toISOString()
          : paidAtDate.toISOString();

        sanitizedExternalPayment = {
          source,
          amount: Math.round(amountNum * 100) / 100,
          ...(reference ? { reference } : {}),
          ...(notes ? { notes } : {}),
          ...(receiptUrl ? { receiptUrl } : {}),
          paidAt,
        };
      }

      const setClauses: string[] = ["status_updated_at = now()"];
      const params: unknown[] = [];
      let pIdx = 1;

      if (hasOrderStatus) {
        const cancelReason =
          rawOrderStatus === "cancelado"
            ? cleanString(body.cancelReason, 300) || null
            : null;
        setClauses.push(`order_status = $${pIdx++}`);
        params.push(rawOrderStatus);
        setClauses.push(`cancel_reason = $${pIdx++}`);
        params.push(cancelReason);
      }

      if (hasPaymentStatus) {
        setClauses.push(`payment_status = $${pIdx++}`);
        params.push(rawPaymentStatus);
      } else if (hasExternalPayment && sanitizedExternalPayment) {
        setClauses.push(`payment_status = $${pIdx++}`);
        params.push("paid");
      }

      if (hasPaymentMethod) {
        setClauses.push(`payment = $${pIdx++}`);
        params.push(rawPaymentMethod);
      } else if (hasExternalPayment && sanitizedExternalPayment) {
        setClauses.push(`payment = $${pIdx++}`);
        params.push(String(sanitizedExternalPayment.source));
      }

      if (hasVideoUrl) {
        setClauses.push(`video_url = $${pIdx++}`);
        params.push(sanitizedVideoUrl);
      }

      if (hasExternalPayment) {
        setClauses.push(`external_payment_json = $${pIdx++}::jsonb`);
        params.push(
          sanitizedExternalPayment
            ? JSON.stringify(sanitizedExternalPayment)
            : null
        );
      }

      params.push(code);

      const runPatchQuery = () => {
        const pool = getPool();
        return pool.query<OrderDbRow>(
          `
          UPDATE orders
          SET ${setClauses.join(", ")}
          WHERE code = $${pIdx}
          RETURNING code, customer_name, customer_email, customer_whatsapp,
                    customer_cep, customer_number, customer_address,
                    payment, subtotal, shipping, total, delivery_zone, delivery_method,
                    scheduled_date, scheduled_window,
                    payment_status, payment_url, video_url, external_payment_json,
                    order_status, cancel_reason,
                    status_updated_at, whatsapp_summary, items_json, created_at
          `,
          params
        );
      };

      try {
        const result = await withNeonPoolRetry(async () => {
          try {
            return await runPatchQuery();
          } catch (patchErr) {
            const pgCode =
              typeof patchErr === "object" && patchErr !== null && "code" in patchErr
                ? String((patchErr as { code?: unknown }).code || "")
                : "";
            if (pgCode === "42703") {
              const pool = getPool();
              await pool.query(`
                ALTER TABLE orders ADD COLUMN IF NOT EXISTS scheduled_date TEXT;
                ALTER TABLE orders ADD COLUMN IF NOT EXISTS scheduled_window TEXT;
                ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'pending';
                ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_url TEXT;
                ALTER TABLE orders ADD COLUMN IF NOT EXISTS video_url TEXT;
                ALTER TABLE orders ADD COLUMN IF NOT EXISTS external_payment_json JSONB;
                ALTER TABLE orders ADD COLUMN IF NOT EXISTS order_status TEXT NOT NULL DEFAULT 'novo';
                ALTER TABLE orders ADD COLUMN IF NOT EXISTS cancel_reason TEXT;
                ALTER TABLE orders ADD COLUMN IF NOT EXISTS status_updated_at TIMESTAMPTZ NOT NULL DEFAULT now();
              `);
              return await runPatchQuery();
            }
            throw patchErr;
          }
        });

        if (result.rows.length === 0) {
          res.status(404).json({ error: "Pedido não encontrado." });
          return;
        }

        res.json({ ok: true, order: mapOrderDbRow(result.rows[0]) });
      } catch (err) {
        console.error("PATCH /api/admin/orders/:code failed:", err);
        const diag = classifyNeonError(err);
        res.status(500).json({
          error: diag.title,
          hint: diag.hint,
          code: diag.code,
        });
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
      let row = result.rows[0];
      if (!row && fbUser.emailVerified && fbUser.email) {
        const byEmail = await pool.query<{
          firebase_uid: string;
          name: string;
          email: string;
          whatsapp: string;
          cep: string;
          number: string;
          address: string;
        }>(
          `
          SELECT firebase_uid, name, email, whatsapp, cep, number, address
          FROM customer_profiles
          WHERE LOWER(email) = LOWER($1)
          ORDER BY updated_at DESC
          LIMIT 1
          `,
          [fbUser.email]
        );
        const imported = byEmail.rows[0];
        if (imported) {
          row = imported;
          // Auto-claim WhatsApp-imported profile & orders under the verified Google UID
          await pool
            .query(
              `
              INSERT INTO customer_profiles (firebase_uid, name, email, whatsapp, cep, number, address, updated_at)
              VALUES ($1, $2, $3, $4, $5, $6, $7, now())
              ON CONFLICT (firebase_uid) DO NOTHING
              `,
              [
                fbUser.uid,
                imported.name,
                fbUser.email,
                imported.whatsapp,
                imported.cep,
                imported.number,
                imported.address,
              ]
            )
            .catch(() => {});
          if (imported.firebase_uid.startsWith("wa:")) {
            await pool
              .query(`DELETE FROM customer_profiles WHERE firebase_uid = $1`, [
                imported.firebase_uid,
              ])
              .catch(() => {});
          }
          await pool
            .query(
              `UPDATE orders SET firebase_uid = $1 WHERE (firebase_uid IS NULL OR firebase_uid LIKE 'wa:%') AND LOWER(customer_email) = LOWER($2)`,
              [fbUser.uid, fbUser.email]
            )
            .catch(() => {});
        }
      }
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
        // E-mail is identity: always the Firebase-verified one, never client input
        email: fbUser.email,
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
      const verifiedEmail =
        fbUser.emailVerified && fbUser.email ? fbUser.email.trim().toLowerCase() : "";
      const result = await pool.query<OrderDbRow>(
        `
        SELECT code, customer_name, customer_email, customer_whatsapp,
               customer_cep, customer_number, customer_address,
               payment, subtotal, shipping, total, delivery_zone, delivery_method,
               scheduled_date, scheduled_window,
               payment_status, payment_url, video_url, order_status, cancel_reason,
               status_updated_at, whatsapp_summary, items_json, created_at
        FROM orders
        WHERE firebase_uid = $1
           OR ($2 <> '' AND LOWER(customer_email) = $2)
        ORDER BY created_at DESC
        LIMIT 25
        `,
        [fbUser.uid, verifiedEmail]
      );

      res.json({ orders: result.rows.map(mapOrderDbRow) });
    } catch (err) {
      console.error("GET /api/me/orders failed:", err);
      res.status(500).json({ error: "Não foi possível carregar seus pedidos." });
    }
  });

  // Public (optionally Firebase-authenticated): Save order record to Neon Postgres.
  // Prices, subtotal, shipping and total are ALWAYS recomputed server-side
  // from the live catalog — client-sent amounts are never trusted.
  router.post(
    "/orders",
    publicRateLimit("orders", 20, 10 * 60 * 1000),
    express.json({ limit: "64kb" }),
    async (req: Request, res: Response) => {
    if (!isDatabaseConfigured()) {
      res.status(503).json({ ok: false, configured: false });
      return;
    }

    const fbUser = await extractFirebaseUserFromRequest(req);
    const body = (req.body ?? {}) as Record<string, unknown>;
    const code = cleanString(body.code, 32).toUpperCase();
    const customer = (body.customer ?? {}) as Record<string, unknown>;
    const customerName = cleanString(customer.name, 120);
    const payment = cleanString(body.payment, 60);
    const deliveryZone = cleanString(body.deliveryZone, 32) || null;
    const deliveryMethod = cleanString(body.deliveryMethod, 120) || null;
    const rawScheduledDate = cleanString(body.scheduledDate, 20);
    const scheduledDate = /^\d{4}-\d{2}-\d{2}$/.test(rawScheduledDate) ? rawScheduledDate : null;
    const scheduledWindow = cleanString(body.scheduledWindow, 80) || null;
    const rawItems = Array.isArray(body.items) ? body.items.slice(0, 60) : [];

    if (!code || !SAFE_ID_RE.test(code) || !customerName) {
      res.status(400).json({ error: "Dados do pedido incompletos." });
      return;
    }
    if (!VALID_PAYMENT_METHODS.has(payment)) {
      res.status(400).json({ error: "Forma de pagamento inválida." });
      return;
    }
    if (rawItems.length === 0) {
      res.status(400).json({ error: "Pedido sem itens." });
      return;
    }

    const todaySaoPaulo = new Date().toLocaleDateString("en-CA", {
      timeZone: "America/Sao_Paulo",
    });
    const initialOrderStatus =
      scheduledDate && scheduledDate > todaySaoPaulo ? "agendado" : "novo";

    try {
      await ensureSchema();
      const pool = getPool();
      const brand = await loadBrandForOrders(pool);

      // 1) Recompute every line price from the live catalog
      const recomputed = await recomputeOrderItems(
        pool,
        rawItems,
        brand.clubPlans ?? CLUB_PLANS,
        brand.basketTiers ?? BASKET_TIERS,
        brand.packagingOptions ?? DEFAULT_PACKAGING_OPTIONS
      );
      if (recomputed.error || !recomputed.items || recomputed.subtotal === undefined) {
        res.status(400).json({
          error: recomputed.error || "Itens do pedido inválidos.",
        });
        return;
      }

      // 2) Validate shipping against fees allowed for the delivery zone
      const clientShipping = Number(body.shipping);
      const matchedShipping = matchAllowedShippingFee(
        Number.isFinite(clientShipping) ? clientShipping : 0,
        allowedShippingFees(
          deliveryZone,
          resolveServerShippingConfig(brand.shippingConfig)
        )
      );
      if (matchedShipping === null) {
        res.status(400).json({
          error: "Frete desatualizado. Atualize a página e tente novamente.",
        });
        return;
      }

      const subtotal = recomputed.subtotal;
      const shipping = matchedShipping;
      const total = Math.round((subtotal + shipping) * 100) / 100;

      const clientSubtotal = Number(body.subtotal);
      if (
        Number.isFinite(clientSubtotal) &&
        Math.abs(clientSubtotal - subtotal) > 0.05
      ) {
        console.warn(
          `POST /api/orders: client subtotal ${clientSubtotal} corrected to ${subtotal} (code ${code})`
        );
      }

      const insertRes = await pool.query(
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
          subtotal,
          shipping,
          total,
          deliveryZone,
          deliveryMethod,
          scheduledDate,
          scheduledWindow,
          initialOrderStatus,
          cleanString(body.whatsappSummary, 4000),
          JSON.stringify(recomputed.items),
        ]
      );

      if (insertRes.rowCount === 0) {
        // Order code collision: the client must retry with a fresh code
        res.status(409).json({
          ok: false,
          codeConflict: true,
          error: "Código do pedido em conflito. Tente novamente.",
        });
        return;
      }

      const cartSessionId = cleanString(body.cartSessionId, 80);
      if (cartSessionId && SAFE_ID_RE.test(cartSessionId)) {
        await pool
          .query(
            `UPDATE abandoned_carts SET status = 'convertido', updated_at = now() WHERE session_id = $1`,
            [cartSessionId]
          )
          .catch(() => {});
      }

      // Await owner alert (with 3.5s cap) so Vercel serverless never terminates it before delivery
      await Promise.race([
        dispatchOwnerAlert(
          pool,
          "new_order",
          `Novo pedido Neubas #${code}`,
          `Cliente: ${customerName}\nWhatsApp: ${cleanString(customer.whatsapp, 40) || "não informado"}\nTotal: R$ ${total.toFixed(2).replace(".", ",")}\nEntrega: ${deliveryMethod || "A combinar"}\nPagamento: ${payment}`,
          {
            orderCode: code,
            customerName,
            customerWhatsapp: cleanString(customer.whatsapp, 40),
            total,
            deliveryMethod,
            payment,
            scheduledDate,
            scheduledWindow,
          }
        ).catch((alertErr) => {
          console.error("Owner alert failed for order:", code, alertErr);
        }),
        new Promise((resolve) => setTimeout(resolve, 3500)),
      ]);

      res.status(201).json({ ok: true, code, orderStatus: initialOrderStatus });
    } catch (err) {
      console.error("POST /api/orders failed:", err);
      res.status(500).json({ error: "Falha ao registrar pedido." });
    }
  });

  // Public safe order status tracking by order code (rate-limited: high-entropy
  // codes + throttling make bulk enumeration impractical)
  router.get(
    "/orders/:code/track",
    publicRateLimit("track", 60, 10 * 60 * 1000),
    async (req: Request, res: Response) => {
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
               scheduled_date, scheduled_window, order_status, video_url,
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
          error: "Pedido não encontrado. Confira o código (ex.: NBK7M2QX).",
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
          videoUrl: row.video_url || undefined,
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

  // Public: Generate real InfinitePay Checkout Link (Checkout Integrado).
  // Line items and shipping are ALWAYS rebuilt from the stored order —
  // client-sent prices are ignored, so the charged amount can't be tampered.
  router.post(
    "/payments/infinitepay",
    publicRateLimit("payments", 20, 10 * 60 * 1000),
    express.json({ limit: "32kb" }),
    async (req: Request, res: Response) => {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const orderCode = cleanString(body.orderCode, 40).toUpperCase();
      if (!SAFE_ID_RE.test(orderCode)) {
        res.status(400).json({ ok: false, error: "Código do pedido inválido." });
        return;
      }

      if (!isDatabaseConfigured()) {
        res.status(503).json({ ok: false, error: "Banco Neon não configurado." });
        return;
      }

      const handle = await resolveActiveInfinitePayHandle();

      if (!handle) {
        res.status(200).json({
          ok: false,
          configured: false,
          error:
            "A InfiniteTag da loja ainda não foi cadastrada. Cadastre em Painel Admin → Logo & Pagamento.",
        });
        return;
      }

      // Load the stored order: the ONLY source of truth for what gets charged
      let orderRow: {
        items_json: unknown;
        shipping: string | number;
        payment_status: string | null;
        order_status: string | null;
        customer_name: string;
        customer_email: string | null;
        customer_whatsapp: string | null;
      } | undefined;
      try {
        await ensureSchema();
        const pool = getPool();
        const orderRes = await pool.query<{
          items_json: unknown;
          shipping: string | number;
          payment_status: string | null;
          order_status: string | null;
          customer_name: string;
          customer_email: string | null;
          customer_whatsapp: string | null;
        }>(
          `SELECT items_json, shipping, payment_status, order_status,
                  customer_name, customer_email, customer_whatsapp
           FROM orders WHERE UPPER(code) = $1 LIMIT 1`,
          [orderCode]
        );
        orderRow = orderRes.rows[0];
      } catch (err) {
        console.error("POST /api/payments/infinitepay order lookup failed:", err);
        res.status(500).json({ ok: false, error: "Falha ao consultar o pedido." });
        return;
      }

      if (!orderRow) {
        res.status(404).json({
          ok: false,
          error: "Pedido não encontrado. Registre o pedido antes de pagar.",
        });
        return;
      }
      if (orderRow.order_status === "cancelado") {
        res.status(400).json({
          ok: false,
          error: "Este pedido foi cancelado e não pode ser pago.",
        });
        return;
      }
      if (orderRow.payment_status === "paid") {
        res.status(400).json({
          ok: false,
          error: "Este pedido já consta como pago.",
        });
        return;
      }

      const storedItems = Array.isArray(orderRow.items_json)
        ? orderRow.items_json
        : [];
      const lineItems: { quantity: number; price: number; description: string }[] = [];
      for (const entry of storedItems) {
        if (!entry || typeof entry !== "object") continue;
        const obj = entry as Record<string, unknown>;
        const description = cleanString(obj.title, 120);
        const quantity = Math.floor(Number(obj.quantity));
        const unitPrice = Number(obj.unitPrice);
        if (
          !description ||
          !Number.isInteger(quantity) ||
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

      const storedShipping = Number(orderRow.shipping);
      if (Number.isFinite(storedShipping) && storedShipping > 0 && storedShipping <= 500) {
        lineItems.push({
          quantity: 1,
          price: Math.round(storedShipping * 100),
          description: "Frete de entrega",
        });
      }

      if (lineItems.length === 0) {
        res.status(400).json({ ok: false, error: "Nenhum item válido para cobrança." });
        return;
      }

      const origin = resolvePublicOrigin(req);
      const redirectUrl = `${origin}/?pagamento=infinitepay&order_nsu=${encodeURIComponent(orderCode)}`;
      const webhookSecret = getInfinitePayWebhookSecret();
      const webhookUrl =
        origin.startsWith("https://") && webhookSecret
          ? `${origin}/api/webhooks/infinitepay?key=${encodeURIComponent(webhookSecret)}`
          : undefined;

      const customerPayload: Record<string, string> = {};
      const cName = cleanString(orderRow.customer_name, 100);
      const cEmail = cleanString(orderRow.customer_email ?? "", 140);
      const cPhoneDigits = cleanString(orderRow.customer_whatsapp ?? "", 24).replace(/\D/g, "");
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
            headers: buildInfinitePayHeaders(),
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

      // Store the payment URL only while the order is still payable — never
      // overwrite an already-paid or cancelled order.
      try {
        const pool = getPool();
        await pool.query(
          `UPDATE orders SET payment_url = $1, payment_status = 'awaiting_payment'
           WHERE UPPER(code) = $2 AND payment_status <> 'paid' AND order_status <> 'cancelado'`,
          [checkoutUrl, orderCode]
        );
      } catch (err) {
        console.error("Failed to store InfinitePay payment URL on order:", err);
      }

      res.status(200).json({ ok: true, configured: true, url: checkoutUrl });
    }
  );

  // InfinitePay Webhook receiver (marks order as paid in Neon Postgres).
  // SECURITY: the webhook URL carries a shared secret (?key=) configured via
  // INFINITEPAY_WEBHOOK_SECRET. Without a valid secret no order is ever
  // marked as paid — unauthenticated callers cannot forge payments.
  router.post(
    "/webhooks/infinitepay",
    publicRateLimit("webhook", 120, 10 * 60 * 1000),
    express.json({ limit: "32kb" }),
    async (req: Request, res: Response) => {
      const secret = getInfinitePayWebhookSecret();
      if (!secret) {
        // Fail closed: without a configured secret, auto-marking as paid is
        // disabled. Payments still work; the owner confirms them manually.
        res.status(200).json({
          ok: true,
          paid: false,
          reason: "webhook_secret_not_configured",
        });
        return;
      }

      const providedKey = typeof req.query.key === "string" ? req.query.key : "";
      if (!providedKey || !timingSafeTextEqual(providedKey, secret)) {
        res.status(401).json({ ok: false, error: "Webhook não autorizado." });
        return;
      }

      const body = (req.body ?? {}) as Record<string, unknown>;
      const orderNsu = cleanString(body.order_nsu, 40).toUpperCase();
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
        // Only pending orders in a payable state can transition to paid;
        // cancelled orders and repeated webhooks are handled idempotently.
        const result = await pool.query<{ total: string | number }>(
          `UPDATE orders SET payment_status = 'paid', status_updated_at = now()
           WHERE UPPER(code) = $1 AND order_status <> 'cancelado' AND payment_status <> 'paid'
           RETURNING total`,
          [orderNsu]
        );

        if (result.rows.length === 0) {
          const existing = await pool.query<{
            order_status: string;
            payment_status: string;
          }>(
            `SELECT order_status, payment_status FROM orders WHERE UPPER(code) = $1 LIMIT 1`,
            [orderNsu]
          );
          const existingRow = existing.rows[0];
          if (!existingRow) {
            res.status(404).json({ ok: false, error: "Pedido não encontrado." });
            return;
          }
          if (existingRow.payment_status === "paid") {
            res.status(200).json({
              ok: true,
              paid: true,
              alreadyPaid: true,
              order_nsu: orderNsu,
            });
            return;
          }
          res.status(200).json({
            ok: true,
            paid: false,
            reason: "order_cancelled",
            order_nsu: orderNsu,
          });
          return;
        }

        // Best-effort amount cross-check (payload schema may vary: R$ or cents)
        const paidAmount = Number(
          body.amount ?? body.total ?? body.paid_amount ?? NaN
        );
        if (Number.isFinite(paidAmount)) {
          const orderTotal = Number(result.rows[0].total);
          const matchesReais = Math.abs(paidAmount - orderTotal) <= 0.05;
          const matchesCents = Math.abs(paidAmount / 100 - orderTotal) <= 0.05;
          if (!matchesReais && !matchesCents) {
            console.warn(
              `InfinitePay webhook: valor informado (${paidAmount}) diverge do pedido ${orderNsu} (R$ ${orderTotal}). Revisar manualmente.`
            );
          }
        }

        res.status(200).json({ ok: true, paid: true, order_nsu: orderNsu });
      } catch (err) {
        console.error("POST /api/webhooks/infinitepay failed:", err);
        res.status(500).json({ ok: false });
      }
    }
  );

  // Public: Save contact message
  router.post(
    "/messages",
    publicRateLimit("messages", 10, 10 * 60 * 1000),
    express.json({ limit: "32kb" }),
    async (req: Request, res: Response) => {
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
    publicRateLimit("newsletter", 10, 10 * 60 * 1000),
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

  // Public: Track active cart / abandoned checkout session (leads recovery)
  router.post(
    "/cart-session",
    publicRateLimit("cart_session", 60, 10 * 60 * 1000),
    express.json({ limit: "32kb" }),
    async (req: Request, res: Response) => {
      if (!isDatabaseConfigured()) {
        res.status(200).json({ ok: false, configured: false });
        return;
      }

      const body = (req.body ?? {}) as Record<string, unknown>;
      const sessionId = cleanString(body.sessionId, 80);
      if (!sessionId || !SAFE_ID_RE.test(sessionId)) {
        res.status(400).json({ ok: false, error: "sessionId inválido." });
        return;
      }

      const itemsRaw = Array.isArray(body.items) ? body.items.slice(0, 40) : [];
      const items = itemsRaw
        .map((it) => {
          if (!it || typeof it !== "object") return null;
          const row = it as Record<string, unknown>;
          const title = cleanString(row.title, 100);
          const qty = Math.max(1, Math.min(99, Math.round(Number(row.qty) || 1)));
          const unitPrice = Math.max(0, Number(row.unitPrice) || 0);
          if (!title) return null;
          return { title, qty, unitPrice: Number(unitPrice.toFixed(2)) };
        })
        .filter(Boolean);

      const subtotal = Math.max(0, Number(body.subtotal) || 0);
      const customerName = cleanString(body.customerName, 120);
      const customerWhatsapp = cleanString(body.customerWhatsapp, 40);
      const customerEmail = cleanString(body.customerEmail, 160);
      const city = cleanString(body.city, 80);

      try {
        await ensureSchema();
        const pool = getPool();

        if (items.length === 0) {
          await pool.query(
            `DELETE FROM abandoned_carts WHERE session_id = $1 AND status = 'ativo'`,
            [sessionId]
          );
          res.status(200).json({ ok: true, cleared: true });
          return;
        }

        const existing = await pool.query<{
          status: string;
          notified_at: string | null;
        }>(
          `SELECT status, notified_at FROM abandoned_carts WHERE session_id = $1 LIMIT 1`,
          [sessionId]
        );
        if (existing.rows[0]?.status === "convertido") {
          res.status(200).json({ ok: true, alreadyConverted: true });
          return;
        }

        await pool.query(
          `
          INSERT INTO abandoned_carts (
            session_id, customer_name, customer_whatsapp, customer_email,
            city, items_json, subtotal, status, updated_at
          )
          VALUES ($1,$2,$3,$4,$5,$6,$7,'ativo',now())
          ON CONFLICT (session_id) DO UPDATE SET
            customer_name = CASE WHEN EXCLUDED.customer_name <> '' THEN EXCLUDED.customer_name ELSE abandoned_carts.customer_name END,
            customer_whatsapp = CASE WHEN EXCLUDED.customer_whatsapp <> '' THEN EXCLUDED.customer_whatsapp ELSE abandoned_carts.customer_whatsapp END,
            customer_email = CASE WHEN EXCLUDED.customer_email <> '' THEN EXCLUDED.customer_email ELSE abandoned_carts.customer_email END,
            city = CASE WHEN EXCLUDED.city <> '' THEN EXCLUDED.city ELSE abandoned_carts.city END,
            items_json = EXCLUDED.items_json,
            subtotal = EXCLUDED.subtotal,
            updated_at = now()
          `,
          [
            sessionId,
            customerName,
            customerWhatsapp,
            customerEmail,
            city,
            JSON.stringify(items),
            Number(subtotal.toFixed(2)),
          ]
        );

        // If the customer typed a WhatsApp number and we haven't notified for this session yet, trigger lead alert
        const digitsWa = customerWhatsapp.replace(/\D/g, "");
        if (digitsWa.length >= 10 && !existing.rows[0]?.notified_at) {
          await pool.query(
            `UPDATE abandoned_carts SET notified_at = now() WHERE session_id = $1`,
            [sessionId]
          );
          const itemListText = items
            .slice(0, 5)
            .map((x) => `${x!.qty}x ${x!.title}`)
            .join(", ");
          await Promise.race([
            dispatchOwnerAlert(
              pool,
              "checkout_lead",
              "Cliente montando pedido na Neubas",
              `Nome: ${customerName || "Visitante"}\nWhatsApp: ${customerWhatsapp}\nItens: ${itemListText}\nSubtotal: R$ ${subtotal.toFixed(2).replace(".", ",")}\n(Se não finalizar, você já tem o contato no painel!)`,
              {
                sessionId,
                customerName,
                customerWhatsapp,
                subtotal,
                items,
              }
            ).catch((alertErr) => {
              console.error("Owner alert failed for cart lead:", alertErr);
            }),
            new Promise((resolve) => setTimeout(resolve, 3000)),
          ]);
        }

        res.status(200).json({ ok: true });
      } catch (err) {
        console.error("POST /api/cart-session failed:", err);
        res.status(500).json({ ok: false });
      }
    }
  );

  // Public: Lightweight privacy-friendly pageview counter
  router.post(
    "/track-view",
    publicRateLimit("track_view", 120, 10 * 60 * 1000),
    express.json({ limit: "4kb" }),
    async (req: Request, res: Response) => {
      if (!isDatabaseConfigured()) {
        res.status(200).json({ ok: false });
        return;
      }
      const body = (req.body ?? {}) as Record<string, unknown>;
      const viewPath = cleanString(body.path, 120) || "/";
      const visitorHash = cleanString(body.visitorId, 64) || null;
      try {
        await ensureSchema();
        const pool = getPool();
        await pool.query(
          `INSERT INTO page_views (path, visitor_hash) VALUES ($1, $2)`,
          [viewPath, visitorHash]
        );
        res.status(201).json({ ok: true });
      } catch {
        res.status(200).json({ ok: false });
      }
    }
  );

  // Admin: Fetch abandoned / active carts for customer recovery
  router.get(
    "/admin/abandoned-carts",
    requireAdmin,
    async (_req: Request, res: Response) => {
      if (!isDatabaseConfigured()) {
        res.status(503).json({ error: "Banco Neon não configurado." });
        return;
      }
      try {
        await ensureSchema();
        const pool = getPool();
        const result = await pool.query<{
          session_id: string;
          customer_name: string;
          customer_whatsapp: string;
          customer_email: string;
          city: string;
          items_json: unknown;
          subtotal: number;
          status: string;
          created_at: string;
          updated_at: string;
        }>(
          `
          SELECT session_id, customer_name, customer_whatsapp, customer_email,
                 city, items_json, subtotal, status, created_at, updated_at
          FROM abandoned_carts
          WHERE status <> 'convertido'
          ORDER BY updated_at DESC
          LIMIT 100
          `
        );
        res.json({
          carts: result.rows.map((r) => ({
            sessionId: r.session_id,
            customerName: r.customer_name || "",
            customerWhatsapp: r.customer_whatsapp || "",
            customerEmail: r.customer_email || "",
            city: r.city || "",
            items: Array.isArray(r.items_json) ? r.items_json : [],
            subtotal: Number(r.subtotal) || 0,
            status:
              r.status === "contatado" || r.status === "convertido"
                ? r.status
                : "ativo",
            createdAt: r.created_at,
            updatedAt: r.updated_at,
          })),
        });
      } catch (err) {
        console.error("GET /api/admin/abandoned-carts failed:", err);
        res.status(500).json({ error: "Não foi possível carregar carrinhos." });
      }
    }
  );

  router.patch(
    "/admin/abandoned-carts/:sessionId",
    requireAdmin,
    express.json({ limit: "8kb" }),
    async (req: Request, res: Response) => {
      if (!isDatabaseConfigured()) {
        res.status(503).json({ error: "Banco Neon não configurado." });
        return;
      }
      const sessionId = cleanString(req.params.sessionId, 80);
      const status = cleanString((req.body as Record<string, unknown>)?.status, 24);
      if (
        !SAFE_ID_RE.test(sessionId) ||
        !["ativo", "contatado", "convertido"].includes(status)
      ) {
        res.status(400).json({ error: "Parâmetros inválidos." });
        return;
      }
      try {
        await ensureSchema();
        const pool = getPool();
        await pool.query(
          `UPDATE abandoned_carts SET status = $1, updated_at = now() WHERE session_id = $2`,
          [status, sessionId]
        );
        res.json({ ok: true });
      } catch (err) {
        console.error("PATCH /api/admin/abandoned-carts failed:", err);
        res.status(500).json({ error: "Falha ao atualizar status." });
      }
    }
  );

  router.delete(
    "/admin/abandoned-carts/:sessionId",
    requireAdmin,
    async (req: Request, res: Response) => {
      if (!isDatabaseConfigured()) {
        res.status(503).json({ error: "Banco Neon não configurado." });
        return;
      }
      const sessionId = cleanString(req.params.sessionId, 80);
      if (!SAFE_ID_RE.test(sessionId)) {
        res.status(400).json({ error: "ID inválido." });
        return;
      }
      try {
        await ensureSchema();
        const pool = getPool();
        await pool.query(`DELETE FROM abandoned_carts WHERE session_id = $1`, [
          sessionId,
        ]);
        res.json({ ok: true });
      } catch (err) {
        console.error("DELETE /api/admin/abandoned-carts failed:", err);
        res.status(500).json({ error: "Falha ao excluir registro." });
      }
    }
  );

  // Admin: Pricing, Stock & Finance state + real orders revenue summary
  router.get(
    "/admin/finance",
    requireAdmin,
    async (_req: Request, res: Response) => {
      if (!isDatabaseConfigured()) {
        res.status(503).json({ error: "Banco Neon não configurado." });
        return;
      }
      try {
        await ensureSchema();
        const pool = getPool();
        const [stateRes, ordersSummaryRes] = await Promise.all([
          pool.query<{ payload_json: unknown }>(
            `SELECT payload_json FROM neubas_admin_state WHERE key = 'finance' LIMIT 1`
          ),
          pool.query<{
            total_orders: string;
            total_revenue: string;
            month_revenue: string;
          }>(
            `
            SELECT
              COUNT(*)::text AS total_orders,
              COALESCE(SUM(total), 0)::text AS total_revenue,
              COALESCE(SUM(CASE WHEN created_at >= date_trunc('month', now()) THEN total ELSE 0 END), 0)::text AS month_revenue
            FROM orders
            WHERE COALESCE(order_status, 'novo') <> 'cancelado'
            `
          ),
        ]);

        const revRow = ordersSummaryRes.rows[0];
        res.json({
          finance: stateRes.rows[0]?.payload_json ?? null,
          ordersRevenue: {
            totalOrders: Number(revRow?.total_orders ?? 0),
            totalRevenue: Number(revRow?.total_revenue ?? 0),
            monthRevenue: Number(revRow?.month_revenue ?? 0),
          },
        });
      } catch (err) {
        console.error("GET /api/admin/finance failed:", err);
        res.status(500).json({ error: "Falha ao carregar dados financeiros." });
      }
    }
  );

  router.put(
    "/admin/finance",
    requireAdmin,
    express.json({ limit: "512kb" }),
    async (req: Request, res: Response) => {
      if (!isDatabaseConfigured()) {
        res.status(503).json({ error: "Banco Neon não configurado." });
        return;
      }
      const payload = (req.body ?? {}) as Record<string, unknown>;
      if (!Array.isArray(payload.ingredients) || !Array.isArray(payload.recipes)) {
        res.status(400).json({ error: "Dados de precificação inválidos." });
        return;
      }
      const rawPlanner =
        payload.tripPlanner && typeof payload.tripPlanner === "object"
          ? (payload.tripPlanner as Record<string, unknown>)
          : null;
      const cleanTripPlanner = rawPlanner
        ? {
            originAddress: String(rawPlanner.originAddress ?? "").slice(0, 240),
            gasPricePerLiter: Math.max(0, Number(rawPlanner.gasPricePerLiter) || 6.29),
            vehicleKmPerLiter: Math.max(1, Number(rawPlanner.vehicleKmPerLiter) || 11),
            roundTrip: rawPlanner.roundTrip !== false,
            extraTripCost: Math.max(0, Number(rawPlanner.extraTripCost) || 0),
            selectedDestinationId: String(rawPlanner.selectedDestinationId ?? "").slice(
              0,
              80
            ),
            destinations: Array.isArray(rawPlanner.destinations)
              ? rawPlanner.destinations.slice(0, 120)
              : [],
          }
        : undefined;

      const cleanPayload = {
        ingredients: payload.ingredients.slice(0, 400),
        recipes: payload.recipes.slice(0, 150),
        transactions: Array.isArray(payload.transactions)
          ? payload.transactions.slice(0, 500)
          : [],
        tripFuelCost: Math.max(0, Number(payload.tripFuelCost) || 50),
        tripBreakEvenSales: Math.max(0, Number(payload.tripBreakEvenSales) || 125),
        tripTargetSales: Math.max(0, Number(payload.tripTargetSales) || 300),
        initialToolsInvestment: Math.max(
          0,
          Number(payload.initialToolsInvestment) || 60
        ),
        ...(cleanTripPlanner ? { tripPlanner: cleanTripPlanner } : {}),
        importedFlyerIds: Array.isArray(payload.importedFlyerIds)
          ? payload.importedFlyerIds
              .filter((id): id is string => typeof id === "string")
              .slice(0, 50)
          : [],
        updatedAt: new Date().toISOString(),
      };
      try {
        await ensureSchema();
        const pool = getPool();
        await pool.query(
          `
          INSERT INTO neubas_admin_state (key, payload_json, updated_at)
          VALUES ('finance', $1::jsonb, now())
          ON CONFLICT (key) DO UPDATE SET
            payload_json = EXCLUDED.payload_json,
            updated_at = now()
          `,
          [JSON.stringify(cleanPayload)]
        );
        res.json({ ok: true, finance: cleanPayload });
      } catch (err) {
        console.error("PUT /api/admin/finance failed:", err);
        res.status(500).json({ error: "Falha ao salvar dados financeiros." });
      }
    }
  );

  // Admin: Owner Alert settings (WhatsApp CallMeBot, ntfy push, Custom HTTPS Webhook)
  router.get(
    "/admin/alerts",
    requireAdmin,
    async (_req: Request, res: Response) => {
      if (!isDatabaseConfigured()) {
        res.status(503).json({ error: "Banco Neon não configurado." });
        return;
      }
      try {
        await ensureSchema();
        const pool = getPool();
        const alerts = await loadOwnerAlerts(pool);
        res.json({ alerts });
      } catch (err) {
        console.error("GET /api/admin/alerts failed:", err);
        res.status(500).json({ error: "Falha ao carregar configurações de alerta." });
      }
    }
  );

  router.put(
    "/admin/alerts",
    requireAdmin,
    express.json({ limit: "32kb" }),
    async (req: Request, res: Response) => {
      if (!isDatabaseConfigured()) {
        res.status(503).json({ error: "Banco Neon não configurado." });
        return;
      }
      const b = (req.body ?? {}) as Record<string, unknown>;
      const rawWebhook = cleanString(b.customWebhookUrl, 300);
      if (rawWebhook && !isSafePublicHttpsWebhookUrl(rawWebhook)) {
        res.status(400).json({
          error: "A URL do webhook precisa começar com https:// e apontar para um domínio público válido.",
        });
        return;
      }
      const rawNtfy = cleanString(b.ntfyTopic, 64);
      if (rawNtfy && !SAFE_NTFY_TOPIC_RE.test(rawNtfy)) {
        res.status(400).json({
          error: "O tópico ntfy deve ter apenas letras, números, hífen ou sublinhado.",
        });
        return;
      }

      const alerts: StoredOwnerAlerts = {
        enabled: Boolean(b.enabled),
        ownerWhatsapp: cleanString(b.ownerWhatsapp, 24).replace(/\D/g, ""),
        ownerInstagram: cleanString(b.ownerInstagram, 64).replace(/^@+/, ""),
        callMeBotApiKey: cleanString(b.callMeBotApiKey, 120),
        ntfyTopic: rawNtfy,
        customWebhookUrl: rawWebhook,
        notifyOnNewOrder: b.notifyOnNewOrder !== false,
        notifyOnCheckoutLead: b.notifyOnCheckoutLead !== false,
      };

      try {
        await ensureSchema();
        const pool = getPool();
        await pool.query(
          `
          INSERT INTO neubas_admin_state (key, payload_json, updated_at)
          VALUES ('alerts', $1::jsonb, now())
          ON CONFLICT (key) DO UPDATE SET
            payload_json = EXCLUDED.payload_json,
            updated_at = now()
          `,
          [JSON.stringify(alerts)]
        );
        res.json({ ok: true, alerts });
      } catch (err) {
        console.error("PUT /api/admin/alerts failed:", err);
        res.status(500).json({ error: "Falha ao salvar alertas." });
      }
    }
  );

  router.post(
    "/admin/alerts/test",
    requireAdmin,
    async (_req: Request, res: Response) => {
      if (!isDatabaseConfigured()) {
        res.status(503).json({ error: "Banco Neon não configurado." });
        return;
      }
      try {
        await ensureSchema();
        const pool = getPool();
        const outcome = await dispatchOwnerAlert(
          pool,
          "test",
          "Teste de alerta Neubas",
          "Seu aviso automático de novos pedidos e carrinhos abandonados está funcionando!",
          { test: true }
        );
        res.json({ ok: outcome.sentChannels.length > 0, ...outcome });
      } catch (err) {
        console.error("POST /api/admin/alerts/test failed:", err);
        res.status(500).json({ error: "Não foi possível testar o envio." });
      }
    }
  );

  // Admin: Built-in pageviews summary
  router.get(
    "/admin/analytics-summary",
    requireAdmin,
    async (_req: Request, res: Response) => {
      if (!isDatabaseConfigured()) {
        res.status(503).json({ error: "Banco Neon não configurado." });
        return;
      }
      try {
        await ensureSchema();
        const pool = getPool();
        const [countsRes, dailyRes] = await Promise.all([
          pool.query<{
            today: string;
            last_7: string;
            last_30: string;
            total: string;
          }>(
            `
            SELECT
              COUNT(*) FILTER (WHERE viewed_at >= date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo')::text AS today,
              COUNT(*) FILTER (WHERE viewed_at >= now() - interval '7 days')::text AS last_7,
              COUNT(*) FILTER (WHERE viewed_at >= now() - interval '30 days')::text AS last_30,
              COUNT(*)::text AS total
            FROM page_views
            `
          ),
          pool.query<{ day: string; views: string }>(
            `
            SELECT
              to_char(viewed_at AT TIME ZONE 'America/Sao_Paulo', 'DD/MM') AS day,
              COUNT(*)::text AS views
            FROM page_views
            WHERE viewed_at >= now() - interval '7 days'
            GROUP BY 1, date_trunc('day', viewed_at AT TIME ZONE 'America/Sao_Paulo')
            ORDER BY date_trunc('day', viewed_at AT TIME ZONE 'America/Sao_Paulo') ASC
            `
          ),
        ]);
        const c = countsRes.rows[0];
        res.json({
          stats: {
            today: Number(c?.today ?? 0),
            last7Days: Number(c?.last_7 ?? 0),
            last30Days: Number(c?.last_30 ?? 0),
            total: Number(c?.total ?? 0),
            dailySeries: dailyRes.rows.map((r) => ({
              day: r.day,
              views: Number(r.views) || 0,
            })),
          },
        });
      } catch (err) {
        console.error("GET /api/admin/analytics-summary failed:", err);
        res.status(500).json({ error: "Falha ao carregar visualizações." });
      }
    }
  );

  // Admin: Live InfinitePay Checkout Integrado connection & link generation test (no fake order saved)
  router.post(
    "/admin/payments/infinitepay/test",
    requireAdmin,
    express.json({ limit: "16kb" }),
    async (req: Request, res: Response) => {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const overrideHandle = sanitizeInfinitePayHandle(body.handle);
      const handle = overrideHandle || (await resolveActiveInfinitePayHandle());
      const webhookConfigured = Boolean(getInfinitePayWebhookSecret());

      if (!handle) {
        res.status(200).json({
          ok: false,
          configured: false,
          webhookConfigured,
          error:
            "Nenhuma InfiniteTag cadastrada. Digite sua InfiniteTag (sem $) e salve antes de testar.",
        });
        return;
      }

      const origin = resolvePublicOrigin(req);
      const testCode = `TESTE-${Date.now().toString(36).toUpperCase().slice(-5)}`;
      const payload = {
        handle,
        order_nsu: testCode,
        redirect_url: `${origin}/?pagamento=infinitepay&order_nsu=${encodeURIComponent(testCode)}`,
        items: [
          {
            quantity: 1,
            price: 100, // R$ 1,00 live test link
            description: "Teste de cobrança PDV Neubas (R$ 1,00)",
          },
        ],
      };

      const endpoints = [
        "https://api.infinitepay.io/invoices/public/checkout/links",
        "https://api.checkout.infinitepay.io/links",
      ];

      const startedAt = Date.now();
      let lastStatus = 502;
      let lastDetail = "";

      for (const endpoint of endpoints) {
        try {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 10_000);
          const apiRes = await fetch(endpoint, {
            method: "POST",
            headers: buildInfinitePayHeaders(),
            body: JSON.stringify(payload),
            signal: controller.signal,
          });
          clearTimeout(timer);
          lastStatus = apiRes.status;

          const text = await apiRes.text().catch(() => "");
          let parsed: {
            url?: string;
            checkout_url?: string;
            link?: string;
            message?: string;
            error?: string;
          } = {};
          try {
            parsed = JSON.parse(text) as typeof parsed;
          } catch {
            // Non-JSON response
          }

          if (!apiRes.ok) {
            lastDetail = cleanString(
              parsed.message || parsed.error || text,
              180
            );
            continue;
          }

          const candidate = parsed.url || parsed.checkout_url || parsed.link;
          if (typeof candidate === "string" && candidate.startsWith("https://")) {
            res.status(200).json({
              ok: true,
              configured: true,
              handle,
              webhookConfigured,
              latencyMs: Date.now() - startedAt,
              testUrl: candidate,
              testCode,
            });
            return;
          }
        } catch (err) {
          lastDetail =
            err instanceof Error ? cleanString(err.message, 120) : "timeout";
        }
      }

      res.status(200).json({
        ok: false,
        configured: true,
        handle,
        webhookConfigured,
        httpStatus: lastStatus,
        latencyMs: Date.now() - startedAt,
        error:
          lastStatus === 404 || lastStatus === 400 || lastStatus === 422
            ? `A InfinitePay recusou a InfiniteTag "$${handle}" (HTTP ${lastStatus})${
                lastDetail ? `: ${lastDetail}` : ""
              }. Confira se a tag está exatamente igual à do seu app InfinitePay.`
            : `Não foi possível conectar à InfinitePay agora (HTTP ${lastStatus}). Tente novamente em instantes.`,
      });
    }
  );

  // Admin: Register an in-person PDV (Ponto de Venda) sale in Neon Postgres
  router.post(
    "/admin/pdv/sale",
    requireAdmin,
    express.json({ limit: "64kb" }),
    async (req: Request, res: Response) => {
      if (!isDatabaseConfigured()) {
        res.status(503).json({ ok: false, error: "Banco Neon não configurado." });
        return;
      }

      const body = (req.body ?? {}) as Record<string, unknown>;
      const rawItems = Array.isArray(body.items) ? body.items.slice(0, 60) : [];
      if (rawItems.length === 0) {
        res.status(400).json({ ok: false, error: "Adicione ao menos 1 item à venda." });
        return;
      }

      const items: {
        id: string;
        type: "single";
        title: string;
        subtitle: string;
        unitPrice: number;
        quantity: number;
      }[] = [];

      let grossSubtotal = 0;
      for (let i = 0; i < rawItems.length; i++) {
        const raw = rawItems[i];
        if (!raw || typeof raw !== "object") continue;
        const entry = raw as Record<string, unknown>;
        const title = cleanString(entry.title, 140);
        const quantity = Math.floor(Number(entry.quantity));
        const unitPrice = Number(entry.unitPrice);
        if (
          !title ||
          !Number.isInteger(quantity) ||
          quantity < 1 ||
          quantity > 99 ||
          !Number.isFinite(unitPrice) ||
          unitPrice <= 0 ||
          unitPrice > 50_000
        ) {
          res.status(400).json({ ok: false, error: "Item do PDV com quantidade ou valor inválido." });
          return;
        }
        const safeUnit = Math.round(unitPrice * 100) / 100;
        const idRaw = cleanString(entry.id, 80);
        const safeId = SAFE_ID_RE.test(idRaw) ? idRaw : `pdv-item-${i + 1}`;
        grossSubtotal += safeUnit * quantity;
        items.push({
          id: safeId,
          type: "single",
          title,
          subtitle: cleanString(entry.subtitle, 100) || "Venda presencial PDV",
          unitPrice: safeUnit,
          quantity,
        });
      }

      grossSubtotal = Math.round(grossSubtotal * 100) / 100;
      const discountRaw = Number(body.discount ?? 0);
      const discount =
        Number.isFinite(discountRaw) && discountRaw > 0
          ? Math.min(grossSubtotal, Math.round(discountRaw * 100) / 100)
          : 0;
      const netTotal = Math.max(0.01, Math.round((grossSubtotal - discount) * 100) / 100);

      const rawPayment = cleanString(body.payment, 60);
      const payment = VALID_PAYMENT_METHODS.has(rawPayment)
        ? rawPayment
        : "Pix presencial (PDV)";
      const isInfinitePayLink = payment === "InfinitePay (Link PDV)";

      const customerName = cleanString(body.customerName, 100) || "Venda Presencial (PDV)";
      const customerWhatsapp = cleanString(body.customerWhatsapp, 24);
      const customerEmail = cleanString(body.customerEmail, 140);
      const notes = cleanString(body.notes, 200);
      const videoUrl = sanitizeOrderVideoUrl(body.videoUrl);
      const amountReceivedRaw = Number(body.amountReceived ?? 0);
      const changeAmount =
        payment === "Dinheiro (PDV)" &&
        Number.isFinite(amountReceivedRaw) &&
        amountReceivedRaw >= netTotal
          ? Math.round((amountReceivedRaw - netTotal) * 100) / 100
          : 0;

      const code = `PDV-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
      const todaySp = new Date().toLocaleDateString("en-CA", {
        timeZone: "America/Sao_Paulo",
      });

      const summaryLines = [
        `Comprovante Neubas (${code})`,
        ...items.map(
          (it) => `• ${it.quantity}x ${it.title} — R$ ${(it.unitPrice * it.quantity).toFixed(2).replace(".", ",")}`
        ),
        ...(discount > 0 ? [`Desconto: -R$ ${discount.toFixed(2).replace(".", ",")}`] : []),
        `Total: R$ ${netTotal.toFixed(2).replace(".", ",")}`,
        `Pagamento: ${payment}`,
        ...(changeAmount > 0 ? [`Troco: R$ ${changeAmount.toFixed(2).replace(".", ",")}`] : []),
        ...(notes ? [`Obs.: ${notes}`] : []),
      ];
      const whatsappSummary = summaryLines.join("\n").slice(0, 1800);

      try {
        await ensureSchema();
        const pool = getPool();
        const paymentStatus = isInfinitePayLink ? "awaiting_payment" : "paid";
        const orderStatus = isInfinitePayLink ? "novo" : "entregue";

        await pool.query(
          `
          INSERT INTO orders (
            code, customer_name, customer_email, customer_whatsapp,
            customer_cep, customer_number, customer_address,
            payment, subtotal, shipping, total,
            delivery_zone, delivery_method, scheduled_date, scheduled_window,
            payment_status, video_url, order_status, whatsapp_summary, items_json
          )
          VALUES ($1,$2,$3,$4,'','',$5,$6,$7,0,$8,'pdv','presencial_pdv',$9,'Presencial PDV',$10,$11,$12,$13,$14::jsonb)
          `,
          [
            code,
            customerName,
            customerEmail,
            customerWhatsapp,
            notes ? `PDV Presencial · ${notes}` : "PDV Presencial · Balcão/Feira",
            payment,
            netTotal,
            netTotal,
            todaySp,
            paymentStatus,
            videoUrl,
            orderStatus,
            whatsappSummary,
            JSON.stringify(items),
          ]
        );

        let paymentUrl: string | undefined;
        let infinitePayWarning: string | undefined;

        if (isInfinitePayLink) {
          const handle = await resolveActiveInfinitePayHandle();
          if (!handle) {
            infinitePayWarning =
              "Venda registrada! Cadastre sua InfiniteTag em Paleta & Alertas para gerar link automático.";
          } else {
            const origin = resolvePublicOrigin(req);
            const redirectUrl = `${origin}/?pagamento=infinitepay&order_nsu=${encodeURIComponent(code)}`;
            const webhookSecret = getInfinitePayWebhookSecret();
            const webhookUrl =
              origin.startsWith("https://") && webhookSecret
                ? `${origin}/api/webhooks/infinitepay?key=${encodeURIComponent(webhookSecret)}`
                : undefined;

            // If discount applied, charge single consolidated line with exact net total so InfinitePay matches 100%
            const checkoutItems =
              discount > 0
                ? [
                    {
                      quantity: 1,
                      price: Math.round(netTotal * 100),
                      description: `Pedido PDV ${code} (${items.reduce((s, it) => s + it.quantity, 0)} itens c/ desconto)`,
                    },
                  ]
                : items.map((it) => ({
                    quantity: it.quantity,
                    price: Math.round(it.unitPrice * 100),
                    description: it.title.slice(0, 120),
                  }));

            const ipPayload: Record<string, unknown> = {
              handle,
              order_nsu: code,
              redirect_url: redirectUrl,
              items: checkoutItems,
            };
            if (webhookUrl) ipPayload.webhook_url = webhookUrl;

            const endpoints = [
              "https://api.infinitepay.io/invoices/public/checkout/links",
              "https://api.checkout.infinitepay.io/links",
            ];
            for (const endpoint of endpoints) {
              try {
                const controller = new AbortController();
                const timer = setTimeout(() => controller.abort(), 10_000);
                const apiRes = await fetch(endpoint, {
                  method: "POST",
                  headers: buildInfinitePayHeaders(),
                  body: JSON.stringify(ipPayload),
                  signal: controller.signal,
                });
                clearTimeout(timer);
                if (!apiRes.ok) continue;
                const data = (await apiRes.json().catch(() => ({}))) as {
                  url?: string;
                  checkout_url?: string;
                  link?: string;
                };
                const candidate = data.url || data.checkout_url || data.link;
                if (typeof candidate === "string" && candidate.startsWith("https://")) {
                  paymentUrl = candidate;
                  break;
                }
              } catch {
                // try next endpoint
              }
            }

            if (paymentUrl) {
              await pool.query(
                `UPDATE orders SET payment_url = $1 WHERE code = $2`,
                [paymentUrl, code]
              );
            } else {
              infinitePayWarning =
                "Venda registrada no PDV, mas a InfinitePay não respondeu agora. Confira sua InfiniteTag ou cobre pela maquininha.";
            }
          }
        }

        const inserted = await pool.query<OrderDbRow>(
          `SELECT * FROM orders WHERE code = $1 LIMIT 1`,
          [code]
        );
        const mapped = inserted.rows[0] ? mapOrderDbRow(inserted.rows[0]) : undefined;

        res.status(201).json({
          ok: true,
          code,
          total: netTotal,
          discount,
          changeAmount,
          paymentUrl,
          infinitePayWarning,
          order: mapped,
        });
      } catch (err) {
        console.error("POST /api/admin/pdv/sale failed:", err);
        res.status(500).json({ ok: false, error: "Não foi possível registrar a venda no banco Neon." });
      }
    }
  );

  // Admin: Today's PDV cash register summary & recent sales
  router.get(
    "/admin/pdv/today",
    requireAdmin,
    async (_req: Request, res: Response) => {
      if (!isDatabaseConfigured()) {
        res.status(503).json({ error: "Banco Neon não configurado." });
        return;
      }
      try {
        await ensureSchema();
        const pool = getPool();
        const [recentRes, summaryRes] = await Promise.all([
          pool.query<OrderDbRow>(
            `
            SELECT *
            FROM orders
            WHERE delivery_method = 'presencial_pdv'
            ORDER BY created_at DESC
            LIMIT 30
            `
          ),
          pool.query<{
            payment: string;
            cnt: string;
            sum_total: string;
          }>(
            `
            SELECT payment, COUNT(*)::text AS cnt, COALESCE(SUM(total), 0)::text AS sum_total
            FROM orders
            WHERE delivery_method = 'presencial_pdv'
              AND order_status <> 'cancelado'
              AND created_at >= date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo'
            GROUP BY payment
            `
          ),
        ]);

        const byPayment: Record<string, { count: number; total: number }> = {};
        let todayTotal = 0;
        let todayCount = 0;
        for (const row of summaryRes.rows) {
          const count = Number(row.cnt) || 0;
          const total = Number(row.sum_total) || 0;
          byPayment[row.payment] = { count, total };
          todayTotal += total;
          todayCount += count;
        }

        res.json({
          todayTotal: Math.round(todayTotal * 100) / 100,
          todayCount,
          byPayment,
          sales: recentRes.rows.map(mapOrderDbRow),
        });
      } catch (err) {
        console.error("GET /api/admin/pdv/today failed:", err);
        res.status(500).json({ error: "Falha ao carregar resumo do PDV." });
      }
    }
  );

  // Admin: Neon Postgres real-time health, storage usage & safe error diagnostics
  router.get(
    "/admin/neon-diagnostics",
    requireAdmin,
    async (_req: Request, res: Response) => {
      const dbEnv = getDatabaseUrlDiagnostics();
      if (!dbEnv.configured) {
        res.status(503).json({
          ok: false,
          configured: false,
          sourceEnv: dbEnv.sourceEnv,
          host: null,
          code: dbEnv.sourceEnv ? "invalid_url" : "unconfigured",
          title: dbEnv.sourceEnv
            ? `Variável ${dbEnv.sourceEnv} está com formato inválido`
            : "DATABASE_URL não encontrada no ambiente de Produção",
          hint: dbEnv.sourceEnv
            ? `A variável ${dbEnv.sourceEnv} existe na Vercel, mas não contém um endereço postgresql:// válido. Copie a Connection String inteira no Neon e salve novamente na Vercel (marque Production) e clique em Redeploy.`
            : "A variável DATABASE_URL não chegou neste ambiente. Na Vercel (Settings → Environment Variables), confira se DATABASE_URL está marcada para Production e faça Redeploy sem cache.",
        });
        return;
      }

      const started = Date.now();
      try {
        const { sizeRes, countsRes, mediaRes } = await withNeonPoolRetry(
          async () => {
            const pool = getPool();
            const [sRes, cRes, mRes] = await Promise.all([
              pool.query<{ db_bytes: string }>(
                `SELECT pg_database_size(current_database())::text AS db_bytes`
              ),
              pool.query<{
                products_cnt: string;
                orders_cnt: string;
                customers_cnt: string;
                carts_cnt: string;
              }>(
                `
                SELECT
                  (SELECT COUNT(*) FROM products)::text AS products_cnt,
                  (SELECT COUNT(*) FROM orders)::text AS orders_cnt,
                  (SELECT COUNT(*) FROM customer_profiles)::text AS customers_cnt,
                  (SELECT COUNT(*) FROM abandoned_carts)::text AS carts_cnt
                `
              ),
              pool.query<{ media_cnt: string; media_bytes: string }>(
                `
                SELECT
                  COUNT(*)::text AS media_cnt,
                  COALESCE(SUM(byte_size), 0)::text AS media_bytes
                FROM media_assets
                WHERE ready = true
                `
              ),
            ]);
            return { sizeRes: sRes, countsRes: cRes, mediaRes: mRes };
          }
        );

        const latencyMs = Date.now() - started;
        const dbBytes = Number(sizeRes.rows[0]?.db_bytes || 0);
        const mediaBytes = Number(mediaRes.rows[0]?.media_bytes || 0);
        const c = countsRes.rows[0];

        res.json({
          ok: true,
          configured: true,
          sourceEnv: dbEnv.sourceEnv,
          host: dbEnv.host,
          latencyMs,
          dbSizeMb: Math.round((dbBytes / (1024 * 1024)) * 10) / 10,
          freeLimitMb: 512,
          mediaSizeMb: Math.round((mediaBytes / (1024 * 1024)) * 10) / 10,
          counts: {
            products: Number(c?.products_cnt || 0),
            orders: Number(c?.orders_cnt || 0),
            customers: Number(c?.customers_cnt || 0),
            abandonedCarts: Number(c?.carts_cnt || 0),
            mediaAssets: Number(mediaRes.rows[0]?.media_cnt || 0),
          },
          checkedAt: new Date().toISOString(),
        });
      } catch (err) {
        console.error("GET /api/admin/neon-diagnostics failed:", err);
        const diag = classifyNeonError(err);
        res.status(503).json({
          ok: false,
          configured: true,
          sourceEnv: dbEnv.sourceEnv,
          host: dbEnv.host,
          pgCode: diag.pgCode,
          latencyMs: Date.now() - started,
          code: diag.code,
          title: diag.title,
          hint: diag.hint,
          checkedAt: new Date().toISOString(),
        });
      }
    }
  );

  // Admin: 1-click full JSON backup of Neon data (catalog, brand, orders, customers, pricing & finance)
  router.get(
    "/admin/backup-export",
    requireAdmin,
    async (_req: Request, res: Response) => {
      if (!isDatabaseConfigured()) {
        res.status(503).json({ error: "Banco Neon não configurado neste ambiente." });
        return;
      }

      try {
        await ensureSchema();
        const pool = getPool();
        const [
          productsRes,
          brandRes,
          ordersRes,
          customersRes,
          cartsRes,
          newsletterRes,
          messagesRes,
          adminStateRes,
        ] = await Promise.all([
          pool.query(`SELECT * FROM products ORDER BY sort_order ASC, created_at DESC`),
          pool.query(`SELECT * FROM brand_settings`),
          pool.query(`SELECT * FROM orders ORDER BY created_at DESC LIMIT 2000`),
          pool.query(`SELECT * FROM customer_profiles ORDER BY updated_at DESC LIMIT 2000`),
          pool.query(`SELECT * FROM abandoned_carts ORDER BY updated_at DESC LIMIT 500`),
          pool.query(`SELECT * FROM newsletter_subscribers ORDER BY created_at DESC LIMIT 2000`),
          pool.query(`SELECT * FROM contact_messages ORDER BY created_at DESC LIMIT 1000`),
          pool.query(`SELECT key, payload_json, updated_at FROM neubas_admin_state`),
        ]);

        const backup = {
          app: "Neubas Confeitaria Artesanal",
          source: "neon-postgres",
          exportedAt: new Date().toISOString(),
          counts: {
            products: productsRes.rows.length,
            orders: ordersRes.rows.length,
            customers: customersRes.rows.length,
            abandonedCarts: cartsRes.rows.length,
            newsletterSubscribers: newsletterRes.rows.length,
            contactMessages: messagesRes.rows.length,
            adminModules: adminStateRes.rows.length,
          },
          data: {
            products: productsRes.rows,
            brandSettings: brandRes.rows,
            orders: ordersRes.rows,
            customerProfiles: customersRes.rows,
            abandonedCarts: cartsRes.rows,
            newsletterSubscribers: newsletterRes.rows,
            contactMessages: messagesRes.rows,
            adminState: adminStateRes.rows,
          },
        };

        const dateStamp = new Date().toISOString().slice(0, 10);
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.setHeader(
          "Content-Disposition",
          `attachment; filename="neubas-backup-neon-${dateStamp}.json"`
        );
        res.status(200).send(JSON.stringify(backup, null, 2));
      } catch (err) {
        console.error("GET /api/admin/backup-export failed:", err);
        const diag = classifyNeonError(err);
        res.status(503).json({
          error: `${diag.title}. ${diag.hint}`,
        });
      }
    }
  );

  // Admin: Cloudinary direct upload config (supports server-signed env vars OR admin-saved unsigned preset)
  router.post(
    "/admin/cloudinary-upload-config",
    requireAdmin,
    async (_req: Request, res: Response) => {
      const envCloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim() || "";
      const envApiKey = process.env.CLOUDINARY_API_KEY?.trim() || "";
      const envApiSecret = process.env.CLOUDINARY_API_SECRET?.trim() || "";

      if (envCloudName && envApiKey && envApiSecret) {
        const timestamp = Math.floor(Date.now() / 1000);
        const folder = "neubas";
        const signatureBase = `folder=${folder}&timestamp=${timestamp}${envApiSecret}`;
        const signature = crypto
          .createHash("sha1")
          .update(signatureBase)
          .digest("hex");

        res.json({
          configured: true,
          mode: "signed",
          cloudName: envCloudName,
          apiKey: envApiKey,
          timestamp,
          folder,
          signature,
        });
        return;
      }

      if (isDatabaseConfigured()) {
        try {
          await ensureSchema();
          const pool = getPool();
          const brandRes = await pool.query<BrandRow>(
            `SELECT logo_url, app_icon_url, brand_name, infinite_pay_handle, store_config_json FROM brand_settings WHERE id = 'default' LIMIT 1`
          );
          const brand = mapBrandRow(brandRes.rows[0]);
          const cloudName = brand.cloudinary?.cloudName?.trim() || "";
          const uploadPreset = brand.cloudinary?.uploadPreset?.trim() || "";
          if (cloudName && uploadPreset) {
            res.json({
              configured: true,
              mode: "unsigned",
              cloudName,
              uploadPreset,
              folder: "neubas",
            });
            return;
          }
        } catch (err) {
          console.error("POST /api/admin/cloudinary-upload-config failed:", err);
        }
      }

      res.json({ configured: false });
    }
  );

  // Admin: Free Neon storage space by deleting all videos or unreferenced media assets
  router.post(
    "/admin/neon-cleanup-media",
    requireAdmin,
    express.json({ limit: "16kb" }),
    async (req: Request, res: Response) => {
      if (!isDatabaseConfigured()) {
        res.status(503).json({ error: "Banco Neon não configurado neste ambiente." });
        return;
      }

      const mode =
        req.body?.mode === "all_videos"
          ? "all_videos"
          : req.body?.mode === "unused_media"
            ? "unused_media"
            : null;

      if (!mode) {
        res.status(400).json({ error: "Modo de limpeza inválido." });
        return;
      }

      try {
        await ensureSchema();
        const pool = getPool();
        let deletedCount = 0;
        let freedBytes = 0;

        if (mode === "all_videos") {
          const videosRes = await pool.query<{ id: string; byte_size: string }>(
            `SELECT id, COALESCE(byte_size, 0)::text AS byte_size FROM media_assets WHERE mime_type LIKE 'video/%'`
          );
          const videoIds = videosRes.rows.map((r) => r.id);
          freedBytes = videosRes.rows.reduce(
            (sum, r) => sum + (Number(r.byte_size) || 0),
            0
          );

          // Detach Neon video URLs from products & orders (keep photos & external links intact)
          await pool.query(
            `UPDATE products SET video_url = NULL, updated_at = now() WHERE video_url LIKE '/api/media/%'`
          );
          await pool.query(
            `UPDATE orders SET video_url = NULL WHERE video_url LIKE '/api/media/%'`
          );

          if (videoIds.length > 0) {
            const delRes = await pool.query(
              `DELETE FROM media_assets WHERE mime_type LIKE 'video/%'`
            );
            deletedCount = delRes.rowCount ?? videoIds.length;
          }
        } else {
          // unused_media: keep every /api/media/<uuid> currently referenced by products, orders, or brand_settings
          const [prodUrlsRes, brandUrlsRes, orderUrlsRes] = await Promise.all([
            pool.query<{ image_url: string | null; video_url: string | null }>(
              `SELECT image_url, video_url FROM products`
            ),
            pool.query<{
              logo_url: string | null;
              app_icon_url: string | null;
              store_config_json: unknown;
            }>(
              `SELECT logo_url, app_icon_url, store_config_json FROM brand_settings`
            ),
            pool.query<{ video_url: string | null; external_payment_json: unknown }>(
              `SELECT video_url, external_payment_json FROM orders WHERE video_url LIKE '/api/media/%' OR external_payment_json IS NOT NULL`
            ),
          ]);

          const usedIds = new Set<string>();
          const collectFromText = (text: string | null | undefined) => {
            if (!text) return;
            const matches = text.matchAll(/\/api\/media\/([0-9a-f-]{36})/gi);
            for (const m of matches) {
              if (m[1]) usedIds.add(m[1].toLowerCase());
            }
          };

          for (const row of prodUrlsRes.rows) {
            collectFromText(row.image_url);
            collectFromText(row.video_url);
          }
          for (const row of orderUrlsRes.rows) {
            collectFromText(row.video_url);
            if (row.external_payment_json) {
              collectFromText(JSON.stringify(row.external_payment_json));
            }
          }
          for (const row of brandUrlsRes.rows) {
            collectFromText(row.logo_url);
            collectFromText(row.app_icon_url);
            if (row.store_config_json) {
              collectFromText(JSON.stringify(row.store_config_json));
            }
          }

          const allMediaRes = await pool.query<{ id: string; byte_size: string }>(
            `SELECT id, COALESCE(byte_size, 0)::text AS byte_size FROM media_assets`
          );
          const orphanIds: string[] = [];
          for (const row of allMediaRes.rows) {
            if (!usedIds.has(row.id.toLowerCase())) {
              orphanIds.push(row.id);
              freedBytes += Number(row.byte_size) || 0;
            }
          }

          if (orphanIds.length > 0) {
            const delRes = await pool.query(
              `DELETE FROM media_assets WHERE id = ANY($1::text[])`,
              [orphanIds]
            );
            deletedCount = delRes.rowCount ?? orphanIds.length;
          }
        }

        // Best-effort VACUUM to reclaim space quickly (ignore if Neon restricts VACUUM inside transaction/role)
        await pool.query(`VACUUM media_chunks`).catch(() => {});
        await pool.query(`VACUUM media_assets`).catch(() => {});

        const sizeRes = await pool
          .query<{ db_bytes: string }>(
            `SELECT pg_database_size(current_database())::text AS db_bytes`
          )
          .catch(() => ({ rows: [{ db_bytes: "0" }] }));
        const remainingDbMb =
          Math.round(((Number(sizeRes.rows[0]?.db_bytes || 0)) / (1024 * 1024)) * 10) /
          10;

        res.json({
          ok: true,
          mode,
          deletedCount,
          freedMb: Math.round((freedBytes / (1024 * 1024)) * 10) / 10,
          remainingDbMb,
        });
      } catch (err) {
        console.error("POST /api/admin/neon-cleanup-media failed:", err);
        const diag = classifyNeonError(err);
        res.status(503).json({
          ok: false,
          error: `${diag.title}. ${diag.hint}`,
          code: diag.code,
        });
      }
    }
  );

  // Admin: List image assets currently stored inside Neon media_assets (for 1-click Cloudinary migration)
  router.get(
    "/admin/neon-media-images",
    requireAdmin,
    async (_req: Request, res: Response) => {
      if (!isDatabaseConfigured()) {
        res.status(503).json({ error: "Banco Neon não configurado neste ambiente." });
        return;
      }

      try {
        await ensureSchema();
        const pool = getPool();
        const result = await pool.query<{
          id: string;
          mime_type: string;
          byte_size: string;
        }>(
          `
          SELECT id, mime_type, COALESCE(byte_size, 0)::text AS byte_size
          FROM media_assets
          WHERE mime_type LIKE 'image/%' AND ready = true
          ORDER BY created_at ASC
          `
        );

        const images = result.rows.map((row) => ({
          id: row.id,
          url: `/api/media/${row.id}`,
          mimeType: row.mime_type,
          byteSize: Number(row.byte_size) || 0,
        }));
        const totalBytes = images.reduce((sum, img) => sum + img.byteSize, 0);

        res.json({
          ok: true,
          images,
          totalCount: images.length,
          totalMb: Math.round((totalBytes / (1024 * 1024)) * 10) / 10,
        });
      } catch (err) {
        console.error("GET /api/admin/neon-media-images failed:", err);
        res.status(500).json({
          error: "Não foi possível listar as imagens salvas no Neon.",
        });
      }
    }
  );

  // Admin: Replace a Neon /api/media/<uuid> reference with its new Cloudinary URL across all tables & delete Neon blob
  router.post(
    "/admin/replace-media-url",
    requireAdmin,
    express.json({ limit: "8kb" }),
    async (req: Request, res: Response) => {
      if (!isDatabaseConfigured()) {
        res.status(503).json({ error: "Banco Neon não configurado neste ambiente." });
        return;
      }

      const oldUrl = cleanString(req.body?.oldUrl, 120);
      const newUrl = cleanString(req.body?.newUrl, 600);
      const mediaMatch = oldUrl.match(
        /^\/api\/media\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i
      );
      if (!mediaMatch?.[1]) {
        res.status(400).json({ error: "URL antiga de mídia Neon inválida." });
        return;
      }

      let validNewUrl = "";
      try {
        const parsed = new URL(newUrl);
        if (
          parsed.protocol === "https:" &&
          parsed.hostname.toLowerCase() === "res.cloudinary.com"
        ) {
          validNewUrl = parsed.toString();
        }
      } catch {
        // invalid URL
      }

      if (!validNewUrl) {
        res.status(400).json({ error: "URL nova do Cloudinary inválida." });
        return;
      }

      const mediaId = mediaMatch[1];

      try {
        await ensureSchema();
        const pool = getPool();

        const [prodRes, brandLogoRes, brandIconRes] = await Promise.all([
          pool.query(
            `UPDATE products SET image_url = $2, updated_at = now() WHERE image_url = $1`,
            [oldUrl, validNewUrl]
          ),
          pool.query(
            `UPDATE brand_settings SET logo_url = $2, updated_at = now() WHERE logo_url = $1`,
            [oldUrl, validNewUrl]
          ),
          pool.query(
            `UPDATE brand_settings SET app_icon_url = $2, updated_at = now() WHERE app_icon_url = $1`,
            [oldUrl, validNewUrl]
          ),
        ]);

        // Also update any embedded references inside store_config_json or orders.external_payment_json
        await pool.query(
          `
          UPDATE brand_settings
          SET store_config_json = REPLACE(store_config_json::text, $1, $2)::jsonb,
              updated_at = now()
          WHERE store_config_json IS NOT NULL
            AND store_config_json::text LIKE $3
          `,
          [oldUrl, validNewUrl, `%${oldUrl}%`]
        );

        await pool.query(
          `
          UPDATE orders
          SET external_payment_json = REPLACE(external_payment_json::text, $1, $2)::jsonb
          WHERE external_payment_json IS NOT NULL
            AND external_payment_json::text LIKE $3
          `,
          [oldUrl, validNewUrl, `%${oldUrl}%`]
        );

        await pool.query(`DELETE FROM media_assets WHERE id = $1`, [mediaId]);

        res.json({
          ok: true,
          replacedInProducts: prodRes.rowCount ?? 0,
          replacedInBrand:
            (brandLogoRes.rowCount ?? 0) + (brandIconRes.rowCount ?? 0),
        });
      } catch (err) {
        console.error("POST /api/admin/replace-media-url failed:", err);
        res.status(500).json({
          error: "Não foi possível trocar a referência da imagem no Neon.",
        });
      }
    }
  );

  // Admin: Import an order received via WhatsApp text & auto-register/update customer profile
  router.post(
    "/admin/orders/import-whatsapp",
    requireAdmin,
    express.json({ limit: "64kb" }),
    async (req: Request, res: Response) => {
      if (!isDatabaseConfigured()) {
        res.status(503).json({
          ok: false,
          error: "Banco Neon não configurado neste ambiente.",
        });
        return;
      }

      const body = (req.body ?? {}) as Record<string, unknown>;
      const rawCode = cleanString(body.code, 32).toUpperCase().replace(/[^A-Z0-9_-]/g, "");
      const code =
        rawCode && SAFE_ID_RE.test(rawCode)
          ? rawCode
          : `NB${crypto.randomBytes(3).toString("hex").toUpperCase()}`;

      const customer = (body.customer ?? {}) as Record<string, unknown>;
      const customerName = cleanString(customer.name, 120);
      if (!customerName) {
        res.status(400).json({ ok: false, error: "Informe o nome do cliente." });
        return;
      }
      const customerEmail = cleanString(customer.email, 160).toLowerCase();
      const customerWhatsapp = cleanString(customer.whatsapp, 40);
      const customerCep = cleanString(customer.cep, 20);
      const customerNumber = cleanString(customer.number, 40);
      const customerAddress = cleanString(customer.address, 300);

      const rawItems = Array.isArray(body.items) ? body.items : [];
      const sanitizedItems: {
        id: string;
        kind: "product";
        title: string;
        subtitle?: string;
        quantity: number;
        unitPrice: number;
      }[] = [];

      for (let idx = 0; idx < rawItems.length && sanitizedItems.length < 60; idx++) {
        const entry = rawItems[idx];
        if (!entry || typeof entry !== "object") continue;
        const obj = entry as Record<string, unknown>;
        const title = cleanString(obj.title, 160);
        const quantity = Math.max(1, Math.min(99, Math.floor(Number(obj.quantity) || 1)));
        const unitPrice = Math.max(0, Math.round((Number(obj.unitPrice) || 0) * 100) / 100);
        const notes = cleanString(obj.notes, 300);
        if (!title) continue;
        sanitizedItems.push({
          id: `wa-item-${idx + 1}`,
          kind: "product",
          title,
          subtitle: notes || undefined,
          quantity,
          unitPrice,
        });
      }

      if (sanitizedItems.length === 0) {
        res.status(400).json({ ok: false, error: "Inclua pelo menos 1 item no pedido." });
        return;
      }

      const computedSubtotal =
        Math.round(
          sanitizedItems.reduce((sum, it) => sum + it.quantity * it.unitPrice, 0) * 100
        ) / 100;
      const shipping = Math.max(
        0,
        Math.min(1000, Math.round((Number(body.shipping) || 0) * 100) / 100)
      );
      const total =
        computedSubtotal > 0
          ? Math.round((computedSubtotal + shipping) * 100) / 100
          : Math.max(0, Math.round((Number(body.total) || 0) * 100) / 100);

      const deliveryZoneRaw = cleanString(body.deliveryZone, 24).toLowerCase();
      const deliveryZone =
        deliveryZoneRaw === "es" || deliveryZoneRaw === "brasil"
          ? deliveryZoneRaw
          : "pinheiros";
      const deliveryMethod =
        cleanString(body.deliveryMethod, 120) || "Importado do WhatsApp";
      const scheduledDate = /^\d{4}-\d{2}-\d{2}$/.test(cleanString(body.scheduledDate, 16))
        ? cleanString(body.scheduledDate, 16)
        : null;
      const scheduledWindow = cleanString(body.scheduledWindow, 120) || null;
      const payment =
        cleanString(body.payment, 80) || "InfinitePay (Pix ou Cartão online)";
      const rawImportPayStatus = cleanString(body.paymentStatus, 24);
      const paymentStatus =
        rawImportPayStatus === "paid"
          ? "paid"
          : rawImportPayStatus === "awaiting_payment"
            ? "awaiting_payment"
            : "pending";
      const paymentUrlRaw = cleanString(body.paymentUrl, 500);
      const paymentUrl = paymentUrlRaw.startsWith("https://") ? paymentUrlRaw : null;
      const orderStatusRaw = cleanString(body.orderStatus, 32);
      const orderStatus = VALID_ORDER_STATUSES.has(orderStatusRaw)
        ? orderStatusRaw
        : "novo";
      const whatsappSummary = cleanString(body.whatsappSummary, 4000);

      try {
        await ensureSchema();
        const pool = getPool();

        // 1. Auto-link or create customer profile in customer_profiles (by email or phone)
        let linkedFirebaseUid: string | null = null;
        let customerAction: "created" | "updated" | "linked_google" = "created";
        const phoneDigits = customerWhatsapp.replace(/\D/g, "");

        let existingCustomer: {
          firebase_uid: string;
          name: string;
          email: string;
          whatsapp: string;
          cep: string;
          number: string;
          address: string;
        } | undefined;

        if (customerEmail) {
          const r = await pool.query<typeof existingCustomer & object>(
            `SELECT firebase_uid, name, email, whatsapp, cep, number, address
             FROM customer_profiles
             WHERE LOWER(email) = LOWER($1)
             ORDER BY (CASE WHEN firebase_uid LIKE 'wa:%' THEN 1 ELSE 0 END) ASC, updated_at DESC
             LIMIT 1`,
            [customerEmail]
          );
          existingCustomer = r.rows[0];
        }

        if (!existingCustomer && phoneDigits.length >= 10) {
          const r = await pool.query<typeof existingCustomer & object>(
            `SELECT firebase_uid, name, email, whatsapp, cep, number, address
             FROM customer_profiles
             WHERE regexp_replace(whatsapp, '\\D', '', 'g') = $1
             ORDER BY (CASE WHEN firebase_uid LIKE 'wa:%' THEN 1 ELSE 0 END) ASC, updated_at DESC
             LIMIT 1`,
            [phoneDigits]
          );
          existingCustomer = r.rows[0];
        }

        if (existingCustomer) {
          linkedFirebaseUid = existingCustomer.firebase_uid;
          customerAction = existingCustomer.firebase_uid.startsWith("wa:")
            ? "updated"
            : "linked_google";
          await pool.query(
            `
            UPDATE customer_profiles
            SET name = COALESCE(NULLIF($2, ''), name),
                email = COALESCE(NULLIF($3, ''), email),
                whatsapp = COALESCE(NULLIF($4, ''), whatsapp),
                cep = COALESCE(NULLIF($5, ''), cep),
                number = COALESCE(NULLIF($6, ''), number),
                address = COALESCE(NULLIF($7, ''), address),
                updated_at = now()
            WHERE firebase_uid = $1
            `,
            [
              existingCustomer.firebase_uid,
              customerName,
              customerEmail,
              customerWhatsapp,
              customerCep,
              customerNumber,
              customerAddress,
            ]
          );
        } else if (customerEmail || phoneDigits.length >= 8) {
          linkedFirebaseUid = customerEmail
            ? `wa:${customerEmail}`
            : `wa:tel:${phoneDigits}`;
          customerAction = "created";
          await pool.query(
            `
            INSERT INTO customer_profiles (firebase_uid, name, email, whatsapp, cep, number, address, updated_at)
            VALUES ($1, $2, $3, $4, $5, $6, $7, now())
            ON CONFLICT (firebase_uid) DO UPDATE SET
              name = EXCLUDED.name,
              email = COALESCE(NULLIF(EXCLUDED.email, ''), customer_profiles.email),
              whatsapp = COALESCE(NULLIF(EXCLUDED.whatsapp, ''), customer_profiles.whatsapp),
              cep = COALESCE(NULLIF(EXCLUDED.cep, ''), customer_profiles.cep),
              number = COALESCE(NULLIF(EXCLUDED.number, ''), customer_profiles.number),
              address = COALESCE(NULLIF(EXCLUDED.address, ''), customer_profiles.address),
              updated_at = now()
            `,
            [
              linkedFirebaseUid,
              customerName,
              customerEmail,
              customerWhatsapp,
              customerCep,
              customerNumber,
              customerAddress,
            ]
          );
        }

        // 2. Insert or update order record
        const existingOrderRes = await pool.query<{ code: string }>(
          `SELECT code FROM orders WHERE UPPER(code) = $1 LIMIT 1`,
          [code]
        );
        const action: "created" | "updated" =
          existingOrderRes.rows.length > 0 ? "updated" : "created";

        const savedOrderRes = await pool.query<OrderDbRow>(
          `
          INSERT INTO orders (
            code, firebase_uid, customer_name, customer_email, customer_whatsapp,
            customer_cep, customer_number, customer_address,
            payment, subtotal, shipping, total, delivery_zone, delivery_method,
            scheduled_date, scheduled_window, payment_status, payment_url,
            order_status, whatsapp_summary, items_json
          )
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21)
          ON CONFLICT (code) DO UPDATE SET
            firebase_uid = COALESCE(orders.firebase_uid, EXCLUDED.firebase_uid),
            customer_name = EXCLUDED.customer_name,
            customer_email = COALESCE(NULLIF(EXCLUDED.customer_email, ''), orders.customer_email),
            customer_whatsapp = COALESCE(NULLIF(EXCLUDED.customer_whatsapp, ''), orders.customer_whatsapp),
            customer_cep = COALESCE(NULLIF(EXCLUDED.customer_cep, ''), orders.customer_cep),
            customer_number = COALESCE(NULLIF(EXCLUDED.customer_number, ''), orders.customer_number),
            customer_address = COALESCE(NULLIF(EXCLUDED.customer_address, ''), orders.customer_address),
            payment = EXCLUDED.payment,
            subtotal = EXCLUDED.subtotal,
            shipping = EXCLUDED.shipping,
            total = EXCLUDED.total,
            delivery_zone = EXCLUDED.delivery_zone,
            delivery_method = EXCLUDED.delivery_method,
            scheduled_date = COALESCE(EXCLUDED.scheduled_date, orders.scheduled_date),
            scheduled_window = COALESCE(EXCLUDED.scheduled_window, orders.scheduled_window),
            payment_status = EXCLUDED.payment_status,
            payment_url = COALESCE(EXCLUDED.payment_url, orders.payment_url),
            order_status = EXCLUDED.order_status,
            whatsapp_summary = COALESCE(NULLIF(EXCLUDED.whatsapp_summary, ''), orders.whatsapp_summary),
            items_json = EXCLUDED.items_json,
            status_updated_at = now()
          RETURNING *
          `,
          [
            code,
            linkedFirebaseUid,
            customerName,
            customerEmail,
            customerWhatsapp,
            customerCep,
            customerNumber,
            customerAddress,
            payment,
            computedSubtotal,
            shipping,
            total,
            deliveryZone,
            deliveryMethod,
            scheduledDate,
            scheduledWindow,
            paymentStatus,
            paymentUrl,
            orderStatus,
            whatsappSummary,
            JSON.stringify(sanitizedItems),
          ]
        );

        res.status(action === "created" ? 201 : 200).json({
          ok: true,
          action,
          customerAction,
          order: mapOrderDbRow(savedOrderRes.rows[0]),
        });
      } catch (err) {
        console.error("POST /api/admin/orders/import-whatsapp failed:", err);
        const diag = classifyNeonError(err);
        res.status(503).json({
          ok: false,
          error: `${diag.title}. ${diag.hint}`,
        });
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
