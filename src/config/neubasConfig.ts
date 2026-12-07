export const SHEETS_URL =
  "https://script.google.com/macros/s/AKfycbwaHovjh1cLU4Pjy9H9twsiNehZLEcExbVMu0sPV3ytgrbpSJVORLn67qfT9AIQT-ca/exec";

export const WHATSAPP_NUM = "5527997682682";

export const FREE_SHIPPING_THRESHOLD = 120;
export const STANDARD_SHIPPING_FEE = 14;
export const GIFT_PACKAGING_FEE = 9;
export const MAX_CARD_MESSAGE_LENGTH = 140;

/**
 * SHA-256 digests of ("neubas·" + codigo) allowed to unlock /#/admin.
 */
export const STAFF_CODE_HASHES = [
  "55f1906c8774aad2ce4797c7362915319abfaf74372f0e1430dd1d8781d30819",
  "c1dc2bdd7100a385c86ab49983dbceaa5d30b36f5ae3c1e529c94f5b3e9493a9",
  "839294b509a684751e9938bc0f88e8d0e61d7be0731e3bb3fa370a4169ce2805",
];

const MAX_STAFF_ATTEMPTS = 5;
const STAFF_LOCKOUT_MS = 30_000;
let failedStaffAttempts = 0;
let staffLockoutUntil = 0;

export const STORAGE_KEYS = {
  PRODUCTS: "neubas_products_v1",
  BAG: "neubas_bag_v1",
  BASKET: "neubas_active_basket_v1",
  CUSTOMER: "neubas_customer_v1",
  ORDERS: "neubas_orders_v1",
  MESSAGES: "neubas_messages_v1",
  NEWSLETTER: "neubas_newsletter_v1",
  BRAND: "neubas_brand_v1",
  LOCATION: "neubas_delivery_location_v1",
  ONBOARDING_SEEN: "neubas_onboarding_seen_v1",
} as const;

export function formatBRL(value: number): string {
  return value.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

export async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function verifyStaffCode(code: string): Promise<boolean> {
  const normalized = code.trim();
  if (!normalized) return false;
  const digest = await sha256Hex(`neubas·${normalized}`);
  return STAFF_CODE_HASHES.includes(digest);
}

export async function verifyStaffCodeWithLimit(
  code: string
): Promise<{ ok: boolean; lockedSeconds?: number }> {
  const now = Date.now();
  if (now < staffLockoutUntil) {
    return {
      ok: false,
      lockedSeconds: Math.ceil((staffLockoutUntil - now) / 1000),
    };
  }

  const ok = await verifyStaffCode(code);
  if (ok) {
    failedStaffAttempts = 0;
    staffLockoutUntil = 0;
    return { ok: true };
  }

  failedStaffAttempts += 1;
  if (failedStaffAttempts >= MAX_STAFF_ATTEMPTS) {
    failedStaffAttempts = 0;
    staffLockoutUntil = Date.now() + STAFF_LOCKOUT_MS;
    return { ok: false, lockedSeconds: Math.ceil(STAFF_LOCKOUT_MS / 1000) };
  }

  return { ok: false };
}

export function generateOrderCode(): string {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  const num = 10000 + (arr[0] % 90000);
  return `NB${num}`;
}

export function buildWhatsAppUrl(message: string): string {
  return `https://wa.me/${WHATSAPP_NUM}?text=${encodeURIComponent(message)}`;
}
