import { useEffect, useState } from "react";

const DB_NAME = "neubas_media_db";
const STORE_NAME = "files";
const IDB_PREFIX = "idb://media/";

const ALLOWED_IMAGE_MIMES = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "image/gif",
  "image/avif",
]);

const ALLOWED_VIDEO_MIMES = new Set([
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "video/x-m4v",
]);

const objectUrlCache = new Map<string, string>();
const inFlightResolutions = new Map<string, Promise<string | undefined>>();

function openMediaDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB indisponível"));
  });
}

export function isIdbMediaUrl(url?: string): boolean {
  return Boolean(url && url.startsWith(IDB_PREFIX));
}

export function isNeonMediaUrl(url?: string): boolean {
  return Boolean(url && /^\/api\/media\/[0-9a-f-]{36}$/i.test(url));
}

export function isStoredMediaUrl(url?: string): boolean {
  return isIdbMediaUrl(url) || isNeonMediaUrl(url);
}

export function isGooglePhotosShareUrl(url?: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url.trim());
    const host = parsed.hostname.toLowerCase();
    return (
      parsed.protocol === "https:" &&
      (host === "photos.app.goo.gl" || host === "photos.google.com")
    );
  } catch {
    return false;
  }
}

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

/**
 * Validates and normalizes external media URLs, strictly blocking unsafe schemes
 * (javascript:, vbscript:, data:text/html, data:image/svg+xml, file:, etc.).
 * Converts Google Drive links into direct image/video URLs automatically.
 */
export function normalizeExternalMediaUrl(
  raw?: string,
  kind: "image" | "video" = "image"
): string | undefined {
  const trimmed = raw?.trim();
  if (!trimmed) return undefined;

  // Allow safe first-party Neon media URLs
  if (isNeonMediaUrl(trimmed)) {
    return trimmed;
  }

  // Allow safe internal static asset paths bundled or served from public/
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
    return undefined;
  }

  if (parsed.protocol !== "https:") {
    return undefined;
  }

  const driveId = extractGoogleDriveFileId(trimmed);
  if (driveId) {
    return kind === "video"
      ? `https://drive.google.com/uc?export=download&id=${driveId}`
      : `https://lh3.googleusercontent.com/d/${driveId}=w1600`;
  }

  return parsed.toString();
}

export function inferMediaMimeType(
  file: File,
  expectedKind: "image" | "video"
): string {
  const raw = (file.type || "").toLowerCase().trim();
  if (raw === "image/jpg") return "image/jpeg";
  if (raw && (ALLOWED_IMAGE_MIMES.has(raw) || ALLOWED_VIDEO_MIMES.has(raw))) {
    return raw;
  }

  const name = file.name.toLowerCase();
  if (expectedKind === "image") {
    if (name.endsWith(".png")) return "image/png";
    if (name.endsWith(".webp")) return "image/webp";
    if (name.endsWith(".gif")) return "image/gif";
    if (name.endsWith(".avif")) return "image/avif";
    if (name.endsWith(".jpg") || name.endsWith(".jpeg")) return "image/jpeg";
    return raw || "image/jpeg";
  }

  if (name.endsWith(".webm")) return "video/webm";
  if (name.endsWith(".mov")) return "video/quicktime";
  if (name.endsWith(".m4v")) return "video/x-m4v";
  if (name.endsWith(".mp4")) return "video/mp4";
  return raw || "video/mp4";
}

/**
 * Validates file format (no arbitrary size limit — 4K videos and full-resolution photos are uploaded in chunks to Neon!).
 */
export function validateMediaFile(
  file: File,
  expectedKind: "image" | "video"
): string | null {
  if (file.size <= 0) {
    return "Arquivo vazio. Selecione outra foto ou vídeo.";
  }

  const mime = inferMediaMimeType(file, expectedKind);

  if (expectedKind === "image") {
    const hasImageExt = /\.(png|jpe?g|webp|gif|avif)$/i.test(file.name);
    if (!ALLOWED_IMAGE_MIMES.has(mime) && !hasImageExt) {
      return "Use uma imagem PNG, JPG, WebP ou GIF (arquivos SVG/HTML não são permitidos).";
    }
    return null;
  }

  const hasVideoExt = /\.(mp4|webm|mov|m4v)$/i.test(file.name);
  if (!ALLOWED_VIDEO_MIMES.has(mime) && !hasVideoExt) {
    return "Use um vídeo nos formatos MP4, MOV ou WebM.";
  }
  return null;
}

export async function saveLocalMediaFile(
  file: File,
  expectedKind: "image" | "video" = file.type.startsWith("video/") ? "video" : "image"
): Promise<string> {
  const validationError = validateMediaFile(file, expectedKind);
  if (validationError) {
    throw new Error(validationError);
  }

  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const key = `${IDB_PREFIX}${id}`;

  const db = await openMediaDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(file, id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Falha ao salvar arquivo"));
  });

  const blobUrl = URL.createObjectURL(file);
  objectUrlCache.set(key, blobUrl);
  return key;
}

async function readIdbBlob(key: string): Promise<Blob | undefined> {
  try {
    const db = await openMediaDb();
    return await new Promise<Blob | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve(req.result as Blob | undefined);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return undefined;
  }
}

export async function resolveMediaUrl(
  url?: string,
  kind: "image" | "video" = "image"
): Promise<string | undefined> {
  if (!url) return undefined;

  if (!isIdbMediaUrl(url)) {
    return normalizeExternalMediaUrl(url, kind);
  }

  const cached = objectUrlCache.get(url);
  if (cached) return cached;

  const existingPromise = inFlightResolutions.get(url);
  if (existingPromise) return existingPromise;

  const resolver = (async (): Promise<string | undefined> => {
    const id = url.slice(IDB_PREFIX.length);
    const blob = await readIdbBlob(id);
    if (!blob) return undefined;
    const blobUrl = URL.createObjectURL(blob);
    objectUrlCache.set(url, blobUrl);
    return blobUrl;
  })();

  inFlightResolutions.set(url, resolver);
  try {
    return await resolver;
  } finally {
    inFlightResolutions.delete(url);
  }
}

export async function deleteLocalMedia(url?: string): Promise<void> {
  if (!url || !isIdbMediaUrl(url)) return;
  const id = url.slice(IDB_PREFIX.length);
  const cached = objectUrlCache.get(url);
  if (cached) {
    URL.revokeObjectURL(cached);
    objectUrlCache.delete(url);
  }
  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore cleanup failure
  }
}

export function useResolvedMedia(
  url?: string,
  kind: "image" | "video" = "image"
): string | undefined {
  const [resolved, setResolved] = useState<string | undefined>(() => {
    if (!url) return undefined;
    if (isIdbMediaUrl(url)) {
      return objectUrlCache.get(url);
    }
    return normalizeExternalMediaUrl(url, kind);
  });

  useEffect(() => {
    let active = true;
    if (!url) {
      setResolved(undefined);
      return;
    }
    if (!isIdbMediaUrl(url)) {
      setResolved(normalizeExternalMediaUrl(url, kind));
      return;
    }
    const cached = objectUrlCache.get(url);
    if (cached) {
      setResolved(cached);
      return;
    }
    resolveMediaUrl(url, kind).then((nextUrl) => {
      if (active) setResolved(nextUrl);
    });
    return () => {
      active = false;
    };
  }, [url, kind]);

  return resolved;
}
