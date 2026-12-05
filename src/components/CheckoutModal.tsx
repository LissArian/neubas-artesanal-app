import { CheckCircle2, MessageCircle, X } from "lucide-react";
import { useEffect, useState } from "react";
import {
  buildWhatsAppUrl,
  formatBRL,
  generateOrderCode,
} from "../config/neubasConfig";
import { submitOrderToBackend } from "../services/sheetsApi";
import type {
  BagItem,
  CheckoutFormData,
  CustomerProfile,
  OrderRecord,
  PaymentMethod,
} from "../types/neubas";
import { calculateBagTotals } from "./BagDrawer";

const PAYMENT_OPTIONS: PaymentMethod[] = [
  "Pix",
  "Cartão de crédito",
  "Dinheiro na entrega",
];

interface CheckoutModalProps {
  isOpen: boolean;
  items: BagItem[];
  savedCustomer: CustomerProfile | null;
  onClose: () => void;
  onOrderCompleted: (order: OrderRecord, updatedCustomer: CustomerProfile) => void;
}

function formatCep(value: string): string {
  const digits = value.replace(/\D/g, "").slice(0, 8);
  if (digits.length > 5) {
    return `${digits.slice(0, 5)}-${digits.slice(5)}`;
  }
  return digits;
}

function buildOrderWhatsAppSummary(
  code: string,
  form: CheckoutFormData,
  items: BagItem[],
  subtotal: number,
  shipping: number,
  total: number
): string {
  const lines: string[] = [
    `Olá Neubas! Fiz o pedido *${code}* pelo app:`,
    "",
    `*Cliente:* ${form.name}`,
    `*WhatsApp:* ${form.whatsapp}`,
    `*E-mail:* ${form.email}`,
    `*Endereço:* ${form.address}, nº ${form.number} — CEP ${form.cep}`,
    `*Pagamento:* ${form.payment}`,
    "",
    "*Itens do pedido:*",
  ];

  items.forEach((item) => {
    lines.push(
      `• ${item.quantity}x ${item.title} — ${formatBRL(item.unitPrice * item.quantity)}`
    );
    if (item.basketDetails) {
      const inner = item.basketDetails.lines
        .map((l) => `${l.qty}x ${l.name}`)
        .join(", ");
      lines.push(`   Doces: ${inner}`);
      lines.push(`   Embalagem: ${item.basketDetails.packagingLabel}`);
      if (item.basketDetails.cardMessage) {
        lines.push(`   Recado no cartão: "${item.basketDetails.cardMessage}"`);
      }
    }
  });

  lines.push("");
  lines.push(`*Subtotal:* ${formatBRL(subtotal)}`);
  lines.push(`*Frete:* ${shipping === 0 ? "Grátis" : formatBRL(shipping)}`);
  lines.push(`*Total:* ${formatBRL(total)}`);

  return lines.join("\n");
}

export function CheckoutModal({
  isOpen,
  items,
  savedCustomer,
  onClose,
  onOrderCompleted,
}: CheckoutModalProps) {
  const [form, setForm] = useState<CheckoutFormData>({
    name: savedCustomer?.name ?? "",
    email: savedCustomer?.email ?? "",
    whatsapp: savedCustomer?.whatsapp ?? "",
    cep: savedCustomer?.cep ?? "",
    number: savedCustomer?.number ?? "",
    address: savedCustomer?.address ?? "",
    payment: "Pix",
  });
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [completedOrder, setCompletedOrder] = useState<OrderRecord | null>(null);
  const [sheetOffsetY, setSheetOffsetY] = useState(0);
  const [draggingSheet, setDraggingSheet] = useState(false);
  const sheetTouchStartY = useState<{ y: number; time: number } | null>(null);
  const [touchStart, setTouchStart] = sheetTouchStartY;

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
      setSheetOffsetY(0);
      setDraggingSheet(false);
    };
  }, [isOpen]);

  useEffect(() => {
    if (isOpen && !completedOrder && savedCustomer) {
      setForm((prev) => ({
        ...prev,
        name: prev.name || savedCustomer.name,
        email: prev.email || savedCustomer.email,
        whatsapp: prev.whatsapp || savedCustomer.whatsapp,
        cep: prev.cep || savedCustomer.cep,
        number: prev.number || savedCustomer.number,
        address: prev.address || savedCustomer.address,
      }));
    }
  }, [isOpen, savedCustomer, completedOrder]);

  if (!isOpen) return null;

  const { subtotal, shipping, total } = calculateBagTotals(items);

  const handleCepChange = async (raw: string) => {
    const formatted = formatCep(raw);
    setForm((prev) => ({ ...prev, cep: formatted }));
    const digits = formatted.replace(/\D/g, "");
    if (digits.length === 8) {
      try {
        const res = await fetch(`https://viacep.com.br/ws/${digits}/json/`);
        if (res.ok) {
          const data = await res.json();
          if (!data.erro && data.logradouro) {
            const addr = [data.logradouro, data.bairro, `${data.localidade}/${data.uf}`]
              .filter(Boolean)
              .join(" — ");
            setForm((prev) => ({
              ...prev,
              address: prev.address.trim() ? prev.address : addr,
            }));
          }
        }
      } catch {
        // optional helper; ignore network failures
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");

    if (
      !form.name.trim() ||
      !form.email.trim() ||
      !form.whatsapp.trim() ||
      !form.cep.trim() ||
      !form.number.trim() ||
      !form.address.trim()
    ) {
      setErrorMsg("Preencha todos os campos de entrega para concluir o pedido.");
      return;
    }

    setSubmitting(true);
    const code = generateOrderCode();
    const createdAt = new Date().toISOString();
    const customerProfile: CustomerProfile = {
      name: form.name.trim(),
      email: form.email.trim(),
      whatsapp: form.whatsapp.trim(),
      cep: form.cep.trim(),
      number: form.number.trim(),
      address: form.address.trim(),
    };

    const whatsappSummary = buildOrderWhatsAppSummary(
      code,
      { ...customerProfile, payment: form.payment },
      items,
      subtotal,
      shipping,
      total
    );

    const order: OrderRecord = {
      code,
      createdAt,
      customer: customerProfile,
      payment: form.payment,
      items: [...items],
      subtotal,
      shipping,
      total,
      whatsappSummary,
      syncedToSheets: false,
    };

    const synced = await submitOrderToBackend(order);
    const finalOrder: OrderRecord = { ...order, syncedToSheets: synced };

    setSubmitting(false);
    setCompletedOrder(finalOrder);
    onOrderCompleted(finalOrder, customerProfile);
  };

  const handleCloseAll = () => {
    setCompletedOrder(null);
    setErrorMsg("");
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#3b1f1c]/65 backdrop-blur-[2px] p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Finalizar pedido"
      onClick={handleCloseAll}
    >
      <div
        style={{
          transform: sheetOffsetY > 0 ? `translateY(${sheetOffsetY}px)` : undefined,
          transition: draggingSheet
            ? "none"
            : "transform 220ms cubic-bezier(0.16, 1, 0.3, 1)",
        }}
        className="w-full max-w-[460px] max-h-[92dvh] bg-[#FBF1DE] border-t-[3px] sm:border-[3px] border-[#3b1f1c] rounded-t-3xl sm:rounded-3xl shadow-neubas-lg flex flex-col overflow-hidden overscroll-contain"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header with swipe-down handle on mobile */}
        <div
          onTouchStart={(e) => {
            const t = e.touches[0];
            if (!t) return;
            setTouchStart({ y: t.clientY, time: Date.now() });
          }}
          onTouchMove={(e) => {
            const t = e.touches[0];
            if (!touchStart || !t) return;
            const dy = t.clientY - touchStart.y;
            if (dy > 0) {
              setDraggingSheet(true);
              setSheetOffsetY(dy);
            }
          }}
          onTouchEnd={() => {
            const elapsed = touchStart ? Math.max(1, Date.now() - touchStart.time) : 1000;
            const velocity = sheetOffsetY / elapsed;
            const shouldClose = sheetOffsetY > 90 || (sheetOffsetY > 36 && velocity > 0.35);
            setTouchStart(null);
            setDraggingSheet(false);
            setSheetOffsetY(0);
            if (shouldClose) {
              handleCloseAll();
            }
          }}
          className="px-4 pt-2.5 pb-3.5 bg-white border-b-[2.5px] border-[#3b1f1c] space-y-2"
        >
          <div
            aria-hidden="true"
            className="sm:hidden w-10 h-1.5 rounded-full bg-[#3b1f1c]/25 mx-auto"
          />
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[11px] font-bold text-[#5A2A45]">
                {completedOrder ? "Pedido registrado" : "Checkout rápido"}
              </p>
              <h2 className="font-display font-extrabold text-xl text-[#3b1f1c]">
                {completedOrder ? `Pedido ${completedOrder.code}` : "Dados para entrega"}
              </h2>
            </div>
            <button
              type="button"
              onClick={handleCloseAll}
              aria-label="Fechar checkout"
              className="w-10 h-10 rounded-xl bg-[#FBF1DE] border-2 border-[#3b1f1c] active-press flex items-center justify-center"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))]">
          {completedOrder ? (
            <div className="space-y-4">
              <div className="rounded-2xl border-[2.5px] border-[#3b1f1c] bg-white p-4 text-center space-y-2 shadow-neubas-sm">
                <div className="w-12 h-12 rounded-full bg-[#A9C93A] border-2 border-[#3b1f1c] flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-6 h-6 text-[#3b1f1c]" />
                </div>
                <p className="text-xs font-bold text-[#5A2A45]">Código do pedido</p>
                <p className="font-display font-extrabold text-3xl text-[#B3243F] tracking-wide tabular-nums">
                  {completedOrder.code}
                </p>
                <p className="text-xs text-[#3b1f1c]/80 leading-relaxed">
                  Seu pedido foi salvo! Agora toque no botão abaixo para enviar o resumo pronto no WhatsApp da Neubas e combinar o horário da entrega.
                </p>
              </div>

              <div className="rounded-2xl border-2 border-[#3b1f1c] bg-white p-3.5 text-xs space-y-1.5">
                <p className="font-display font-extrabold text-sm text-[#3b1f1c]">
                  Resumo do pedido
                </p>
                {completedOrder.items.map((item) => (
                  <div key={item.id} className="flex justify-between gap-2 text-[#3b1f1c]/85">
                    <span>
                      {item.quantity}x {item.title}
                    </span>
                    <span className="tabular-nums font-bold shrink-0">
                      {formatBRL(item.unitPrice * item.quantity)}
                    </span>
                  </div>
                ))}
                <div className="border-t border-[#3b1f1c]/15 pt-1.5 flex justify-between font-bold text-[#3b1f1c]">
                  <span>Pagamento: {completedOrder.payment}</span>
                  <span className="font-display font-extrabold text-base text-[#B3243F] tabular-nums">
                    {formatBRL(completedOrder.total)}
                  </span>
                </div>
              </div>

              <a
                href={buildWhatsAppUrl(completedOrder.whatsappSummary)}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full min-h-[52px] px-4 py-3 rounded-2xl bg-[#25D366] hover:bg-[#1fb958] text-[#3b1f1c] border-[2.5px] border-[#3b1f1c] shadow-neubas active-press font-display font-extrabold text-base flex items-center justify-center gap-2"
              >
                <MessageCircle className="w-5 h-5" />
                <span>Enviar pedido no WhatsApp</span>
              </a>

              <button
                type="button"
                onClick={handleCloseAll}
                className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-white border-2 border-[#3b1f1c] text-xs font-bold text-[#3b1f1c] active-press"
              >
                Voltar para a vitrine
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3.5">
              {/* Order Summary Strip */}
              <div className="rounded-xl border-2 border-[#3b1f1c] bg-white px-3.5 py-2.5 flex items-center justify-between text-xs">
                <span className="font-medium text-[#3b1f1c]/80">
                  {items.reduce((a, b) => a + b.quantity, 0)} item(ns) · Frete{" "}
                  {shipping === 0 ? "Grátis" : formatBRL(shipping)}
                </span>
                <span className="font-display font-extrabold text-lg text-[#B3243F] tabular-nums">
                  {formatBRL(total)}
                </span>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-bold text-[#3b1f1c] mb-1">
                    Nome completo
                  </label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="Ex.: Mariana Silva"
                    className="w-full min-h-[44px] rounded-xl border-2 border-[#3b1f1c] bg-white px-3 text-sm"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-[#3b1f1c] mb-1">
                      E-mail
                    </label>
                    <input
                      type="email"
                      required
                      value={form.email}
                      onChange={(e) => setForm({ ...form, email: e.target.value })}
                      placeholder="voce@email.com"
                      className="w-full min-h-[44px] rounded-xl border-2 border-[#3b1f1c] bg-white px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#3b1f1c] mb-1">
                      WhatsApp
                    </label>
                    <input
                      type="tel"
                      required
                      value={form.whatsapp}
                      onChange={(e) => setForm({ ...form, whatsapp: e.target.value })}
                      placeholder="(27) 99999-9999"
                      className="w-full min-h-[44px] rounded-xl border-2 border-[#3b1f1c] bg-white px-3 text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-[#3b1f1c] mb-1">
                      CEP
                    </label>
                    <input
                      type="text"
                      required
                      inputMode="numeric"
                      value={form.cep}
                      onChange={(e) => handleCepChange(e.target.value)}
                      placeholder="29000-000"
                      className="w-full min-h-[44px] rounded-xl border-2 border-[#3b1f1c] bg-white px-3 text-sm tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#3b1f1c] mb-1">
                      Número
                    </label>
                    <input
                      type="text"
                      required
                      value={form.number}
                      onChange={(e) => setForm({ ...form, number: e.target.value })}
                      placeholder="142, Ap 301"
                      className="w-full min-h-[44px] rounded-xl border-2 border-[#3b1f1c] bg-white px-3 text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#3b1f1c] mb-1">
                    Endereço completo
                  </label>
                  <input
                    type="text"
                    required
                    value={form.address}
                    onChange={(e) => setForm({ ...form, address: e.target.value })}
                    placeholder="Rua, bairro e referência"
                    className="w-full min-h-[44px] rounded-xl border-2 border-[#3b1f1c] bg-white px-3 text-sm"
                  />
                </div>

                <div>
                  <span className="block text-xs font-bold text-[#3b1f1c] mb-1.5">
                    Forma de pagamento
                  </span>
                  <div className="grid grid-cols-1 gap-2">
                    {PAYMENT_OPTIONS.map((option) => {
                      const active = form.payment === option;
                      return (
                        <button
                          key={option}
                          type="button"
                          onClick={() => setForm({ ...form, payment: option })}
                          className={`min-h-[44px] px-3.5 py-2 rounded-xl border-2 border-[#3b1f1c] text-left text-sm font-bold flex items-center justify-between transition-colors ${
                            active
                              ? "bg-[#B3243F] text-[#FBF1DE] shadow-neubas-sm"
                              : "bg-white text-[#3b1f1c] hover:bg-[#FBF1DE]"
                          }`}
                        >
                          <span>{option}</span>
                          <span
                            className={`w-4 h-4 rounded-full border-2 ${
                              active
                                ? "border-[#FBF1DE] bg-[#FBF1DE]"
                                : "border-[#3b1f1c] bg-transparent"
                            }`}
                          />
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {errorMsg && (
                <p className="text-xs font-bold text-[#B3243F] bg-white border-2 border-[#B3243F] rounded-xl px-3 py-2">
                  {errorMsg}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[52px] px-4 py-3 rounded-2xl bg-[#B3243F] hover:bg-[#9c1d35] disabled:opacity-60 text-[#FBF1DE] border-[2.5px] border-[#3b1f1c] shadow-neubas active-press font-display font-extrabold text-base"
              >
                {submitting ? "Registrando pedido..." : `Confirmar pedido · ${formatBRL(total)}`}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
