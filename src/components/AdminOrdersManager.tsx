import {
  Ban,
  Calendar,
  Check,
  CheckCircle2,
  ChefHat,
  Clock,
  Copy,
  CreditCard,
  ExternalLink,
  MapPin,
  MessageCircle,
  MessageSquareText,
  PackageCheck,
  Paperclip,
  QrCode,
  Receipt,
  RefreshCw,
  RotateCcw,
  Star,
  Truck,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  buildOrderTrackingUrl,
  buildWhatsAppUrl,
  formatBRL,
  resolveGoogleReviewUrl,
} from "../config/neubasConfig";
import type { CalendarEventDraft } from "../firebase";
import {
  createInfinitePayCheckoutLink,
  fetchAdminOrders,
  updateAdminOrderPaymentStatus,
  updateAdminOrderStatus,
} from "../services/neonApi";
import type { BrandSettings, OrderRecord, OrderStatus } from "../types/neubas";
import {
  formatDateYmdPtBr,
  getTomorrowYmd,
  getWindowMeta,
  isChristmasTargetDate,
} from "../utils/deliverySchedule";
import { CalendarConfirmModal } from "./CalendarConfirmModal";
import {
  OrderPixAndExternalPaymentModal,
  type PixModalTarget,
} from "./OrderPixAndExternalPaymentModal";
import { WhatsAppOrderImporter } from "./WhatsAppOrderImporter";

type StatusFilter = "todos" | OrderStatus;

const STATUS_META: Record<
  OrderStatus,
  {
    label: string;
    dotClass: string;
    textClass: string;
    nextStatus?: OrderStatus;
    nextLabel?: string;
  }
> = {
  novo: {
    label: "Novo pedido",
    dotClass: "bg-[#B81D38]",
    textClass: "text-[#B81D38]",
    nextStatus: "em_preparo",
    nextLabel: "Iniciar preparo",
  },
  agendado: {
    label: "Agendado",
    dotClass: "bg-[#5A2A45]",
    textClass: "text-[#5A2A45]",
    nextStatus: "em_preparo",
    nextLabel: "Iniciar preparo",
  },
  em_preparo: {
    label: "Em preparo",
    dotClass: "bg-[#C89B3C]",
    textClass: "text-[#8A6417]",
    nextStatus: "saiu_entrega",
    nextLabel: "Saiu para entrega",
  },
  saiu_entrega: {
    label: "Saiu para entrega",
    dotClass: "bg-[#1E5631]",
    textClass: "text-[#1E5631]",
    nextStatus: "entregue",
    nextLabel: "Marcar entregue",
  },
  entregue: {
    label: "Entregue",
    dotClass: "bg-[#1E5631]",
    textClass: "text-[#1E5631]",
  },
  cancelado: {
    label: "Cancelado",
    dotClass: "bg-[#7A6B66]",
    textClass: "text-[#7A6B66]",
  },
};

const QUICK_CANCEL_REASONS = [
  "Item esgotado na fornada",
  "Cliente pediu para cancelar",
  "Fora da área de entrega",
  "Pagamento não confirmado",
];

function buildDeliveredReviewMessage(
  order: OrderRecord,
  googleReviewUrl: string
): string {
  const firstName = (order.customer.name || "").trim().split(" ")[0] || "olá";
  const orderLink = buildOrderTrackingUrl(order.code);
  const lines = [
    `Olá ${firstName}! Confirmamos a entrega do seu pedido *${order.code}*. Esperamos que você ame cada pedacinho!`,
  ];
  if (googleReviewUrl) {
    lines.push(
      "",
      "Se puder tirar 1 minutinho para avaliar a Neubas no Google, ajuda demais o nosso trabalho artesanal:",
      googleReviewUrl
    );
  }
  lines.push("", `Acompanhe seu pedido: ${orderLink}`);
  return lines.join("\n");
}

function buildCustomerWhatsAppHref(
  order: OrderRecord,
  status: OrderStatus,
  googleReviewUrl: string
): string | null {
  const digits = (order.customer.whatsapp || "").replace(/\D/g, "");
  if (digits.length < 10) return null;
  const fullNumber = digits.startsWith("55") ? digits : `55${digits}`;
  const firstName = (order.customer.name || "").trim().split(" ")[0] || "olá";

  let text = `Olá ${firstName}! Aqui é da Neubas sobre o seu pedido ${order.code}.`;
  if (status === "agendado") {
    text = `Olá ${firstName}! Seu pedido ${order.code} está agendado e confirmado na agenda da Neubas.`;
  } else if (status === "em_preparo") {
    text = `Olá ${firstName}! Seu pedido ${order.code} já está sendo preparado com carinho aqui na cozinha da Neubas.`;
  } else if (status === "saiu_entrega") {
    text = `Olá ${firstName}! Seu pedido ${order.code} acabou de sair para entrega! (Prazo estimado: 40 min a 1 hora).`;
  } else if (status === "entregue") {
    text = buildDeliveredReviewMessage(order, googleReviewUrl);
  } else if (status === "cancelado") {
    text = `Olá ${firstName}, aqui é da Neubas. Precisamos cancelar o pedido ${order.code}${
      order.cancelReason ? ` (${order.cancelReason})` : ""
    }. Qualquer dúvida estamos à disposição por aqui.`;
  }

  return `https://wa.me/${fullNumber}?text=${encodeURIComponent(text)}`;
}

function buildCustomerPixChargeWhatsAppHref(
  order: OrderRecord,
  paymentUrl: string
): string {
  const digits = (order.customer.whatsapp || "").replace(/\D/g, "");
  const firstName = (order.customer.name || "").trim().split(" ")[0] || "olá";
  const text = `Olá ${firstName}! Segue o link seguro da InfinitePay para pagamento do seu pedido *#${order.code}* (${formatBRL(order.total)}) no *Pix* ou cartão:\n${paymentUrl}`;
  if (digits.length >= 10) {
    const fullNumber = digits.startsWith("55") ? digits : `55${digits}`;
    return `https://wa.me/${fullNumber}?text=${encodeURIComponent(text)}`;
  }
  return buildWhatsAppUrl(text);
}

function formatOrderDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

interface AdminOrdersManagerProps {
  onOpenCountChange?: (openCount: number) => void;
  brand?: BrandSettings;
  onUpdateBrand?: (next: BrandSettings) => Promise<unknown> | void;
  onReconnectGoogle?: () => Promise<unknown> | void;
}

export function AdminOrdersManager({
  onOpenCountChange,
  brand = {},
  onUpdateBrand,
  onReconnectGoogle,
}: AdminOrdersManagerProps) {
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [errorHint, setErrorHint] = useState("");
  const [authExpired, setAuthExpired] = useState(false);
  const [reconnectingAuth, setReconnectingAuth] = useState(false);
  const [unconfigured, setUnconfigured] = useState(false);
  const [filter, setFilter] = useState<StatusFilter>("todos");
  const [updatingCode, setUpdatingCode] = useState<string | null>(null);
  const [billingCode, setBillingCode] = useState<string | null>(null);
  const [copiedLinkCode, setCopiedLinkCode] = useState<string | null>(null);
  const [copiedReviewCode, setCopiedReviewCode] = useState<string | null>(null);
  const [copiedTrackCode, setCopiedTrackCode] = useState<string | null>(null);
  const [cancelingCode, setCancelingCode] = useState<string | null>(null);
  const [cancelReasonDraft, setCancelReasonDraft] = useState("");
  const [feedback, setFeedback] = useState("");
  const activeGoogleReviewUrl = resolveGoogleReviewUrl(brand.googleReviewUrl);
  const [importerOpen, setImporterOpen] = useState(false);
  const [pixModalState, setPixModalState] = useState<{
    target: PixModalTarget;
    tab: "pix_qr" | "external_payment";
  } | null>(null);
  const [calendarTargetOrder, setCalendarTargetOrder] =
    useState<OrderRecord | null>(null);
  const [syncedCalendarCodes, setSyncedCalendarCodes] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem("neubas_admin_calendar_synced_codes");
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter((x) => typeof x === "string") : [];
    } catch {
      return [];
    }
  });

  const calendarDraft: CalendarEventDraft | null = useMemo(() => {
    if (!calendarTargetOrder) return null;
    const winMeta = getWindowMeta(calendarTargetOrder.scheduledWindow);
    const itemsList = calendarTargetOrder.items
      .map((item) => `• ${item.quantity}x ${item.title}`)
      .join("\n");
    return {
      summary: `Pedido ${calendarTargetOrder.code} — ${calendarTargetOrder.customer.name}`,
      description: [
        `Cliente: ${calendarTargetOrder.customer.name}`,
        calendarTargetOrder.customer.whatsapp
          ? `WhatsApp: ${calendarTargetOrder.customer.whatsapp}`
          : "",
        `Recebimento: ${calendarTargetOrder.deliveryMethod || "A combinar"}`,
        calendarTargetOrder.scheduledWindow
          ? `Janela: ${calendarTargetOrder.scheduledWindow}`
          : "",
        `Pagamento: ${calendarTargetOrder.payment} · Total ${formatBRL(calendarTargetOrder.total)}`,
        "",
        "Itens:",
        itemsList,
      ]
        .filter(Boolean)
        .join("\n"),
      location:
        [
          calendarTargetOrder.customer.address,
          calendarTargetOrder.customer.number
            ? `nº ${calendarTargetOrder.customer.number}`
            : "",
        ]
          .filter(Boolean)
          .join(", ") || "Pinheiros - ES",
      dateYmd: calendarTargetOrder.scheduledDate || getTomorrowYmd(),
      startHour: winMeta.startHour,
      startMinute: winMeta.startMinute,
      durationMinutes: winMeta.durationMinutes,
    };
  }, [calendarTargetOrder]);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError("");
    setErrorHint("");
    setAuthExpired(false);
    const result = await fetchAdminOrders();
    setLoading(false);

    if (result.unconfigured) {
      setUnconfigured(true);
      setOrders([]);
      onOpenCountChange?.(0);
      return;
    }

    if (!result.ok) {
      setError(result.error || "Não foi possível carregar os pedidos.");
      setErrorHint(result.hint || "");
      setAuthExpired(Boolean(result.authExpired));
      return;
    }

    setUnconfigured(false);
    setOrders(result.orders);
    const openCount = result.orders.filter((o) => {
      const st = o.orderStatus ?? "novo";
      return st === "novo" || st === "agendado" || st === "em_preparo";
    }).length;
    onOpenCountChange?.(openCount);
  }, [onOpenCountChange]);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  const counts = useMemo(() => {
    const map: Record<StatusFilter, number> = {
      todos: orders.length,
      novo: 0,
      agendado: 0,
      em_preparo: 0,
      saiu_entrega: 0,
      entregue: 0,
      cancelado: 0,
    };
    for (const o of orders) {
      const st: OrderStatus = o.orderStatus ?? "novo";
      map[st] = (map[st] ?? 0) + 1;
    }
    return map;
  }, [orders]);

  const visibleOrders = useMemo(() => {
    if (filter === "todos") return orders;
    return orders.filter((o) => (o.orderStatus ?? "novo") === filter);
  }, [orders, filter]);

  const handleStatusChange = async (
    order: OrderRecord,
    nextStatus: OrderStatus,
    reason?: string
  ) => {
    setUpdatingCode(order.code);
    setError("");
    setErrorHint("");
    setAuthExpired(false);
    setFeedback("");

    const result = await updateAdminOrderStatus(order.code, nextStatus, reason);
    setUpdatingCode(null);

    if (!result.ok || !result.order) {
      setError(result.error || "Não foi possível atualizar o pedido.");
      setErrorHint(result.hint || "");
      setAuthExpired(Boolean(result.authExpired));
      return;
    }

    const updated = result.order;
    setOrders((prev) => {
      const next = prev.map((item) => (item.code === updated.code ? updated : item));
      const openCount = next.filter((o) => {
        const st = o.orderStatus ?? "novo";
        return st === "novo" || st === "agendado" || st === "em_preparo";
      }).length;
      onOpenCountChange?.(openCount);
      return next;
    });

    if (cancelingCode === order.code) {
      setCancelingCode(null);
      setCancelReasonDraft("");
    }

    setFeedback(
      nextStatus === "cancelado"
        ? `Pedido ${order.code} cancelado.`
        : nextStatus === "entregue"
          ? `Pedido ${order.code} marcado como Entregue! O link de avaliação no Google já está pronto para enviar ao cliente.`
          : `Pedido ${order.code} atualizado para "${STATUS_META[nextStatus].label}".`
    );
  };

  const handleBillOrderPix = async (order: OrderRecord) => {
    setBillingCode(order.code);
    setError("");
    setFeedback("");
    const linkRes = await createInfinitePayCheckoutLink({
      orderCode: order.code,
      customer: {
        name: order.customer.name,
        email: order.customer.email,
        phone: order.customer.whatsapp,
      },
    });
    setBillingCode(null);

    if (!linkRes.ok || !linkRes.url) {
      setError(
        linkRes.error ||
          "Não foi possível gerar a cobrança Pix na InfinitePay agora."
      );
      return;
    }

    const paymentUrl = linkRes.url;
    setOrders((prev) =>
      prev.map((item) =>
        item.code === order.code
          ? { ...item, paymentUrl, paymentStatus: "awaiting_payment" }
          : item
      )
    );
    setFeedback(
      `Cobrança Pix/InfinitePay gerada para o pedido ${order.code}! Agora você pode copiar o link ou enviar direto no WhatsApp do cliente.`
    );
  };

  const handleMarkOrderPaid = async (order: OrderRecord) => {
    setUpdatingCode(order.code);
    setError("");
    setErrorHint("");
    setAuthExpired(false);
    setFeedback("");
    const res = await updateAdminOrderPaymentStatus(order.code, "paid");
    setUpdatingCode(null);

    if (!res.ok || !res.order) {
      setError(res.error || "Não foi possível confirmar o pagamento do pedido.");
      setErrorHint(res.hint || "");
      setAuthExpired(Boolean(res.authExpired));
      return;
    }

    const updated = res.order;
    setOrders((prev) =>
      prev.map((item) => (item.code === updated.code ? updated : item))
    );
    setFeedback(`Pagamento do pedido ${order.code} confirmado como Pago!`);
  };

  const handleCopyOrderLink = async (order: OrderRecord) => {
    if (!order.paymentUrl) return;
    try {
      await navigator.clipboard.writeText(order.paymentUrl);
      setCopiedLinkCode(order.code);
      window.setTimeout(() => {
        setCopiedLinkCode((curr) => (curr === order.code ? null : curr));
      }, 2400);
    } catch {
      setError("Não foi possível copiar o link automaticamente.");
    }
  };

  const handleCopyReviewMessage = async (order: OrderRecord) => {
    try {
      await navigator.clipboard.writeText(
        buildDeliveredReviewMessage(order, activeGoogleReviewUrl)
      );
      setCopiedReviewCode(order.code);
      window.setTimeout(() => {
        setCopiedReviewCode((curr) => (curr === order.code ? null : curr));
      }, 2400);
    } catch {
      setError("Não foi possível copiar a mensagem automaticamente.");
    }
  };

  const handleCopyOrderTrackingLink = async (order: OrderRecord) => {
    try {
      await navigator.clipboard.writeText(buildOrderTrackingUrl(order.code));
      setCopiedTrackCode(order.code);
      window.setTimeout(() => {
        setCopiedTrackCode((curr) => (curr === order.code ? null : curr));
      }, 2400);
    } catch {
      setError("Não foi possível copiar o link do pedido automaticamente.");
    }
  };

  return (
    <div className="space-y-4">
      {/* Header Summary + Refresh */}
      <div className="rounded-2xl border border-[#E7DCD6] bg-white p-4 shadow-neubas-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="font-display font-extrabold text-base sm:text-lg text-[#432724]">
            Pedidos recebidos
          </h3>
          <p className="text-xs sm:text-sm text-[#432724]/75 mt-0.5 tabular-nums">
            {counts.novo > 0
              ? `${counts.novo} novo${counts.novo > 1 ? "s" : ""}`
              : "Nenhum pedido novo"}
            {counts.agendado > 0 ? ` · ${counts.agendado} agendado${counts.agendado > 1 ? "s" : ""}` : ""}
            {counts.em_preparo > 0 ? ` · ${counts.em_preparo} em preparo` : ""}
            {counts.saiu_entrega > 0 ? ` · ${counts.saiu_entrega} em entrega` : ""}
          </p>
          <p className="text-[11px] text-[#1E5631] font-medium mt-1">
            Toque em <strong>Google Calendar</strong> em cada pedido para ativar seus alarmes automáticos (1 dia antes p/ agendados · 2h antes p/ mesmo dia).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setImporterOpen((prev) => !prev)}
            className="min-h-[44px] px-4 rounded-xl bg-[#B81D38] hover:bg-[#9E162E] text-white border-2 border-[#432724] shadow-neubas-sm active-press text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
          >
            <MessageSquareText className="w-4 h-4" />
            <span>{importerOpen ? "Ocultar importador" : "Importar do WhatsApp"}</span>
          </button>

          <button
            type="button"
            onClick={() => void loadOrders()}
            disabled={loading}
            className="min-h-[44px] px-4 rounded-xl bg-[#FDFBF8] hover:bg-white border border-[#D8C9C1] shadow-neubas-sm active-press text-xs sm:text-sm font-bold text-[#432724] inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            <span>{loading ? "Atualizando..." : "Atualizar lista"}</span>
          </button>
        </div>
      </div>

      {importerOpen && (
        <WhatsAppOrderImporter
          onClose={() => setImporterOpen(false)}
          onOpenPixModal={(order, tab) =>
            setPixModalState({
              tab,
              target: {
                code: order.code,
                total: order.total,
                customerName: order.customer.name,
                customerWhatsapp: order.customer.whatsapp,
                paymentStatus: order.paymentStatus,
                externalPayment: order.externalPayment,
              },
            })
          }
          onOrderImported={(imported) => {
            setOrders((prev) => {
              const exists = prev.some((o) => o.code === imported.code);
              const next = exists
                ? prev.map((o) => (o.code === imported.code ? imported : o))
                : [imported, ...prev];
              const openCount = next.filter((o) => {
                const st = o.orderStatus ?? "novo";
                return st === "novo" || st === "agendado" || st === "em_preparo";
              }).length;
              onOpenCountChange?.(openCount);
              return next;
            });
          }}
        />
      )}

      {/* Filter Bar */}
      <div
        role="tablist"
        aria-label="Filtrar pedidos por status"
        className="flex items-center gap-1.5 overflow-x-auto pb-1 -mx-1 px-1"
      >
        {(
          [
            { id: "todos", label: "Todos" },
            { id: "novo", label: "Novos" },
            { id: "agendado", label: "Agendados" },
            { id: "em_preparo", label: "Em preparo" },
            { id: "saiu_entrega", label: "Saiu p/ entrega" },
            { id: "entregue", label: "Entregues" },
            { id: "cancelado", label: "Cancelados" },
          ] as { id: StatusFilter; label: string }[]
        ).map((tab) => {
          const active = filter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setFilter(tab.id)}
              className={`min-h-[42px] px-3.5 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 transition-colors tabular-nums ${
                active
                  ? "bg-[#B81D38] text-white shadow-neubas-sm"
                  : "bg-white text-[#432724] border border-[#E7DCD6] hover:bg-[#FDFBF8]"
              }`}
            >
              {tab.label} ({counts[tab.id]})
            </button>
          );
        })}
      </div>

      {feedback && (
        <div className="rounded-xl border border-[#1E5631]/30 bg-[#F2F8F4] px-3.5 py-2.5 text-xs sm:text-sm font-bold text-[#1E5631] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-[#B81D38]/35 bg-[#FDF2F4] px-3.5 py-3 text-xs sm:text-sm text-[#B81D38] space-y-2">
          <p className="font-bold">{error}</p>
          {errorHint && (
            <p className="text-xs text-[#432724]/85 leading-relaxed font-medium">
              {errorHint}
            </p>
          )}
          <div className="flex flex-wrap gap-2 pt-0.5">
            <button
              type="button"
              onClick={() => void loadOrders()}
              disabled={loading}
              className="min-h-[38px] px-3.5 rounded-lg bg-white border border-[#B81D38]/40 text-[#B81D38] text-xs font-extrabold inline-flex items-center gap-1.5 active-press"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              <span>{loading ? "Reconectando..." : "Tentar reconectar"}</span>
            </button>
            {authExpired && onReconnectGoogle && (
              <button
                type="button"
                disabled={reconnectingAuth}
                onClick={() => {
                  setReconnectingAuth(true);
                  void Promise.resolve(onReconnectGoogle()).finally(() => {
                    setReconnectingAuth(false);
                    void loadOrders();
                  });
                }}
                className="min-h-[38px] px-3.5 rounded-lg bg-[#B81D38] text-white text-xs font-extrabold inline-flex items-center gap-1.5 active-press"
              >
                <span>
                  {reconnectingAuth
                    ? "Reconectando Google..."
                    : "Entrar novamente com Google"}
                </span>
              </button>
            )}
          </div>
        </div>
      )}

      {unconfigured ? (
        <div className="rounded-2xl border border-[#E7DCD6] bg-white p-6 text-center space-y-2">
          <PackageCheck className="w-8 h-8 text-[#B81D38]/60 mx-auto" />
          <p className="font-display font-extrabold text-base text-[#432724]">
            Banco Neon não conectado neste ambiente
          </p>
          <p className="text-xs sm:text-sm text-[#432724]/75 max-w-md mx-auto">
            No site publicado com o Neon ativo, todos os pedidos feitos pelos clientes aparecem aqui automaticamente.
          </p>
        </div>
      ) : loading && orders.length === 0 ? (
        <div className="rounded-2xl border border-[#E7DCD6] bg-white p-8 text-center text-sm text-[#432724]/70">
          Carregando pedidos...
        </div>
      ) : visibleOrders.length === 0 ? (
        <div className="rounded-2xl border border-[#E7DCD6] bg-white p-8 text-center space-y-1.5">
          <Clock className="w-7 h-7 text-[#432724]/40 mx-auto" />
          <p className="font-display font-extrabold text-base text-[#432724]">
            Nenhum pedido nesta lista
          </p>
          <p className="text-xs sm:text-sm text-[#432724]/70">
            Assim que um cliente finalizar uma compra, o pedido aparecerá aqui na hora.
          </p>
        </div>
      ) : (
        <div className="space-y-3.5">
          {visibleOrders.map((order) => {
            const status: OrderStatus = order.orderStatus ?? "novo";
            const meta = STATUS_META[status];
            const isBusy = updatingCode === order.code;
            const isCanceling = cancelingCode === order.code;
            const waHref = buildCustomerWhatsAppHref(
              order,
              status,
              activeGoogleReviewUrl
            );

            return (
              <article
                key={order.code}
                className={`rounded-2xl border bg-white p-4 sm:p-5 shadow-neubas-sm space-y-3.5 ${
                  status === "cancelado"
                    ? "border-[#E7DCD6] opacity-85"
                    : status === "novo"
                      ? "border-[#B81D38]/55"
                      : "border-[#E7DCD6]"
                }`}
              >
                {/* Order Top Line */}
                <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-[#EFE6E0]">
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="font-display font-extrabold text-base sm:text-lg text-[#432724] tabular-nums">
                        {order.code}
                      </span>
                      <span className="text-[#432724]/35">·</span>
                      <span
                        className={`inline-flex items-center gap-1.5 text-xs sm:text-sm font-extrabold ${meta.textClass}`}
                      >
                        <span
                          className={`w-2 h-2 rounded-full ${meta.dotClass}`}
                          aria-hidden="true"
                        />
                        {meta.label}
                      </span>
                    </div>
                    <p className="text-xs text-[#432724]/70 tabular-nums flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                      <span>{formatOrderDateTime(order.createdAt)}</span>
                      <span>·</span>
                      <span>{order.payment}</span>
                      <span>·</span>
                      {order.paymentStatus === "paid" ? (
                        <span className="font-extrabold text-[#1E5631]">
                          Pago ✓
                        </span>
                      ) : status !== "cancelado" ? (
                        <span className="font-extrabold text-[#B81D38]">
                          Não faturado / Aguardando Pix
                        </span>
                      ) : null}
                    </p>
                  </div>

                  <div className="text-right tabular-nums">
                    <p className="font-display font-extrabold text-lg text-[#B81D38]">
                      {formatBRL(order.total)}
                    </p>
                    <p className="text-[11px] text-[#432724]/70">
                      Itens {formatBRL(order.subtotal)} · Frete{" "}
                      {order.shipping > 0
                        ? formatBRL(order.shipping)
                        : order.deliveryMethod?.toLowerCase().includes("combinar") ||
                            order.deliveryMethod?.toLowerCase().includes("calcular")
                          ? "A combinar"
                          : "Grátis"}
                    </p>
                  </div>
                </div>

                {/* Customer & Delivery Info */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs sm:text-sm text-[#432724]/85 bg-[#FDFBF8] rounded-xl p-3 border border-[#EFE6E0]">
                  <div className="space-y-0.5">
                    <p className="font-bold text-[#432724]">{order.customer.name}</p>
                    {order.customer.whatsapp && (
                      <p className="tabular-nums">WhatsApp: {order.customer.whatsapp}</p>
                    )}
                    {order.customer.email && (
                      <p className="text-xs text-[#432724]/70 truncate">
                        {order.customer.email}
                      </p>
                    )}
                  </div>

                  <div className="space-y-0.5">
                    <p className="font-bold text-[#432724] inline-flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-[#B81D38] shrink-0" />
                      <span>{order.deliveryMethod || "Entrega combinada"}</span>
                    </p>
                    {order.scheduledDate && (
                      <p
                        className={`text-xs font-extrabold inline-flex items-center gap-1.5 ${
                          isChristmasTargetDate(order.scheduledDate)
                            ? "text-[#B81D38]"
                            : "text-[#1E5631]"
                        }`}
                      >
                        <Calendar className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {formatDateYmdPtBr(order.scheduledDate)}
                          {order.scheduledWindow
                            ? ` · ${order.scheduledWindow}`
                            : ""}
                          {isChristmasTargetDate(order.scheduledDate)
                            ? " (Natal)"
                            : ""}
                        </span>
                      </p>
                    )}
                    {order.customer.address && (
                      <p className="leading-snug">
                        {order.customer.address}
                        {order.customer.number ? `, nº ${order.customer.number}` : ""}
                        {order.customer.cep ? ` · CEP ${order.customer.cep}` : ""}
                      </p>
                    )}
                  </div>
                </div>

                {/* Items List */}
                <div className="space-y-1.5">
                  <p className="text-xs font-bold text-[#432724]/70">
                    Itens do pedido ({order.items.length})
                  </p>
                  <ul className="space-y-1.5 text-xs sm:text-sm text-[#432724]">
                    {order.items.map((item, idx) => (
                      <li
                        key={`${order.code}-item-${idx}`}
                        className="rounded-xl bg-[#FAF7F5] px-3 py-2 border border-[#EFE6E0]"
                      >
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="font-bold">
                            {item.quantity}× {item.title}
                          </span>
                          <span className="font-bold tabular-nums shrink-0">
                            {formatBRL(item.unitPrice * item.quantity)}
                          </span>
                        </div>
                        {item.subtitle && (
                          <p className="text-xs text-[#432724]/70 mt-0.5">
                            {item.subtitle}
                          </p>
                        )}
                        {item.basketDetails && (
                          <div className="mt-1.5 pt-1.5 border-t border-[#E7DCD6] text-xs text-[#432724]/80 space-y-0.5">
                            {item.basketDetails.lines.map((line, lineIdx) => (
                              <p key={lineIdx}>
                                • {line.qty}× {line.name}
                                {line.unitLabel ? ` (${line.unitLabel})` : ""}
                              </p>
                            ))}
                            <p>Embalagem: {item.basketDetails.packagingLabel}</p>
                            {item.basketDetails.cardMessage && (
                              <p className="italic">
                                Recado: &ldquo;{item.basketDetails.cardMessage}&rdquo;
                              </p>
                            )}
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Attached External Payment Receipt Card */}
                {order.externalPayment && (
                  <div className="rounded-xl border border-[#1E5631]/35 bg-[#F2F8F4] p-3 flex flex-wrap items-start justify-between gap-2.5">
                    <div className="space-y-1 text-xs text-[#432724] min-w-0">
                      <p className="font-extrabold text-[#1E5631] inline-flex items-center gap-1.5">
                        <Receipt className="w-4 h-4 shrink-0" />
                        <span>
                          Pagamento externo anexado · {order.externalPayment.source} (
                          {formatBRL(order.externalPayment.amount)})
                        </span>
                      </p>
                      <p className="text-[11px] text-[#432724]/75">
                        Registrado em {formatOrderDateTime(order.externalPayment.paidAt)}
                        {order.externalPayment.reference
                          ? ` · Ref./NSU: ${order.externalPayment.reference}`
                          : ""}
                      </p>
                      {order.externalPayment.notes && (
                        <p className="text-[11px] text-[#432724]/80 italic">
                          {order.externalPayment.notes}
                        </p>
                      )}
                      {order.externalPayment.receiptUrl && (
                        <a
                          href={order.externalPayment.receiptUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-[#1E5631] underline"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>Ver comprovante anexado</span>
                        </a>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        setPixModalState({
                          tab: "external_payment",
                          target: {
                            code: order.code,
                            total: order.total,
                            customerName: order.customer.name,
                            customerWhatsapp: order.customer.whatsapp,
                            paymentStatus: order.paymentStatus,
                            externalPayment: order.externalPayment,
                          },
                        })
                      }
                      className="min-h-[34px] px-3 rounded-lg bg-white hover:bg-[#FAF7F5] border border-[#1E5631]/35 text-[11px] font-bold text-[#432724] whitespace-nowrap"
                    >
                      Editar pagamento
                    </button>
                  </div>
                )}

                {/* Instant Pix QR Code, InfinitePay Link & External Payment Bar */}
                {status !== "cancelado" && order.paymentStatus !== "paid" && (
                  <div className="rounded-xl border border-[#1E5631]/30 bg-[#F2F8F4] p-3 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-extrabold text-[#1E5631] inline-flex items-center gap-1.5">
                        <QrCode className="w-4 h-4 shrink-0" />
                        <span>
                          Cobrar no Pix ou anexar pagamento feito fora do app ({formatBRL(order.total)})
                        </span>
                      </p>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleMarkOrderPaid(order)}
                        className="min-h-[36px] px-3 rounded-lg bg-white hover:bg-[#FAF7F5] border border-[#1E5631]/40 text-xs font-bold text-[#1E5631] inline-flex items-center gap-1.5 whitespace-nowrap active-press"
                      >
                        <CreditCard className="w-3.5 h-3.5" />
                        <span>{isBusy ? "Confirmando..." : "Marcar pago rápido"}</span>
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setPixModalState({
                            tab: "pix_qr",
                            target: {
                              code: order.code,
                              total: order.total,
                              customerName: order.customer.name,
                              customerWhatsapp: order.customer.whatsapp,
                              paymentStatus: order.paymentStatus,
                              externalPayment: order.externalPayment,
                            },
                          })
                        }
                        className="min-h-[40px] px-4 rounded-xl bg-[#1E5631] hover:bg-[#174627] text-white border-2 border-[#432724] shadow-neubas-sm text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap active-press"
                      >
                        <QrCode className="w-4 h-4" />
                        <span>Gerar Pix (QR Code)</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setPixModalState({
                            tab: "external_payment",
                            target: {
                              code: order.code,
                              total: order.total,
                              customerName: order.customer.name,
                              customerWhatsapp: order.customer.whatsapp,
                              paymentStatus: order.paymentStatus,
                              externalPayment: order.externalPayment,
                            },
                          })
                        }
                        className="min-h-[40px] px-3.5 rounded-xl bg-white hover:bg-[#FDFBF8] border-2 border-[#432724] text-[#432724] text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap active-press"
                      >
                        <Paperclip className="w-3.5 h-3.5 text-[#B81D38]" />
                        <span>Anexar pgto externo</span>
                      </button>

                      {!order.paymentUrl ? (
                        <button
                          type="button"
                          disabled={billingCode === order.code}
                          onClick={() => void handleBillOrderPix(order)}
                          className="min-h-[40px] px-3.5 rounded-xl bg-[#B81D38] hover:bg-[#9E162E] disabled:opacity-55 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap active-press"
                        >
                          <CreditCard className="w-3.5 h-3.5" />
                          <span>
                            {billingCode === order.code
                              ? "Gerando link..."
                              : "Link InfinitePay"}
                          </span>
                        </button>
                      ) : (
                        <>
                          <a
                            href={buildCustomerPixChargeWhatsAppHref(order, order.paymentUrl)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[40px] px-3.5 rounded-xl bg-[#432724] hover:bg-[#321B19] text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap active-press"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>Enviar link InfinitePay</span>
                          </a>
                          <button
                            type="button"
                            onClick={() => void handleCopyOrderLink(order)}
                            className="min-h-[40px] px-3 rounded-xl bg-white hover:bg-[#FDFBF8] border border-[#D8C9C1] text-[#432724] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap active-press"
                          >
                            {copiedLinkCode === order.code ? (
                              <Check className="w-3.5 h-3.5 text-[#1E5631]" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                            <span>
                              {copiedLinkCode === order.code
                                ? "Copiado!"
                                : "Copiar link"}
                            </span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                )}

                {/* Subtle button to attach external receipt on already-paid orders */}
                {status !== "cancelado" &&
                  order.paymentStatus === "paid" &&
                  !order.externalPayment && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() =>
                          setPixModalState({
                            tab: "external_payment",
                            target: {
                              code: order.code,
                              total: order.total,
                              customerName: order.customer.name,
                              customerWhatsapp: order.customer.whatsapp,
                              paymentStatus: order.paymentStatus,
                              externalPayment: order.externalPayment,
                            },
                          })
                        }
                        className="min-h-[34px] px-3 rounded-lg bg-[#FAF7F5] hover:bg-[#EFE6E0] border border-[#D8C9C1] text-[11px] font-bold text-[#432724] inline-flex items-center gap-1.5"
                      >
                        <Paperclip className="w-3.5 h-3.5 text-[#1E5631]" />
                        <span>Anexar comprovante / pagamento externo</span>
                      </button>
                    </div>
                  )}

                {/* Cancellation Reason Banner */}
                {status === "cancelado" && (
                  <div className="rounded-xl bg-[#F7F3F2] border border-[#D8C9C1] px-3.5 py-2.5 text-xs sm:text-sm text-[#432724]">
                    <span className="font-bold">Pedido cancelado</span>
                    {order.cancelReason ? ` — Motivo: ${order.cancelReason}` : "."}
                  </div>
                )}

                {/* Inline Cancel Form (replaces browser alert/confirm) */}
                {isCanceling && (
                  <div className="rounded-xl border-2 border-[#B81D38] bg-[#FDF7F8] p-3.5 space-y-3">
                    <p className="text-xs sm:text-sm font-extrabold text-[#B81D38]">
                      Cancelar pedido {order.code}
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {QUICK_CANCEL_REASONS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setCancelReasonDraft(preset)}
                          className={`min-h-[36px] px-2.5 rounded-lg text-xs font-bold border transition-colors ${
                            cancelReasonDraft === preset
                              ? "bg-[#B81D38] text-white border-[#B81D38]"
                              : "bg-white text-[#432724] border-[#D8C9C1] hover:border-[#B81D38]"
                          }`}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                    <input
                      type="text"
                      value={cancelReasonDraft}
                      onChange={(e) => setCancelReasonDraft(e.target.value)}
                      maxLength={300}
                      placeholder="Motivo do cancelamento (opcional)"
                      className="w-full min-h-[44px] rounded-xl border border-[#D8C9C1] bg-white px-3 text-sm text-[#432724]"
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          void handleStatusChange(order, "cancelado", cancelReasonDraft)
                        }
                        className="min-h-[44px] px-4 rounded-xl bg-[#B81D38] hover:bg-[#99162D] disabled:opacity-55 text-white font-display font-extrabold text-xs sm:text-sm active-press"
                      >
                        {isBusy ? "Cancelando..." : "Confirmar cancelamento"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCancelingCode(null);
                          setCancelReasonDraft("");
                        }}
                        className="min-h-[44px] px-4 rounded-xl bg-white border border-[#D8C9C1] text-xs sm:text-sm font-bold text-[#432724] active-press"
                      >
                        Voltar
                      </button>
                    </div>
                  </div>
                )}

                {/* Post-delivery Google Meu Negócio Review Box */}
                {status === "entregue" && activeGoogleReviewUrl && (
                  <div className="rounded-xl border border-[#C89B3C]/65 bg-[#FFFBEB] p-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="space-y-0.5">
                        <p className="text-xs font-extrabold text-[#3b1f1c] inline-flex items-center gap-1.5">
                          <Star className="w-4 h-4 fill-[#C89B3C] text-[#C89B3C]" />
                          <span>Pedido entregue · Pedir avaliação no Google Meu Negócio</span>
                        </p>
                        <p className="text-[11px] text-[#432724]/80">
                          A mensagem já vai com a confirmação do pedido <strong>{order.code}</strong>, o link de avaliação no Google e o link do pedido.
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {waHref ? (
                        <a
                          href={waHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[40px] px-3.5 rounded-xl bg-[#C89B3C] hover:bg-[#B2852C] text-[#3b1f1c] border border-[#3b1f1c] font-display font-extrabold text-xs inline-flex items-center gap-1.5 shadow-neubas-sm active-press whitespace-nowrap"
                        >
                          <Star className="w-3.5 h-3.5 fill-[#3b1f1c]" />
                          <span>Enviar avaliação no WhatsApp</span>
                        </a>
                      ) : null}

                      <button
                        type="button"
                        onClick={() => void handleCopyReviewMessage(order)}
                        className="min-h-[40px] px-3 rounded-xl bg-white hover:bg-[#FDFBF8] border border-[#D8C9C1] text-xs font-bold text-[#432724] inline-flex items-center gap-1.5 active-press whitespace-nowrap"
                      >
                        {copiedReviewCode === order.code ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-[#1E5631]" />
                            <span className="text-[#1E5631]">Mensagem copiada!</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>Copiar mensagem + link Google</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleCopyOrderTrackingLink(order)}
                        className="min-h-[40px] px-3 rounded-xl bg-white hover:bg-[#FDFBF8] border border-[#D8C9C1] text-xs font-bold text-[#432724] inline-flex items-center gap-1.5 active-press whitespace-nowrap"
                      >
                        {copiedTrackCode === order.code ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-[#1E5631]" />
                            <span className="text-[#1E5631]">Link do pedido copiado!</span>
                          </>
                        ) : (
                          <>
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>Copiar link do pedido</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                )}

                {/* Action Row */}
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#EFE6E0]">
                  {meta.nextStatus && meta.nextLabel && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        void handleStatusChange(order, meta.nextStatus as OrderStatus)
                      }
                      className="min-h-[44px] px-4 rounded-xl bg-[#1E5631] hover:bg-[#174627] disabled:opacity-55 text-white font-display font-extrabold text-xs sm:text-sm inline-flex items-center gap-1.5 shadow-neubas-sm active-press whitespace-nowrap"
                    >
                      {meta.nextStatus === "em_preparo" ? (
                        <ChefHat className="w-4 h-4" />
                      ) : meta.nextStatus === "saiu_entrega" ? (
                        <Truck className="w-4 h-4" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4" />
                      )}
                      <span>{isBusy ? "Salvando..." : meta.nextLabel}</span>
                    </button>
                  )}

                  {status === "cancelado" ? (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleStatusChange(order, "novo")}
                      className="min-h-[44px] px-3.5 rounded-xl bg-[#FDFBF8] border border-[#D8C9C1] text-xs sm:text-sm font-bold text-[#432724] inline-flex items-center gap-1.5 active-press whitespace-nowrap"
                    >
                      <RotateCcw className="w-4 h-4" />
                      <span>Reabrir pedido</span>
                    </button>
                  ) : (
                    <>
                      <select
                        aria-label={`Alterar status do pedido ${order.code}`}
                        value={status}
                        disabled={isBusy}
                        onChange={(e) => {
                          const chosen = e.target.value as OrderStatus;
                          if (chosen === "cancelado") {
                            setCancelingCode(order.code);
                            setCancelReasonDraft("");
                          } else {
                            void handleStatusChange(order, chosen);
                          }
                        }}
                        className="min-h-[44px] rounded-xl border border-[#D8C9C1] bg-[#FDFBF8] px-3 text-xs sm:text-sm font-bold text-[#432724]"
                      >
                        <option value="novo">Novo pedido</option>
                        <option value="agendado">Agendado</option>
                        <option value="em_preparo">Em preparo</option>
                        <option value="saiu_entrega">Saiu para entrega</option>
                        <option value="entregue">Entregue</option>
                        <option value="cancelado">Cancelado</option>
                      </select>

                      {!isCanceling && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            setCancelingCode(order.code);
                            setCancelReasonDraft("");
                          }}
                          className="min-h-[44px] px-3.5 rounded-xl bg-white hover:bg-[#FDF2F4] border border-[#B81D38]/40 text-xs sm:text-sm font-bold text-[#B81D38] inline-flex items-center gap-1.5 active-press whitespace-nowrap"
                        >
                          <Ban className="w-4 h-4" />
                          <span>Cancelar pedido</span>
                        </button>
                      )}
                    </>
                  )}

                  {status !== "cancelado" && (
                    <button
                      type="button"
                      onClick={() => setCalendarTargetOrder(order)}
                      className={`min-h-[44px] px-3.5 rounded-xl border text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 active-press whitespace-nowrap ${
                        syncedCalendarCodes.includes(order.code)
                          ? "bg-[#F2F8F4] border-[#1E5631]/35 text-[#1E5631]"
                          : "bg-white hover:bg-[#FDFBF8] border-[#D8C9C1] text-[#432724]"
                      }`}
                    >
                      <Calendar className="w-4 h-4 text-[#B81D38]" />
                      <span>
                        {syncedCalendarCodes.includes(order.code)
                          ? "No Calendar ✓"
                          : "Google Calendar"}
                      </span>
                    </button>
                  )}

                  {waHref && (
                    <a
                      href={waHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[44px] px-3.5 rounded-xl bg-[#F2F8F4] hover:bg-[#E4F2E9] border border-[#1E5631]/30 text-xs sm:text-sm font-bold text-[#1E5631] inline-flex items-center gap-1.5 active-press whitespace-nowrap sm:ml-auto"
                    >
                      <MessageCircle className="w-4 h-4" />
                      <span>
                        {status === "entregue"
                          ? "Avisar e pedir avaliação"
                          : "Avisar no WhatsApp"}
                      </span>
                    </a>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      <OrderPixAndExternalPaymentModal
        target={pixModalState?.target ?? null}
        initialTab={pixModalState?.tab ?? "pix_qr"}
        brand={brand}
        onUpdateBrand={onUpdateBrand}
        onOrderUpdated={(updated) => {
          setOrders((prev) =>
            prev.map((item) => (item.code === updated.code ? updated : item))
          );
          setPixModalState((prev) =>
            prev
              ? {
                  ...prev,
                  target: {
                    ...prev.target,
                    paymentStatus: updated.paymentStatus,
                    externalPayment: updated.externalPayment,
                  },
                }
              : null
          );
          setFeedback(
            updated.externalPayment
              ? `Pagamento externo (${updated.externalPayment.source}) anexado ao pedido ${updated.code}!`
              : `Pedido ${updated.code} atualizado.`
          );
        }}
        onClose={() => setPixModalState(null)}
      />

      <CalendarConfirmModal
        isOpen={Boolean(calendarTargetOrder)}
        draft={calendarDraft}
        windowLabel={calendarTargetOrder?.scheduledWindow}
        onClose={() => setCalendarTargetOrder(null)}
        onScheduled={() => {
          if (calendarTargetOrder) {
            const code = calendarTargetOrder.code;
            setSyncedCalendarCodes((prev) => {
              if (prev.includes(code)) return prev;
              const next = [code, ...prev].slice(0, 100);
              try {
                localStorage.setItem(
                  "neubas_admin_calendar_synced_codes",
                  JSON.stringify(next)
                );
              } catch {
                // ignore storage errors
              }
              return next;
            });
            setFeedback(
              `Pedido ${code} agendado no seu Google Calendar com alarmes automáticos!`
            );
          }
        }}
      />
    </div>
  );
}
