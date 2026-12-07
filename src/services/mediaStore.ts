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

const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_VIDEO_BYTES = 60 * 1024 * 1024; // 60 MB

const objectUrlCache = new Map<string, string>();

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

/**
 * Validates and normalizes external media URLs, strictly blocking unsafe schemes
 * (javascript:, vbscript:, data:text/html, data:image/svg+xml, file:, etc.).
 */
export function normalizeExternalMediaUrl(raw?: string): string | undefined {
  const trimmed = raw?.trim();
  if (!trimmed) return undefined;

  // Allow safe first-party Neon media URLs
  if (/^\/api\/media\/[0-9a-f-]{36}$/i.test(trimmed)) {
    return trimmed;
  }

  // Allow safe internal static asset paths bundled by the app
  if (trimmed.startsWith("/src/assets/") && !trimmed.includes("..")) {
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

  const gdriveMatch = trimmed.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/i);
  if (gdriveMatch?.[1]) {
    return `https://drive.google.com/uc?export=download&id=${gdriveMatch[1]}`;
  }
  const gdriveOpen = trimmed.match(/drive\.google\.com\/open\?id=([a-zA-Z0-9_-]+)/i);
  if (gdriveOpen?.[1]) {
    return `https://drive.google.com/uc?export=download&id=${gdriveOpen[1]}`;
  }

  return parsed.toString();
}

export function validateMediaFile(
  file: File,
  expectedKind: "image" | "video"
): string | null {
  const mime = (file.type || "").toLowerCase();

  if (expectedKind === "image") {
    if (!ALLOWED_IMAGE_MIMES.has(mime)) {
      return "Use uma imagem PNG, JPG, WebP ou GIF (arquivos SVG/HTML não são permitidos).";
    }
    if (file.size > MAX_IMAGE_BYTES) {
      return "A imagem ultrapassa o limite de 10 MB.";
    }
    return null;
  }

  const hasVideoExt = /\.(mp4|webm|mov|m4v)$/i.test(file.name);
  if (!ALLOWED_VIDEO_MIMES.has(mime) && !(mime === "" && hasVideoExt)) {
    return "Use um vídeo nos formatos MP4, MOV ou WebM.";
  }
  if (file.size > MAX_VIDEO_BYTES) {
    return "O vídeo ultrapassa o limite de 60 MB.";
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

export async function resolveMediaUrl(url?: string): Promise<string | undefined> {
  if (!url) return undefined;
  if (!isIdbMediaUrl(url)) {
    return normalizeExternalMediaUrl(url);
  }

  const cached = objectUrlCache.get(url);
  if (cached) return cached;

  const id = url.slice(IDB_PREFIX.length);
  try {
    const db = await openMediaDb();
    const blob = await new Promise<Blob | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve(req.result as Blob | undefined);
      req.onerror = () => reject(req.error);
    });
    if (!blob) return undefined;
    const blobUrl = URL.createObjectURL(blob);
    objectUrlCache.set(url, blobUrl);
    return blobUrl;
  } catch {
    return undefined;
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

export function useResolvedMedia(url?: string): string | undefined {
  const [resolved, setResolved] = useState<string | undefined>(() => {
    if (!url) return undefined;
    if (isIdbMediaUrl(url)) return objectUrlCache.get(url);
    return normalizeExternalMediaUrl(url);
  });

  useEffect(() => {
    let active = true;
    if (!url) {
      setResolved(undefined);
      return;
    }
    if (!isIdbMediaUrl(url)) {
      setResolved(normalizeExternalMediaUrl(url));
      return;
    }
    const cached = objectUrlCache.get(url);
    if (cached) {
      setResolved(cached);
      return;
    }
    resolveMediaUrl(url).then((nextUrl) => {
      if (active) setResolved(nextUrl);
    });
    return () => {
      active = false;
    };
  }, [url]);

  return resolved;
}
