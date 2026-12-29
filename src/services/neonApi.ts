import { auth, waitForAuthReady } from "../firebase";
import type {
  AbandonedCartItemSummary,
  AbandonedCartRecord,
  FinanceState,
  OwnerAlertConfig,
  PageViewStats,
} from "../types/finance";
import type {
  BrandSettings,
  ContactMessagePayload,
  CustomerProfile,
  OrderRecord,
  OrderStatus,
  Product,
} from "../types/neubas";
import {
  inferMediaMimeType,
  isGooglePhotosShareUrl,
  normalizeExternalMediaUrl,
  saveLocalMediaFile,
  validateMediaFile,
} from "./mediaStore";

// Each HTTP request chunk stays safely under Vercel's 4.5 MB serverless limit.
// Total file size has NO limit — 4K videos upload cleanly in chunks straight into Neon!
const SINGLE_SHOT_MAX_BYTES = 2.5 * 1024 * 1024;
const CHUNK_SIZE_BYTES = 2.5 * 1024 * 1024;

// Admin Bearer token kept strictly in JS memory (never persisted to web storage)
let adminBearerToken: string | null = null;

export function getAdminBearerToken(): string | null {
  return adminBearerToken;
}

export function clearAdminBearerToken(): void {
  adminBearerToken = null;
}

async function getFirebaseIdToken(forceRefresh = false): Promise<string | null> {
  if (!auth.currentUser) {
    await waitForAuthReady();
  }
  if (!auth.currentUser?.emailVerified) return null;
  try {
    return await auth.currentUser.getIdToken(forceRefresh);
  } catch {
    return null;
  }
}

async function resolveAdminBearerToken(
  forceRefresh = false
): Promise<string | null> {
  if (forceRefresh) {
    adminBearerToken = null;
    return getFirebaseIdToken(true);
  }
  if (adminBearerToken) return adminBearerToken;
  return getFirebaseIdToken(false);
}

/**
 * Executes an authenticated admin fetch, automatically clearing stale
 * in-memory staff tokens and force-refreshing the Firebase Google ID token
 * once whenever the server responds with HTTP 401.
 */
async function adminAuthFetch(
  url: string,
  init: Omit<RequestInit, "headers"> & { headers?: Record<string, string> }
): Promise<{ res: Response | null; authExpired?: boolean }> {
  let token = await resolveAdminBearerToken(false);
  if (!token) {
    return { res: null, authExpired: true };
  }

  let res = await fetch(url, {
    ...init,
    headers: {
      ...(init.headers ?? {}),
      Authorization: `Bearer ${token}`,
    },
  });

  if (res.status === 401) {
    const refreshed = await resolveAdminBearerToken(true);
    if (refreshed && refreshed !== token) {
      token = refreshed;
      res = await fetch(url, {
        ...init,
        headers: {
          ...(init.headers ?? {}),
          Authorization: `Bearer ${token}`,
        },
      });
    }
  }

  return { res, authExpired: res.status === 401 };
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
    // No client-side fallback: staff codes are verified ONLY server-side.
    // Unlocking the admin UI offline would bypass all server rate limiting.
    return {
      ok: false,
      error: "Sem conexão com o servidor. Verifique sua internet e tente novamente.",
    };
  }
}

export interface NeonBootstrapResult {
  configured: boolean;
  products: Product[];
  brand: BrandSettings;
  infinitePayConfigured?: boolean;
}

export async function fetchNeonBootstrap(
  forceFresh = false
): Promise<NeonBootstrapResult | null> {
  const url = forceFresh ? `/api/bootstrap?fresh=1&t=${Date.now()}` : "/api/bootstrap";
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 12_000);
      const res = await fetch(url, {
        method: "GET",
        cache: forceFresh ? "no-store" : "default",
        signal: controller.signal,
      });
      window.clearTimeout(timer);

      if (!res.ok) {
        if (attempt === 0) continue;
        return null;
      }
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
      if (attempt === 0) continue;
      return null;
    }
  }
  return null;
}

async function compressImageIfNeeded(file: File): Promise<Blob> {
  if (file.type === "image/gif") {
    return file;
  }
  if (file.size <= 650 * 1024) {
    return file;
  }

  return new Promise<Blob>((resolve) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const maxDim = 1600;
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

      const isPng =
        file.type === "image/png" || file.name.toLowerCase().endsWith(".png");
      const targetMime = isPng ? "image/png" : "image/webp";
      canvas.toBlob(
        (blob) => {
          if (blob && blob.size < file.size) {
            resolve(blob);
          } else {
            if (isPng && file.size > 2 * 1024 * 1024) {
              canvas.toBlob(
                (webpBlob) => {
                  resolve(webpBlob && webpBlob.size < file.size ? webpBlob : file);
                },
                "image/webp",
                0.88
              );
              return;
            }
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

/**
 * Converts any chosen icon image (PNG, JPG, WebP, ICO, BMP, SVG, or high-res Canva export)
 * into a crisp, square 512x512 PNG ready for browser favicons, iOS/Android PWA icons, and Neon upload.
 */
export async function prepareAppIconFile(file: File): Promise<File> {
  if (file.size <= 0) {
    throw new Error("Arquivo vazio. Escolha outra imagem para o ícone.");
  }

  const lowerName = file.name.toLowerCase();
  const isSvgOrIco =
    file.type === "image/svg+xml" ||
    file.type === "image/x-icon" ||
    file.type === "image/vnd.microsoft.icon" ||
    file.type === "image/bmp" ||
    /\.(svg|ico|bmp)$/i.test(lowerName);

  const rasterized = await new Promise<Blob | null>((resolve) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    const timeout = window.setTimeout(() => {
      URL.revokeObjectURL(objectUrl);
      resolve(null);
    }, 10_000);

    img.onload = () => {
      window.clearTimeout(timeout);
      URL.revokeObjectURL(objectUrl);
      const naturalW = img.naturalWidth || img.width || 512;
      const naturalH = img.naturalHeight || img.height || 512;
      const targetSize = 512;

      const canvas = document.createElement("canvas");
      canvas.width = targetSize;
      canvas.height = targetSize;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve(null);
        return;
      }

      // Preserve aspect ratio cleanly inside the 512x512 square (cover-crop if nearly square, contain if wide/tall)
      const ratio = naturalW / naturalH;
      if (ratio >= 0.8 && ratio <= 1.25) {
        const side = Math.min(naturalW, naturalH);
        const sx = (naturalW - side) / 2;
        const sy = (naturalH - side) / 2;
        ctx.drawImage(img, sx, sy, side, side, 0, 0, targetSize, targetSize);
      } else {
        const scale = Math.min(targetSize / naturalW, targetSize / naturalH);
        const drawW = Math.round(naturalW * scale);
        const drawH = Math.round(naturalH * scale);
        const dx = Math.round((targetSize - drawW) / 2);
        const dy = Math.round((targetSize - drawH) / 2);
        ctx.drawImage(img, dx, dy, drawW, drawH);
      }

      canvas.toBlob(
        (blob) => {
          resolve(blob && blob.size > 0 ? blob : null);
        },
        "image/png"
      );
    };

    img.onerror = () => {
      window.clearTimeout(timeout);
      URL.revokeObjectURL(objectUrl);
      resolve(null);
    };

    img.src = objectUrl;
  });

  if (rasterized) {
    const baseName = file.name.replace(/\.[^.]+$/, "") || "neubas-icon";
    return new File([rasterized], `${baseName}.png`, { type: "image/png" });
  }

  if (isSvgOrIco) {
    throw new Error(
      "Não foi possível converter este arquivo para PNG. Exporte seu ícone em PNG ou JPG e tente novamente."
    );
  }

  return file;
}

async function uploadChunkedToNeon(
  blob: Blob,
  mimeType: string,
  bearerToken: string,
  onProgress?: (percent: number) => void
): Promise<{ url: string; cloud: true }> {
  const totalChunks = Math.ceil(blob.size / CHUNK_SIZE_BYTES);
  onProgress?.(2);

  const initRes = await fetch("/api/admin/media/init", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${bearerToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      mimeType,
      byteSize: blob.size,
      chunkSize: CHUNK_SIZE_BYTES,
      totalChunks,
    }),
  });

  if (initRes.status === 503) {
    throw new Error("NEON_UNCONFIGURED");
  }
  if (!initRes.ok) {
    const err = (await initRes.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || "Não foi possível iniciar o envio para o banco Neon.");
  }

  const { id } = (await initRes.json()) as { id: string };

  for (let i = 0; i < totalChunks; i++) {
    const start = i * CHUNK_SIZE_BYTES;
    const end = Math.min(blob.size, start + CHUNK_SIZE_BYTES);
    const slice = blob.slice(start, end);

    let lastErr = "Falha ao enviar parte do arquivo.";
    let sent = false;

    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const chunkRes = await fetch(
          `/api/admin/media/${encodeURIComponent(id)}/chunk/${i}`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${bearerToken}`,
              "Content-Type": "application/octet-stream",
            },
            body: slice,
          }
        );

        if (chunkRes.ok) {
          sent = true;
          break;
        }
        const err = (await chunkRes.json().catch(() => ({}))) as { error?: string };
        lastErr = err.error || `Erro HTTP ${chunkRes.status} na parte ${i + 1}.`;
      } catch {
        lastErr = "Conexão instável durante o envio. Tentando novamente...";
      }
    }

    if (!sent) {
      throw new Error(lastErr);
    }

    const percent = Math.min(96, Math.round(((i + 1) / totalChunks) * 94) + 2);
    onProgress?.(percent);
  }

  const completeRes = await fetch(
    `/api/admin/media/${encodeURIComponent(id)}/complete`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${bearerToken}`,
      },
    }
  );

  if (!completeRes.ok) {
    const err = (await completeRes.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || "Não foi possível finalizar o envio no Neon.");
  }

  const completed = (await completeRes.json()) as { url: string };
  onProgress?.(100);
  return { url: completed.url, cloud: true };
}

export interface CloudinaryUploadConfigResponse {
  configured: boolean;
  mode?: "signed" | "unsigned";
  cloudName?: string;
  apiKey?: string;
  timestamp?: number;
  folder?: string;
  signature?: string;
  uploadPreset?: string;
}

export async function fetchCloudinaryUploadConfig(
  explicitBearerToken?: string
): Promise<CloudinaryUploadConfigResponse> {
  const token = explicitBearerToken || (await resolveAdminBearerToken());
  if (!token) return { configured: false };
  try {
    const res = await fetch("/api/admin/cloudinary-upload-config", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (!res.ok) return { configured: false };
    return (await res.json()) as CloudinaryUploadConfigResponse;
  } catch {
    return { configured: false };
  }
}

function optimizeCloudinaryDeliveryUrl(
  secureUrl: string,
  kind: "image" | "video",
  mimeType: string
): string {
  if (!secureUrl.includes("res.cloudinary.com") || !secureUrl.includes("/upload/")) {
    return secureUrl;
  }
  const transform =
    kind === "video"
      ? "f_auto,q_auto:good,vc_auto"
      : mimeType === "image/png"
        ? "q_auto"
        : "f_auto,q_auto";
  return secureUrl.replace("/upload/", `/upload/${transform}/`);
}

function uploadDirectToCloudinary(
  blob: Blob,
  fileName: string,
  kind: "image" | "video",
  mimeType: string,
  cfg: CloudinaryUploadConfigResponse,
  onProgress?: (percent: number) => void
): Promise<{ url: string; cloud: boolean }> {
  return new Promise((resolve, reject) => {
    if (!cfg.cloudName) {
      reject(new Error("Cloud Name do Cloudinary não informado."));
      return;
    }

    const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(
      cfg.cloudName
    )}/${kind}/upload`;
    const formData = new FormData();
    formData.append("file", blob, fileName || `neubas-${Date.now()}`);
    if (cfg.folder) {
      formData.append("folder", cfg.folder);
    }

    if (cfg.mode === "signed" && cfg.apiKey && cfg.timestamp && cfg.signature) {
      formData.append("api_key", cfg.apiKey);
      formData.append("timestamp", String(cfg.timestamp));
      formData.append("signature", cfg.signature);
    } else if (cfg.mode === "unsigned" && cfg.uploadPreset) {
      formData.append("upload_preset", cfg.uploadPreset);
    } else {
      reject(new Error("Configuração do Cloudinary incompleta."));
      return;
    }

    const xhr = new XMLHttpRequest();
    xhr.open("POST", endpoint, true);

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && ev.total > 0) {
        const pct = Math.min(96, Math.max(5, Math.round((ev.loaded / ev.total) * 95)));
        onProgress?.(pct);
      }
    };

    xhr.onload = () => {
      try {
        const data = JSON.parse(xhr.responseText || "{}") as {
          secure_url?: string;
          error?: { message?: string };
        };
        if (xhr.status >= 200 && xhr.status < 300 && data.secure_url) {
          onProgress?.(100);
          resolve({
            url: optimizeCloudinaryDeliveryUrl(data.secure_url, kind, mimeType),
            cloud: true,
          });
          return;
        }
        reject(
          new Error(
            data.error?.message ||
              "O Cloudinary recusou o envio. Confira o Cloud Name e o Upload Preset (Unsigned)."
          )
        );
      } catch {
        reject(new Error("Resposta inesperada do Cloudinary ao enviar arquivo."));
      }
    };

    xhr.onerror = () => {
      reject(new Error("Falha de rede ao enviar mídia para o Cloudinary."));
    };

    onProgress?.(5);
    xhr.send(formData);
  });
}

/**
 * Uploads any photo or video directly to Cloudinary when configured (0 bytes in Neon Postgres!),
 * or falls back cleanly to Neon Postgres chunked upload when Cloudinary is not configured yet.
 */
export async function uploadMediaAsset(
  file: File,
  kind: "image" | "video",
  onProgress?: (percent: number) => void
): Promise<{ url: string; cloud: boolean }> {
  const validationError = validateMediaFile(file, kind);
  if (validationError) {
    throw new Error(validationError);
  }

  const uploadBlob = kind === "image" ? await compressImageIfNeeded(file) : file;
  const rawMime = uploadBlob.type || inferMediaMimeType(file, kind);
  const mimeType = (rawMime === "image/jpg" ? "image/jpeg" : rawMime).toLowerCase();

  let bearerToken = await resolveAdminBearerToken();
  if (!bearerToken) {
    throw new Error(
      "Sessão de administradora não encontrada. Entre com sua conta Google ou código da equipe."
    );
  }

  // 1. Prefer Cloudinary direct upload whenever configured (keeps Neon Postgres ultra-light!)
  let cloudinaryCfg = await fetchCloudinaryUploadConfig(bearerToken);
  if (!cloudinaryCfg.configured) {
    const refreshed = await resolveAdminBearerToken(true);
    if (refreshed && refreshed !== bearerToken) {
      bearerToken = refreshed;
      cloudinaryCfg = await fetchCloudinaryUploadConfig(bearerToken);
    }
  }
  if (cloudinaryCfg.configured && cloudinaryCfg.cloudName) {
    return await uploadDirectToCloudinary(
      uploadBlob,
      file.name,
      kind,
      mimeType,
      cloudinaryCfg,
      onProgress
    );
  }

  // 2. Fallback: Neon Postgres upload
  try {
    if (uploadBlob.size <= SINGLE_SHOT_MAX_BYTES) {
      onProgress?.(25);
      let res = await fetch("/api/admin/media", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${bearerToken}`,
          "Content-Type": mimeType,
        },
        body: uploadBlob,
      });

      if (res.status === 401) {
        const refreshed = await resolveAdminBearerToken(true);
        if (refreshed && refreshed !== bearerToken) {
          bearerToken = refreshed;
          res = await fetch("/api/admin/media", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${bearerToken}`,
              "Content-Type": mimeType,
            },
            body: uploadBlob,
          });
        }
      }

      if (res.ok) {
        const data = (await res.json()) as { url: string };
        onProgress?.(100);
        return { url: data.url, cloud: true };
      }

      if (res.status !== 503) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || "Falha ao salvar a mídia no banco Neon.");
      }
    } else {
      return await uploadChunkedToNeon(uploadBlob, mimeType, bearerToken, onProgress);
    }
  } catch (err) {
    if (err instanceof Error && err.message !== "NEON_UNCONFIGURED") {
      throw err;
    }
  }

  // Only reached when Neon DATABASE_URL is not configured in a local preview sandbox
  const idbUri = await saveLocalMediaFile(file, kind);
  onProgress?.(100);
  return { url: idbUri, cloud: false };
}

/**
 * Resolves Google Photos share links (photos.app.goo.gl / photos.google.com) and
 * Google Drive links into clean direct HTTPS URLs for photos and videos.
 */
export async function resolveExternalMediaLink(
  rawUrl: string,
  kind: "image" | "video"
): Promise<{ ok: boolean; url?: string; error?: string }> {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { ok: false, error: "Cole um link HTTPS válido." };
  }

  // Only call server resolver when needed for Google Photos share links
  if (isGooglePhotosShareUrl(trimmed)) {
    const bearerToken = await resolveAdminBearerToken();
    if (!bearerToken) {
      return {
        ok: false,
        error: "Entre como administradora para converter links do Google Fotos.",
      };
    }
    try {
      const res = await fetch("/api/admin/resolve-media-link", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${bearerToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ url: trimmed, kind }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        url?: string;
        error?: string;
      };
      if (res.ok && data.ok && data.url) {
        return { ok: true, url: data.url };
      }
      return {
        ok: false,
        error:
          data.error ||
          "Não foi possível converter este link do Google Fotos. Confira se o compartilhamento está público.",
      };
    } catch {
      return {
        ok: false,
        error: "Sem conexão com o servidor para abrir o link do Google Fotos.",
      };
    }
  }

  const normalized = normalizeExternalMediaUrl(trimmed, kind);
  if (!normalized) {
    return {
      ok: false,
      error: "Link inválido. Use um endereço seguro começando com https://.",
    };
  }
  return { ok: true, url: normalized };
}

export async function saveProductToNeon(
  operation: "create" | "update" | "delete",
  product: Product
): Promise<{ synced: boolean; unconfigured?: boolean; error?: string }> {
  const bearerToken = await resolveAdminBearerToken();
  if (!bearerToken) {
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
        Authorization: `Bearer ${bearerToken}`,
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
  const bearerToken = await resolveAdminBearerToken();
  if (!bearerToken) {
    return { synced: false, error: "Sessão da equipe não autenticada." };
  }

  // Never send local-only idb:// preview URLs to Neon (would fail server URL validation)
  const payload: BrandSettings = {
    ...brand,
    logoUrl:
      brand.logoUrl && brand.logoUrl.startsWith("idb://")
        ? undefined
        : brand.logoUrl,
    appIconUrl:
      brand.appIconUrl && brand.appIconUrl.startsWith("idb://")
        ? undefined
        : brand.appIconUrl,
  };

  try {
    const res = await fetch("/api/admin/brand", {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${bearerToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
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
      error: errData.error || "Falha ao salvar configurações no banco Neon.",
    };
  } catch {
    return { synced: false, error: "Sem conexão com o servidor Neon." };
  }
}

export async function fetchAdminProducts(): Promise<{
  ok: boolean;
  products: Product[];
  unconfigured?: boolean;
  error?: string;
}> {
  const bearerToken = await resolveAdminBearerToken();
  if (!bearerToken) {
    return {
      ok: false,
      products: [],
      error: "Sessão da equipe não autenticada.",
    };
  }

  try {
    const res = await fetch(`/api/admin/products?t=${Date.now()}`, {
      method: "GET",
      cache: "no-store",
      headers: {
        Authorization: `Bearer ${bearerToken}`,
      },
    });

    if (res.status === 503) {
      return { ok: false, products: [], unconfigured: true };
    }

    const data = (await res.json().catch(() => ({}))) as {
      products?: Product[];
      error?: string;
    };

    if (!res.ok) {
      return {
        ok: false,
        products: [],
        error: data.error || "Não foi possível carregar os produtos.",
      };
    }

    return {
      ok: true,
      products: Array.isArray(data.products) ? data.products : [],
    };
  } catch {
    return {
      ok: false,
      products: [],
      error: "Sem conexão com o servidor Neon.",
    };
  }
}

export async function fetchAdminOrders(): Promise<{
  ok: boolean;
  orders: OrderRecord[];
  unconfigured?: boolean;
  authExpired?: boolean;
  error?: string;
  hint?: string;
}> {
  try {
    const { res, authExpired } = await adminAuthFetch(
      `/api/admin/orders?t=${Date.now()}`,
      { method: "GET", cache: "no-store" }
    );
    if (!res) {
      return {
        ok: false,
        orders: [],
        authExpired: true,
        error: "Sua sessão de administradora não está ativa.",
        hint: "Toque em 'Entrar novamente' para reconectar sua conta Google ou código da equipe.",
      };
    }

    if (res.status === 503) {
      return { ok: false, orders: [], unconfigured: true };
    }

    const data = (await res.json().catch(() => ({}))) as {
      orders?: OrderRecord[];
      error?: string;
      hint?: string;
    };

    if (!res.ok) {
      return {
        ok: false,
        orders: [],
        authExpired,
        error: data.error || "Não foi possível carregar os pedidos.",
        hint: authExpired
          ? "Toque em 'Entrar novamente' para reconectar sua conta Google ou código da equipe."
          : data.hint,
      };
    }

    return {
      ok: true,
      orders: Array.isArray(data.orders) ? data.orders : [],
    };
  } catch {
    return {
      ok: false,
      orders: [],
      error: "Sem conexão com o servidor Neon.",
      hint: "Verifique sua internet e toque em 'Tentar reconectar'.",
    };
  }
}

export async function updateAdminOrderStatus(
  code: string,
  orderStatus: OrderStatus,
  cancelReason?: string
): Promise<{
  ok: boolean;
  order?: OrderRecord;
  authExpired?: boolean;
  error?: string;
  hint?: string;
}> {
  try {
    const { res, authExpired } = await adminAuthFetch(
      `/api/admin/orders/${encodeURIComponent(code)}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderStatus,
          ...(orderStatus === "cancelado" && cancelReason?.trim()
            ? { cancelReason: cancelReason.trim() }
            : {}),
        }),
      }
    );
    if (!res) {
      return {
        ok: false,
        authExpired: true,
        error: "Sua sessão de administradora não está ativa.",
        hint: "Entre novamente com Google ou código da equipe para atualizar o pedido.",
      };
    }

    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      order?: OrderRecord;
      error?: string;
      hint?: string;
    };

    if (!res.ok || !data.ok) {
      return {
        ok: false,
        authExpired,
        error: data.error || "Não foi possível atualizar o status do pedido.",
        hint: data.hint,
      };
    }

    return { ok: true, order: data.order };
  } catch {
    return {
      ok: false,
      error: "Sem conexão com o servidor Neon.",
      hint: "Verifique sua internet e tente novamente.",
    };
  }
}

export async function updateAdminOrderPaymentStatus(
  code: string,
  paymentStatus: "pending" | "awaiting_payment" | "paid",
  paymentMethod?: string
): Promise<{
  ok: boolean;
  order?: OrderRecord;
  authExpired?: boolean;
  error?: string;
  hint?: string;
}> {
  try {
    const { res, authExpired } = await adminAuthFetch(
      `/api/admin/orders/${encodeURIComponent(code)}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          paymentStatus,
          ...(paymentMethod?.trim() ? { payment: paymentMethod.trim() } : {}),
        }),
      }
    );
    if (!res) {
      return {
        ok: false,
        authExpired: true,
        error: "Sua sessão de administradora não está ativa.",
      };
    }

    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      order?: OrderRecord;
      error?: string;
      hint?: string;
    };

    if (!res.ok || !data.ok) {
      return {
        ok: false,
        authExpired,
        error: data.error || "Não foi possível atualizar o pagamento do pedido.",
        hint: data.hint,
      };
    }

    return { ok: true, order: data.order };
  } catch {
    return { ok: false, error: "Sem conexão com o servidor Neon." };
  }
}

export async function attachExternalPaymentToOrder(
  code: string,
  externalPayment: {
    source: string;
    amount: number;
    reference?: string;
    notes?: string;
    receiptUrl?: string;
    paidAt?: string;
  } | null,
  paymentStatus?: "pending" | "awaiting_payment" | "paid"
): Promise<{
  ok: boolean;
  order?: OrderRecord;
  authExpired?: boolean;
  error?: string;
  hint?: string;
}> {
  try {
    const { res, authExpired } = await adminAuthFetch(
      `/api/admin/orders/${encodeURIComponent(code)}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          externalPayment,
          ...(paymentStatus ? { paymentStatus } : {}),
        }),
      }
    );
    if (!res) {
      return {
        ok: false,
        authExpired: true,
        error: "Sua sessão de administradora não está ativa.",
      };
    }

    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      order?: OrderRecord;
      error?: string;
      hint?: string;
    };

    if (!res.ok || !data.ok) {
      return {
        ok: false,
        authExpired,
        error:
          data.error ||
          "Não foi possível anexar o pagamento externo ao pedido.",
        hint: data.hint,
      };
    }

    return { ok: true, order: data.order };
  } catch {
    return { ok: false, error: "Sem conexão com o servidor Neon." };
  }
}

export async function updateAdminOrderVideo(
  code: string,
  videoUrl: string | null
): Promise<{
  ok: boolean;
  order?: OrderRecord;
  authExpired?: boolean;
  error?: string;
  hint?: string;
}> {
  try {
    const { res, authExpired } = await adminAuthFetch(
      `/api/admin/orders/${encodeURIComponent(code)}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          videoUrl: videoUrl ? videoUrl.trim() : null,
        }),
      }
    );
    if (!res) {
      return {
        ok: false,
        authExpired: true,
        error: "Sua sessão de administradora não está ativa.",
      };
    }

    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      order?: OrderRecord;
      error?: string;
      hint?: string;
    };

    if (!res.ok || !data.ok) {
      return {
        ok: false,
        authExpired,
        error: data.error || "Não foi possível vincular o vídeo ao pedido.",
        hint: data.hint,
      };
    }

    return { ok: true, order: data.order };
  } catch {
    return { ok: false, error: "Sem conexão com o servidor Neon." };
  }
}

export interface TrackedOrderStatus {
  code: string;
  customerFirstName: string;
  orderStatus: OrderStatus;
  cancelReason?: string;
  scheduledDate?: string;
  scheduledWindow?: string;
  deliveryMethod?: string;
  videoUrl?: string;
  total: number;
  itemsCount: number;
  createdAt: string;
  statusUpdatedAt?: string;
}

export async function trackOrderByCode(
  code: string
): Promise<{ ok: boolean; tracking?: TrackedOrderStatus; error?: string }> {
  const clean = code.trim().toUpperCase();
  if (!clean) {
    return { ok: false, error: "Informe o código do pedido (ex.: NB12345)." };
  }

  try {
    const res = await fetch(
      `/api/orders/${encodeURIComponent(clean)}/track`,
      { method: "GET" }
    );
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      tracking?: TrackedOrderStatus;
      error?: string;
    };
    if (!res.ok || !data.ok || !data.tracking) {
      return {
        ok: false,
        error: data.error || "Pedido não encontrado.",
      };
    }
    return { ok: true, tracking: data.tracking };
  } catch {
    return {
      ok: false,
      error: "Não foi possível consultar o rastreio agora.",
    };
  }
}

export async function fetchMyNeonProfile(): Promise<CustomerProfile | null> {
  const idToken = await getFirebaseIdToken();
  if (!idToken) return null;
  try {
    const res = await fetch("/api/me/profile", {
      method: "GET",
      headers: { Authorization: `Bearer ${idToken}` },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { profile?: CustomerProfile | null };
    return data.profile ?? null;
  } catch {
    return null;
  }
}

export async function saveMyNeonProfile(profile: CustomerProfile): Promise<boolean> {
  const idToken = await getFirebaseIdToken();
  if (!idToken) return false;
  try {
    const res = await fetch("/api/me/profile", {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${idToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(profile),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function fetchMyNeonOrders(): Promise<OrderRecord[]> {
  const idToken = await getFirebaseIdToken();
  if (!idToken) return [];
  try {
    const res = await fetch("/api/me/orders", {
      method: "GET",
      headers: { Authorization: `Bearer ${idToken}` },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { orders?: OrderRecord[] };
    return Array.isArray(data.orders) ? data.orders : [];
  } catch {
    return [];
  }
}

export type PostOrderToNeonResult = "created" | "conflict" | "error";

export async function postOrderToNeon(
  order: OrderRecord
): Promise<PostOrderToNeonResult> {
  try {
    const idToken = await getFirebaseIdToken();
    const cartSessionId = getOrCreateCartSessionId();
    const res = await fetch("/api/orders", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
      },
      body: JSON.stringify({ ...order, cartSessionId }),
    });
    if (res.status === 409) {
      // Order code collision — caller must retry with a freshly generated code
      return "conflict";
    }
    if (res.ok) {
      resetCartSessionId();
      return "created";
    }
    return "error";
  } catch {
    return "error";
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
  // Legacy fields kept for compatibility — the server rebuilds the charge
  // from the stored order and ignores client-sent amounts.
  items?: { description: string; quantity: number; unitPrice: number }[];
  shipping?: number;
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
      error:
        "Sem conexão com o servidor de pagamento. Tente novamente ou finalize pelo WhatsApp.",
    };
  }
}

const CART_SESSION_KEY = "neubas_cart_session_id";
const VISITOR_ID_KEY = "neubas_visitor_id";

export function getOrCreateCartSessionId(): string {
  try {
    const existing = localStorage.getItem(CART_SESSION_KEY);
    if (existing && /^[a-zA-Z0-9_-]{8,64}$/.test(existing)) return existing;
    const next = `cs_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(CART_SESSION_KEY, next);
    return next;
  } catch {
    return `cs_${Date.now().toString(36)}`;
  }
}

export function resetCartSessionId(): void {
  try {
    const next = `cs_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(CART_SESSION_KEY, next);
  } catch {
    // ignore storage errors
  }
}

export async function syncCartSessionToNeon(payload: {
  items: AbandonedCartItemSummary[];
  subtotal: number;
  customerName?: string;
  customerWhatsapp?: string;
  customerEmail?: string;
  city?: string;
}): Promise<void> {
  try {
    const sessionId = getOrCreateCartSessionId();
    await fetch("/api/cart-session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, ...payload }),
    });
  } catch {
    // silent background sync
  }
}

export async function recordPageViewToNeon(pathLabel: string): Promise<void> {
  try {
    let visitorId = "";
    try {
      visitorId = localStorage.getItem(VISITOR_ID_KEY) || "";
      if (!visitorId) {
        visitorId = `v_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
        localStorage.setItem(VISITOR_ID_KEY, visitorId);
      }
    } catch {
      // ignore
    }
    await fetch("/api/track-view", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: pathLabel, visitorId }),
    });
  } catch {
    // ignore
  }
}

export interface AdminFinanceLoadResult {
  ok: boolean;
  finance: FinanceState | null;
  ordersRevenue: {
    totalOrders: number;
    totalRevenue: number;
    monthRevenue: number;
  };
  error?: string;
}

export async function fetchAdminFinance(): Promise<AdminFinanceLoadResult> {
  try {
    const { res, authExpired } = await adminAuthFetch("/api/admin/finance", {
      cache: "no-store",
    });
    if (!res) {
      return {
        ok: false,
        finance: null,
        ordersRevenue: { totalOrders: 0, totalRevenue: 0, monthRevenue: 0 },
        error: "Sessão expirada.",
      };
    }
    const data = (await res.json().catch(() => ({}))) as {
      finance?: FinanceState | null;
      ordersRevenue?: {
        totalOrders: number;
        totalRevenue: number;
        monthRevenue: number;
      };
      error?: string;
    };
    if (!res.ok) {
      return {
        ok: false,
        finance: null,
        ordersRevenue: { totalOrders: 0, totalRevenue: 0, monthRevenue: 0 },
        error: authExpired
          ? "Sessão expirada."
          : data.error || "Falha ao carregar financeiro.",
      };
    }
    return {
      ok: true,
      finance: data.finance ?? null,
      ordersRevenue: data.ordersRevenue ?? {
        totalOrders: 0,
        totalRevenue: 0,
        monthRevenue: 0,
      },
    };
  } catch {
    return {
      ok: false,
      finance: null,
      ordersRevenue: { totalOrders: 0, totalRevenue: 0, monthRevenue: 0 },
      error: "Sem conexão com o servidor.",
    };
  }
}

export async function saveAdminFinance(
  state: FinanceState
): Promise<{ ok: boolean; error?: string }> {
  try {
    const { res, authExpired } = await adminAuthFetch("/api/admin/finance", {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(state),
    });
    if (!res) return { ok: false, error: "Sessão expirada." };
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    return {
      ok: res.ok,
      error: authExpired ? "Sessão expirada." : data.error,
    };
  } catch {
    return { ok: false, error: "Sem conexão com o servidor." };
  }
}

export async function fetchAdminAbandonedCarts(): Promise<{
  ok: boolean;
  carts: AbandonedCartRecord[];
  error?: string;
}> {
  const token = await resolveAdminBearerToken();
  if (!token) return { ok: false, carts: [], error: "Sessão expirada." };
  try {
    const res = await fetch("/api/admin/abandoned-carts", {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    const data = (await res.json().catch(() => ({}))) as {
      carts?: AbandonedCartRecord[];
      error?: string;
    };
    if (!res.ok) {
      return { ok: false, carts: [], error: data.error || "Erro ao buscar carrinhos." };
    }
    return { ok: true, carts: Array.isArray(data.carts) ? data.carts : [] };
  } catch {
    return { ok: false, carts: [], error: "Sem conexão com o servidor." };
  }
}

export async function updateAdminAbandonedCartStatus(
  sessionId: string,
  status: "ativo" | "contatado" | "convertido"
): Promise<boolean> {
  const token = await resolveAdminBearerToken();
  if (!token) return false;
  try {
    const res = await fetch(
      `/api/admin/abandoned-carts/${encodeURIComponent(sessionId)}`,
      {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ status }),
      }
    );
    return res.ok;
  } catch {
    return false;
  }
}

export async function deleteAdminAbandonedCart(sessionId: string): Promise<boolean> {
  const token = await resolveAdminBearerToken();
  if (!token) return false;
  try {
    const res = await fetch(
      `/api/admin/abandoned-carts/${encodeURIComponent(sessionId)}`,
      {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      }
    );
    return res.ok;
  } catch {
    return false;
  }
}

export async function fetchAdminOwnerAlerts(): Promise<{
  ok: boolean;
  alerts: OwnerAlertConfig | null;
}> {
  const token = await resolveAdminBearerToken();
  if (!token) return { ok: false, alerts: null };
  try {
    const res = await fetch("/api/admin/alerts", {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    const data = (await res.json().catch(() => ({}))) as {
      alerts?: OwnerAlertConfig;
    };
    return { ok: res.ok, alerts: data.alerts ?? null };
  } catch {
    return { ok: false, alerts: null };
  }
}

export async function saveAdminOwnerAlerts(
  alerts: OwnerAlertConfig
): Promise<{ ok: boolean; error?: string }> {
  const token = await resolveAdminBearerToken();
  if (!token) return { ok: false, error: "Sessão expirada." };
  try {
    const res = await fetch("/api/admin/alerts", {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(alerts),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    return { ok: res.ok, error: data.error };
  } catch {
    return { ok: false, error: "Sem conexão." };
  }
}

export async function testAdminOwnerAlerts(): Promise<{
  ok: boolean;
  sentChannels: string[];
  errors: string[];
}> {
  const token = await resolveAdminBearerToken();
  if (!token) {
    return { ok: false, sentChannels: [], errors: ["Sessão expirada."] };
  }
  try {
    const res = await fetch("/api/admin/alerts/test", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      sentChannels?: string[];
      errors?: string[];
    };
    return {
      ok: Boolean(data.ok),
      sentChannels: Array.isArray(data.sentChannels) ? data.sentChannels : [],
      errors: Array.isArray(data.errors) ? data.errors : [],
    };
  } catch {
    return { ok: false, sentChannels: [], errors: ["Sem conexão."] };
  }
}

export async function fetchAdminAnalyticsSummary(): Promise<{
  ok: boolean;
  stats: PageViewStats | null;
}> {
  const token = await resolveAdminBearerToken();
  if (!token) return { ok: false, stats: null };
  try {
    const res = await fetch("/api/admin/analytics-summary", {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    const data = (await res.json().catch(() => ({}))) as {
      stats?: PageViewStats;
    };
    return { ok: res.ok, stats: data.stats ?? null };
  } catch {
    return { ok: false, stats: null };
  }
}

export interface InfinitePayTestResult {
  ok: boolean;
  configured?: boolean;
  handle?: string;
  webhookConfigured?: boolean;
  latencyMs?: number;
  httpStatus?: number;
  testUrl?: string;
  testCode?: string;
  error?: string;
}

export async function testInfinitePayConnection(
  handleOverride?: string
): Promise<InfinitePayTestResult> {
  const token = await resolveAdminBearerToken();
  if (!token) {
    return { ok: false, error: "Sessão da equipe expirada. Entre novamente." };
  }
  try {
    const res = await fetch("/api/admin/payments/infinitepay/test", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(
        handleOverride ? { handle: handleOverride.trim().replace(/^\$+/, "") } : {}
      ),
    });
    const data = (await res.json().catch(() => ({}))) as InfinitePayTestResult;
    if (!res.ok) {
      return {
        ok: false,
        error: data.error || "Não foi possível testar a InfinitePay agora.",
      };
    }
    return data;
  } catch {
    return { ok: false, error: "Sem conexão com o servidor para testar a InfinitePay." };
  }
}

export interface PdvSaleItemInput {
  id: string;
  title: string;
  subtitle?: string;
  unitPrice: number;
  quantity: number;
}

export interface PdvSaleResponse {
  ok: boolean;
  code?: string;
  total?: number;
  discount?: number;
  changeAmount?: number;
  paymentUrl?: string;
  infinitePayWarning?: string;
  order?: OrderRecord;
  error?: string;
}

export async function createAdminPdvSale(payload: {
  items: PdvSaleItemInput[];
  payment: string;
  discount?: number;
  amountReceived?: number;
  customerName?: string;
  customerWhatsapp?: string;
  customerEmail?: string;
  notes?: string;
  videoUrl?: string;
}): Promise<PdvSaleResponse> {
  const token = await resolveAdminBearerToken();
  if (!token) {
    return { ok: false, error: "Sessão da equipe expirada. Entre novamente." };
  }
  try {
    const res = await fetch("/api/admin/pdv/sale", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as PdvSaleResponse;
    if (!res.ok) {
      return { ok: false, error: data.error || "Não foi possível registrar a venda." };
    }
    return data;
  } catch {
    return { ok: false, error: "Sem conexão com o banco Neon para salvar a venda." };
  }
}

export interface AdminPdvTodaySummary {
  ok: boolean;
  unconfigured?: boolean;
  todayTotal: number;
  todayCount: number;
  byPayment: Record<string, { count: number; total: number }>;
  sales: OrderRecord[];
  error?: string;
}

export async function fetchAdminPdvToday(): Promise<AdminPdvTodaySummary> {
  const token = await resolveAdminBearerToken();
  if (!token) {
    return {
      ok: false,
      todayTotal: 0,
      todayCount: 0,
      byPayment: {},
      sales: [],
      error: "Sessão expirada.",
    };
  }
  try {
    const res = await fetch("/api/admin/pdv/today", {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (res.status === 503) {
      return {
        ok: false,
        unconfigured: true,
        todayTotal: 0,
        todayCount: 0,
        byPayment: {},
        sales: [],
      };
    }
    const data = (await res.json().catch(() => ({}))) as Partial<AdminPdvTodaySummary> & {
      error?: string;
    };
    if (!res.ok) {
      return {
        ok: false,
        todayTotal: 0,
        todayCount: 0,
        byPayment: {},
        sales: [],
        error: data.error || "Falha ao carregar caixa de hoje.",
      };
    }
    return {
      ok: true,
      todayTotal: Number(data.todayTotal ?? 0),
      todayCount: Number(data.todayCount ?? 0),
      byPayment: data.byPayment ?? {},
      sales: Array.isArray(data.sales) ? data.sales : [],
    };
  } catch {
    return {
      ok: false,
      todayTotal: 0,
      todayCount: 0,
      byPayment: {},
      sales: [],
      error: "Sem conexão com o servidor.",
    };
  }
}

export interface NeonDiagnosticsResult {
  ok: boolean;
  configured?: boolean;
  latencyMs?: number;
  dbSizeMb?: number;
  freeLimitMb?: number;
  mediaSizeMb?: number;
  counts?: {
    products: number;
    orders: number;
    customers: number;
    abandonedCarts: number;
    mediaAssets: number;
  };
  authExpired?: boolean;
  sourceEnv?: string | null;
  host?: string | null;
  pgCode?: string;
  code?: string;
  title?: string;
  hint?: string;
  checkedAt?: string;
}

export async function fetchAdminNeonDiagnostics(): Promise<NeonDiagnosticsResult> {
  try {
    const { res, authExpired } = await adminAuthFetch(
      "/api/admin/neon-diagnostics",
      { cache: "no-store" }
    );
    if (!res || authExpired) {
      return {
        ok: false,
        authExpired: true,
        title: "Sessão da administradora desconectada",
        hint: "O banco Neon pode estar normal — sua conta Google só precisa entrar novamente para validar o acesso.",
      };
    }

    const data = (await res.json().catch(() => ({}))) as NeonDiagnosticsResult;
    if (!res.ok) {
      return {
        ok: false,
        configured: data.configured,
        sourceEnv: data.sourceEnv,
        host: data.host,
        pgCode: data.pgCode,
        latencyMs: data.latencyMs,
        code: data.code,
        title: data.title || "Falha ao conectar no banco Neon",
        hint:
          data.hint ||
          "Confira o status do projeto no painel do Neon (console.neon.tech) e se DATABASE_URL está marcada para Production na Vercel.",
        checkedAt: data.checkedAt,
      };
    }
    return data;
  } catch {
    return {
      ok: false,
      title: "Sem conexão com o servidor",
      hint: "Verifique sua internet e tente novamente.",
    };
  }
}

export async function downloadAdminNeonBackup(): Promise<{
  ok: boolean;
  filename?: string;
  error?: string;
}> {
  const token = await resolveAdminBearerToken();
  if (!token) {
    return { ok: false, error: "Sessão expirada. Entre novamente no painel." };
  }

  try {
    const res = await fetch("/api/admin/backup-export", {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (!res.ok) {
      const errData = (await res.json().catch(() => ({}))) as { error?: string };
      return {
        ok: false,
        error: errData.error || "Não foi possível gerar o backup do Neon agora.",
      };
    }
    const blob = await res.blob();
    const dateStamp = new Date().toISOString().slice(0, 10);
    const filename = `neubas-backup-neon-${dateStamp}.json`;
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    return { ok: true, filename };
  } catch {
    return { ok: false, error: "Erro de conexão ao baixar o backup do Neon." };
  }
}

export interface NeonMediaCleanupResult {
  ok: boolean;
  deletedCount?: number;
  freedMb?: number;
  remainingDbMb?: number;
  code?: string;
  error?: string;
}

export async function cleanupNeonMedia(
  mode: "all_videos" | "unused_media"
): Promise<NeonMediaCleanupResult> {
  const token = await resolveAdminBearerToken();
  if (!token) {
    return {
      ok: false,
      error: "Sessão expirada. Entre novamente no painel de admin.",
    };
  }

  try {
    const res = await fetch("/api/admin/neon-cleanup-media", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ mode }),
      cache: "no-store",
    });
    const data = (await res.json().catch(() => ({}))) as NeonMediaCleanupResult;
    if (!res.ok) {
      return {
        ok: false,
        code: data.code,
        error:
          data.error ||
          "Não foi possível limpar os arquivos do Neon agora.",
      };
    }
    return data;
  } catch {
    return {
      ok: false,
      error: "Sem conexão com o servidor para limpar os vídeos do Neon.",
    };
  }
}

export interface ImportWhatsAppOrderPayload {
  code?: string;
  customer: {
    name: string;
    email: string;
    whatsapp: string;
    cep: string;
    number: string;
    address: string;
  };
  items: {
    title: string;
    quantity: number;
    unitPrice: number;
    notes?: string;
  }[];
  subtotal: number;
  shipping: number;
  total: number;
  deliveryZone: string;
  deliveryMethod: string;
  scheduledDate?: string;
  scheduledWindow?: string;
  payment: string;
  paymentStatus: "pending" | "awaiting_payment" | "paid";
  paymentUrl?: string;
  orderStatus: OrderStatus;
  whatsappSummary?: string;
}

export async function importWhatsAppOrderToNeon(
  payload: ImportWhatsAppOrderPayload
): Promise<{
  ok: boolean;
  action?: "created" | "updated";
  customerAction?: "created" | "updated" | "linked_google";
  order?: OrderRecord;
  error?: string;
}> {
  const token = await resolveAdminBearerToken();
  if (!token) {
    return {
      ok: false,
      error: "Sessão de administradora expirada. Entre novamente no painel.",
    };
  }

  try {
    const res = await fetch("/api/admin/orders/import-whatsapp", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
      cache: "no-store",
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      action?: "created" | "updated";
      customerAction?: "created" | "updated" | "linked_google";
      order?: OrderRecord;
      error?: string;
    };
    if (!res.ok || !data.ok || !data.order) {
      return {
        ok: false,
        error:
          data.error ||
          "Não foi possível salvar o pedido importado no banco Neon.",
      };
    }
    return {
      ok: true,
      action: data.action,
      customerAction: data.customerAction,
      order: data.order,
    };
  } catch {
    return {
      ok: false,
      error: "Sem conexão com o servidor para importar o pedido.",
    };
  }
}

export interface NeonStoredImageAsset {
  id: string;
  url: string;
  mimeType: string;
  byteSize: number;
}

export async function fetchNeonStoredImages(): Promise<{
  ok: boolean;
  images: NeonStoredImageAsset[];
  totalCount: number;
  totalMb: number;
  error?: string;
}> {
  const token = await resolveAdminBearerToken();
  if (!token) {
    return {
      ok: false,
      images: [],
      totalCount: 0,
      totalMb: 0,
      error: "Sessão de administradora não autenticada.",
    };
  }

  try {
    const res = await fetch(`/api/admin/neon-media-images?t=${Date.now()}`, {
      method: "GET",
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      images?: NeonStoredImageAsset[];
      totalCount?: number;
      totalMb?: number;
      error?: string;
    };
    if (!res.ok || !data.ok) {
      return {
        ok: false,
        images: [],
        totalCount: 0,
        totalMb: 0,
        error: data.error || "Não foi possível consultar as imagens do Neon.",
      };
    }
    return {
      ok: true,
      images: Array.isArray(data.images) ? data.images : [],
      totalCount: data.totalCount ?? 0,
      totalMb: data.totalMb ?? 0,
    };
  } catch {
    return {
      ok: false,
      images: [],
      totalCount: 0,
      totalMb: 0,
      error: "Sem conexão com o servidor Neon.",
    };
  }
}

export async function migrateNeonImagesToCloudinary(
  onProgress?: (status: { current: number; total: number; label: string }) => void
): Promise<{
  ok: boolean;
  migratedCount: number;
  failedCount: number;
  totalCount: number;
  freedMb: number;
  error?: string;
}> {
  const token = await resolveAdminBearerToken();
  if (!token) {
    return {
      ok: false,
      migratedCount: 0,
      failedCount: 0,
      totalCount: 0,
      freedMb: 0,
      error: "Sessão de administradora expirada. Entre novamente no painel.",
    };
  }

  const cloudCfg = await fetchCloudinaryUploadConfig(token);
  if (!cloudCfg.configured || !cloudCfg.cloudName) {
    return {
      ok: false,
      migratedCount: 0,
      failedCount: 0,
      totalCount: 0,
      freedMb: 0,
      error:
        "Configure primeiro o Cloud Name e o Upload Preset do Cloudinary acima antes de mover as fotos.",
    };
  }

  const listRes = await fetchNeonStoredImages();
  if (!listRes.ok) {
    return {
      ok: false,
      migratedCount: 0,
      failedCount: 0,
      totalCount: 0,
      freedMb: 0,
      error: listRes.error || "Não foi possível listar as fotos salvas no Neon.",
    };
  }

  const images = listRes.images;
  if (images.length === 0) {
    return {
      ok: true,
      migratedCount: 0,
      failedCount: 0,
      totalCount: 0,
      freedMb: 0,
    };
  }

  let migratedCount = 0;
  let failedCount = 0;
  let freedBytes = 0;

  for (let i = 0; i < images.length; i++) {
    const img = images[i];
    onProgress?.({
      current: i + 1,
      total: images.length,
      label: `Movendo foto ${i + 1} de ${images.length} para o Cloudinary...`,
    });

    try {
      const blobRes = await fetch(img.url, { cache: "no-store" });
      if (!blobRes.ok) {
        failedCount += 1;
        continue;
      }
      const blob = await blobRes.blob();
      const mimeType = (img.mimeType || blob.type || "image/jpeg").toLowerCase();
      const ext =
        mimeType === "image/png"
          ? "png"
          : mimeType === "image/webp"
            ? "webp"
            : mimeType === "image/gif"
              ? "gif"
              : "jpg";

      const activeCfg =
        cloudCfg.mode === "signed" && i > 0 && i % 10 === 0
          ? await fetchCloudinaryUploadConfig(token)
          : cloudCfg;

      const uploaded = await uploadDirectToCloudinary(
        blob,
        `neubas-${img.id}.${ext}`,
        "image",
        mimeType,
        activeCfg
      );

      const replaceRes = await fetch("/api/admin/replace-media-url", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          oldUrl: img.url,
          newUrl: uploaded.url,
        }),
      });

      if (!replaceRes.ok) {
        failedCount += 1;
        continue;
      }

      migratedCount += 1;
      freedBytes += img.byteSize;
    } catch {
      failedCount += 1;
    }
  }

  if (migratedCount > 0) {
    await cleanupNeonMedia("unused_media").catch(() => {});
  }

  return {
    ok: migratedCount > 0 || failedCount === 0,
    migratedCount,
    failedCount,
    totalCount: images.length,
    freedMb: Math.round((freedBytes / (1024 * 1024)) * 10) / 10,
    error:
      migratedCount === 0 && failedCount > 0
        ? "Não foi possível enviar as fotos para o Cloudinary. Confira se o Upload Preset está como Unsigned."
        : undefined,
  };
}



