import { verifyStaffCodeWithLimit } from "../config/neubasConfig";
import type {
  BrandSettings,
  ContactMessagePayload,
  OrderRecord,
  Product,
} from "../types/neubas";
import { saveLocalMediaFile, validateMediaFile } from "./mediaStore";

const MAX_CLOUD_UPLOAD_BYTES = 4 * 1024 * 1024; // 4 MB (Vercel serverless safe limit)

// Admin Bearer token kept strictly in JS memory (never persisted to web storage)
let adminBearerToken: string | null = null;

export function getAdminBearerToken(): string | null {
  return adminBearerToken;
}

export function clearAdminBearerToken(): void {
  adminBearerToken = null;
}

export async function loginAdminSession(
  code: string
): Promise<{ ok: boolean; lockedSeconds?: number; error?: string }> {
  try {
    const res = await fetch("/api/admin/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code }),
    });

    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      token?: string;
      lockedSeconds?: number;
      error?: string;
    };

    if (res.ok && data.ok && data.token) {
      adminBearerToken = data.token;
      return { ok: true };
    }

    return {
      ok: false,
      lockedSeconds: data.lockedSeconds,
      error: data.error,
    };
  } catch {
    // Fallback when running completely offline without backend
    return verifyStaffCodeWithLimit(code);
  }
}

export interface NeonBootstrapResult {
  configured: boolean;
  products: Product[];
  brand: BrandSettings;
  infinitePayConfigured?: boolean;
}

export async function fetchNeonBootstrap(): Promise<NeonBootstrapResult | null> {
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 10_000);
    const res = await fetch(`/api/bootstrap?t=${Date.now()}`, {
      method: "GET",
      cache: "no-store",
      signal: controller.signal,
    });
    window.clearTimeout(timer);

    if (!res.ok) return null;
    const data = (await res.json()) as {
      configured?: boolean;
      products?: Product[];
      brand?: BrandSettings;
      infinitePayConfigured?: boolean;
    };
    if (!data.configured) {
      return {
        configured: false,
        products: [],
        brand: data.brand ?? {},
        infinitePayConfigured: Boolean(data.infinitePayConfigured),
      };
    }
    return {
      configured: true,
      products: Array.isArray(data.products) ? data.products : [],
      brand: data.brand ?? {},
      infinitePayConfigured: Boolean(data.infinitePayConfigured),
    };
  } catch {
    return null;
  }
}

async function compressImageIfNeeded(file: File): Promise<Blob> {
  if (!file.type.startsWith("image/") || file.type === "image/gif") {
    return file;
  }
  if (file.size <= 1.2 * 1024 * 1024) {
    return file;
  }

  return new Promise<Blob>((resolve) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const maxDim = 1400;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const width = Math.max(1, Math.round(img.width * scale));
      const height = Math.max(1, Math.round(img.height * scale));

      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve(file);
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);

      const targetMime =
        file.type === "image/png" ? "image/png" : "image/webp";
      canvas.toBlob(
        (blob) => {
          if (blob && blob.size < file.size) {
            resolve(blob);
          } else {
            resolve(file);
          }
        },
        targetMime,
        0.86
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };
    img.src = objectUrl;
  });
}

export async function uploadMediaAsset(
  file: File,
  kind: "image" | "video"
): Promise<{ url: string; cloud: boolean }> {
  const validationError = validateMediaFile(file, kind);
  if (validationError) {
    throw new Error(validationError);
  }

  const uploadBlob = kind === "image" ? await compressImageIfNeeded(file) : file;
  const mimeType = (uploadBlob.type || file.type || (kind === "video" ? "video/mp4" : "image/png")).toLowerCase();

  if (adminBearerToken) {
    if (uploadBlob.size > MAX_CLOUD_UPLOAD_BYTES) {
      const sizeMb = (uploadBlob.size / (1024 * 1024)).toFixed(1);
      throw new Error(
        kind === "video"
          ? `Este vídeo tem ${sizeMb} MB (limite de envio direto: 4 MB). Comprima para até 4 MB ou suba no Google Drive (público) e cole o link aqui para aparecer em todos os celulares.`
          : `Esta imagem tem ${sizeMb} MB (limite: 4 MB). Tente uma imagem menor.`
      );
    }

    const res = await fetch("/api/admin/media", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${adminBearerToken}`,
        "Content-Type": mimeType,
      },
      body: uploadBlob,
    });

    if (res.ok) {
      const data = (await res.json()) as { url: string };
      return { url: data.url, cloud: true };
    }

    if (res.status === 401) {
      throw new Error("Sua sessão da equipe expirou. Saia e entre novamente no painel.");
    }

    // If database is not configured (e.g. local preview without DATABASE_URL), fall back to local IndexedDB
    if (res.status !== 503) {
      const errData = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errData.error || "Não foi possível enviar o arquivo para o servidor.");
    }
  }

  const idbUri = await saveLocalMediaFile(file, kind);
  return { url: idbUri, cloud: false };
}

export async function saveProductToNeon(
  operation: "create" | "update" | "delete",
  product: Product
): Promise<{ synced: boolean; unconfigured?: boolean; error?: string }> {
  if (!adminBearerToken) {
    return { synced: false, error: "Sessão da equipe não autenticada." };
  }

  try {
    const endpoint =
      operation === "create"
        ? "/api/admin/products"
        : `/api/admin/products/${encodeURIComponent(product.id)}`;
    const method =
      operation === "create" ? "POST" : operation === "update" ? "PUT" : "DELETE";

    const res = await fetch(endpoint, {
      method,
      headers: {
        Authorization: `Bearer ${adminBearerToken}`,
        ...(operation !== "delete" ? { "Content-Type": "application/json" } : {}),
      },
      ...(operation !== "delete" ? { body: JSON.stringify(product) } : {}),
    });

    if (res.ok) {
      return { synced: true };
    }
    if (res.status === 503) {
      return { synced: false, unconfigured: true };
    }
    const errData = (await res.json().catch(() => ({}))) as { error?: string };
    return {
      synced: false,
      error: errData.error || "Falha ao salvar produto no banco Neon.",
    };
  } catch {
    return { synced: false, error: "Sem conexão com o servidor Neon." };
  }
}

export async function saveBrandToNeon(
  brand: BrandSettings
): Promise<{ synced: boolean; unconfigured?: boolean; error?: string }> {
  if (!adminBearerToken) {
    return { synced: false, error: "Sessão da equipe não autenticada." };
  }

  try {
    const res = await fetch("/api/admin/brand", {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${adminBearerToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(brand),
    });

    if (res.ok) {
      return { synced: true };
    }
    if (res.status === 503) {
      return { synced: false, unconfigured: true };
    }
    const errData = (await res.json().catch(() => ({}))) as { error?: string };
    return {
      synced: false,
      error: errData.error || "Falha ao salvar logo e ícone no banco Neon.",
    };
  } catch {
    return { synced: false, error: "Sem conexão com o servidor Neon." };
  }
}

export async function postOrderToNeon(order: OrderRecord): Promise<boolean> {
  try {
    const res = await fetch("/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(order),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function postMessageToNeon(msg: ContactMessagePayload): Promise<boolean> {
  try {
    const res = await fetch("/api/messages", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(msg),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function postNewsletterToNeon(email: string): Promise<boolean> {
  try {
    const res = await fetch("/api/newsletter", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export interface InfinitePayLinkRequest {
  orderCode: string;
  items: { description: string; quantity: number; unitPrice: number }[];
  shipping: number;
  shippingLabel?: string;
  fallbackHandle?: string;
  customer?: { name?: string; email?: string; phone?: string };
}

export interface InfinitePayLinkResponse {
  ok: boolean;
  configured?: boolean;
  url?: string;
  error?: string;
}

export async function createInfinitePayCheckoutLink(
  payload: InfinitePayLinkRequest
): Promise<InfinitePayLinkResponse> {
  try {
    const res = await fetch("/api/payments/infinitepay", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as InfinitePayLinkResponse;
    return {
      ok: Boolean(data.ok && data.url),
      configured: data.configured,
      url: data.url,
      error: data.error,
    };
  } catch {
    return {
      ok: false,
      error: "Sem conexão com o servidor de pagamento. Tente novamente ou finalize pelo WhatsApp.",
    };
  }
}
