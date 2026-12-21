import { SHEETS_URL, STORAGE_KEYS } from "../config/neubasConfig";
import type {
  BrandSettings,
  ContactMessagePayload,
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

export function loadCachedProductsOnly(): Product[] | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.PRODUCTS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return (parsed as Product[]).map((p) => {
          const bundled = resolveBundledFallbackMedia(p.id, p.name, p.category);
          return {
            ...p,
            videoUrl: p.videoUrl || bundled.videoUrl,
            image: p.image || bundled.image,
          };
        });
      }
    }
  } catch {
    // ignore storage errors
  }
  return null;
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
  // 1. Live Neon Postgres backend is the single source of truth across all devices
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

  // 2. If Neon temporarily didn't respond (offline/network error), reuse last Neon cache —
  // never overwrite live prices with outdated Google Sheets seed data.
  const cached = loadCachedProductsOnly();
  if (cached && cached.length > 0) {
    return {
      products: cached,
      source: "local",
    };
  }

  // 3. Local preview sandbox without Neon configured: lazily load initial catalog
  const { INITIAL_PRODUCTS } = await import("../data/initialProducts");
  saveLocalProducts(INITIAL_PRODUCTS);
  return {
    products: INITIAL_PRODUCTS,
    source: "local",
  };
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

export async function submitOrderToBackend(
  order: OrderRecord
): Promise<{ synced: boolean; codeConflict: boolean }> {
  // Check Neon first so an order code collision (HTTP 409) never writes a
  // discarded row to Google Sheets before the caller retries with a new code.
  const neonResult = await postOrderToNeon(order);
  if (neonResult === "conflict") {
    return { synced: false, codeConflict: true };
  }

  const neonSaved = neonResult === "created";
  const sheetsSaved = await postToSheets({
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
  });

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

  return { synced, codeConflict: false };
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
