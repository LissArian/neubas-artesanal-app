import {
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import crypto from "crypto";
import { ensureSchema, getPool } from "./db.ts";

export const ALLOWED_MEDIA_MIMES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "image/avif",
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "video/x-m4v",
]);

// Per-request chunk ceiling safely below Vercel's 4.5 MB serverless body limit.
// Total file size has NO arbitrary limit — large 4K videos are uploaded in chunks!
export const MAX_SINGLE_REQUEST_BYTES = 3 * 1024 * 1024;
// Initial video range window (768 KB) starts playback ~3x faster on mobile; subsequent chunks stream 2.2 MB smoothly.
export const INITIAL_STREAM_WINDOW_BYTES = 768 * 1024;
export const MAX_STREAM_WINDOW_BYTES = 2.2 * 1024 * 1024;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BUCKET_NAME = process.env.NEON_STORAGE_BUCKET?.trim() || "uploads";
const MEDIA_META_CACHE_CAP = 500;
const mediaMetaCache = new Map<string, MediaMetadata>();

let cachedS3: S3Client | null = null;

export function isObjectStorageConfigured(): boolean {
  return Boolean(
    process.env.AWS_ENDPOINT_URL_S3?.trim() &&
      process.env.AWS_ACCESS_KEY_ID?.trim() &&
      process.env.AWS_SECRET_ACCESS_KEY?.trim()
  );
}

function getS3Client(): S3Client {
  if (!cachedS3) {
    cachedS3 = new S3Client({
      endpoint: process.env.AWS_ENDPOINT_URL_S3,
      region: process.env.AWS_REGION || "us-east-2",
      forcePathStyle: true,
    });
  }
  return cachedS3;
}

function extForMime(mime: string): string {
  switch (mime) {
    case "image/png":
      return "png";
    case "image/jpeg":
      return "jpg";
    case "image/webp":
      return "webp";
    case "image/gif":
      return "gif";
    case "image/avif":
      return "avif";
    case "video/mp4":
      return "mp4";
    case "video/webm":
      return "webm";
    case "video/quicktime":
      return "mov";
    case "video/x-m4v":
      return "m4v";
    default:
      return "bin";
  }
}

export function isValidMediaId(id: string): boolean {
  return UUID_RE.test(id);
}

export function normalizeMediaMime(raw: string): string {
  const clean = raw.split(";")[0].toLowerCase().trim();
  return clean === "image/jpg" ? "image/jpeg" : clean;
}

export async function saveMediaBuffer(
  buffer: Buffer,
  mimeType: string
): Promise<{ id: string; url: string; storage: "object-storage" | "postgres" }> {
  const normalizedMime = normalizeMediaMime(mimeType);
  if (!ALLOWED_MEDIA_MIMES.has(normalizedMime)) {
    throw new Error(
      "Tipo de arquivo não permitido. Use PNG, JPG, WebP, GIF ou vídeo MP4/WebM/MOV."
    );
  }
  if (buffer.length === 0 || buffer.length > MAX_SINGLE_REQUEST_BYTES) {
    throw new Error("Tamanho de envio único excedido; use o envio em partes.");
  }

  await ensureSchema();
  const pool = getPool();
  const id = crypto.randomUUID();
  const ext = extForMime(normalizedMime);

  if (isObjectStorageConfigured()) {
    const objectKey = `media/${id}.${ext}`;
    const s3 = getS3Client();
    await s3.send(
      new PutObjectCommand({
        Bucket: BUCKET_NAME,
        Key: objectKey,
        Body: buffer,
        ContentType: normalizedMime,
        CacheControl: "public, max-age=31536000, immutable",
      })
    );

    await pool.query(
      `
      INSERT INTO media_assets (id, storage_kind, object_key, mime_type, byte_size, ready, data)
      VALUES ($1, 's3', $2, $3, $4, true, NULL)
      `,
      [id, objectKey, normalizedMime, buffer.length]
    );

    return { id, url: `/api/media/${id}`, storage: "object-storage" };
  }

  await pool.query(
    `
    INSERT INTO media_assets (id, storage_kind, object_key, mime_type, byte_size, ready, data)
    VALUES ($1, 'postgres', NULL, $2, $3, true, $4)
    `,
    [id, normalizedMime, buffer.length, buffer]
  );

  return { id, url: `/api/media/${id}`, storage: "postgres" };
}

export async function initChunkedMediaUpload(params: {
  mimeType: string;
  byteSize: number;
  chunkSize: number;
  totalChunks: number;
}): Promise<{ id: string }> {
  const normalizedMime = normalizeMediaMime(params.mimeType);
  if (!ALLOWED_MEDIA_MIMES.has(normalizedMime)) {
    throw new Error(
      "Formato não suportado. Use PNG, JPG, WebP, GIF ou vídeo MP4/MOV/WebM."
    );
  }
  if (
    !Number.isSafeInteger(params.byteSize) ||
    params.byteSize <= 0 ||
    !Number.isInteger(params.chunkSize) ||
    params.chunkSize < 64 * 1024 ||
    params.chunkSize > MAX_SINGLE_REQUEST_BYTES ||
    !Number.isInteger(params.totalChunks) ||
    params.totalChunks < 1 ||
    params.totalChunks !== Math.ceil(params.byteSize / params.chunkSize)
  ) {
    throw new Error("Parâmetros de envio em partes inválidos.");
  }

  await ensureSchema();
  const pool = getPool();
  const id = crypto.randomUUID();

  await pool.query(
    `
    INSERT INTO media_assets (
      id, storage_kind, object_key, mime_type, byte_size, chunk_size, total_chunks, ready, data
    )
    VALUES ($1, 'chunked', NULL, $2, $3, $4, $5, false, NULL)
    `,
    [id, normalizedMime, params.byteSize, params.chunkSize, params.totalChunks]
  );

  return { id };
}

export async function saveMediaChunk(
  mediaId: string,
  chunkIndex: number,
  buffer: Buffer
): Promise<void> {
  if (!isValidMediaId(mediaId)) {
    throw new Error("Identificador de mídia inválido.");
  }
  if (!Number.isInteger(chunkIndex) || chunkIndex < 0) {
    throw new Error("Índice de parte inválido.");
  }
  if (buffer.length === 0 || buffer.length > MAX_SINGLE_REQUEST_BYTES) {
    throw new Error("Tamanho da parte inválido.");
  }

  await ensureSchema();
  const pool = getPool();
  const metaRes = await pool.query<{
    storage_kind: string;
    total_chunks: number | null;
  }>(`SELECT storage_kind, total_chunks FROM media_assets WHERE id = $1`, [
    mediaId,
  ]);
  const meta = metaRes.rows[0];
  if (!meta || meta.storage_kind !== "chunked" || !meta.total_chunks) {
    throw new Error("Upload não encontrado ou já finalizado.");
  }
  if (chunkIndex >= meta.total_chunks) {
    throw new Error("Índice de parte fora do intervalo esperado.");
  }

  await pool.query(
    `
    INSERT INTO media_chunks (media_id, chunk_index, data)
    VALUES ($1, $2, $3)
    ON CONFLICT (media_id, chunk_index) DO UPDATE SET data = EXCLUDED.data
    `,
    [mediaId, chunkIndex, buffer]
  );
}

export async function completeChunkedMediaUpload(
  mediaId: string
): Promise<{ id: string; url: string; storage: "chunked" }> {
  if (!isValidMediaId(mediaId)) {
    throw new Error("Identificador de mídia inválido.");
  }

  await ensureSchema();
  const pool = getPool();
  const metaRes = await pool.query<{
    total_chunks: number | null;
    storage_kind: string;
  }>(`SELECT total_chunks, storage_kind FROM media_assets WHERE id = $1`, [
    mediaId,
  ]);
  const meta = metaRes.rows[0];
  if (!meta || meta.storage_kind !== "chunked" || !meta.total_chunks) {
    throw new Error("Upload em partes não encontrado.");
  }

  const countRes = await pool.query<{ cnt: string }>(
    `SELECT COUNT(*)::text AS cnt FROM media_chunks WHERE media_id = $1`,
    [mediaId]
  );
  const received = Number(countRes.rows[0]?.cnt ?? "0");
  if (received < meta.total_chunks) {
    throw new Error(
      `Envio incompleto (${received}/${meta.total_chunks} partes). Tente enviar novamente.`
    );
  }

  await pool.query(`UPDATE media_assets SET ready = true WHERE id = $1`, [
    mediaId,
  ]);

  return { id: mediaId, url: `/api/media/${mediaId}`, storage: "chunked" };
}

export interface MediaMetadata {
  id: string;
  storageKind: string;
  objectKey: string | null;
  mimeType: string;
  byteSize: number;
  chunkSize: number | null;
  totalChunks: number | null;
}

export async function readMediaMetadata(id: string): Promise<MediaMetadata | null> {
  if (!isValidMediaId(id)) return null;

  const cached = mediaMetaCache.get(id);
  if (cached) return cached;

  await ensureSchema();
  const pool = getPool();
  const result = await pool.query<{
    storage_kind: string;
    object_key: string | null;
    mime_type: string;
    byte_size: string;
    chunk_size: number | null;
    total_chunks: number | null;
    ready: boolean | null;
  }>(
    `
    SELECT storage_kind, object_key, mime_type, byte_size::text, chunk_size, total_chunks, ready
    FROM media_assets
    WHERE id = $1
    `,
    [id]
  );

  const row = result.rows[0];
  if (!row || row.ready === false) return null;
  if (!ALLOWED_MEDIA_MIMES.has(row.mime_type)) return null;

  const byteSize = Number(row.byte_size);
  if (!Number.isFinite(byteSize) || byteSize <= 0) return null;

  const meta: MediaMetadata = {
    id,
    storageKind: row.storage_kind,
    objectKey: row.object_key,
    mimeType: row.mime_type,
    byteSize,
    chunkSize: row.chunk_size,
    totalChunks: row.total_chunks,
  };

  if (mediaMetaCache.size >= MEDIA_META_CACHE_CAP) {
    const firstKey = mediaMetaCache.keys().next().value;
    if (firstKey) mediaMetaCache.delete(firstKey);
  }
  mediaMetaCache.set(id, meta);

  return meta;
}

export async function readMediaByteRange(
  meta: MediaMetadata,
  start: number,
  end: number
): Promise<Buffer | null> {
  const pool = getPool();

  if (meta.storageKind === "chunked" && meta.chunkSize && meta.chunkSize > 0) {
    const firstChunk = Math.floor(start / meta.chunkSize);
    const lastChunk = Math.floor(end / meta.chunkSize);

    const chunksRes = await pool.query<{
      chunk_index: number;
      data: Buffer;
    }>(
      `
      SELECT chunk_index, data
      FROM media_chunks
      WHERE media_id = $1 AND chunk_index >= $2 AND chunk_index <= $3
      ORDER BY chunk_index ASC
      `,
      [meta.id, firstChunk, lastChunk]
    );

    if (chunksRes.rows.length === 0) return null;

    const slices: Buffer[] = [];
    for (const row of chunksRes.rows) {
      const chunkStart = row.chunk_index * meta.chunkSize;
      const chunkEnd = chunkStart + row.data.length - 1;
      const sliceStart = Math.max(0, start - chunkStart);
      const sliceEndExclusive = Math.min(row.data.length, end - chunkStart + 1);
      if (sliceStart < sliceEndExclusive && chunkEnd >= start) {
        slices.push(row.data.subarray(sliceStart, sliceEndExclusive));
      }
    }

    return slices.length === 1 ? slices[0] : Buffer.concat(slices);
  }

  if (
    meta.storageKind === "s3" &&
    meta.objectKey &&
    isObjectStorageConfigured()
  ) {
    const s3 = getS3Client();
    const obj = await s3.send(
      new GetObjectCommand({
        Bucket: BUCKET_NAME,
        Key: meta.objectKey,
        Range: `bytes=${start}-${end}`,
      })
    );
    const bytes = await obj.Body?.transformToByteArray();
    return bytes ? Buffer.from(bytes) : null;
  }

  // Legacy single-row postgres bytea storage (1-indexed PostgreSQL SUBSTRING)
  const length = end - start + 1;
  const res = await pool.query<{ slice: Buffer | null }>(
    `SELECT SUBSTRING(data FROM $2 FOR $3) AS slice FROM media_assets WHERE id = $1`,
    [meta.id, start + 1, length]
  );
  return res.rows[0]?.slice ?? null;
}
