export const SHEETS_URL =
  "https://script.google.com/macros/s/AKfycbwaHovjh1cLU4Pjy9H9twsiNehZLEcExbVMu0sPV3ytgrbpSJVORLn67qfT9AIQT-ca/exec";

export const WHATSAPP_NUM = "5527997682682";

export const FREE_SHIPPING_THRESHOLD = 120;
export const STANDARD_SHIPPING_FEE = 14;
export const GIFT_PACKAGING_FEE = 9;
export const MAX_CARD_MESSAGE_LENGTH = 140;

// NOTE: staff code verification happens ONLY server-side (/api/admin/login).
// No code hashes are shipped in the public bundle.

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

// Unambiguous alphabet (no I/L/O/0/1) for order codes read aloud on WhatsApp.
// 32^6 ≈ 1.07 billion codes — enumeration and collisions are impractical.
const ORDER_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const ORDER_CODE_LENGTH = 6;

export function generateOrderCode(): string {
  const bytes = new Uint8Array(ORDER_CODE_LENGTH);
  crypto.getRandomValues(bytes);
  let suffix = "";
  for (const b of bytes) {
    suffix += ORDER_CODE_ALPHABET[b % ORDER_CODE_ALPHABET.length];
  }
  return `NB${suffix}`;
}

export function buildWhatsAppUrl(message: string): string {
  return `https://wa.me/${WHATSAPP_NUM}?text=${encodeURIComponent(message)}`;
}
