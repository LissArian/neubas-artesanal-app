import {
  Check,
  CheckCircle2,
  ClipboardPaste,
  Copy,
  CreditCard,
  ExternalLink,
  MessageSquareText,
  Plus,
  QrCode,
  Sparkles,
  Trash2,
  UserCheck,
  X,
} from "lucide-react";
import { useState } from "react";
import { buildWhatsAppUrl, formatBRL } from "../config/neubasConfig";
import {
  createInfinitePayCheckoutLink,
  importWhatsAppOrderToNeon,
  updateAdminOrderPaymentStatus,
} from "../services/neonApi";
import type { OrderRecord, OrderStatus } from "../types/neubas";
import {
  type ParsedWhatsAppItem,
  type ParsedWhatsAppOrder,
  parseWhatsAppOrderText,
} from "../utils/whatsappOrderParser";

interface WhatsAppOrderImporterProps {
  onClose: () => void;
  onOrderImported: (order: OrderRecord) => void;
  onOpenPixModal?: (
    order: OrderRecord,
    tab: "pix_qr" | "external_payment"
  ) => void;
}

const PAYMENT_OPTIONS = [
  "InfinitePay (Pix ou Cartão online)",
  "Pix",
  "Cartão de crédito",
  "Cartão de débito",
  "Dinheiro na entrega",
];

export function WhatsAppOrderImporter({
  onClose,
  onOrderImported,
  onOpenPixModal,
}: WhatsAppOrderImporterProps) {
  const [rawText, setRawText] = useState("");
  const [draft, setDraft] = useState<ParsedWhatsAppOrder | null>(null);
  const [saving, setSaving] = useState(false);
  const [savingMode, setSavingMode] = useState<"save" | "bill">("save");
  const [error, setError] = useState("");
  const [savedResult, setSavedResult] = useState<{
    order: OrderRecord;
    action: "created" | "updated";
    customerAction: string;
    paymentUrl?: string;
  } | null>(null);
  const [generatingLink, setGeneratingLink] = useState(false);
  const [markingPaid, setMarkingPaid] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [linkError, setLinkError] = useState("");

  const handleParse = (inputText?: string) => {
    const text = (inputText ?? rawText).trim();
    if (!text) {
      setError("Cole a mensagem do pedido recebida no WhatsApp primeiro.");
      return;
    }
    setError("");
    setSavedResult(null);
    setLinkError("");
    const parsed = parseWhatsAppOrderText(text);
    setDraft(parsed);
  };

  const handlePasteClipboard = async () => {
    setError("");
    try {
      const clip = await navigator.clipboard.readText();
      if (!clip.trim()) {
        setError("A área de transferência está vazia. Copie o texto no WhatsApp primeiro.");
        return;
      }
      setRawText(clip);
      handleParse(clip);
    } catch {
      setError("Toque dentro da caixa abaixo e segure para Colar a mensagem do WhatsApp.");
    }
  };

  const recomputeTotals = (
    items: ParsedWhatsAppItem[],
    shipping: number
  ): { subtotal: number; total: number } => {
    const subtotal =
      Math.round(
        items.reduce(
          (sum, it) =>
            sum + (Math.max(1, it.quantity) || 1) * (Math.max(0, it.unitPrice) || 0),
          0
        ) * 100
      ) / 100;
    const cleanShip = Math.max(0, Number.isFinite(shipping) ? shipping : 0);
    return {
      subtotal,
      total: Math.round((subtotal + cleanShip) * 100) / 100,
    };
  };

  const updateItem = (
    idx: number,
    patch: Partial<ParsedWhatsAppItem>
  ) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const nextItems = prev.items.map((it, i) =>
        i === idx ? { ...it, ...patch } : it
      );
      const { subtotal, total } = recomputeTotals(nextItems, prev.shipping);
      return { ...prev, items: nextItems, subtotal, total };
    });
  };

  const addItemRow = () => {
    setDraft((prev) => {
      if (!prev) return prev;
      const nextItems = [...prev.items, { title: "", quantity: 1, unitPrice: 0 }];
      return { ...prev, items: nextItems };
    });
  };

  const removeItemRow = (idx: number) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const nextItems = prev.items.filter((_, i) => i !== idx);
      const safeItems =
        nextItems.length > 0 ? nextItems : [{ title: "", quantity: 1, unitPrice: 0 }];
      const { subtotal, total } = recomputeTotals(safeItems, prev.shipping);
      return { ...prev, items: safeItems, subtotal, total };
    });
  };

  const handleShippingChange = (val: string) => {
    const parsedShip = Number(val.replace(",", "."));
    const shipping = Number.isFinite(parsedShip) && parsedShip >= 0 ? parsedShip : 0;
    setDraft((prev) => {
      if (!prev) return prev;
      const { subtotal, total } = recomputeTotals(prev.items, shipping);
      return { ...prev, shipping, subtotal, total };
    });
  };

  const saveOrder = async (billNow: boolean) => {
    if (!draft) return;
    setError("");
    setLinkError("");
    setCopiedLink(false);

    if (!draft.customerName.trim()) {
      setError("Informe o nome do cliente para salvar o pedido e o cadastro.");
      return;
    }

    const validItems = draft.items
      .map((it) => ({
        title: it.title.trim(),
        quantity: Math.max(1, Math.floor(Number(it.quantity) || 1)),
        unitPrice: Math.max(0, Number(it.unitPrice) || 0),
        notes: it.notes?.trim() || undefined,
      }))
      .filter((it) => it.title.length > 0);

    if (validItems.length === 0) {
      setError("Adicione pelo menos 1 item válido ao pedido.");
      return;
    }

    setSaving(true);
    setSavingMode(billNow ? "bill" : "save");
    const res = await importWhatsAppOrderToNeon({
      code: draft.code.trim().toUpperCase(),
      customer: {
        name: draft.customerName.trim(),
        email: draft.customerEmail.trim().toLowerCase(),
        whatsapp: draft.customerWhatsapp.trim(),
        cep: draft.customerCep.trim(),
        number: draft.customerNumber.trim(),
        address: draft.customerAddress.trim(),
      },
      items: validItems,
      subtotal: draft.subtotal,
      shipping: draft.shipping,
      total: draft.total,
      deliveryZone: draft.deliveryZone,
      deliveryMethod: draft.deliveryMethod.trim() || "Combinado no WhatsApp",
      scheduledDate: draft.scheduledDate,
      scheduledWindow: draft.scheduledWindow.trim(),
      payment: billNow ? "InfinitePay (Pix ou Cartão online)" : draft.payment,
      paymentStatus: billNow ? "awaiting_payment" : draft.paymentStatus,
      paymentUrl: draft.paymentUrl.trim() || undefined,
      orderStatus: draft.orderStatus,
      whatsappSummary: draft.rawText,
    });

    if (!res.ok || !res.order) {
      setSaving(false);
      setError(res.error || "Não foi possível salvar o pedido importado.");
      return;
    }

    let finalOrder: OrderRecord = res.order;
    let finalPaymentUrl = res.order.paymentUrl;

    if (billNow && finalOrder.paymentStatus !== "paid" && !finalPaymentUrl) {
      setGeneratingLink(true);
      const linkRes = await createInfinitePayCheckoutLink({
        orderCode: finalOrder.code,
        customer: {
          name: finalOrder.customer.name,
          email: finalOrder.customer.email,
          phone: finalOrder.customer.whatsapp,
        },
      });
      setGeneratingLink(false);
      if (linkRes.ok && linkRes.url) {
        finalPaymentUrl = linkRes.url;
        finalOrder = {
          ...finalOrder,
          paymentUrl: linkRes.url,
          paymentStatus: "awaiting_payment",
        };
      } else {
        setLinkError(
          linkRes.error ||
            "Pedido salvo! Porém a InfinitePay não gerou o link agora — tente clicar em Faturar novamente."
        );
      }
    }

    setSaving(false);
    setSavedResult({
      order: finalOrder,
      action: res.action ?? "created",
      customerAction: res.customerAction ?? "saved",
      paymentUrl: finalPaymentUrl,
    });
    onOrderImported(finalOrder);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveOrder(false);
  };

  const handleGenerateInfinitePayLink = async () => {
    if (!savedResult) return;
    setGeneratingLink(true);
    setLinkError("");
    const linkRes = await createInfinitePayCheckoutLink({
      orderCode: savedResult.order.code,
      customer: {
        name: savedResult.order.customer.name,
        email: savedResult.order.customer.email,
        phone: savedResult.order.customer.whatsapp,
      },
    });
    setGeneratingLink(false);
    if (!linkRes.ok || !linkRes.url) {
      setLinkError(
        linkRes.error || "Não foi possível gerar o link InfinitePay agora."
      );
      return;
    }
    const updatedOrder: OrderRecord = {
      ...savedResult.order,
      paymentUrl: linkRes.url,
      paymentStatus: "awaiting_payment",
    };
    setSavedResult({
      ...savedResult,
      order: updatedOrder,
      paymentUrl: linkRes.url,
    });
    onOrderImported(updatedOrder);
  };

  const handleCopyPaymentLink = async () => {
    if (!savedResult?.paymentUrl) return;
    try {
      await navigator.clipboard.writeText(savedResult.paymentUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      setLinkError("Não foi possível copiar automaticamente. Toque em Abrir cobrança.");
    }
  };

  const handleMarkAsPaid = async () => {
    if (!savedResult) return;
    setMarkingPaid(true);
    setLinkError("");
    const res = await updateAdminOrderPaymentStatus(
      savedResult.order.code,
      "paid"
    );
    setMarkingPaid(false);
    if (!res.ok || !res.order) {
      setLinkError(res.error || "Não foi possível confirmar o pagamento agora.");
      return;
    }
    setSavedResult({
      ...savedResult,
      order: res.order,
    });
    onOrderImported(res.order);
  };

  const customerWhatsAppChargeUrl = savedResult
    ? (() => {
        const digits = savedResult.order.customer.whatsapp.replace(/\D/g, "");
        const firstName =
          savedResult.order.customer.name.trim().split(" ")[0] || "olá";
        const msg = savedResult.paymentUrl
          ? `Olá ${firstName}! Seu pedido *#${savedResult.order.code}* (${formatBRL(savedResult.order.total)}) já está registrado na Neubas Confeitaria.\n\nPara pagar no *Pix* (ou cartão) com segurança pela InfinitePay, é só tocar no link abaixo:\n${savedResult.paymentUrl}`
          : `Olá ${firstName}! Seu pedido *#${savedResult.order.code}* (${formatBRL(savedResult.order.total)}) já está registrado com carinho na Neubas!`;
        if (digits.length >= 10) {
          const phone = digits.startsWith("55") ? digits : `55${digits}`;
          return `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`;
        }
        return buildWhatsAppUrl(msg);
      })()
    : "";

  return (
    <section
      aria-label="Importar pedido do WhatsApp em texto"
      className="rounded-2xl border-[2.5px] border-[#432724] bg-white p-4 sm:p-5 shadow-neubas space-y-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold text-[#1E5631] inline-flex items-center gap-1.5">
            <MessageSquareText className="w-3.5 h-3.5" />
            <span>Cadastro automático via texto do WhatsApp</span>
          </p>
          <h3 className="font-display font-extrabold text-lg text-[#432724]">
            Importar pedido do WhatsApp
          </h3>
          <p className="text-xs text-[#432724]/75 mt-0.5 leading-relaxed">
            Cole a mensagem do pedido que chegou no WhatsApp. O sistema lê automaticamente o código, itens, valores, nome, e-mail, telefone e endereço — e já cria ou atualiza o cadastro do cliente.
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar importador de pedido"
          className="w-9 h-9 rounded-xl border border-[#D8C9C1] bg-[#FDFBF8] hover:bg-white flex items-center justify-center text-[#432724] shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Step 1: Paste WhatsApp text */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label
            htmlFor="wa-order-raw-input"
            className="text-xs font-bold text-[#432724]"
          >
            1. Texto do pedido copiado do WhatsApp
          </label>
          <button
            type="button"
            onClick={() => void handlePasteClipboard()}
            className="min-h-[38px] px-3 rounded-xl border border-[#432724] bg-[#FAF7F5] hover:bg-[#F3ECE8] text-[#432724] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap active-press"
          >
            <ClipboardPaste className="w-3.5 h-3.5 text-[#B81D38]" />
            <span>Colar da área de transferência</span>
          </button>
        </div>

        <textarea
          id="wa-order-raw-input"
          rows={5}
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
          onPaste={(e) => {
            const pasted = e.clipboardData.getData("text");
            if (pasted.trim()) {
              window.setTimeout(() => handleParse(pasted), 0);
            }
          }}
          placeholder={"Cole aqui a mensagem do WhatsApp, ex.:\nOlá Neubas! Fiz o pedido *NB7K3P9W* pelo app:\n*Cliente:* Maria Silva\n*WhatsApp:* (27) 99999-8888\n*E-mail:* maria@email.com..."}
          className="w-full rounded-xl border-2 border-[#D8C9C1] focus:border-[#432724] bg-[#FDFBF8] p-3 text-xs sm:text-sm text-[#432724] leading-relaxed"
        />

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleParse()}
            className="min-h-[42px] px-4 rounded-xl bg-[#B81D38] hover:bg-[#9E162E] text-white border-2 border-[#432724] shadow-neubas-sm text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap active-press"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Ler dados do texto</span>
          </button>
          {draft && draft.detectedFields.length > 0 && (
            <span className="text-xs font-bold text-[#1E5631]">
              Lido automaticamente: {draft.detectedFields.join(" · ")}
            </span>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-[#B81D38]/35 bg-[#FDF2F4] px-3.5 py-2.5 text-xs font-bold text-[#B81D38]">
          {error}
        </div>
      )}

      {/* Saved confirmation + optional 1-click InfinitePay charge link */}
      {savedResult && (
        <div className="rounded-xl border-2 border-[#1E5631] bg-[#F2F8F4] p-4 space-y-3">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-[#1E5631] shrink-0 mt-0.5" />
            <div className="text-xs text-[#432724] space-y-1">
              <p className="font-bold text-sm text-[#1E5631]">
                Pedido #{savedResult.order.code}{" "}
                {savedResult.action === "updated" ? "atualizado" : "salvo"} no banco Neon!
              </p>
              <p className="inline-flex items-center gap-1.5 text-[#432724]/85">
                <UserCheck className="w-3.5 h-3.5 text-[#1E5631] shrink-0" />
                <span>
                  Cadastro de <strong>{savedResult.order.customer.name}</strong>{" "}
                  {savedResult.customerAction === "linked_google"
                    ? "vinculado à conta Google existente (o pedido já aparece em Meus pedidos para o cliente)."
                    : savedResult.customerAction === "updated"
                      ? "atualizado com e-mail, telefone e endereço."
                      : "criado no sistema com e-mail, telefone e endereço."}
                </span>
              </p>
            </div>
          </div>

          {savedResult.paymentUrl && savedResult.order.paymentStatus !== "paid" && (
            <div className="rounded-xl border border-[#432724]/20 bg-white p-3 space-y-2">
              <p className="text-[11px] font-bold text-[#1E5631] inline-flex items-center gap-1.5">
                <QrCode className="w-3.5 h-3.5" />
                <span>Cobrança Pix / InfinitePay pronta ({formatBRL(savedResult.order.total)})</span>
              </p>
              <p className="text-[11px] font-mono text-[#432724]/80 break-all bg-[#FDFBF8] rounded-lg px-2.5 py-1.5 border border-[#E7DCD6]">
                {savedResult.paymentUrl}
              </p>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            {onOpenPixModal && savedResult.order.paymentStatus !== "paid" && (
              <>
                <button
                  type="button"
                  onClick={() => onOpenPixModal(savedResult.order, "pix_qr")}
                  className="min-h-[42px] px-4 rounded-xl bg-[#1E5631] hover:bg-[#174627] text-white border-2 border-[#432724] shadow-neubas-sm text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap active-press"
                >
                  <QrCode className="w-4 h-4" />
                  <span>Gerar Pix (QR Code)</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onOpenPixModal(savedResult.order, "external_payment")
                  }
                  className="min-h-[42px] px-3.5 rounded-xl bg-white hover:bg-[#FDFBF8] border-2 border-[#432724] text-[#432724] text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap active-press"
                >
                  <CreditCard className="w-3.5 h-3.5 text-[#B81D38]" />
                  <span>Anexar pgto externo</span>
                </button>
              </>
            )}

            {savedResult.order.paymentStatus !== "paid" && !savedResult.paymentUrl && (
              <button
                type="button"
                onClick={() => void handleGenerateInfinitePayLink()}
                disabled={generatingLink}
                className="min-h-[42px] px-4 rounded-xl bg-[#B81D38] hover:bg-[#9E162E] text-white border-2 border-[#432724] shadow-neubas-sm text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap active-press"
              >
                <QrCode className="w-3.5 h-3.5" />
                <span>
                  {generatingLink
                    ? "Gerando cobrança Pix..."
                    : "Faturar agora (Pix / InfinitePay)"}
                </span>
              </button>
            )}

            {savedResult.paymentUrl && savedResult.order.paymentStatus !== "paid" && (
              <>
                <button
                  type="button"
                  onClick={() => void handleCopyPaymentLink()}
                  className="min-h-[42px] px-3.5 rounded-xl bg-white hover:bg-[#FDFBF8] border border-[#432724] text-[#432724] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap active-press"
                >
                  {copiedLink ? (
                    <Check className="w-3.5 h-3.5 text-[#1E5631]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedLink ? "Link copiado!" : "Copiar link Pix"}</span>
                </button>

                <a
                  href={savedResult.paymentUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[42px] px-3.5 rounded-xl bg-[#432724] hover:bg-[#321B19] text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap active-press"
                >
                  <QrCode className="w-3.5 h-3.5" />
                  <span>Abrir QR / Cobrança</span>
                </a>
              </>
            )}

            <a
              href={customerWhatsAppChargeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[42px] px-4 rounded-xl bg-[#1E5631] hover:bg-[#174627] text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap active-press"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>
                {savedResult.paymentUrl
                  ? "Enviar cobrança Pix no WhatsApp"
                  : "Confirmar pedido no WhatsApp"}
              </span>
            </a>

            {savedResult.order.paymentStatus !== "paid" ? (
              <button
                type="button"
                onClick={() => void handleMarkAsPaid()}
                disabled={markingPaid}
                className="min-h-[42px] px-3.5 rounded-xl bg-[#F2F8F4] hover:bg-[#E2F1E7] border border-[#1E5631]/40 text-[#1E5631] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap active-press"
              >
                <CreditCard className="w-3.5 h-3.5" />
                <span>{markingPaid ? "Confirmando..." : "Confirmar Pix pago"}</span>
              </button>
            ) : (
              <span className="min-h-[42px] px-3.5 rounded-xl bg-[#1E5631]/10 text-[#1E5631] text-xs font-extrabold inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" />
                Pagamento confirmado
              </span>
            )}

            <button
              type="button"
              onClick={() => {
                setRawText("");
                setDraft(null);
                setSavedResult(null);
                setLinkError("");
                setCopiedLink(false);
              }}
              className="min-h-[42px] px-3.5 rounded-xl bg-white border border-[#432724] text-[#432724] text-xs font-bold whitespace-nowrap"
            >
              Importar outro pedido
            </button>
          </div>

          {linkError && (
            <p className="text-xs font-bold text-[#B81D38]">{linkError}</p>
          )}
        </div>
      )}

      {/* Step 2: Review & Edit parsed fields before saving */}
      {draft && !savedResult && (
        <form
          onSubmit={handleSave}
          className="pt-3 border-t border-[#E7DCD6] space-y-4"
        >
          <p className="text-xs font-bold text-[#432724]">
            2. Confira os dados do cliente e do pedido (pode ajustar qualquer campo)
          </p>

          {/* Customer Profile Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            <div>
              <label className="block text-[11px] font-bold text-[#432724]/80 mb-1">
                Código do pedido
              </label>
              <input
                type="text"
                value={draft.code}
                onChange={(e) =>
                  setDraft({ ...draft, code: e.target.value.toUpperCase() })
                }
                className="w-full min-h-[42px] rounded-xl border border-[#D8C9C1] bg-[#FDFBF8] px-3 text-xs font-mono font-bold uppercase"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#432724]/80 mb-1">
                Nome do cliente *
              </label>
              <input
                type="text"
                required
                value={draft.customerName}
                onChange={(e) =>
                  setDraft({ ...draft, customerName: e.target.value })
                }
                placeholder="Nome completo"
                className="w-full min-h-[42px] rounded-xl border border-[#D8C9C1] bg-[#FDFBF8] px-3 text-xs sm:text-sm"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#432724]/80 mb-1">
                WhatsApp / Telefone
              </label>
              <input
                type="tel"
                value={draft.customerWhatsapp}
                onChange={(e) =>
                  setDraft({ ...draft, customerWhatsapp: e.target.value })
                }
                placeholder="(27) 99999-9999"
                className="w-full min-h-[42px] rounded-xl border border-[#D8C9C1] bg-[#FDFBF8] px-3 text-xs sm:text-sm"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#432724]/80 mb-1">
                E-mail (vincula cadastro do cliente)
              </label>
              <input
                type="email"
                value={draft.customerEmail}
                onChange={(e) =>
                  setDraft({ ...draft, customerEmail: e.target.value })
                }
                placeholder="cliente@email.com"
                className="w-full min-h-[42px] rounded-xl border border-[#D8C9C1] bg-[#FDFBF8] px-3 text-xs sm:text-sm"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#432724]/80 mb-1">
                CEP
              </label>
              <input
                type="text"
                value={draft.customerCep}
                onChange={(e) =>
                  setDraft({ ...draft, customerCep: e.target.value })
                }
                placeholder="29980-000"
                className="w-full min-h-[42px] rounded-xl border border-[#D8C9C1] bg-[#FDFBF8] px-3 text-xs sm:text-sm"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#432724]/80 mb-1">
                Número / Complemento
              </label>
              <input
                type="text"
                value={draft.customerNumber}
                onChange={(e) =>
                  setDraft({ ...draft, customerNumber: e.target.value })
                }
                placeholder="123 ou Retirada na loja"
                className="w-full min-h-[42px] rounded-xl border border-[#D8C9C1] bg-[#FDFBF8] px-3 text-xs sm:text-sm"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <label className="block text-[11px] font-bold text-[#432724]/80 mb-1">
                Endereço ou detalhe da retirada
              </label>
              <input
                type="text"
                value={draft.customerAddress}
                onChange={(e) =>
                  setDraft({ ...draft, customerAddress: e.target.value })
                }
                placeholder="Rua, bairro, cidade ou retirada na loja"
                className="w-full min-h-[42px] rounded-xl border border-[#D8C9C1] bg-[#FDFBF8] px-3 text-xs sm:text-sm"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#432724]/80 mb-1">
                Recebimento
              </label>
              <input
                type="text"
                value={draft.deliveryMethod}
                onChange={(e) =>
                  setDraft({ ...draft, deliveryMethod: e.target.value })
                }
                className="w-full min-h-[42px] rounded-xl border border-[#D8C9C1] bg-[#FDFBF8] px-3 text-xs sm:text-sm"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#432724]/80 mb-1">
                Data escolhida
              </label>
              <input
                type="date"
                value={draft.scheduledDate}
                onChange={(e) =>
                  setDraft({ ...draft, scheduledDate: e.target.value })
                }
                className="w-full min-h-[42px] rounded-xl border border-[#D8C9C1] bg-[#FDFBF8] px-3 text-xs sm:text-sm"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#432724]/80 mb-1">
                Horário / janela
              </label>
              <input
                type="text"
                value={draft.scheduledWindow}
                onChange={(e) =>
                  setDraft({ ...draft, scheduledWindow: e.target.value })
                }
                placeholder="Ex.: À noite (após as 18h)"
                className="w-full min-h-[42px] rounded-xl border border-[#D8C9C1] bg-[#FDFBF8] px-3 text-xs sm:text-sm"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#432724]/80 mb-1">
                Forma de pagamento
              </label>
              <select
                value={
                  PAYMENT_OPTIONS.includes(draft.payment)
                    ? draft.payment
                    : PAYMENT_OPTIONS[0]
                }
                onChange={(e) =>
                  setDraft({ ...draft, payment: e.target.value })
                }
                className="w-full min-h-[42px] rounded-xl border border-[#D8C9C1] bg-[#FDFBF8] px-3 text-xs sm:text-sm"
              >
                {PAYMENT_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#432724]/80 mb-1">
                Situação do pagamento
              </label>
              <select
                value={draft.paymentStatus}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    paymentStatus:
                      e.target.value === "paid" ? "paid" : "pending",
                  })
                }
                className="w-full min-h-[42px] rounded-xl border border-[#D8C9C1] bg-[#FDFBF8] px-3 text-xs sm:text-sm"
              >
                <option value="pending">Aguardando pagamento</option>
                <option value="paid">Já pago</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#432724]/80 mb-1">
                Status do pedido
              </label>
              <select
                value={draft.orderStatus}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    orderStatus: e.target.value as OrderStatus,
                  })
                }
                className="w-full min-h-[42px] rounded-xl border border-[#D8C9C1] bg-[#FDFBF8] px-3 text-xs sm:text-sm"
              >
                <option value="novo">Novo</option>
                <option value="agendado">Agendado</option>
                <option value="em_preparo">Em preparo</option>
                <option value="saiu_entrega">Saiu p/ entrega</option>
                <option value="entregue">Entregue</option>
              </select>
            </div>
          </div>

          {/* Items editor */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-[#432724]">
                Itens do pedido ({draft.items.length})
              </p>
              <button
                type="button"
                onClick={addItemRow}
                className="min-h-[36px] px-3 rounded-xl border border-[#D8C9C1] bg-[#FDFBF8] hover:bg-white text-xs font-bold text-[#432724] inline-flex items-center gap-1 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Adicionar item</span>
              </button>
            </div>

            <div className="space-y-2">
              {draft.items.map((item, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-12 gap-2 items-center"
                >
                  <input
                    type="number"
                    min={1}
                    max={99}
                    value={item.quantity}
                    onChange={(e) =>
                      updateItem(idx, {
                        quantity: Math.max(1, parseInt(e.target.value, 10) || 1),
                      })
                    }
                    aria-label="Quantidade"
                    className="col-span-2 sm:col-span-2 min-h-[42px] rounded-xl border border-[#D8C9C1] bg-[#FDFBF8] px-2 text-center text-xs font-bold tabular-nums"
                  />
                  <input
                    type="text"
                    value={item.title}
                    onChange={(e) => updateItem(idx, { title: e.target.value })}
                    placeholder="Nome do produto ou cesta"
                    className="col-span-6 sm:col-span-6 min-h-[42px] rounded-xl border border-[#D8C9C1] bg-[#FDFBF8] px-3 text-xs sm:text-sm"
                  />
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    value={item.unitPrice}
                    onChange={(e) =>
                      updateItem(idx, {
                        unitPrice: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    aria-label="Preço unitário"
                    placeholder="R$ unit."
                    className="col-span-3 sm:col-span-3 min-h-[42px] rounded-xl border border-[#D8C9C1] bg-[#FDFBF8] px-2.5 text-right text-xs font-bold tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={() => removeItemRow(idx)}
                    aria-label="Remover item"
                    className="col-span-1 min-h-[42px] rounded-xl border border-[#E7DCD6] bg-white hover:bg-[#FDF2F4] text-[#B81D38] flex items-center justify-center"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                  {item.notes && (
                    <p className="col-span-12 text-[11px] text-[#432724]/70 pl-1 -mt-1">
                      {item.notes}
                    </p>
                  )}
                </div>
              ))}
            </div>

            {/* Totals bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E7DCD6]">
              <div className="flex items-center gap-2">
                <label className="text-xs font-bold text-[#432724]">
                  Frete (R$):
                </label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={draft.shipping}
                  onChange={(e) => handleShippingChange(e.target.value)}
                  className="w-24 min-h-[38px] rounded-xl border border-[#D8C9C1] bg-[#FDFBF8] px-2.5 text-right text-xs font-bold tabular-nums"
                />
              </div>

              <div className="text-right text-xs sm:text-sm tabular-nums text-[#432724]">
                <span className="text-[#432724]/70">
                  Subtotal {formatBRL(draft.subtotal)} ·{" "}
                </span>
                <strong className="font-display text-base text-[#1E5631]">
                  Total {formatBRL(draft.total)}
                </strong>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 rounded-xl bg-white border-2 border-[#432724] text-[#432724] text-xs font-bold whitespace-nowrap"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] px-4 rounded-xl bg-[#FDFBF8] hover:bg-white border-2 border-[#432724] text-[#432724] text-xs sm:text-sm font-bold whitespace-nowrap active-press"
            >
              {saving && savingMode === "save"
                ? "Salvando..."
                : draft.paymentStatus === "paid"
                  ? "Salvar pedido pago e cadastro"
                  : "Apenas salvar"}
            </button>
            {draft.paymentStatus !== "paid" && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void saveOrder(true)}
                className="min-h-[44px] px-5 rounded-xl bg-[#1E5631] hover:bg-[#174627] text-white border-2 border-[#432724] shadow-neubas-sm text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 whitespace-nowrap active-press"
              >
                <QrCode className="w-4 h-4" />
                <span>
                  {saving && savingMode === "bill"
                    ? "Salvando e faturando no Pix..."
                    : "Salvar e faturar no Pix agora"}
                </span>
              </button>
            )}
          </div>
        </form>
      )}
    </section>
  );
}
