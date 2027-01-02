import { attachDatabasePool } from "@vercel/functions";
import { Pool } from "pg";
import { INITIAL_PRODUCTS } from "../../src/data/initialProducts.ts";
import type {
  AnalyticsConfig,
  BasketTier,
  BrandSettings,
  CloudinaryConfig,
  ClubPlan,
  HomeShowcaseConfig,
  InPersonEvent,
  PackagingOption,
  PixConfig,
  Product,
  ProductAvailability,
  ProductCategory,
  SeasonalDecorMode,
  ShippingConfig,
  ThemePaletteConfig,
} from "../../src/types/neubas.ts";

declare global {
  var __neubasPgPool: Pool | undefined;
  var __neubasSchemaReady: Promise<void> | undefined;
}

export interface DatabaseUrlDiagnostics {
  configured: boolean;
  sourceEnv: "DATABASE_URL" | "POSTGRES_URL" | "NEON_DATABASE_URL" | null;
  host: string | null;
  validFormat: boolean;
  wasSanitized: boolean;
}

/**
 * Cleans common copy-paste wrappers from Neon's dashboard (e.g., `psql '...'`,
 * `DATABASE_URL="..."`, surrounding quotes, whitespace/newlines) and removes
 * `channel_binding=require` which breaks SCRAM-SHA-256-PLUS on Node/pg poolers.
 */
export function sanitizeDatabaseUrl(raw?: string): {
  url?: string;
  host: string | null;
  validFormat: boolean;
  wasSanitized: boolean;
} {
  if (!raw) {
    return { url: undefined, host: null, validFormat: false, wasSanitized: false };
  }

  let cleaned = raw.trim();
  const original = cleaned;

  // Strip optional leading `export ` or `ENV_NAME=`
  cleaned = cleaned.replace(/^export\s+/i, "").trim();
  cleaned = cleaned
    .replace(/^(?:DATABASE_URL|POSTGRES_URL|NEON_DATABASE_URL)\s*=\s*/i, "")
    .trim();

  // Strip optional leading `psql ` command wrapper from Neon Connect snippet
  cleaned = cleaned.replace(/^psql\s+/i, "").trim();

  // Strip matching single/double/backtick quotes
  if (
    (cleaned.startsWith("'") && cleaned.endsWith("'")) ||
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("`") && cleaned.endsWith("`"))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }

  // If still wrapped in extra command text, extract the postgres(ql):// URL
  if (!/^postgres(?:ql)?:\/\//i.test(cleaned)) {
    const match = cleaned.match(/postgres(?:ql)?:\/\/[^\s'"`]+/i);
    if (match?.[0]) {
      cleaned = match[0].trim();
    }
  }

  if (!/^postgres(?:ql)?:\/\//i.test(cleaned)) {
    return {
      url: undefined,
      host: null,
      validFormat: false,
      wasSanitized: cleaned !== original,
    };
  }

  try {
    const parsed = new URL(cleaned);
    let urlChanged = cleaned !== original;

    // Remove channel_binding=require (can fail on Node.js pg + Neon pooler)
    if (parsed.searchParams.has("channel_binding")) {
      parsed.searchParams.delete("channel_binding");
      urlChanged = true;
    }

    // Ensure SSL is enabled for Neon endpoints
    if (
      parsed.hostname.endsWith(".neon.tech") &&
      !parsed.searchParams.has("sslmode")
    ) {
      parsed.searchParams.set("sslmode", "require");
      urlChanged = true;
    }

    return {
      url: parsed.toString(),
      host: parsed.hostname || null,
      validFormat: Boolean(parsed.hostname),
      wasSanitized: urlChanged,
    };
  } catch {
    return {
      url: undefined,
      host: null,
      validFormat: false,
      wasSanitized: cleaned !== original,
    };
  }
}

function resolveDatabaseEnv(): {
  url?: string;
  diagnostics: DatabaseUrlDiagnostics;
} {
  const candidates: Array<{
    name: "DATABASE_URL" | "POSTGRES_URL" | "NEON_DATABASE_URL";
    raw: string | undefined;
  }> = [
    { name: "DATABASE_URL", raw: process.env.DATABASE_URL },
    { name: "POSTGRES_URL", raw: process.env.POSTGRES_URL },
    { name: "NEON_DATABASE_URL", raw: process.env.NEON_DATABASE_URL },
  ];

  let firstPresent: {
    name: "DATABASE_URL" | "POSTGRES_URL" | "NEON_DATABASE_URL";
    wasSanitized: boolean;
  } | null = null;

  for (const c of candidates) {
    if (!c.raw?.trim()) continue;
    const parsed = sanitizeDatabaseUrl(c.raw);
    if (parsed.url && parsed.validFormat) {
      return {
        url: parsed.url,
        diagnostics: {
          configured: true,
          sourceEnv: c.name,
          host: parsed.host,
          validFormat: true,
          wasSanitized: parsed.wasSanitized,
        },
      };
    }
    if (!firstPresent) {
      firstPresent = { name: c.name, wasSanitized: parsed.wasSanitized };
    }
  }

  if (firstPresent) {
    return {
      url: undefined,
      diagnostics: {
        configured: false,
        sourceEnv: firstPresent.name,
        host: null,
        validFormat: false,
        wasSanitized: firstPresent.wasSanitized,
      },
    };
  }

  return {
    url: undefined,
    diagnostics: {
      configured: false,
      sourceEnv: null,
      host: null,
      validFormat: false,
      wasSanitized: false,
    },
  };
}

export function getDatabaseUrl(): string | undefined {
  return resolveDatabaseEnv().url;
}

export function getDatabaseUrlDiagnostics(): DatabaseUrlDiagnostics {
  return resolveDatabaseEnv().diagnostics;
}

export function isDatabaseConfigured(): boolean {
  return Boolean(getDatabaseUrl());
}

export function resetPool(): void {
  const existing = globalThis.__neubasPgPool;
  globalThis.__neubasPgPool = undefined;
  globalThis.__neubasSchemaReady = undefined;
  if (existing) {
    void existing.end().catch(() => {
      // ignore close errors on broken pool
    });
  }
}

export interface NeonErrorDiagnosis {
  code:
    | "auth_invalid"
    | "invalid_url"
    | "quota_exceeded"
    | "read_only"
    | "endpoint_deleted"
    | "suspended"
    | "timeout"
    | "connection_error";
  title: string;
  hint: string;
  pgCode?: string;
}

export function classifyNeonError(err: unknown): NeonErrorDiagnosis {
  const pgCode =
    typeof err === "object" && err !== null && "code" in err
      ? String((err as { code?: unknown }).code || "")
      : "";
  const msg = (err instanceof Error ? err.message : String(err || "")).toLowerCase();

  if (msg.includes("database_url is not configured") || msg.includes("invalid url")) {
    return {
      code: "invalid_url",
      title: "Formato da variável DATABASE_URL inválido ou ausente",
      hint: "Na Vercel (Settings → Environment Variables), confira se DATABASE_URL está marcada para Production e contém o link completo começando com postgresql:// (sem faltar caracteres), depois clique em Redeploy.",
      pgCode: pgCode || "INVALID_URL",
    };
  }

  if (
    pgCode === "28P01" ||
    pgCode === "28000" ||
    msg.includes("password authentication failed") ||
    msg.includes("authentication failed") ||
    (msg.includes("role ") && msg.includes("does not exist"))
  ) {
    return {
      code: "auth_invalid",
      title: "Senha ou chave DATABASE_URL recusada pelo Neon",
      hint: "Se você apagou/recriou o banco ou trocou a senha no Neon, copie a nova Connection String em console.neon.tech, atualize DATABASE_URL na Vercel (Settings → Environment Variables → marque Production) e clique em Redeploy.",
      pgCode: pgCode || "28P01",
    };
  }

  if (
    pgCode === "3D000" ||
    pgCode === "ENOTFOUND" ||
    msg.includes("enotfound") ||
    msg.includes("endpoint not found") ||
    msg.includes("could not find endpoint") ||
    (msg.includes("database ") && msg.includes("does not exist"))
  ) {
    return {
      code: "endpoint_deleted",
      title: "Endereço do banco Neon antigo não existe mais",
      hint: "Quando um projeto/branch do Neon é apagado e recriado, ele ganha um novo endereço. Copie a nova Connection String em console.neon.tech, atualize DATABASE_URL na Vercel (marque Production) e clique em Redeploy.",
      pgCode: pgCode || "ENOTFOUND",
    };
  }

  if (
    pgCode === "25006" ||
    msg.includes("read-only") ||
    msg.includes("read only")
  ) {
    return {
      code: "read_only",
      title: "Banco Neon em modo somente leitura (espaço/histórico)",
      hint: "Mesmo depois de apagar dados, o Neon guarda o histórico por algumas horas. Em console.neon.tech → Settings → Storage, reduza o History Retention ou aguarde a liberação do espaço.",
      pgCode: pgCode || "25006",
    };
  }

  if (
    pgCode === "53100" ||
    pgCode === "53200" ||
    pgCode === "53300" ||
    msg.includes("quota") ||
    msg.includes("exceeded") ||
    msg.includes("data transfer") ||
    msg.includes("compute time") ||
    msg.includes("storage limit") ||
    msg.includes("project size") ||
    msg.includes("disk full")
  ) {
    return {
      code: "quota_exceeded",
      title: "Limite do plano gratuito do Neon atingido",
      hint: "Abra o painel do Neon (console.neon.tech) para conferir o espaço (0,5 GB) e as horas mensais. Se você acabou de apagar dados, reduza o History Retention no Neon para liberar o espaço na hora.",
      pgCode: pgCode || "QUOTA",
    };
  }

  if (
    msg.includes("endpoint is disabled") ||
    msg.includes("suspended") ||
    msg.includes("branch is not active")
  ) {
    return {
      code: "suspended",
      title: "Projeto ou endpoint do Neon está pausado",
      hint: "Abra console.neon.tech e verifique se o projeto/branch está ativo ou se precisa ser reativado.",
      pgCode: pgCode || "SUSPENDED",
    };
  }

  if (
    msg.includes("timeout") ||
    msg.includes("etimedout") ||
    msg.includes("connection terminated")
  ) {
    return {
      code: "timeout",
      title: "O banco Neon demorou para acordar ou responder",
      hint: "Clique em 'Tentar reconectar' novamente em alguns segundos. Se continuar falhando, confira o status do projeto em console.neon.tech.",
      pgCode: pgCode || "ETIMEDOUT",
    };
  }

  return {
    code: "connection_error",
    title: "Falha de conexão com o banco Neon",
    hint: "Confira no painel do Neon (console.neon.tech) se o projeto está ativo e se a variável DATABASE_URL na Vercel está marcada para Production com a Connection String atual.",
    pgCode: pgCode || undefined,
  };
}

export function getPool(): Pool {
  const connectionString = getDatabaseUrl();
  if (!connectionString) {
    throw new Error("DATABASE_URL is not configured.");
  }

  if (!globalThis.__neubasPgPool) {
    const isNeonHost = /\.neon\.tech(?:[:/]|$)/i.test(connectionString);
    const pool = new Pool({
      connectionString,
      ...(isNeonHost ? { ssl: { rejectUnauthorized: false } } : {}),
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 12_000,
      keepAlive: true,
      keepAliveInitialDelayMillis: 10_000,
    });

    pool.on("error", (err) => {
      console.error("Unexpected error on idle Neon Postgres client:", err);
      globalThis.__neubasPgPool = undefined;
      globalThis.__neubasSchemaReady = undefined;
    });

    try {
      attachDatabasePool(pool);
    } catch {
      // Safe no-op outside Vercel Fluid compute runtime
    }

    globalThis.__neubasPgPool = pool;
  }

  return globalThis.__neubasPgPool;
}

const SCHEMA_READY_MIGRATION_ID = "2027_01_schema_fast_v7_oficial";

async function runSchemaAndSeed(): Promise<void> {
  const pool = getPool();

  // Fast-path: 1 lightweight query (~20ms) skips ~20 sequential DDL round-trips on every serverless cold start!
  try {
    const fastCheck = await pool.query<{ id: string }>(
      `SELECT id FROM schema_migrations WHERE id = $1 LIMIT 1`,
      [SCHEMA_READY_MIGRATION_ID]
    );
    if (fastCheck.rows.length > 0) {
      return;
    }
  } catch {
    // Table does not exist yet on fresh database — proceed with full bootstrap below.
  }

  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY,
      pid INTEGER,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      price DOUBLE PRECISION NOT NULL,
      weight TEXT,
      unit_label TEXT,
      availability TEXT NOT NULL DEFAULT 'semanal',
      tag TEXT,
      dietary_info TEXT,
      local_only_pinheiros BOOLEAN NOT NULL DEFAULT false,
      description TEXT NOT NULL,
      image_url TEXT,
      video_url TEXT,
      illustration TEXT NOT NULL DEFAULT 'cookie-belga',
      accent_color TEXT NOT NULL DEFAULT '#B81D38',
      featured_reel BOOLEAN NOT NULL DEFAULT false,
      visible BOOLEAN NOT NULL DEFAULT true,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);

  await pool.query(`
    ALTER TABLE products ADD COLUMN IF NOT EXISTS dietary_info TEXT;
    ALTER TABLE products ADD COLUMN IF NOT EXISTS local_only_pinheiros BOOLEAN NOT NULL DEFAULT false;
    ALTER TABLE products ADD COLUMN IF NOT EXISTS unit_label TEXT;
    ALTER TABLE products ADD COLUMN IF NOT EXISTS availability TEXT NOT NULL DEFAULT 'semanal';
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS brand_settings (
      id TEXT PRIMARY KEY,
      logo_url TEXT,
      app_icon_url TEXT,
      brand_name TEXT,
      infinite_pay_handle TEXT,
      store_config_json JSONB,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);

  await pool.query(`
    ALTER TABLE brand_settings ADD COLUMN IF NOT EXISTS infinite_pay_handle TEXT;
    ALTER TABLE brand_settings ADD COLUMN IF NOT EXISTS store_config_json JSONB;
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS media_assets (
      id TEXT PRIMARY KEY,
      storage_kind TEXT NOT NULL DEFAULT 'postgres',
      object_key TEXT,
      mime_type TEXT NOT NULL,
      byte_size BIGINT NOT NULL,
      chunk_size INTEGER,
      total_chunks INTEGER,
      ready BOOLEAN NOT NULL DEFAULT true,
      data BYTEA,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);

  await pool.query(`
    ALTER TABLE media_assets ALTER COLUMN byte_size TYPE BIGINT;
    ALTER TABLE media_assets ADD COLUMN IF NOT EXISTS chunk_size INTEGER;
    ALTER TABLE media_assets ADD COLUMN IF NOT EXISTS total_chunks INTEGER;
    ALTER TABLE media_assets ADD COLUMN IF NOT EXISTS ready BOOLEAN NOT NULL DEFAULT true;
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS media_chunks (
      media_id TEXT NOT NULL REFERENCES media_assets(id) ON DELETE CASCADE,
      chunk_index INTEGER NOT NULL,
      data BYTEA NOT NULL,
      PRIMARY KEY (media_id, chunk_index)
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS customer_profiles (
      firebase_uid TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      whatsapp TEXT NOT NULL DEFAULT '',
      cep TEXT NOT NULL DEFAULT '',
      number TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS orders (
      code TEXT PRIMARY KEY,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      firebase_uid TEXT,
      customer_name TEXT NOT NULL,
      customer_email TEXT,
      customer_whatsapp TEXT,
      customer_cep TEXT,
      customer_number TEXT,
      customer_address TEXT,
      payment TEXT NOT NULL,
      subtotal DOUBLE PRECISION NOT NULL,
      shipping DOUBLE PRECISION NOT NULL,
      total DOUBLE PRECISION NOT NULL,
      delivery_zone TEXT,
      delivery_method TEXT,
      payment_status TEXT NOT NULL DEFAULT 'pending',
      payment_url TEXT,
      video_url TEXT,
      external_payment_json JSONB,
      order_status TEXT NOT NULL DEFAULT 'novo',
      cancel_reason TEXT,
      status_updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      whatsapp_summary TEXT,
      items_json JSONB NOT NULL
    );
  `);

  await pool.query(`
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS firebase_uid TEXT;
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_zone TEXT;
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_method TEXT;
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

  await pool.query(`
    CREATE TABLE IF NOT EXISTS contact_messages (
      id BIGSERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      contact TEXT NOT NULL,
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS newsletter_subscribers (
      email TEXT PRIMARY KEY,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS neubas_admin_state (
      key TEXT PRIMARY KEY,
      payload_json JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS abandoned_carts (
      session_id TEXT PRIMARY KEY,
      customer_name TEXT NOT NULL DEFAULT '',
      customer_whatsapp TEXT NOT NULL DEFAULT '',
      customer_email TEXT NOT NULL DEFAULT '',
      city TEXT NOT NULL DEFAULT '',
      items_json JSONB NOT NULL DEFAULT '[]'::jsonb,
      subtotal DOUBLE PRECISION NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'ativo',
      notified_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS page_views (
      id BIGSERIAL PRIMARY KEY,
      path TEXT NOT NULL DEFAULT '/',
      visitor_hash TEXT,
      viewed_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_page_views_viewed_at ON page_views (viewed_at DESC);
  `);

  // One-time catalog migration (inserts all new products without overwriting user's existing items)
  const migKey = "2026_12_full_catalog_v2";
  const migCheck = await pool.query<{ id: string }>(
    `SELECT id FROM schema_migrations WHERE id = $1`,
    [migKey]
  );

  if (migCheck.rows.length === 0) {
    for (let idx = 0; idx < INITIAL_PRODUCTS.length; idx++) {
      const p = INITIAL_PRODUCTS[idx];
      await pool.query(
        `
        INSERT INTO products (
          id, pid, name, category, price, weight, unit_label, availability,
          tag, dietary_info, local_only_pinheiros, description, image_url, video_url,
          illustration, accent_color, featured_reel, visible, sort_order
        )
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
        ON CONFLICT (id) DO UPDATE SET
          unit_label = COALESCE(products.unit_label, EXCLUDED.unit_label),
          availability = COALESCE(NULLIF(products.availability, ''), EXCLUDED.availability)
        `,
        [
          p.id,
          p.pid ?? null,
          p.name,
          p.category,
          p.price,
          p.weight ?? null,
          p.unitLabel ?? null,
          p.availability ?? "semanal",
          p.tag ?? null,
          p.dietaryInfo ?? null,
          Boolean(p.localOnlyPinheiros),
          p.description,
          p.image ?? null,
          p.videoUrl ?? null,
          p.illustration,
          p.accentColor,
          p.featuredReel,
          p.visible,
          idx,
        ]
      );
    }

    await pool.query(
      `INSERT INTO schema_migrations (id) VALUES ($1) ON CONFLICT (id) DO NOTHING`,
      [migKey]
    );
  }

  // One-time catalog migration for the 9 Pudins (without size/weight)
  const pudinsMigKey = "2026_12_pudins_9_flavors_v1";
  const pudinsMigCheck = await pool.query<{ id: string }>(
    `SELECT id FROM schema_migrations WHERE id = $1`,
    [pudinsMigKey]
  );

  if (pudinsMigCheck.rows.length === 0) {
    const newPudimIds = new Set([
      "nb-pudim-tradicional",
      "nb-pudim-limao",
      "nb-pudim-leite-ninho",
      "nb-pudim-chocolate",
      "nb-pudim-cafe",
      "nb-pudim-morango",
      "nb-pudim-pacoca",
      "nb-pudim-doce-de-leite",
      "nb-pudim-laranja",
    ]);

    for (let idx = 0; idx < INITIAL_PRODUCTS.length; idx++) {
      const p = INITIAL_PRODUCTS[idx];
      if (!newPudimIds.has(p.id)) continue;
      await pool.query(
        `
        INSERT INTO products (
          id, pid, name, category, price, weight, unit_label, availability,
          tag, dietary_info, local_only_pinheiros, description, image_url, video_url,
          illustration, accent_color, featured_reel, visible, sort_order
        )
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
        ON CONFLICT (id) DO NOTHING
        `,
        [
          p.id,
          p.pid ?? null,
          p.name,
          p.category,
          p.price,
          p.weight ?? null,
          p.unitLabel ?? null,
          p.availability ?? "semanal",
          p.tag ?? null,
          p.dietaryInfo ?? null,
          Boolean(p.localOnlyPinheiros),
          p.description,
          p.image ?? null,
          p.videoUrl ?? null,
          p.illustration,
          p.accentColor,
          p.featuredReel,
          p.visible,
          idx,
        ]
      );
    }

    await pool.query(
      `INSERT INTO schema_migrations (id) VALUES ($1) ON CONFLICT (id) DO NOTHING`,
      [pudinsMigKey]
    );
  }

  // One-time seasonal transition: activate Ano Novo (Réveillon) theme on existing store_config_json
  const newYearMigKey = "2026_12_ano_novo_theme_v1";
  const newYearMigCheck = await pool.query<{ id: string }>(
    `SELECT id FROM schema_migrations WHERE id = $1`,
    [newYearMigKey]
  );

  if (newYearMigCheck.rows.length === 0) {
    const anoNovoPatch = {
      seasonalDecor: "ano_novo",
      christmasTheme: false,
      themePalette: {
        preset: "ano_novo",
        primary: "#8F6514",
        secondary: "#1B2A4A",
        accent: "#D4AF37",
        ink: "#2B2118",
        surface: "#FFFFFF",
        softSurface: "#FAF8F3",
      },
    };
    await pool.query(
      `
      UPDATE brand_settings
      SET store_config_json = COALESCE(store_config_json, '{}'::jsonb) || $1::jsonb,
          updated_at = now()
      WHERE id = 'default'
      `,
      [JSON.stringify(anoNovoPatch)]
    );
    await pool.query(
      `INSERT INTO schema_migrations (id) VALUES ($1) ON CONFLICT (id) DO NOTHING`,
      [newYearMigKey]
    );
  }

  // One-time 2027-01 transition: Official Neubas 60·30·10 palette, clean cookie/biscoito descriptions
  // (without sizes/weights/quantities and WITHOUT changing any product prices), ensure Cookie de Maracujá
  // is in catalog, and remove weights from Club Neubas plans.
  const oficialCleanMigKey = "2027_01_oficial_palette_and_clean_copy_v1";
  const oficialCleanMigCheck = await pool.query<{ id: string }>(
    `SELECT id FROM schema_migrations WHERE id = $1`,
    [oficialCleanMigKey]
  );

  if (oficialCleanMigCheck.rows.length === 0) {
    const norm = (s: string) =>
      s
        .trim()
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "");

    const stripWeightText = (text: string) =>
      text
        .replace(/\b(?:de\s+)?(?:180|200|160|80|85)\s*g\b/gi, "")
        .replace(/\b2\s*unidades?\b/gi, "")
        .replace(/pacote\s+(?:fechado\s+)?com\s+v[aá]rios\s+cookies[^.]*\.?/gi, "")
        .replace(/\s*·\s*$/g, "")
        .replace(/^\s*·\s*/g, "")
        .replace(/\s{2,}/g, " ")
        .trim();

    // 1. Transition brand_settings to Official Neubas 60·30·10 palette and clean Club plans (preserving prices)
    const brandRes = await pool.query<{ store_config_json: StoreConfigJson | null }>(
      `SELECT store_config_json FROM brand_settings WHERE id = 'default' LIMIT 1`
    );
    const existingCfg: StoreConfigJson =
      brandRes.rows[0]?.store_config_json &&
      typeof brandRes.rows[0].store_config_json === "object"
        ? { ...brandRes.rows[0].store_config_json }
        : {};

    const updatedClubPlans = Array.isArray(existingCfg.clubPlans)
      ? existingCfg.clubPlans.map((plan) => {
          const n = norm(plan.name || "");
          if (n.includes("doce todo") || plan.id === "club-docinho" || plan.price === 59) {
            return {
              ...plan,
              accentColor: "#4B2E22",
              summary:
                "4 cookies + 2 brownies ou potes da semana, todo mês, com frete grátis. Cancele quando quiser.",
              perks: Array.isArray(plan.perks)
                ? plan.perks
                    .map((pk) =>
                      stripWeightText(
                        pk.replace(/4\s+cookies\s+de\s+\d+\s*g/gi, "4 cookies")
                      )
                    )
                    .filter(Boolean)
                : [
                    "4 cookies + 2 brownies ou potes da semana, todo mês",
                    "Frete grátis em todas as entregas do Club",
                    "Cancele quando quiser, sem fidelidade",
                  ],
            };
          }
          if (
            n.includes("fornada") ||
            n.includes("confeiteira") ||
            plan.id === "club-confeiteira" ||
            plan.price === 119
          ) {
            return {
              ...plan,
              accentColor: "#B3122F",
              summary:
                "10 cookies + 4 doces da semana, todo mês, com frete grátis. Cancele quando quiser.",
              perks: Array.isArray(plan.perks)
                ? plan.perks
                    .map((pk) =>
                      stripWeightText(
                        pk.replace(/10\s+cookies\s+de\s+\d+\s*g/gi, "10 cookies")
                      )
                    )
                    .filter(Boolean)
                : [
                    "10 cookies + 4 doces da semana, todo mês",
                    "Frete grátis garantido em toda a assinatura",
                    "Cancele quando quiser, sem fidelidade",
                  ],
            };
          }
          if (
            n.includes("premium") ||
            n.includes("vovo") ||
            plan.id === "club-vovo" ||
            plan.price === 189
          ) {
            return {
              ...plan,
              accentColor: "#4B2E22",
              summary:
                "20 cookies + 8 doces premium, todo mês, com frete grátis. Cancele quando quiser.",
              perks: Array.isArray(plan.perks)
                ? plan.perks
                    .map((pk) =>
                      stripWeightText(
                        pk.replace(/20\s+cookies\s+de\s+\d+\s*g/gi, "20 cookies")
                      )
                    )
                    .filter(Boolean)
                : [
                    "20 cookies + 8 doces premium, todo mês",
                    "Frete grátis prioritário em toda a assinatura",
                    "Cancele quando quiser, sem fidelidade",
                  ],
            };
          }
          return {
            ...plan,
            summary: stripWeightText(plan.summary || ""),
            perks: Array.isArray(plan.perks)
              ? plan.perks.map((pk) => stripWeightText(pk)).filter(Boolean)
              : [],
          };
        })
      : undefined;

    const cleanNotesMap = (notes?: Record<string, string>) => {
      if (!notes || typeof notes !== "object") return notes;
      const out: Record<string, string> = {};
      for (const [k, v] of Object.entries(notes)) {
        if (typeof v === "string") {
          out[k] = stripWeightText(v);
        }
      }
      return out;
    };

    const updatedHomeShowcase: HomeShowcaseConfig | undefined =
      existingCfg.homeShowcase
        ? {
            ...existingCfg.homeShowcase,
            ...(existingCfg.homeShowcase.favorites
              ? {
                  favorites: {
                    ...existingCfg.homeShowcase.favorites,
                    cardNotes: cleanNotesMap(
                      existingCfg.homeShowcase.favorites.cardNotes
                    ),
                  },
                }
              : {}),
            ...(existingCfg.homeShowcase.seasonal
              ? {
                  seasonal: {
                    ...existingCfg.homeShowcase.seasonal,
                    cardNotes: cleanNotesMap(
                      existingCfg.homeShowcase.seasonal.cardNotes
                    ),
                  },
                }
              : {}),
          }
        : undefined;

    const oficialPatch: StoreConfigJson = {
      seasonalDecor: "nenhum",
      christmasTheme: false,
      themePalette: {
        preset: "oficial",
        primary: "#B3122F",
        secondary: "#4B2E22",
        accent: "#4B2E22",
        ink: "#4B2E22",
        surface: "#FFFFFF",
        softSurface: "#FAF6F0",
      },
      ...(updatedClubPlans ? { clubPlans: updatedClubPlans } : {}),
      ...(updatedHomeShowcase ? { homeShowcase: updatedHomeShowcase } : {}),
    };

    await pool.query(
      `
      UPDATE brand_settings
      SET store_config_json = COALESCE(store_config_json, '{}'::jsonb) || $1::jsonb,
          updated_at = now()
      WHERE id = 'default'
      `,
      [JSON.stringify(oficialPatch)]
    );

    // 2. Clean product subtitles, weights, and descriptions WITHOUT touching prices
    const prodRows = await pool.query<{
      id: string;
      name: string;
      category: string;
      weight: string | null;
      unit_label: string | null;
      description: string;
      availability: string | null;
      visible: boolean;
      local_only_pinheiros: boolean | null;
    }>(
      `SELECT id, name, category, weight, unit_label, description, availability, visible, local_only_pinheiros FROM products`
    );

    for (const row of prodRows.rows) {
      const n = norm(row.name || "");
      let nextWeight: string | null = row.weight;
      let nextUnitLabel: string | null = row.unit_label;
      let nextDesc: string = row.description || "";
      let nextCategory: string = row.category;
      let nextAvailability: string = row.availability || "semanal";
      let nextVisible: boolean = Boolean(row.visible);
      let nextLocalOnly: boolean = Boolean(row.local_only_pinheiros);
      let changed = false;

      if (
        row.id === "nb-biscoito-cafe-choc" ||
        (n.includes("cafe") && n.includes("chocolate") && (n.includes("biscoito") || n.includes("cookie")))
      ) {
        nextWeight = null;
        nextUnitLabel = "Cookies artesanais";
        nextDesc =
          "Biscoito artesanal de café com chocolate, crocante por fora e com sabor de café de verdade. Feito à mão na Neubas, em Pinheiros - ES, com ingredientes da roça.";
        changed = true;
      } else if (
        row.id === "nb-cookie-belga" ||
        (n.includes("cookie") && n.includes("tradicional") && n.includes("70%"))
      ) {
        nextWeight = null;
        nextUnitLabel = "Cookies artesanais";
        nextDesc =
          "Cookie artesanal com gotas de chocolate 70%, macio por dentro e douradinho por fora. O clássico da fornada Neubas, feito à mão em Pinheiros - ES.";
        changed = true;
      } else if (
        row.id === "nb-cookie-limao-puro" ||
        (n.includes("cookie") && n.includes("limao") && !n.includes("goiabada"))
      ) {
        nextWeight = null;
        nextUnitLabel = "Cookies artesanais";
        nextDesc =
          "Cookie artesanal de limão, fresquinho e perfumado, com aquele azedinho na medida. Feito à mão na Neubas, em Pinheiros - ES.";
        changed = true;
      } else if (
        row.id === "nb-cookie-amanteigado" ||
        n === "cookie amanteigado"
      ) {
        nextWeight = null;
        nextUnitLabel = "Cookies artesanais";
        nextDesc =
          "Cookie amanteigado artesanal, que derrete na boca. Receita simples, bem feita, do jeitinho da roça. Feito à mão em Pinheiros - ES.";
        changed = true;
      } else if (
        row.id === "nb-sequilhos-leite-coco" ||
        n.includes("sequilho")
      ) {
        nextWeight = null;
        nextUnitLabel = "Biscoitos artesanais";
        nextDesc =
          "Sequilhos artesanais de leite condensado ou coco, levinhos e que derretem na boca. Feitos à mão na Neubas, em Pinheiros - ES.";
        changed = true;
      } else if (
        row.id === "nb-cookie-maracuja" ||
        (n.includes("cookie") && n.includes("maracuja"))
      ) {
        nextWeight = null;
        nextUnitLabel = "Cookies artesanais";
        nextDesc =
          "Cookie artesanal de maracujá, com o azedinho da fruta de verdade equilibrando o doce. Feito à mão na Neubas, em Pinheiros - ES.";
        nextCategory = "Cookies";
        nextAvailability = "semanal";
        nextVisible = true;
        nextLocalOnly = false;
        changed = true;
      } else {
        const isCookieOrBiscuit =
          row.category === "Cookies" ||
          n.includes("cookie") ||
          n.includes("biscoito") ||
          n.includes("casadinho") ||
          n.includes("suspiro") ||
          n.includes("cueca virada");

        if (isCookieOrBiscuit) {
          if (nextWeight) {
            nextWeight = null;
            changed = true;
          }
          if (
            !nextUnitLabel ||
            /pacote|pote|\d+\s*g|\d+\s*unid|unidades/i.test(nextUnitLabel)
          ) {
            nextUnitLabel =
              n.includes("biscoito") ||
              n.includes("casadinho") ||
              n.includes("suspiro") ||
              n.includes("cueca")
                ? "Biscoitos artesanais"
                : "Cookies artesanais";
            changed = true;
          }
          const cleaned = stripWeightText(nextDesc);
          if (cleaned && cleaned !== nextDesc) {
            nextDesc = cleaned;
            changed = true;
          }
        } else {
          if (nextWeight && /^(?:180|200|160|80|85)\s*g$/i.test(nextWeight.trim())) {
            nextWeight = null;
            changed = true;
          }
          if (nextUnitLabel && /(?:180|200|160|80|85)\s*g|2\s*unidades?/i.test(nextUnitLabel)) {
            nextUnitLabel = stripWeightText(nextUnitLabel) || null;
            changed = true;
          }
          if (/(?:180|200|160|80|85)\s*g|2\s*unidades?|pacote\s+(?:fechado\s+)?com\s+v[aá]rios/i.test(nextDesc)) {
            const cleaned = stripWeightText(nextDesc);
            if (cleaned && cleaned !== nextDesc) {
              nextDesc = cleaned;
              changed = true;
            }
          }
        }
      }

      if (changed) {
        await pool.query(
          `
          UPDATE products
          SET weight = $2,
              unit_label = $3,
              description = $4,
              category = $5,
              availability = $6,
              visible = $7,
              local_only_pinheiros = $8,
              updated_at = now()
          WHERE id = $1
          `,
          [
            row.id,
            nextWeight,
            nextUnitLabel,
            nextDesc,
            nextCategory,
            nextAvailability,
            nextVisible,
            nextLocalOnly,
          ]
        );
      }
    }

    await pool.query(
      `INSERT INTO schema_migrations (id) VALUES ($1) ON CONFLICT (id) DO NOTHING`,
      [oficialCleanMigKey]
    );
  }

  await pool.query(
    `INSERT INTO schema_migrations (id) VALUES ($1) ON CONFLICT (id) DO NOTHING`,
    [SCHEMA_READY_MIGRATION_ID]
  );
}

export async function ensureSchema(): Promise<void> {
  if (!globalThis.__neubasSchemaReady) {
    globalThis.__neubasSchemaReady = runSchemaAndSeed().catch((err) => {
      globalThis.__neubasSchemaReady = undefined;
      throw err;
    });
  }
  await globalThis.__neubasSchemaReady;
}

/**
 * Runs a Neon query/operation with automatic 1-shot recovery when the pool
 * became stale (branch paused/restored/reset) or a table/column was recreated.
 */
export async function withNeonPoolRetry<T>(
  operation: () => Promise<T>
): Promise<T> {
  try {
    await ensureSchema();
    return await operation();
  } catch (firstErr) {
    const pgCode =
      typeof firstErr === "object" && firstErr !== null && "code" in firstErr
        ? String((firstErr as { code?: unknown }).code || "")
        : "";
    const diag = classifyNeonError(firstErr);
    const shouldRetry =
      diag.code === "timeout" ||
      diag.code === "connection_error" ||
      pgCode === "42P01" ||
      pgCode === "42703" ||
      pgCode === "57P01" ||
      pgCode === "57P02" ||
      pgCode === "57P03" ||
      pgCode === "08003" ||
      pgCode === "08006";

    if (!shouldRetry) {
      throw firstErr;
    }

    resetPool();
    await ensureSchema();
    return await operation();
  }
}

export interface ProductRow {
  id: string;
  pid: number | null;
  name: string;
  category: string;
  price: number;
  weight: string | null;
  unit_label: string | null;
  availability: string | null;
  tag: string | null;
  dietary_info: string | null;
  local_only_pinheiros: boolean | null;
  description: string;
  image_url: string | null;
  video_url: string | null;
  illustration: string;
  accent_color: string;
  featured_reel: boolean;
  visible: boolean;
}

export function mapProductRow(row: ProductRow): Product {
  return {
    id: row.id,
    pid: row.pid ?? undefined,
    name: row.name,
    category: row.category as ProductCategory,
    price: Number(row.price),
    weight: row.weight ?? undefined,
    unitLabel: row.unit_label ?? undefined,
    availability:
      row.availability === "encomenda"
        ? ("encomenda" as ProductAvailability)
        : ("semanal" as ProductAvailability),
    tag: row.tag ?? undefined,
    dietaryInfo: row.dietary_info ?? undefined,
    localOnlyPinheiros: Boolean(row.local_only_pinheiros),
    description: row.description,
    image: row.image_url ?? undefined,
    videoUrl: row.video_url ?? undefined,
    illustration: row.illustration as Product["illustration"],
    accentColor: row.accent_color,
    featuredReel: Boolean(row.featured_reel),
    visible: Boolean(row.visible),
  };
}

export interface StoreConfigJson {
  christmasTheme?: boolean;
  seasonalDecor?: SeasonalDecorMode;
  shippingConfig?: ShippingConfig;
  clubPlans?: ClubPlan[];
  basketTiers?: BasketTier[];
  packagingOptions?: PackagingOption[];
  inPersonEvents?: InPersonEvent[];
  homeShowcase?: HomeShowcaseConfig;
  themePalette?: ThemePaletteConfig;
  analytics?: AnalyticsConfig;
  cloudinary?: CloudinaryConfig;
  pixConfig?: PixConfig;
  googleReviewUrl?: string;
}

export interface BrandRow {
  logo_url: string | null;
  app_icon_url: string | null;
  brand_name: string | null;
  infinite_pay_handle: string | null;
  store_config_json: StoreConfigJson | null;
}

export function mapBrandRow(row?: BrandRow): BrandSettings {
  if (!row) return {};
  const cfg = row.store_config_json ?? {};
  return {
    logoUrl: row.logo_url ?? undefined,
    appIconUrl: row.app_icon_url ?? undefined,
    brandName: row.brand_name ?? undefined,
    infinitePayHandle: row.infinite_pay_handle ?? undefined,
    christmasTheme:
      typeof cfg.christmasTheme === "boolean" ? cfg.christmasTheme : undefined,
    seasonalDecor:
      cfg.seasonalDecor === "ano_novo" ||
      cfg.seasonalDecor === "natal" ||
      cfg.seasonalDecor === "nenhum"
        ? cfg.seasonalDecor
        : undefined,
    shippingConfig: cfg.shippingConfig,
    clubPlans: Array.isArray(cfg.clubPlans) ? cfg.clubPlans : undefined,
    basketTiers: Array.isArray(cfg.basketTiers) ? cfg.basketTiers : undefined,
    packagingOptions: Array.isArray(cfg.packagingOptions)
      ? cfg.packagingOptions
      : undefined,
    inPersonEvents: Array.isArray(cfg.inPersonEvents)
      ? cfg.inPersonEvents
      : undefined,
    homeShowcase:
      cfg.homeShowcase && typeof cfg.homeShowcase === "object"
        ? cfg.homeShowcase
        : undefined,
    themePalette:
      cfg.themePalette && typeof cfg.themePalette === "object"
        ? cfg.themePalette
        : undefined,
    analytics:
      cfg.analytics && typeof cfg.analytics === "object"
        ? cfg.analytics
        : undefined,
    cloudinary:
      cfg.cloudinary && typeof cfg.cloudinary === "object"
        ? cfg.cloudinary
        : undefined,
    pixConfig:
      cfg.pixConfig && typeof cfg.pixConfig === "object"
        ? cfg.pixConfig
        : undefined,
    googleReviewUrl:
      typeof cfg.googleReviewUrl === "string" && cfg.googleReviewUrl.trim()
        ? cfg.googleReviewUrl.trim()
        : undefined,
  };
}
