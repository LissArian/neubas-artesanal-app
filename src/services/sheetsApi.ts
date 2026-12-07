import { SHEETS_URL, STORAGE_KEYS } from "../config/neubasConfig";
import { INITIAL_PRODUCTS } from "../data/initialProducts";
import type {
  BrandSettings,
  ContactMessagePayload,
  IllustrationKey,
  OrderRecord,
  Product,
  ProductCategory,
} from "../types/neubas";
import { isIdbMediaUrl, normalizeExternalMediaUrl } from "./mediaStore";
import {
  fetchNeonBootstrap,
  postMessageToNeon,
  postNewsletterToNeon,
  postOrderToNeon,
} from "./neonApi";

const VALID_CATEGORIES: ProductCategory[] = [
  "Cookies",
  "Bolos & Bakes",
  "Patisserie",
  "Geleias & Doces de Tacho",
  "Direto da Fazenda",
  "Linha Fitness",
  "Saladas de fruta",
];

/**
 * Prevents Google Sheets / CSV formula injection by prefixing cells that start
 * with formula trigger characters (=, +, -, @, tab, CR).
 */
export function sanitizeForSheets(value: unknown): string {
  const str = String(value ?? "").trim();
  if (!str) return "";
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

function normalizeCategory(raw: unknown): ProductCategory {
  const s = String(raw ?? "").trim().toLowerCase();
  if (s.includes("geleia") || s.includes("tacho") || s.includes("abóbora") || s.includes("mamão")) {
    return "Geleias & Doces de Tacho";
  }
  if (s.includes("fazenda") || s.includes("leite de vaca")) {
    return "Direto da Fazenda";
  }
  if (
    s.includes("fit") ||
    s.includes("zero") ||
    s.includes("diabet") ||
    s.includes("glúten") ||
    s.includes("gluten") ||
    s.includes("diet")
  ) {
    return "Linha Fitness";
  }
  if (s.includes("cookie") || s.includes("biscoito") || s.includes("sequilho") || s.includes("suspiro") || s.includes("casadinho")) {
    return "Cookies";
  }
  if (
    s.includes("bolo") ||
    s.includes("bake") ||
    s.includes("brownie") ||
    s.includes("bread")
  ) {
    return "Bolos & Bakes";
  }
  if (
    s.includes("patiss") ||
    s.includes("tarte") ||
    s.includes("choux") ||
    s.includes("éclair") ||
    s.includes("eclair") ||
    s.includes("macaron") ||
    s.includes("folhas") ||
    s.includes("pudim") ||
    s.includes("curau") ||
    s.includes("manjar") ||
    s.includes("sagu") ||
    s.includes("ambrosia")
  ) {
    return "Patisserie";
  }
  if (s.includes("salada") || s.includes("fruta") || s.includes("bowl")) {
    return "Saladas de fruta";
  }
  const exact = VALID_CATEGORIES.find((c) => c.toLowerCase() === s);
  return exact ?? "Cookies";
}

function defaultIllustrationForProduct(
  name: string,
  cat: ProductCategory
): IllustrationKey {
  const lower = name.toLowerCase();
  if (cat === "Geleias & Doces de Tacho") {
    if (lower.includes("morango")) return "patisserie-berry";
    if (lower.includes("limão") || lower.includes("limao")) return "patisserie-lemon";
    if (lower.includes("laranja") || lower.includes("abóbora") || lower.includes("abobora")) return "fruit-citrus";
    return "fruit-tropical";
  }
  if (cat === "Direto da Fazenda") {
    return "fruit-yogurt";
  }
  if (cat === "Linha Fitness") {
    if (lower.includes("brownie")) return "bake-brownie";
    if (lower.includes("bolo")) return "cake-laranja";
    return "cookie-belga";
  }
  if (cat === "Cookies") {
    if (lower.includes("red velvet")) return "cookie-red";
    if (lower.includes("pistache")) return "cookie-pistache";
    if (lower.includes("limão") || lower.includes("limao") || lower.includes("goiaba")) {
      return "cookie-limao";
    }
    if (lower.includes("doce de leite") || lower.includes("caramel")) {
      return "cookie-caramel";
    }
    return "cookie-belga";
  }
  if (cat === "Bolos & Bakes") {
    if (lower.includes("brownie")) return "bake-brownie";
    if (lower.includes("pistache")) return "cake-pistache";
    if (lower.includes("cinnamon") || lower.includes("roll")) return "bake-roll";
    return "cake-laranja";
  }
  if (cat === "Patisserie") {
    if (lower.includes("limão") || lower.includes("limao")) return "patisserie-lemon";
    if (lower.includes("folhas") || lower.includes("pudim") || lower.includes("arroz")) return "patisserie-mille";
    if (lower.includes("choux") || lower.includes("éclair") || lower.includes("eclair")) {
      return "patisserie-choux";
    }
    return "patisserie-berry";
  }
  if (lower.includes("iogurte") || lower.includes("granola")) return "fruit-yogurt";
  if (lower.includes("cítric") || lower.includes("laranja")) return "fruit-citrus";
  return "fruit-tropical";
}

function defaultAccentForProduct(name: string, cat: ProductCategory): string {
  const lower = name.toLowerCase();
  if (lower.includes("red velvet") || lower.includes("vermelha") || lower.includes("morango")) {
    return "#B81D38";
  }
  if (lower.includes("pistache") || lower.includes("limão") || lower.includes("limao")) {
    return "#1E5631";
  }
  if (lower.includes("cenoura") || lower.includes("laranja") || lower.includes("tropical")) {
    return "#F28C28";
  }
  if (lower.includes("éclair") || lower.includes("eclair") || lower.includes("ameixa")) {
    return "#5A2A45";
  }
  if (lower.includes("iogurte") || lower.includes("macaron") || lower.includes("goiaba")) {
    return "#E98A7B";
  }
  switch (cat) {
    case "Cookies":
      return "#C98A4B";
    case "Bolos & Bakes":
      return "#F28C28";
    case "Patisserie":
      return "#B81D38";
    case "Geleias & Doces de Tacho":
      return "#B81D38";
    case "Direto da Fazenda":
      return "#1E5631";
    case "Linha Fitness":
      return "#1E5631";
    case "Saladas de fruta":
      return "#7FA62B";
  }
}

/**
 * Maps known Google Sheet product IDs or product titles to our bundled studio
 * photos & looping MP4 reel videos when the sheet stores a non-hosted relative
 * path (like "img/cookie-tradicional.jpg") or empty video string.
 */
function resolveBundledFallbackMedia(
  id: string,
  name: string,
  cat: ProductCategory
): { image?: string; videoUrl?: string } {
  const lower = name.toLowerCase();

  if (id === "prod-001" || (cat === "Cookies" && lower.includes("tradicional"))) {
    return {
      image: "/src/assets/images/cookie_chocolate_belga_1796479998821.jpg",
      videoUrl: "/src/assets/videos/reel_cookie_belga.mp4",
    };
  }
  if (id === "prod-002" || lower.includes("red velvet")) {
    return {
      image: "/src/assets/images/cookie_red_velvet_1796480001192.jpg",
      videoUrl: "/src/assets/videos/reel_red_velvet.mp4",
    };
  }
  if (id === "prod-005" || (cat === "Bolos & Bakes" && lower.includes("pistache"))) {
    return {
      image: "/src/assets/images/bolo_pistache_morango_1796480000744.jpg",
      videoUrl: "/src/assets/videos/reel_bolo_pistache.mp4",
    };
  }
  if (id === "prod-007" || lower.includes("brownie")) {
    return {
      image: "/src/assets/images/brownie_doce_leite_1796480001302.jpg",
      videoUrl: "/src/assets/videos/reel_brownie_doce.mp4",
    };
  }
  if (id === "prod-009" || (lower.includes("tartelet") && lower.includes("vermelha"))) {
    return {
      image: "/src/assets/images/tartelete_frutas_vermelhas_1796480003367.jpg",
      videoUrl: "/src/assets/videos/reel_tartelete.mp4",
    };
  }
  if (id === "prod-013" || (cat === "Saladas de fruta" && lower.includes("tropical"))) {
    return {
      image: "/src/assets/images/salada_frutas_mel_1796480002818.jpg",
      videoUrl: "/src/assets/videos/reel_salada_frutas.mp4",
    };
  }

  return {};
}

function parseBool(val: unknown, fallback: boolean): boolean {
  if (typeof val === "boolean") return val;
  if (val === undefined || val === null || val === "") return fallback;
  const s = String(val).trim().toLowerCase();
  if (["false", "0", "nao", "não", "oculto", "no", "inativo"].includes(s)) {
    return false;
  }
  if (["true", "1", "sim", "ativo", "yes", "visivel", "visível"].includes(s)) {
    return true;
  }
  return fallback;
}

function normalizeRemoteProduct(
  raw: Record<string, unknown>,
  idx: number
): Product | null {
  const name = String(raw.name ?? raw.nome ?? raw.titulo ?? raw.produto ?? "").trim();
  if (!name) return null;

  const category = normalizeCategory(raw.cat ?? raw.category ?? raw.categoria ?? raw.tipo);
  const rawPrice = String(raw.price ?? raw.preco ?? raw.valor ?? "0")
    .replace("R$", "")
    .replace(",", ".")
    .trim();
  const price = Number(rawPrice);

  const pidNum = Number(raw.pid);
  const pid = Number.isFinite(pidNum) && pidNum > 0 ? pidNum : undefined;

  const id =
    String(raw.__backendId ?? raw.id ?? raw.codigo ?? raw.sku ?? "").trim() ||
    `sheet-${idx + 1}-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;

  const matchedSeed = INITIAL_PRODUCTS.find(
    (p) => p.id === id || p.name.toLowerCase() === name.toLowerCase()
  );
  const bundledFallback = resolveBundledFallbackMedia(id, name, category);

  const rawMedia = String(
    raw.img ?? raw.image ?? raw.imagem ?? raw.foto ?? raw.mediaUrl ?? raw.url ?? ""
  ).trim();
  const rawVideo = String(raw.videoUrl ?? raw.video ?? "").trim();
  const isVideoFile = /\.(mp4|webm|mov|m4v)(\?.*)?$/i.test(rawMedia);

  // Only keep safe remote HTTPS URLs or bundled /src/assets paths; ignore unhosted relative "img/..." strings
  const safeRemoteImage = isVideoFile
    ? undefined
    : normalizeExternalMediaUrl(rawMedia);
  const safeRemoteVideo = normalizeExternalMediaUrl(
    rawVideo || (isVideoFile ? rawMedia : "")
  );

  const image = safeRemoteImage ?? matchedSeed?.image ?? bundledFallback.image;
  const videoUrl = safeRemoteVideo ?? matchedSeed?.videoUrl ?? bundledFallback.videoUrl;

  const tag = String(raw.tag ?? raw.etiqueta ?? "").trim() || undefined;
  const hiddenFlag = raw.oculto !== undefined ? parseBool(raw.oculto, false) : false;
  const visible =
    raw.visible !== undefined
      ? parseBool(raw.visible, true)
      : raw.ativo !== undefined
      ? parseBool(raw.ativo, true)
      : !hiddenFlag;

  const tagImpliesReel = Boolean(
    tag && /destaque|mais vendido/i.test(tag)
  );
  const featuredReel =
    raw.featuredReel !== undefined
      ? parseBool(raw.featuredReel, Boolean(videoUrl))
      : raw.destaque !== undefined
      ? parseBool(raw.destaque, false)
      : raw.reel !== undefined
      ? parseBool(raw.reel, false)
      : matchedSeed?.featuredReel ?? Boolean(videoUrl || tagImpliesReel);

  return {
    id,
    pid,
    name,
    category,
    price: Number.isFinite(price) && price > 0 ? price : matchedSeed?.price ?? 18,
    weight: String(raw.weight ?? raw.peso ?? matchedSeed?.weight ?? "").trim() || undefined,
    tag,
    description:
      String(raw.descr ?? raw.description ?? raw.descricao ?? "").trim() ||
      matchedSeed?.description ||
      "Preparado artesanalmente na cozinha da Neubas com ingredientes selecionados.",
    image,
    videoUrl,
    illustration:
      matchedSeed?.illustration ?? defaultIllustrationForProduct(name, category),
    accentColor:
      String(raw.accentColor ?? raw.cor ?? "").trim() ||
      matchedSeed?.accentColor ||
      defaultAccentForProduct(name, category),
    featuredReel,
    visible,
  };
}

export function loadLocalProducts(): Product[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.PRODUCTS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return (parsed as Product[]).map((p) => {
          const seed = INITIAL_PRODUCTS.find((s) => s.id === p.id);
          const bundled = resolveBundledFallbackMedia(p.id, p.name, p.category);
          return {
            ...p,
            videoUrl: p.videoUrl || seed?.videoUrl || bundled.videoUrl,
            image: p.image || seed?.image || bundled.image,
          };
        });
      }
    }
  } catch {
    // fallback to seed catalog
  }
  return INITIAL_PRODUCTS;
}

export function saveLocalProducts(products: Product[]): void {
  try {
    localStorage.setItem(STORAGE_KEYS.PRODUCTS, JSON.stringify(products));
  } catch {
    // ignore storage quota errors
  }
}

export function loadBrandSettings(): BrandSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.BRAND);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as BrandSettings;
    return {
      ...parsed,
      logoUrl:
        parsed.logoUrl && (isIdbMediaUrl(parsed.logoUrl) || normalizeExternalMediaUrl(parsed.logoUrl))
          ? parsed.logoUrl
          : undefined,
      appIconUrl:
        parsed.appIconUrl &&
        (isIdbMediaUrl(parsed.appIconUrl) || normalizeExternalMediaUrl(parsed.appIconUrl))
          ? parsed.appIconUrl
          : undefined,
      brandName: parsed.brandName?.trim() || undefined,
    };
  } catch {
    return {};
  }
}

export function saveBrandSettings(settings: BrandSettings): void {
  try {
    localStorage.setItem(STORAGE_KEYS.BRAND, JSON.stringify(settings));
  } catch {
    // ignore storage quota errors
  }
}

export async function fetchProductsCatalog(): Promise<{
  products: Product[];
  brand?: BrandSettings;
  source: "neon" | "sheets" | "local";
  remoteCount?: number;
}> {
  // 1. Prefer live Neon Postgres backend (single source of truth across all devices)
  const neonData = await fetchNeonBootstrap();
  if (neonData?.configured) {
    saveLocalProducts(neonData.products);
    saveBrandSettings(neonData.brand);
    return {
      products: neonData.products,
      brand: neonData.brand,
      source: "neon",
      remoteCount: neonData.products.length,
    };
  }

  const previousLocal = loadLocalProducts();

  if (!SHEETS_URL.trim()) {
    saveLocalProducts(previousLocal);
    return {
      products: previousLocal,
      source: "local",
    };
  }

  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 8000);
    const res = await fetch(`${SHEETS_URL}?t=${Date.now()}`, {
      method: "GET",
      redirect: "follow",
      signal: controller.signal,
    });
    window.clearTimeout(timer);

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }

    const data: unknown = await res.json();
    const list: unknown[] = Array.isArray(data)
      ? data
      : data && typeof data === "object" && Array.isArray((data as Record<string, unknown>).products)
      ? ((data as Record<string, unknown>).products as unknown[])
      : data && typeof data === "object" && Array.isArray((data as Record<string, unknown>).produtos)
      ? ((data as Record<string, unknown>).produtos as unknown[])
      : data && typeof data === "object" && Array.isArray((data as Record<string, unknown>).data)
      ? ((data as Record<string, unknown>).data as unknown[])
      : [];

    const normalized = list
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
      .map((item, idx) => normalizeRemoteProduct(item, idx))
      .filter((p): p is Product => p !== null)
      .map((remoteProd) => {
        const prev = previousLocal.find((l) => l.id === remoteProd.id);
        return {
          ...remoteProd,
          videoUrl: prev?.videoUrl?.startsWith("idb://media/")
            ? prev.videoUrl
            : remoteProd.videoUrl,
          image: prev?.image?.startsWith("idb://media/")
            ? prev.image
            : remoteProd.image,
          featuredReel: prev?.videoUrl?.startsWith("idb://media/")
            ? prev.featuredReel
            : remoteProd.featuredReel,
        };
      });

    if (normalized.length > 0) {
      saveLocalProducts(normalized);
      return {
        products: normalized,
        source: "sheets",
        remoteCount: normalized.length,
      };
    }
  } catch {
    // gracefully fall back to offline Neubas catalog
  }

  saveLocalProducts(previousLocal);
  return { products: previousLocal, source: "local" };
}

async function postToSheets(payload: Record<string, unknown>): Promise<boolean> {
  if (!SHEETS_URL.trim()) return false;
  try {
    const res = await fetch(SHEETS_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      redirect: "follow",
      body: JSON.stringify(payload),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function submitOrderToBackend(order: OrderRecord): Promise<boolean> {
  const [neonResult, sheetsResult] = await Promise.allSettled([
    postOrderToNeon(order),
    postToSheets({
      aba: "Pedidos",
      sheet: "Pedidos",
      action: "pedido",
      codigo: sanitizeForSheets(order.code),
      data: order.createdAt,
      nome: sanitizeForSheets(order.customer.name),
      email: sanitizeForSheets(order.customer.email),
      whatsapp: sanitizeForSheets(order.customer.whatsapp),
      cep: sanitizeForSheets(order.customer.cep),
      numero: sanitizeForSheets(order.customer.number),
      endereco: sanitizeForSheets(order.customer.address),
      pagamento: sanitizeForSheets(order.payment),
      subtotal: order.subtotal,
      frete: order.shipping,
      total: order.total,
      resumo: sanitizeForSheets(order.whatsappSummary),
      itens: order.items.map((item) => ({
        titulo: sanitizeForSheets(item.title),
        tipo: item.type,
        quantidade: item.quantity,
        precoUnitario: item.unitPrice,
        detalhes: sanitizeForSheets(item.subtitle),
        recado: sanitizeForSheets(item.basketDetails?.cardMessage ?? ""),
      })),
    }),
  ]);
  const neonSaved = neonResult.status === "fulfilled" && neonResult.value;
  const sheetsSaved = sheetsResult.status === "fulfilled" && sheetsResult.value;
  const synced = neonSaved || sheetsSaved;

  // Store minimized order history locally (avoid duplicating sensitive address/email unnecessarily)
  try {
    const existingRaw = localStorage.getItem(STORAGE_KEYS.ORDERS);
    const existing: OrderRecord[] = existingRaw ? JSON.parse(existingRaw) : [];
    const safeOrder: OrderRecord = {
      ...order,
      syncedToSheets: synced,
      customer: {
        name: order.customer.name,
        email: "",
        whatsapp: "",
        cep: "",
        number: "",
        address: "",
      },
    };
    const next = [safeOrder, ...existing].slice(0, 15);
    localStorage.setItem(STORAGE_KEYS.ORDERS, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }

  return synced;
}

export async function submitContactMessage(
  msg: ContactMessagePayload
): Promise<boolean> {
  const [neonResult, sheetsResult] = await Promise.allSettled([
    postMessageToNeon(msg),
    postToSheets({
      aba: "Mensagens",
      sheet: "Mensagens",
      action: "mensagem",
      nome: sanitizeForSheets(msg.name),
      contato: sanitizeForSheets(msg.contact),
      assunto: sanitizeForSheets(msg.subject),
      mensagem: sanitizeForSheets(msg.message),
      data: msg.createdAt,
    }),
  ]);
  const neonSaved = neonResult.status === "fulfilled" && neonResult.value;
  const sheetsSaved = sheetsResult.status === "fulfilled" && sheetsResult.value;
  const synced = neonSaved || sheetsSaved;

  try {
    const existingRaw = localStorage.getItem(STORAGE_KEYS.MESSAGES);
    const existing: ContactMessagePayload[] = existingRaw ? JSON.parse(existingRaw) : [];
    localStorage.setItem(
      STORAGE_KEYS.MESSAGES,
      JSON.stringify([{ ...msg, contact: "" }, ...existing].slice(0, 15))
    );
  } catch {
    // ignore storage errors
  }

  return synced;
}

export async function submitNewsletterEmail(email: string): Promise<boolean> {
  const createdAt = new Date().toISOString();
  const [neonResult, sheetsResult] = await Promise.allSettled([
    postNewsletterToNeon(email),
    postToSheets({
      aba: "Newsletter",
      sheet: "Newsletter",
      action: "newsletter",
      email: sanitizeForSheets(email),
      data: createdAt,
    }),
  ]);
  const neonSaved = neonResult.status === "fulfilled" && neonResult.value;
  const sheetsSaved = sheetsResult.status === "fulfilled" && sheetsResult.value;
  const synced = neonSaved || sheetsSaved;

  try {
    const existingRaw = localStorage.getItem(STORAGE_KEYS.NEWSLETTER);
    const existing: { email: string; createdAt: string }[] = existingRaw
      ? JSON.parse(existingRaw)
      : [];
    if (!existing.some((e) => e.email.toLowerCase() === email.toLowerCase())) {
      localStorage.setItem(
        STORAGE_KEYS.NEWSLETTER,
        JSON.stringify([{ email, createdAt }, ...existing].slice(0, 20))
      );
    }
  } catch {
    // ignore storage errors
  }

  return synced;
}

export async function syncProductMutation(
  operation: "create" | "update" | "delete" | "toggle",
  product: Product
): Promise<boolean> {
  const remoteImg = isIdbMediaUrl(product.image) ? "" : product.image ?? "";
  const remoteVideo = isIdbMediaUrl(product.videoUrl) ? "" : product.videoUrl ?? "";

  return postToSheets({
    aba: "Produtos",
    sheet: "Produtos",
    action: `produto_${operation}`,
    operacao: operation,
    __backendId: product.id,
    id: product.id,
    pid: product.pid ?? "",
    cat: sanitizeForSheets(product.category),
    categoria: sanitizeForSheets(product.category),
    nome: sanitizeForSheets(product.name),
    descr: sanitizeForSheets(product.description),
    descricao: sanitizeForSheets(product.description),
    preco: product.price,
    peso: sanitizeForSheets(product.weight ?? ""),
    img: sanitizeForSheets(remoteImg),
    imagem: sanitizeForSheets(remoteImg),
    video: sanitizeForSheets(remoteVideo),
    tag: sanitizeForSheets(product.tag ?? (product.featuredReel ? "Destaque" : "")),
    cor: product.accentColor,
    destaque: product.featuredReel,
    ativo: product.visible,
    oculto: !product.visible,
  });
}

export async function syncBrandSettingsToSheets(
  brand: BrandSettings
): Promise<boolean> {
  const remoteLogo = isIdbMediaUrl(brand.logoUrl) ? "" : brand.logoUrl ?? "";
  const remoteIcon = isIdbMediaUrl(brand.appIconUrl) ? "" : brand.appIconUrl ?? "";
  if (!remoteLogo && !remoteIcon) return false;
  return postToSheets({
    aba: "Config",
    sheet: "Config",
    action: "brand_update",
    logo: sanitizeForSheets(remoteLogo),
    icone: sanitizeForSheets(remoteIcon),
  });
}
