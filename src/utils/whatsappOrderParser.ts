import { generateOrderCode } from "../config/neubasConfig";
import type { DeliveryZone, OrderStatus } from "../types/neubas";

export interface ParsedWhatsAppItem {
  title: string;
  quantity: number;
  unitPrice: number;
  notes?: string;
}

export interface ParsedWhatsAppOrder {
  code: string;
  codeDetected: boolean;
  customerName: string;
  customerWhatsapp: string;
  customerEmail: string;
  customerCep: string;
  customerNumber: string;
  customerAddress: string;
  deliveryMethod: string;
  deliveryZone: DeliveryZone;
  scheduledDate: string; // YYYY-MM-DD
  scheduledWindow: string;
  payment: string;
  paymentStatus: "pending" | "paid";
  orderStatus: OrderStatus;
  paymentUrl: string;
  items: ParsedWhatsAppItem[];
  subtotal: number;
  shipping: number;
  total: number;
  rawText: string;
  detectedFields: string[];
}

function parsePtBrMoney(raw: string): number {
  if (!raw) return 0;
  const cleaned = raw
    .replace(/R\$/gi, "")
    .replace(/\s+/g, "")
    .replace(/\.(?=\d{3}(?:[,.]|$))/g, "")
    .replace(",", ".");
  const match = cleaned.match(/-?\d+(?:\.\d+)?/);
  if (!match) return 0;
  const val = Number(match[0]);
  return Number.isFinite(val) && val >= 0 ? Math.round(val * 100) / 100 : 0;
}

function stripWhatsAppFormatting(line: string): string {
  return line.replace(/\*/g, "").replace(/_/g, "").trim();
}

function parsePtBrDateToYmd(raw: string): string {
  const m = raw.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);
  if (!m) return "";
  const day = m[1].padStart(2, "0");
  const month = m[2].padStart(2, "0");
  let year = m[3] || String(new Date().getFullYear());
  if (year.length === 2) year = `20${year}`;
  const numDay = Number(day);
  const numMonth = Number(month);
  if (numDay < 1 || numDay > 31 || numMonth < 1 || numMonth > 12) return "";
  return `${year}-${month}-${day}`;
}

function formatCep(raw: string): string {
  const digits = raw.replace(/\D/g, "").slice(0, 8);
  if (digits.length === 8) {
    return `${digits.slice(0, 5)}-${digits.slice(5)}`;
  }
  return digits;
}

function detectDeliveryZone(method: string, address: string, cep: string): DeliveryZone {
  const combined = `${method} ${address}`.toLowerCase();
  const cepDigits = cep.replace(/\D/g, "");
  if (
    combined.includes("pinheiros") ||
    combined.includes("retirada") ||
    combined.includes("loja") ||
    cepDigits === "29980000" ||
    cepDigits.startsWith("29980")
  ) {
    return "pinheiros";
  }
  if (combined.includes("/es") || combined.includes("espírito santo") || cepDigits.startsWith("29")) {
    return "es";
  }
  return "brasil";
}

function todayYmd(): string {
  return new Date().toLocaleDateString("en-CA", {
    timeZone: "America/Sao_Paulo",
  });
}

function extractLabeledValue(lines: string[], labels: string[]): string {
  for (const rawLine of lines) {
    const clean = stripWhatsAppFormatting(rawLine);
    for (const label of labels) {
      const re = new RegExp(`^${label}\\s*:\\s*(.+)$`, "i");
      const match = clean.match(re);
      if (match?.[1]?.trim()) {
        return match[1].trim();
      }
    }
  }
  return "";
}

/**
 * Parses a Neubas WhatsApp order message (exact app template OR freeform customer text)
 * into structured customer + order + item fields ready for review and Neon persistence.
 */
export function parseWhatsAppOrderText(rawText: string): ParsedWhatsAppOrder {
  const normalized = rawText.replace(/\r\n/g, "\n").trim();
  const lines = normalized.split("\n");
  const cleanAll = stripWhatsAppFormatting(normalized);
  const detectedFields: string[] = [];

  // 1. Order code (e.g., NB7K3P9W)
  const codeMatch = cleanAll.match(/\b(NB[A-Z0-9]{4,10})\b/i);
  const codeDetected = Boolean(codeMatch?.[1]);
  const code = codeDetected ? codeMatch![1].toUpperCase() : generateOrderCode();
  if (codeDetected) detectedFields.push("código");

  // 2. Customer name
  let customerName = extractLabeledValue(lines, [
    "Cliente",
    "Nome",
    "Nome completo",
  ]);
  if (customerName) detectedFields.push("nome");

  // 3. Customer WhatsApp / Phone
  let customerWhatsapp = extractLabeledValue(lines, [
    "WhatsApp",
    "Telefone",
    "Celular",
    "Fone",
    "Contato",
  ]);
  if (!customerWhatsapp) {
    const phoneMatch = cleanAll.match(
      /(?:\+?55\s*)?(?:\(?\d{2}\)?\s*)?9?\d{4}[-.\s]?\d{4}\b/
    );
    if (phoneMatch) {
      customerWhatsapp = phoneMatch[0].trim();
    }
  }
  if (customerWhatsapp) detectedFields.push("telefone");

  // 4. Customer Email
  let customerEmail = extractLabeledValue(lines, ["E-mail", "Email", "E mail"]);
  if (!customerEmail) {
    const emailMatch = cleanAll.match(
      /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/
    );
    if (emailMatch) {
      customerEmail = emailMatch[0].trim().toLowerCase();
    }
  } else {
    customerEmail = customerEmail.toLowerCase();
  }
  if (customerEmail) detectedFields.push("e-mail");

  // 5. Address, Number & CEP
  const rawAddressLine = extractLabeledValue(lines, [
    "Endereço",
    "Endereco",
    "Agendamento da retirada",
    "Retirada",
    "Local",
  ]);
  let customerCep = "";
  let customerNumber = "";
  let customerAddress = rawAddressLine;

  const cepFromAddress = rawAddressLine.match(/CEP\s*:?\s*(\d{5}-?\d{3})/i);
  const cepFromWhole = cleanAll.match(/\bCEP\s*:?\s*(\d{5}-?\d{3})\b/i) ||
    cleanAll.match(/\b(\d{5}-\d{3})\b/);
  if (cepFromAddress?.[1]) {
    customerCep = formatCep(cepFromAddress[1]);
    customerAddress = customerAddress
      .replace(/\s*[—–-]\s*CEP\s*:?\s*\d{5}-?\d{3}/i, "")
      .trim();
  } else if (cepFromWhole?.[1]) {
    customerCep = formatCep(cepFromWhole[1]);
  }
  if (customerCep) detectedFields.push("CEP");

  const numMatch = customerAddress.match(/,?\s*n[º°o.]?\s*([a-zA-Z0-9/-]+)/i);
  if (numMatch?.[1]) {
    customerNumber = numMatch[1].trim();
    customerAddress = customerAddress
      .replace(/,?\s*n[º°o.]?\s*[a-zA-Z0-9/-]+/i, "")
      .replace(/,\s*$/, "")
      .trim();
  } else if (/retirada/i.test(rawAddressLine)) {
    customerNumber = "Retirada na loja";
  }

  if (customerAddress) detectedFields.push("endereço");

  // 6. Delivery method
  let deliveryMethod = extractLabeledValue(lines, [
    "Recebimento",
    "Entrega",
    "Modo de entrega",
  ]);
  if (!deliveryMethod) {
    deliveryMethod = /retirada/i.test(rawAddressLine)
      ? "Retirada na loja (Grátis)"
      : "Entrega em Pinheiros";
  }
  const deliveryZone = detectDeliveryZone(
    deliveryMethod,
    customerAddress,
    customerCep
  );

  // 7. Scheduled date & time window
  const rawSchedule = extractLabeledValue(lines, [
    "Data e horário escolhidos",
    "Data e horario escolhidos",
    "Data escolhida",
    "Agendamento",
    "Data",
  ]);
  let scheduledDate = parsePtBrDateToYmd(rawSchedule) || todayYmd();
  let scheduledWindow = "";
  if (rawSchedule) {
    const parts = rawSchedule.split(/[·•|-]/).map((s) => s.trim());
    if (parts.length > 1) {
      scheduledWindow = parts.slice(1).join(" · ").trim();
    } else if (!parsePtBrDateToYmd(rawSchedule)) {
      scheduledWindow = rawSchedule;
    }
    detectedFields.push("data");
  }

  // 8. Payment method & link
  let payment = extractLabeledValue(lines, [
    "Pagamento",
    "Forma de pagamento",
  ]);
  if (!payment) {
    if (/pix/i.test(cleanAll)) payment = "Pix";
    else if (/cart[aã]o/i.test(cleanAll)) payment = "Cartão de crédito";
    else if (/dinheiro/i.test(cleanAll)) payment = "Dinheiro na entrega";
    else payment = "InfinitePay (Pix ou Cartão online)";
  }
  const paymentUrl = extractLabeledValue(lines, [
    "Link InfinitePay",
    "Link de pagamento",
  ]);

  // 9. Items list
  const items: ParsedWhatsAppItem[] = [];
  let inItemsBlock = false;

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const cleanLine = stripWhatsAppFormatting(rawLine);
    if (!cleanLine) {
      if (inItemsBlock && items.length > 0) {
        inItemsBlock = false;
      }
      continue;
    }

    if (/^Itens do pedido\s*:?$/i.test(cleanLine) || /^Itens\s*:?$/i.test(cleanLine)) {
      inItemsBlock = true;
      continue;
    }

    if (/^(Subtotal|Frete|Total|Link InfinitePay)\s*:/i.test(cleanLine)) {
      inItemsBlock = false;
      continue;
    }

    // Sub-detail lines for baskets ("Doces:", "Embalagem:", "Recado no cartão:")
    if (
      items.length > 0 &&
      /^(Doces|Embalagem|Recado no cart[aã]o|Observa[çc][aã]o)\s*:/i.test(cleanLine)
    ) {
      const prev = items[items.length - 1];
      prev.notes = prev.notes ? `${prev.notes} | ${cleanLine}` : cleanLine;
      continue;
    }

    // Match bullet or numbered item line: "• 2x Cookie Tradicional — R$ 30,00" or "2x Cookie - R$ 30"
    const itemRe =
      /^(?:[•\-*▪–]\s*)?(\d{1,3})\s*[xX×]\s+(.+?)(?:\s*[—–-]\s*R\$\s*([\d.,]+)|\s+R\$\s*([\d.,]+))?$/;
    const m = cleanLine.match(itemRe);
    if (m && (inItemsBlock || /^[•\-*▪–]/.test(rawLine.trim()) || Boolean(m[3] || m[4]))) {
      const qty = Math.max(1, Math.min(99, parseInt(m[1], 10) || 1));
      const title = m[2].replace(/\s*[—–-]\s*$/, "").trim();
      const lineTotalRaw = m[3] || m[4] || "";
      const lineTotal = parsePtBrMoney(lineTotalRaw);
      const unitPrice =
        lineTotal > 0 ? Math.round((lineTotal / qty) * 100) / 100 : 0;
      if (title.length >= 2) {
        items.push({ title, quantity: qty, unitPrice });
      }
    }
  }

  if (items.length > 0) detectedFields.push(`${items.length} item(ns)`);

  // 10. Subtotal, Shipping, Total
  const rawSubtotal = extractLabeledValue(lines, ["Subtotal"]);
  const rawShipping = extractLabeledValue(lines, ["Frete", "Taxa de entrega"]);
  const rawTotal = extractLabeledValue(lines, [
    "Total",
    "Total dos produtos",
    "Valor total",
  ]);

  const computedItemsSubtotal =
    Math.round(
      items.reduce((sum, it) => sum + it.quantity * it.unitPrice, 0) * 100
    ) / 100;
  const parsedSubtotal = parsePtBrMoney(rawSubtotal);
  const subtotal =
    computedItemsSubtotal > 0 ? computedItemsSubtotal : parsedSubtotal;

  const shipping = /gr[aá]tis|a combinar|retirada/i.test(rawShipping)
    ? 0
    : parsePtBrMoney(rawShipping);

  const parsedTotal = parsePtBrMoney(rawTotal);
  const total =
    subtotal > 0
      ? Math.round((subtotal + shipping) * 100) / 100
      : parsedTotal;

  // Determine initial status based on scheduled date
  const today = todayYmd();
  const orderStatus: OrderStatus =
    scheduledDate > today ? "agendado" : "novo";

  return {
    code,
    codeDetected,
    customerName,
    customerWhatsapp,
    customerEmail,
    customerCep,
    customerNumber,
    customerAddress,
    deliveryMethod,
    deliveryZone,
    scheduledDate,
    scheduledWindow,
    payment,
    paymentStatus: "pending",
    orderStatus,
    paymentUrl,
    items:
      items.length > 0
        ? items
        : [{ title: "", quantity: 1, unitPrice: total > 0 ? total : 0 }],
    subtotal,
    shipping,
    total,
    rawText: normalized,
    detectedFields,
  };
}
