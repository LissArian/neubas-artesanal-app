import QRCode from "qrcode";

/**
 * Official Banco Central do Brasil EMVCo Static/Amount-Locked Pix BR Code builder.
 * Generates 100% compliant "Pix Copia e Cola" strings + crisp QR Code Data URLs
 * recognized by every Brazilian bank app (Nubank, Inter, Itaú, Bradesco, BB, Caixa,
 * InfinitePay, Mercado Pago, PicPay, etc.).
 */

function stripDiacritics(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9 \-./]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function formatTlv(id: string, value: string): string {
  const len = value.length.toString().padStart(2, "0");
  return `${id}${len}${value}`;
}

/**
 * Standard EMVCo CRC-16/CCITT-FALSE (polynomial 0x1021, initial value 0xFFFF).
 */
function crc16Ccitt(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i += 1) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

/**
 * Normalizes a Brazilian Pix key (EVP UUID, e-mail, CPF, CNPJ, or phone number).
 */
export function normalizePixKey(rawKey: string): string {
  const trimmed = rawKey.trim();
  if (!trimmed) return "";

  // Email
  if (trimmed.includes("@")) {
    return trimmed.toLowerCase();
  }

  // Random UUID key (EVP)
  if (
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      trimmed
    )
  ) {
    return trimmed.toLowerCase();
  }

  // Already E.164 phone (+55...)
  if (trimmed.startsWith("+")) {
    const digits = trimmed.replace(/\D/g, "");
    return digits.length >= 12 ? `+${digits}` : trimmed;
  }

  const digits = trimmed.replace(/\D/g, "");
  // Formatted phone like (27) 99768-2682
  if (/[() ]/.test(trimmed) && (digits.length === 10 || digits.length === 11)) {
    return `+55${digits}`;
  }
  // CPF (11 digits) or CNPJ (14 digits)
  if (digits.length === 11 || digits.length === 14) {
    return digits;
  }

  return trimmed;
}

export interface PixBrCodeInput {
  pixKey: string;
  merchantName?: string;
  merchantCity?: string;
  amount?: number;
  txid?: string;
  description?: string;
}

export function buildPixBrCode(input: PixBrCodeInput): string {
  const key = normalizePixKey(input.pixKey);
  if (!key) return "";

  const cleanName = (
    stripDiacritics(input.merchantName || "NEUBAS CONFEITARIA") ||
    "NEUBAS CONFEITARIA"
  )
    .toUpperCase()
    .slice(0, 25);

  const cleanCity = (
    stripDiacritics(input.merchantCity || "PINHEIROS") || "PINHEIROS"
  )
    .toUpperCase()
    .slice(0, 15);

  const cleanTxid = (input.txid || "***")
    .replace(/[^A-Za-z0-9]/g, "")
    .toUpperCase()
    .slice(0, 25) || "***";

  const cleanDesc = input.description
    ? stripDiacritics(input.description).slice(0, 40)
    : "";

  const guiField = formatTlv("00", "br.gov.bcb.pix");
  const keyField = formatTlv("01", key);
  const descField = cleanDesc ? formatTlv("02", cleanDesc) : "";
  const merchantAccountInfo = formatTlv("26", `${guiField}${keyField}${descField}`);

  const amountField =
    typeof input.amount === "number" &&
    Number.isFinite(input.amount) &&
    input.amount > 0
      ? formatTlv("54", input.amount.toFixed(2))
      : "";

  const additionalDataField = formatTlv("62", formatTlv("05", cleanTxid));

  const withoutCrc = [
    formatTlv("00", "01"), // Payload Format Indicator
    merchantAccountInfo, // Merchant Account Information (Pix)
    formatTlv("52", "0000"), // Merchant Category Code
    formatTlv("53", "986"), // Transaction Currency (BRL)
    amountField,
    formatTlv("58", "BR"), // Country Code
    formatTlv("59", cleanName), // Merchant Name
    formatTlv("60", cleanCity), // Merchant City
    additionalDataField, // TXID
    "6304", // CRC16 header
  ].join("");

  return `${withoutCrc}${crc16Ccitt(withoutCrc)}`;
}

export async function generatePixQrDataUrl(brCode: string): Promise<string> {
  if (!brCode) return "";
  return QRCode.toDataURL(brCode, {
    width: 320,
    margin: 2,
    errorCorrectionLevel: "M",
    color: {
      dark: "#432724",
      light: "#FFFFFF",
    },
  });
}
