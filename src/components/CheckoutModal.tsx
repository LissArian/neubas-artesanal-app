import {
  Calendar,
  CheckCircle2,
  Clock,
  CreditCard,
  ExternalLink,
  MapPin,
  MessageCircle,
  PackageCheck,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  buildWhatsAppUrl,
  formatBRL,
  generateOrderCode,
} from "../config/neubasConfig";
import { createInfinitePayCheckoutLink, syncCartSessionToNeon } from "../services/neonApi";
import { submitOrderToBackend } from "../services/sheetsApi";
import type {
  BagItem,
  CheckoutFormData,
  CustomerProfile,
  DeliveryLocation,
  OrderRecord,
  PaymentMethod,
  ShippingConfig,
} from "../types/neubas";
import {
  DECEMBER_LUNCH_MIN_ORDER,
  DELIVERY_ETA_LABEL,
  formatDateYmdPtBr,
  getAvailableTimeWindows,
  getQuickScheduleDates,
  getTodayYmd,
  isBeforeChristmasDeadline,
  isChristmasTargetDate,
  isFutureScheduledDate,
} from "../utils/deliverySchedule";
import {
  createCajazeirasPresetLocation,
  createFeiraEventoPresetLocation,
  formatCepInput,
  getSelectedShippingOption,
  getShippingOptionsForLocation,
  lookupCepLocation,
  MIN_ORDER_FOR_DELIVERY,
  selectLocationShippingService,
} from "../utils/shippingZones";
import { calculateBagTotals } from "./BagDrawer";

const PAYMENT_OPTIONS: { value: PaymentMethod; helper: string }[] = [
  {
    value: "InfinitePay (Pix ou Cartão online)",
    helper: "Pague online por Pix ou cartão pela InfinitePay",
  },
  {
    value: "Pix",
    helper: "Combinar chave Pix diretamente pelo WhatsApp",
  },
  {
    value: "Cartão de crédito",
    helper: "Pagar na entrega, na retirada ou por link",
  },
  {
    value: "Dinheiro na entrega",
    helper: "Para entrega em Pinheiros ou retirada na loja",
  },
];

interface CheckoutModalProps {
  isOpen: boolean;
  items: BagItem[];
  savedCustomer: CustomerProfile | null;
  deliveryLocation: DeliveryLocation | null;
  shippingConfig?: ShippingConfig;
  onLocationDetected: (loc: DeliveryLocation) => void;
  onClose: () => void;
  onOrderCompleted: (order: OrderRecord, updatedCustomer: CustomerProfile) => void;
}

function buildOrderWhatsAppSummary(
  code: string,
  form: CheckoutFormData,
  items: BagItem[],
  subtotal: number,
  total: number,
  deliveryMethod: string,
  requiresAddress: boolean,
  shippingDisplayLabel: string,
  shippingQuotePending: boolean,
  paymentUrl?: string
): string {
  const addressLine = requiresAddress
    ? `*Endereço:* ${form.address}${form.number ? `, nº ${form.number}` : ""}${
        form.cep ? ` — CEP ${form.cep}` : ""
      }`
    : `*Agendamento da retirada:* ${form.address}`;

  const scheduledLabel = form.scheduledDate
    ? `${formatDateYmdPtBr(form.scheduledDate)}${
        form.scheduledWindow ? ` · ${form.scheduledWindow}` : ""
      }`
    : "";

  const lines: string[] = [
    `Olá Neubas! Fiz o pedido *${code}* pelo app:`,
    "",
    `*Cliente:* ${form.name}`,
    `*WhatsApp:* ${form.whatsapp}`,
    `*E-mail:* ${form.email}`,
    addressLine,
    `*Recebimento:* ${deliveryMethod}`,
    ...(scheduledLabel ? [`*Data e horário escolhidos:* ${scheduledLabel}`] : []),
    `*Pagamento:* ${form.payment}`,
    "",
    "*Itens do pedido:*",
  ];

  items.forEach((item) => {
    lines.push(
      `• ${item.quantity}x ${item.title} — ${formatBRL(
        item.unitPrice * item.quantity
      )}`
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
  lines.push(`*Frete:* ${shippingDisplayLabel}`);
  lines.push(
    `${shippingQuotePending ? "*Total dos produtos:*" : "*Total:*"} ${formatBRL(total)}`
  );
  if (paymentUrl) {
    lines.push(`*Link InfinitePay:* ${paymentUrl}`);
  }

  return lines.join("\n");
}

export function CheckoutModal({
  isOpen,
  items,
  savedCustomer,
  deliveryLocation,
  shippingConfig,
  onLocationDetected,
  onClose,
  onOrderCompleted,
}: CheckoutModalProps) {
  const minDateYmd = useMemo(() => getTodayYmd(), []);
  const quickDates = useMemo(() => getQuickScheduleDates(), []);
  const showChristmasDeadline = useMemo(() => isBeforeChristmasDeadline(), []);

  const [form, setForm] = useState<CheckoutFormData>({
    name: savedCustomer?.name ?? "",
    email: savedCustomer?.email ?? "",
    whatsapp: savedCustomer?.whatsapp ?? "",
    cep: savedCustomer?.cep || deliveryLocation?.cep || "",
    number: savedCustomer?.number ?? "",
    address: savedCustomer?.address ?? "",
    payment: "InfinitePay (Pix ou Cartão online)",
    scheduledDate: minDateYmd,
    scheduledWindow: "",
  });
  const [eventNote, setEventNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [infinitePayNotice, setInfinitePayNotice] = useState("");
  const [completedOrder, setCompletedOrder] = useState<OrderRecord | null>(null);
  const [sheetOffsetY, setSheetOffsetY] = useState(0);
  const [draggingSheet, setDraggingSheet] = useState(false);
  const [touchStart, setTouchStart] = useState<{ y: number; time: number } | null>(
    null
  );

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
    if (isOpen && !completedOrder) {
      setForm((prev) => {
        const locationAddr = [
          deliveryLocation?.street,
          deliveryLocation?.neighborhood,
          deliveryLocation?.city
            ? `${deliveryLocation.city}${
                deliveryLocation.uf ? `/${deliveryLocation.uf}` : ""
              }`
            : "",
        ]
          .filter(Boolean)
          .join(" — ");

        return {
          ...prev,
          name: prev.name || savedCustomer?.name || "",
          email: prev.email || savedCustomer?.email || "",
          whatsapp: prev.whatsapp || savedCustomer?.whatsapp || "",
          cep: prev.cep || savedCustomer?.cep || deliveryLocation?.cep || "",
          number: prev.number || savedCustomer?.number || "",
          address: prev.address || savedCustomer?.address || locationAddr || "",
        };
      });
    }
  }, [isOpen, savedCustomer, deliveryLocation, completedOrder]);

  const activeLocation =
    deliveryLocation ??
    createCajazeirasPresetLocation("cajazeiras_loja", shippingConfig);

  const {
    subtotal,
    shipping,
    total,
    hasClub,
    shippingQuotePending,
    missingForDelivery,
    requiresAddress,
    shippingDisplayLabel,
    shippingMethodLabel,
  } = calculateBagTotals(items, 0, activeLocation, shippingConfig);

  const deliveryAllowed = hasClub || subtotal >= MIN_ORDER_FOR_DELIVERY;

  const availableTimeWindows = useMemo(
    () =>
      getAvailableTimeWindows({
        dateYmd: form.scheduledDate || minDateYmd,
        isPickup: !requiresAddress,
        subtotal,
      }),
    [form.scheduledDate, minDateYmd, requiresAddress, subtotal]
  );

  useEffect(() => {
    const firstEnabled = availableTimeWindows.find((w) => !w.disabled);
    if (!firstEnabled) return;
    const currentValid = availableTimeWindows.some(
      (w) => !w.disabled && w.label === form.scheduledWindow
    );
    if (!currentValid) {
      setForm((prev) => ({ ...prev, scheduledWindow: firstEnabled.label }));
    }
  }, [availableTimeWindows, form.scheduledWindow]);

  // Sync partial checkout lead (name / WhatsApp / email) so unfinished checkouts can be recovered
  useEffect(() => {
    if (!isOpen || completedOrder || items.length === 0) return;
    const waDigits = form.whatsapp.replace(/\D/g, "");
    if (!form.name.trim() && waDigits.length < 10 && !form.email.trim()) return;

    const timer = window.setTimeout(() => {
      void syncCartSessionToNeon({
        items: items.map((it) => ({
          title: it.title,
          qty: it.quantity,
          unitPrice: it.unitPrice,
        })),
        subtotal,
        customerName: form.name.trim(),
        customerWhatsapp: form.whatsapp.trim(),
        customerEmail: form.email.trim(),
        city: activeLocation.city || "",
      });
    }, 1200);

    return () => window.clearTimeout(timer);
  }, [
    isOpen,
    completedOrder,
    items,
    subtotal,
    form.name,
    form.whatsapp,
    form.email,
    activeLocation.city,
  ]);

  if (!isOpen) return null;

  const deliveryOptions = getShippingOptionsForLocation(
    activeLocation,
    shippingConfig
  );
  const rawSelectedOption = getSelectedShippingOption(activeLocation, shippingConfig);
  const selectedOption =
    !deliveryAllowed && rawSelectedOption.id === "cajazeiras_entrega"
      ? deliveryOptions.find((o) => o.id === "cajazeiras_loja") ?? rawSelectedOption
      : rawSelectedOption;

  const handleCepChange = async (raw: string) => {
    const formatted = formatCepInput(raw);
    setForm((prev) => ({ ...prev, cep: formatted }));
    const digits = formatted.replace(/\D/g, "");
    if (digits.length === 8) {
      const result = await lookupCepLocation(
        digits,
        shippingConfig,
        activeLocation.shippingService
      );
      if (result.location) {
        onLocationDetected(result.location);
        const addr = [
          result.location.street,
          result.location.neighborhood,
          `${result.location.city}${
            result.location.uf ? `/${result.location.uf}` : ""
          }`,
        ]
          .filter(Boolean)
          .join(" — ");
        if (addr) {
          setForm((prev) => ({
            ...prev,
            address: prev.address.trim() ? prev.address : addr,
          }));
        }
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setInfinitePayNotice("");

    if (!form.name.trim() || !form.email.trim() || !form.whatsapp.trim()) {
      setErrorMsg("Preencha seu nome, WhatsApp e e-mail para concluir o pedido.");
      return;
    }

    if (requiresAddress && (!form.number.trim() || !form.address.trim())) {
      setErrorMsg(
        "Preencha o endereço e o número para combinarmos a sua entrega."
      );
      return;
    }

    const chosenDate = (form.scheduledDate || "").trim();
    if (!chosenDate || chosenDate < minDateYmd) {
      setErrorMsg("Escolha uma data válida a partir de hoje.");
      return;
    }

    setSubmitting(true);

    const orderCustomer: CustomerProfile = requiresAddress
      ? {
          name: form.name.trim(),
          email: form.email.trim(),
          whatsapp: form.whatsapp.trim(),
          cep: form.cep.trim(),
          number: form.number.trim(),
          address: form.address.trim(),
        }
      : {
          name: form.name.trim(),
          email: form.email.trim(),
          whatsapp: form.whatsapp.trim(),
          cep: form.cep.trim() || "29980-000",
          number: "Retirada na loja",
          address: eventNote.trim()
            ? `Retirada na loja (agendamento: ${eventNote.trim()})`
            : "Retirada na loja (combinar horário no WhatsApp)",
        };

    const profileToSave: CustomerProfile = requiresAddress
      ? orderCustomer
      : {
          name: form.name.trim(),
          email: form.email.trim(),
          whatsapp: form.whatsapp.trim(),
          cep: savedCustomer?.cep || form.cep.trim(),
          number: savedCustomer?.number || form.number.trim(),
          address: savedCustomer?.address || form.address.trim(),
        };

    const scheduledDate = (form.scheduledDate || minDateYmd).trim();
    const firstEnabledWindow =
      availableTimeWindows.find((w) => !w.disabled)?.label ||
      "À noite (após as 18h)";
    const scheduledWindow = (form.scheduledWindow || firstEnabledWindow).trim();
    const initialOrderStatus = isFutureScheduledDate(scheduledDate)
      ? "agendado"
      : "novo";

    // The backend rejects duplicated order codes (HTTP 409): regenerate the
    // code and retry a few times before giving up.
    let completedOrder: OrderRecord | null = null;

    for (let attempt = 0; attempt < 3 && !completedOrder; attempt++) {
      const code = generateOrderCode();
      const createdAt = new Date().toISOString();

      const initialOrder: OrderRecord = {
        code,
        createdAt,
        customer: orderCustomer,
        payment: form.payment,
        items: [...items],
        subtotal,
        shipping,
        total,
        deliveryZone: activeLocation.zone,
        deliveryMethod: shippingMethodLabel,
        scheduledDate,
        scheduledWindow,
        orderStatus: initialOrderStatus,
        whatsappSummary: buildOrderWhatsAppSummary(
          code,
          {
            ...orderCustomer,
            payment: form.payment,
            scheduledDate,
            scheduledWindow,
          },
          items,
          subtotal,
          total,
          shippingMethodLabel,
          requiresAddress,
          shippingDisplayLabel,
          shippingQuotePending
        ),
        syncedToSheets: false,
      };

      const submitRes = await submitOrderToBackend(initialOrder);
      if (submitRes.codeConflict) {
        continue;
      }

      let paymentUrl: string | undefined;
      if (form.payment === "InfinitePay (Pix ou Cartão online)") {
        if (!submitRes.synced) {
          setInfinitePayNotice(
            "O link de pagamento online está temporariamente indisponível. Envie seu pedido no WhatsApp abaixo para receber o Pix ou link InfinitePay direto com a Neubas."
          );
        } else {
          // The server rebuilds the charge from the stored order — only the
          // order code is needed to generate the checkout link.
          const linkRes = await createInfinitePayCheckoutLink({
            orderCode: code,
            customer: {
              name: orderCustomer.name,
              email: orderCustomer.email,
              phone: orderCustomer.whatsapp,
            },
          });

          if (linkRes.ok && linkRes.url) {
            paymentUrl = linkRes.url;
          } else if (linkRes.error) {
            setInfinitePayNotice(linkRes.error);
          }
        }
      }

      completedOrder = {
        ...initialOrder,
        paymentUrl,
        paymentStatus: paymentUrl ? "awaiting_payment" : "pending",
        whatsappSummary: buildOrderWhatsAppSummary(
          code,
          {
            ...orderCustomer,
            payment: form.payment,
            scheduledDate,
            scheduledWindow,
          },
          items,
          subtotal,
          total,
          shippingMethodLabel,
          requiresAddress,
          shippingDisplayLabel,
          shippingQuotePending,
          paymentUrl
        ),
        syncedToSheets: submitRes.synced,
      };
    }

    if (!completedOrder) {
      setSubmitting(false);
      setErrorMsg(
        "Não foi possível gerar o código do pedido. Tente novamente."
      );
      return;
    }

    setSubmitting(false);
    setCompletedOrder(completedOrder);
    onOrderCompleted(completedOrder, profileToSave);
  };

  const handleCloseAll = () => {
    setCompletedOrder(null);
    setErrorMsg("");
    setInfinitePayNotice("");
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#432724]/50 backdrop-blur-[2px] p-0 sm:p-4"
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
        className="w-full max-w-[480px] max-h-[92dvh] bg-white border-t sm:border border-[#E7DCD6] rounded-t-3xl sm:rounded-3xl shadow-neubas-lg flex flex-col overflow-hidden overscroll-contain"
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
            const elapsed = touchStart
              ? Math.max(1, Date.now() - touchStart.time)
              : 1000;
            const velocity = sheetOffsetY / elapsed;
            const shouldClose =
              sheetOffsetY > 90 || (sheetOffsetY > 36 && velocity > 0.35);
            setTouchStart(null);
            setDraggingSheet(false);
            setSheetOffsetY(0);
            if (shouldClose) {
              handleCloseAll();
            }
          }}
          className="px-4 pt-2.5 pb-3.5 bg-[#FDFBF8] border-b border-[#E7DCD6] space-y-2"
        >
          <div
            aria-hidden="true"
            className="sm:hidden w-10 h-1.5 rounded-full bg-[#432724]/20 mx-auto"
          />
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-bold text-[#1E5631]">
                {completedOrder ? "Pedido registrado" : "Último passo"}
              </p>
              <h2 className="font-display font-extrabold text-xl text-[#432724]">
                {completedOrder
                  ? `Pedido ${completedOrder.code}`
                  : "Dados para entrega"}
              </h2>
            </div>
            <button
              type="button"
              onClick={handleCloseAll}
              aria-label="Fechar checkout"
              className="w-11 h-11 rounded-xl bg-white border border-[#E7DCD6] text-[#432724] active-press flex items-center justify-center"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))]">
          {completedOrder ? (
            <div className="space-y-4">
              <div className="rounded-2xl border border-[#1E5631]/25 bg-[#F2F8F4] p-4 text-center space-y-2 shadow-neubas-sm">
                <div className="w-12 h-12 rounded-full bg-[#1E5631] flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-6 h-6 text-white" />
                </div>
                <p className="text-xs font-bold text-[#1E5631]">
                  Código do pedido
                </p>
                <p className="font-display font-extrabold text-3xl text-[#B81D38] tracking-wide tabular-nums">
                  {completedOrder.code}
                </p>
                <p className="text-sm text-[#432724]/85 leading-relaxed">
                  {completedOrder.paymentUrl
                    ? "Seu pedido foi salvo! Toque no botão abaixo para fazer o pagamento seguro na InfinitePay (Pix ou Cartão)."
                    : "Seu pedido foi salvo! Agora toque no botão verde abaixo para enviar o resumo pronto no WhatsApp da Neubas."}
                </p>
              </div>

              {completedOrder.paymentUrl && (
                <a
                  href={completedOrder.paymentUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full min-h-[56px] px-4 py-3.5 rounded-2xl bg-[#B81D38] hover:bg-[#9E172F] text-white shadow-neubas active-press font-display font-extrabold text-base flex items-center justify-center gap-2"
                >
                  <CreditCard className="w-5 h-5" />
                  <span>Pagar agora na InfinitePay</span>
                  <ExternalLink className="w-4 h-4" />
                </a>
              )}

              {infinitePayNotice && (
                <div className="rounded-xl border border-[#C89B3C]/60 bg-[#FDFBF8] px-3.5 py-2.5 text-xs font-bold text-[#432724]">
                  {infinitePayNotice}
                </div>
              )}

              <div className="rounded-2xl border border-[#E7DCD6] bg-white p-3.5 text-xs space-y-1.5">
                <p className="font-display font-extrabold text-sm text-[#432724]">
                  Resumo do pedido
                </p>
                {completedOrder.deliveryMethod && (
                  <p className="text-xs text-[#1E5631] font-bold">
                    {completedOrder.deliveryMethod}
                  </p>
                )}
                {completedOrder.scheduledDate && (
                  <p className="text-xs font-bold text-[#432724] inline-flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-[#B81D38] shrink-0" />
                    <span>
                      {formatDateYmdPtBr(completedOrder.scheduledDate)}
                      {completedOrder.scheduledWindow
                        ? ` · ${completedOrder.scheduledWindow}`
                        : ""}
                    </span>
                  </p>
                )}
                {completedOrder.items.map((item) => (
                  <div
                    key={item.id}
                    className="flex justify-between gap-2 text-[#432724]/85"
                  >
                    <span>
                      {item.quantity}x {item.title}
                    </span>
                    <span className="tabular-nums font-bold shrink-0">
                      {formatBRL(item.unitPrice * item.quantity)}
                    </span>
                  </div>
                ))}
                <div className="border-t border-[#E7DCD6] pt-1.5 flex justify-between font-bold text-[#432724]">
                  <span>{completedOrder.payment}</span>
                  <span className="font-display font-extrabold text-base text-[#B81D38] tabular-nums">
                    {formatBRL(completedOrder.total)}
                  </span>
                </div>
              </div>

              {/* In-App Order Tracking Guidance (Calendar stays admin-only) */}
              <div className="rounded-xl border border-[#1E5631]/25 bg-[#F2F8F4] px-3.5 py-3 text-xs text-[#432724] flex items-start gap-2.5">
                <PackageCheck className="w-4 h-4 text-[#1E5631] shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="font-bold text-[#1E5631]">
                    {completedOrder.orderStatus === "agendado"
                      ? "Pedido agendado com sucesso!"
                      : "Acompanhe o preparo pelo app"}
                  </p>
                  <p className="text-[#432724]/80 leading-relaxed">
                    Use o código <strong>{completedOrder.code}</strong> na aba{" "}
                    <strong>Conta</strong> para acompanhar cada etapa (Agendado, Em preparo, Saiu para entrega em {DELIVERY_ETA_LABEL} e Entregue).
                  </p>
                </div>
              </div>

              <a
                href={buildWhatsAppUrl(completedOrder.whatsappSummary)}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full min-h-[54px] px-4 py-3 rounded-2xl bg-[#25D366] hover:bg-[#1fb958] text-[#17331f] shadow-neubas-sm active-press font-display font-extrabold text-base flex items-center justify-center gap-2"
              >
                <MessageCircle className="w-5 h-5" />
                <span>Enviar pedido no WhatsApp</span>
              </a>

              <button
                type="button"
                onClick={handleCloseAll}
                className="w-full min-h-[46px] px-4 py-2 rounded-xl bg-white border border-[#E7DCD6] text-sm font-bold text-[#432724] active-press"
              >
                Voltar para a vitrine
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Order Summary Strip */}
              <div className="rounded-xl border border-[#E7DCD6] bg-[#FDFBF8] px-3.5 py-3 space-y-1">
                <div className="flex items-center justify-between text-xs gap-2">
                  <span className="font-bold text-[#432724]/85">
                    {items.reduce((a, b) => a + b.quantity, 0)} item(ns) · Frete:{" "}
                    <strong className="text-[#1E5631]">
                      {shippingDisplayLabel}
                    </strong>
                  </span>
                  <span className="font-display font-extrabold text-xl text-[#B81D38] tabular-nums shrink-0">
                    {formatBRL(total)}
                  </span>
                </div>
                <p className="text-xs font-medium text-[#1E5631] inline-flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 shrink-0" />
                  <span>{shippingMethodLabel}</span>
                </p>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-sm font-bold text-[#432724] mb-1">
                    Seu nome completo
                  </label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="Ex.: Maria Aparecida"
                    className="w-full min-h-[48px] rounded-xl border border-[#D8C9C1] bg-white px-3.5 text-base"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-sm font-bold text-[#432724] mb-1">
                      Seu WhatsApp
                    </label>
                    <input
                      type="tel"
                      required
                      value={form.whatsapp}
                      onChange={(e) =>
                        setForm({ ...form, whatsapp: e.target.value })
                      }
                      placeholder="(27) 99999-9999"
                      className="w-full min-h-[48px] rounded-xl border border-[#D8C9C1] bg-white px-3.5 text-base"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-bold text-[#432724] mb-1">
                      Seu e-mail
                    </label>
                    <input
                      type="email"
                      required
                      value={form.email}
                      onChange={(e) =>
                        setForm({ ...form, email: e.target.value })
                      }
                      placeholder="voce@email.com"
                      className="w-full min-h-[48px] rounded-xl border border-[#D8C9C1] bg-white px-3.5 text-base"
                    />
                  </div>
                </div>

                {/* Delivery / Pickup / Presencial Selector */}
                <div className="space-y-2.5 rounded-2xl border border-[#1E5631]/25 bg-[#F2F8F4] p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-extrabold text-[#432724]">
                      Como você vai receber? (toque para escolher)
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          onLocationDetected(
                            createCajazeirasPresetLocation(
                              "cajazeiras_loja",
                              shippingConfig
                            )
                          )
                        }
                        className={`min-h-[34px] px-2.5 rounded-lg text-xs font-extrabold border transition-colors ${
                          activeLocation.zone === "pinheiros"
                            ? "bg-[#B81D38] text-white border-[#B81D38]"
                            : "bg-white text-[#432724] border-[#D8C9C1]"
                        }`}
                      >
                        Pinheiros - ES
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onLocationDetected(
                            createFeiraEventoPresetLocation(
                              activeLocation.zone !== "pinheiros"
                                ? activeLocation.city
                                : "Outras cidades",
                              activeLocation.zone !== "pinheiros"
                                ? activeLocation.uf
                                : "",
                              activeLocation.zone !== "pinheiros"
                                ? activeLocation.cep
                                : "",
                              shippingConfig
                            )
                          )
                        }
                        className={`min-h-[34px] px-2.5 rounded-lg text-xs font-extrabold border transition-colors ${
                          activeLocation.zone !== "pinheiros"
                            ? "bg-[#1E5631] text-white border-[#1E5631]"
                            : "bg-white text-[#432724] border-[#D8C9C1]"
                        }`}
                      >
                        Outra cidade
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-2">
                    {deliveryOptions.map((opt) => {
                      const isMinLocked =
                        opt.id === "cajazeiras_entrega" && !deliveryAllowed;
                      const active = !isMinLocked && selectedOption.id === opt.id;
                      const rightPrice = isMinLocked
                        ? `Mín. ${formatBRL(MIN_ORDER_FOR_DELIVERY)}`
                        : opt.quoteAfterOrder
                          ? "A combinar"
                          : opt.fee === 0
                            ? "Grátis"
                            : formatBRL(opt.fee);
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={isMinLocked}
                          onClick={() => {
                            if (isMinLocked) return;
                            onLocationDetected(
                              selectLocationShippingService(
                                activeLocation,
                                opt.id,
                                shippingConfig
                              )
                            );
                          }}
                          aria-pressed={active}
                          className={`min-h-[52px] px-3.5 py-2.5 rounded-xl border-2 text-left flex items-center justify-between gap-2 transition-colors ${
                            isMinLocked
                              ? "border-[#E7DCD6] bg-[#F7F3F1] text-[#432724]/50 cursor-not-allowed"
                              : active
                                ? "border-[#1E5631] bg-[#1E5631] text-white shadow-neubas-sm"
                                : "border-[#E7DCD6] bg-white text-[#432724] hover:bg-[#FDFBF8]"
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-extrabold">{opt.name}</div>
                            <div
                              className={`text-xs ${
                                isMinLocked
                                  ? "text-[#B81D38]/80 font-medium"
                                  : active
                                    ? "text-white/90"
                                    : "text-[#432724]/75"
                              }`}
                            >
                              {isMinLocked
                                ? `Liberada apenas para pedidos a partir de ${formatBRL(MIN_ORDER_FOR_DELIVERY)} (faltam ${formatBRL(missingForDelivery)})`
                                : opt.estimatedDays}
                            </div>
                          </div>
                          <span
                            className={`font-display font-extrabold text-xs sm:text-sm shrink-0 whitespace-nowrap tabular-nums ${
                              isMinLocked
                                ? "text-[#9A6B16]"
                                : active
                                  ? "text-white"
                                  : "text-[#1E5631]"
                            }`}
                          >
                            {rightPrice}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Delivery / Pickup Date & Time Window Scheduling */}
                <div className="space-y-3 rounded-2xl border border-[#C89B3C]/45 bg-[#FDFBF8] p-3.5">
                  <div className="space-y-1">
                    <p className="text-sm font-extrabold text-[#432724] inline-flex items-center gap-1.5">
                      <Calendar className="w-4 h-4 text-[#B81D38] shrink-0" />
                      <span>Quando você quer receber ou retirar?</span>
                    </p>
                    <p className="text-xs text-[#432724]/80 leading-relaxed">
                      <strong>Retirada na loja é grátis</strong> (Seg–Sex à noite após 18h; Sábado após 13h30; Domingo o dia todo).{" "}
                      <strong>Entrega em Pinheiros: R$ 5</strong> liberada apenas para pedidos a partir de{" "}
                      <strong>{formatBRL(MIN_ORDER_FOR_DELIVERY)}</strong> (prazo de{" "}
                      <strong>{DELIVERY_ETA_LABEL}</strong>).{" "}
                      Especial de dezembro: retirada no almoço também a partir de{" "}
                      <strong>{formatBRL(DECEMBER_LUNCH_MIN_ORDER)}</strong>.
                      {showChristmasDeadline && (
                        <>
                          {" "}
                          <strong className="text-[#B81D38]">
                            Encomendas de Natal (24 e 25/12) aceitas até 23/12.
                          </strong>
                        </>
                      )}
                    </p>
                  </div>

                  {/* Quick Date Presets */}
                  <div className="grid grid-cols-2 gap-2">
                    {quickDates.map((preset) => {
                      const active = form.scheduledDate === preset.ymd;
                      return (
                        <button
                          key={preset.ymd}
                          type="button"
                          onClick={() =>
                            setForm((prev) => ({
                              ...prev,
                              scheduledDate: preset.ymd,
                            }))
                          }
                          aria-pressed={active}
                          className={`min-h-[46px] px-3 py-2 rounded-xl border-2 text-left transition-colors ${
                            active
                              ? preset.isChristmas
                                ? "border-[#B81D38] bg-[#B81D38] text-white shadow-neubas-sm"
                                : "border-[#1E5631] bg-[#1E5631] text-white shadow-neubas-sm"
                              : "border-[#E7DCD6] bg-white text-[#432724] hover:border-[#B81D38]/50"
                          }`}
                        >
                          <div className="text-xs font-extrabold leading-tight">
                            {preset.label}
                          </div>
                          <div
                            className={`text-[11px] tabular-nums ${
                              active ? "text-white/90" : "text-[#432724]/70"
                            }`}
                          >
                            {preset.sublabel}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Custom Date Picker (supports future scheduled dates like Feb 25) */}
                  <div>
                    <label
                      htmlFor="neubas-scheduled-date"
                      className="block text-xs font-bold text-[#432724] mb-1"
                    >
                      Ou agende para outra data futura
                    </label>
                    <input
                      id="neubas-scheduled-date"
                      type="date"
                      required
                      min={minDateYmd}
                      value={form.scheduledDate || minDateYmd}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          scheduledDate: e.target.value,
                        }))
                      }
                      className="w-full min-h-[46px] rounded-xl border border-[#D8C9C1] bg-white px-3.5 text-sm font-bold text-[#432724] tabular-nums"
                    />
                    {isChristmasTargetDate(form.scheduledDate) ? (
                      <p className="text-[11px] font-bold text-[#B81D38] mt-1">
                        Data especial de Natal — garanta seu pedido com pagamento antecipado até 23/12.
                      </p>
                    ) : isFutureScheduledDate(form.scheduledDate) ? (
                      <p className="text-[11px] font-bold text-[#1E5631] mt-1">
                        Pedido agendado para {formatDateYmdPtBr(form.scheduledDate)} — o pagamento antecipado reserva sua data.
                      </p>
                    ) : null}
                  </div>

                  {/* Dynamic Time Windows matching Day of Week + December R$50 rule */}
                  <div className="space-y-1.5">
                    <span className="block text-xs font-bold text-[#432724] inline-flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-[#1E5631]" />
                      <span>Horário disponível para o dia escolhido</span>
                    </span>
                    <div className="grid grid-cols-1 gap-1.5">
                      {availableTimeWindows.map((win) => {
                        const active = !win.disabled && form.scheduledWindow === win.label;
                        return (
                          <button
                            key={win.id}
                            type="button"
                            disabled={win.disabled}
                            onClick={() => {
                              if (win.disabled) return;
                              setForm((prev) => ({
                                ...prev,
                                scheduledWindow: win.label,
                              }));
                            }}
                            aria-pressed={active}
                            className={`min-h-[44px] px-3 py-2 rounded-xl border text-left transition-colors ${
                              win.disabled
                                ? "border-[#E7DCD6] bg-[#F7F3F1] text-[#432724]/50 cursor-not-allowed"
                                : active
                                  ? "border-[#1E5631] bg-[#F2F8F4] text-[#1E5631]"
                                  : "border-[#E7DCD6] bg-white text-[#432724] hover:bg-[#FDFBF8]"
                            }`}
                          >
                            <div className="text-xs font-bold">{win.label}</div>
                            {win.helper && (
                              <div
                                className={`text-[11px] mt-0.5 ${
                                  win.disabled
                                    ? "text-[#B81D38]/80"
                                    : active
                                      ? "text-[#1E5631]/85"
                                      : "text-[#432724]/65"
                                }`}
                              >
                                {win.helper}
                              </div>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {requiresAddress ? (
                  <>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-sm font-bold text-[#432724] mb-1">
                          CEP (opcional em Pinheiros - ES)
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={form.cep}
                          onChange={(e) => handleCepChange(e.target.value)}
                          placeholder="29980-000"
                          className="w-full min-h-[48px] rounded-xl border border-[#D8C9C1] bg-white px-3.5 text-base tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-bold text-[#432724] mb-1">
                          Número da casa
                        </label>
                        <input
                          type="text"
                          required
                          value={form.number}
                          onChange={(e) =>
                            setForm({ ...form, number: e.target.value })
                          }
                          placeholder="142, Casa"
                          className="w-full min-h-[48px] rounded-xl border border-[#D8C9C1] bg-white px-3.5 text-base"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-sm font-bold text-[#432724] mb-1">
                        Rua, bairro e cidade
                      </label>
                      <input
                        type="text"
                        required
                        value={form.address}
                        onChange={(e) =>
                          setForm({ ...form, address: e.target.value })
                        }
                        placeholder="Rua, bairro, cidade e ponto de referência"
                        className="w-full min-h-[48px] rounded-xl border border-[#D8C9C1] bg-white px-3.5 text-base"
                      />
                    </div>

                    {shippingQuotePending && (
                      <p className="text-xs font-bold text-[#1E5631] bg-[#F2F8F4] border border-[#1E5631]/25 rounded-xl px-3 py-2.5 leading-relaxed">
                        Sem cobrança de frete agora — combinamos o envio pelo WhatsApp depois de finalizar o pedido.
                      </p>
                    )}
                  </>
                ) : (
                  <div className="rounded-xl border border-[#1E5631]/25 bg-[#F2F8F4] p-3.5 space-y-2">
                    <label className="block text-xs font-bold text-[#1E5631]">
                      Observação para a retirada grátis na loja (opcional)
                    </label>
                    <input
                      type="text"
                      value={eventNote}
                      onChange={(e) => setEventNote(e.target.value)}
                      placeholder="Ex.: Quem vai retirar ou recado rápido"
                      className="w-full min-h-[46px] rounded-xl border border-[#D8C9C1] bg-white px-3.5 text-sm"
                    />
                  </div>
                )}

                <div>
                  <span className="block text-sm font-bold text-[#432724] mb-2">
                    Como prefere pagar? (toque para escolher)
                  </span>
                  <div className="grid grid-cols-1 gap-2">
                    {PAYMENT_OPTIONS.map((option) => {
                      const active = form.payment === option.value;
                      return (
                        <button
                          key={option.value}
                          type="button"
                          onClick={() =>
                            setForm({ ...form, payment: option.value })
                          }
                          className={`min-h-[54px] px-3.5 py-2.5 rounded-xl border-2 text-left flex items-center justify-between gap-2 transition-colors ${
                            active
                              ? "border-[#B81D38] bg-[#B81D38] text-white shadow-neubas-sm"
                              : "border-[#E7DCD6] bg-white text-[#432724] hover:bg-[#FDFBF8]"
                          }`}
                        >
                          <div>
                            <div className="text-sm font-extrabold">
                              {option.value}
                            </div>
                            <div
                              className={`text-xs ${
                                active ? "text-white/90" : "text-[#432724]/70"
                              }`}
                            >
                              {option.helper}
                            </div>
                          </div>
                          <span
                            className={`w-5 h-5 rounded-full border-2 shrink-0 flex items-center justify-center ${
                              active
                                ? "border-white bg-white"
                                : "border-[#D8C9C1] bg-transparent"
                            }`}
                          >
                            {active && (
                              <span className="w-2.5 h-2.5 rounded-full bg-[#B81D38]" />
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {errorMsg && (
                <p className="text-sm font-bold text-[#B81D38] bg-[#B81D38]/8 border border-[#B81D38]/35 rounded-xl px-3.5 py-2.5">
                  {errorMsg}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[56px] px-4 py-3 rounded-2xl bg-[#B81D38] hover:bg-[#9E172F] disabled:opacity-60 text-white shadow-neubas active-press font-display font-extrabold text-base"
              >
                {submitting
                  ? form.payment === "InfinitePay (Pix ou Cartão online)"
                    ? "Gerando link InfinitePay..."
                    : "Registrando pedido..."
                  : `Confirmar pedido · ${formatBRL(total)}`}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
