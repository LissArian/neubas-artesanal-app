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

// Stay safely below Vercel's 4.5 MB serverless request payload limit
export const MAX_MEDIA_UPLOAD_BYTES = 4 * 1024 * 1024;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BUCKET_NAME = process.env.NEON_STORAGE_BUCKET?.trim() || "uploads";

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

export async function saveMediaBuffer(
  buffer: Buffer,
  mimeType: string
): Promise<{ id: string; url: string; storage: "object-storage" | "postgres" }> {
  const normalizedMime = mimeType.toLowerCase().trim();
  if (!ALLOWED_MEDIA_MIMES.has(normalizedMime)) {
    throw new Error("Tipo de arquivo não permitido. Use PNG, JPG, WebP, GIF ou vídeo MP4/WebM/MOV.");
  }
  if (buffer.length === 0 || buffer.length > MAX_MEDIA_UPLOAD_BYTES) {
    throw new Error("O arquivo deve ter no máximo 4 MB para envio direto.");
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
      INSERT INTO media_assets (id, storage_kind, object_key, mime_type, byte_size, data)
      VALUES ($1, 's3', $2, $3, $4, NULL)
      `,
      [id, objectKey, normalizedMime, buffer.length]
    );

    return { id, url: `/api/media/${id}`, storage: "object-storage" };
  }

  await pool.query(
    `
    INSERT INTO media_assets (id, storage_kind, object_key, mime_type, byte_size, data)
    VALUES ($1, 'postgres', NULL, $2, $3, $4)
    `,
    [id, normalizedMime, buffer.length, buffer]
  );

  return { id, url: `/api/media/${id}`, storage: "postgres" };
}

export async function readMediaAsset(id: string): Promise<{
  mimeType: string;
  buffer: Buffer;
} | null> {
  if (!isValidMediaId(id)) return null;

  await ensureSchema();
  const pool = getPool();
  const result = await pool.query<{
    storage_kind: string;
    object_key: string | null;
    mime_type: string;
    data: Buffer | null;
  }>(
    `SELECT storage_kind, object_key, mime_type, data FROM media_assets WHERE id = $1`,
    [id]
  );

  const row = result.rows[0];
  if (!row) return null;

  if (!ALLOWED_MEDIA_MIMES.has(row.mime_type)) {
    return null;
  }

  if (row.storage_kind === "s3" && row.object_key && isObjectStorageConfigured()) {
    const s3 = getS3Client();
    const obj = await s3.send(
      new GetObjectCommand({ Bucket: BUCKET_NAME, Key: row.object_key })
    );
    const bytes = await obj.Body?.transformToByteArray();
    if (!bytes) return null;
    return { mimeType: row.mime_type, buffer: Buffer.from(bytes) };
  }

  if (!row.data) return null;
  return { mimeType: row.mime_type, buffer: row.data };
}
