import { STORAGE_KEYS } from "../config/neubasConfig";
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
        parsed.logoUrl &&
        (isIdbMediaUrl(parsed.logoUrl) || normalizeExternalMediaUrl(parsed.logoUrl))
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

export async function fetchProductsCatalog(forceFresh = false): Promise<{
  products: Product[];
  brand?: BrandSettings;
  source: "neon" | "local";
  remoteCount?: number;
}> {
  // 1. Live Neon Postgres backend is the sole database across all devices
  const neonData = await fetchNeonBootstrap(forceFresh);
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

  // 2. If Neon temporarily didn't respond (offline/network error), reuse last Neon cache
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

export async function submitOrderToBackend(
  order: OrderRecord
): Promise<{ synced: boolean; codeConflict: boolean }> {
  const neonResult = await postOrderToNeon(order);
  if (neonResult === "conflict") {
    return { synced: false, codeConflict: true };
  }

  const synced = neonResult === "created";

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
  const synced = await postMessageToNeon(msg);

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
  const synced = await postNewsletterToNeon(email);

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
