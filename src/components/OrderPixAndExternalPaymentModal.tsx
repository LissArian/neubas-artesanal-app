import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  KeyRound,
  Paperclip,
  QrCode,
  Receipt,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { buildWhatsAppUrl, formatBRL } from "../config/neubasConfig";
import {
  attachExternalPaymentToOrder,
  uploadMediaAsset,
} from "../services/neonApi";
import type { BrandSettings, OrderRecord } from "../types/neubas";
import {
  buildPixBrCode,
  generatePixQrDataUrl,
  normalizePixKey,
} from "../utils/pixPayload";

export interface PixModalTarget {
  code: string;
  total: number;
  customerName?: string;
  customerWhatsapp?: string;
  paymentStatus?: string;
  externalPayment?: OrderRecord["externalPayment"];
  /** True for preview-only PDV cart before order is saved */
  previewOnly?: boolean;
}

interface OrderPixAndExternalPaymentModalProps {
  target: PixModalTarget | null;
  initialTab?: "pix_qr" | "external_payment";
  brand: BrandSettings;
  onUpdateBrand?: (next: BrandSettings) => Promise<unknown> | void;
  onOrderUpdated?: (order: OrderRecord) => void;
  onClose: () => void;
}

const EXTERNAL_PAYMENT_SOURCES = [
  "InfinitePay (fora do app)",
  "Pix direto na conta",
  "Maquininha InfinitePay (Crédito)",
  "Maquininha InfinitePay (Débito)",
  "Dinheiro",
];

export function OrderPixAndExternalPaymentModal({
  target,
  initialTab = "pix_qr",
  brand,
  onUpdateBrand,
  onOrderUpdated,
  onClose,
}: OrderPixAndExternalPaymentModalProps) {
  const [activeTab, setActiveTab] = useState<"pix_qr" | "external_payment">(
    initialTab
  );

  // Pix Key config inline state
  const [editingPixKey, setEditingPixKey] = useState(false);
  const [pixKeyInput, setPixKeyInput] = useState(brand.pixConfig?.pixKey ?? "");
  const [merchantNameInput, setMerchantNameInput] = useState(
    brand.pixConfig?.merchantName || brand.brandName || "Neubas Confeitaria"
  );
  const [merchantCityInput, setMerchantCityInput] = useState(
    brand.pixConfig?.merchantCity || "Pinheiros"
  );
  const [savingPixConfig, setSavingPixConfig] = useState(false);

  // QR Code output state
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [copiedPix, setCopiedPix] = useState(false);

  // External payment attachment form state
  const [source, setSource] = useState(
    target?.externalPayment?.source || EXTERNAL_PAYMENT_SOURCES[0]
  );
  const [amountInput, setAmountInput] = useState(
    target
      ? String(
          target.externalPayment?.amount ?? target.total
        ).replace(".", ",")
      : ""
  );
  const [reference, setReference] = useState(
    target?.externalPayment?.reference || ""
  );
  const [notes, setNotes] = useState(target?.externalPayment?.notes || "");
  const [receiptUrl, setReceiptUrl] = useState(
    target?.externalPayment?.receiptUrl || ""
  );
  const [uploadingReceipt, setUploadingReceipt] = useState(false);
  const [savingExternal, setSavingExternal] = useState(false);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  useEffect(() => {
    if (!target) return;
    setActiveTab(target.previewOnly ? "pix_qr" : initialTab);
    setSource(target.externalPayment?.source || EXTERNAL_PAYMENT_SOURCES[0]);
    setAmountInput(
      (target.externalPayment?.amount ?? target.total)
        .toFixed(2)
        .replace(".", ",")
    );
    setReference(target.externalPayment?.reference || "");
    setNotes(target.externalPayment?.notes || "");
    setReceiptUrl(target.externalPayment?.receiptUrl || "");
    setError("");
    setSuccessMsg("");
    setCopiedPix(false);
  }, [target, initialTab]);

  useEffect(() => {
    setPixKeyInput(brand.pixConfig?.pixKey ?? "");
    setMerchantNameInput(
      brand.pixConfig?.merchantName || brand.brandName || "Neubas Confeitaria"
    );
    setMerchantCityInput(brand.pixConfig?.merchantCity || "Pinheiros");
  }, [
    brand.pixConfig?.pixKey,
    brand.pixConfig?.merchantName,
    brand.pixConfig?.merchantCity,
    brand.brandName,
  ]);

  const activePixKey = (brand.pixConfig?.pixKey || "").trim();

  const pixBrCode = useMemo(() => {
    if (!target || !activePixKey) return "";
    return buildPixBrCode({
      pixKey: activePixKey,
      merchantName:
        brand.pixConfig?.merchantName ||
        brand.brandName ||
        "Neubas Confeitaria",
      merchantCity: brand.pixConfig?.merchantCity || "Pinheiros",
      amount: target.total,
      txid: target.code,
    });
  }, [
    target,
    activePixKey,
    brand.pixConfig?.merchantName,
    brand.pixConfig?.merchantCity,
    brand.brandName,
  ]);

  useEffect(() => {
    let cancelled = false;
    if (!pixBrCode) {
      setQrDataUrl("");
      return;
    }
    void generatePixQrDataUrl(pixBrCode)
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl("");
      });
    return () => {
      cancelled = true;
    };
  }, [pixBrCode]);

  if (!target) return null;

  const handleSavePixConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    const normalized = normalizePixKey(pixKeyInput);
    if (!normalized || normalized.length < 5) {
      setError(
        "Digite uma Chave Pix válida (CPF, CNPJ, telefone com DDD, e-mail ou chave aleatória)."
      );
      return;
    }
    if (!onUpdateBrand) {
      setError("Salve sua Chave Pix em Identidade & Pagamento.");
      return;
    }
    setSavingPixConfig(true);
    try {
      await onUpdateBrand({
        ...brand,
        pixConfig: {
          pixKey: normalized,
          merchantName: merchantNameInput.trim() || "Neubas Confeitaria",
          merchantCity: merchantCityInput.trim() || "Pinheiros",
        },
      });
      setEditingPixKey(false);
    } catch {
      setError("Não foi possível salvar a Chave Pix agora.");
    } finally {
      setSavingPixConfig(false);
    }
  };

  const handleCopyPix = async () => {
    if (!pixBrCode) return;
    try {
      await navigator.clipboard.writeText(pixBrCode);
      setCopiedPix(true);
      window.setTimeout(() => setCopiedPix(false), 2600);
    } catch {
      setError("Não foi possível copiar automaticamente. Selecione o código abaixo.");
    }
  };

  const whatsappPixHref = (() => {
    if (!pixBrCode) return "";
    const firstName =
      (target.customerName || "").trim().split(" ")[0] || "olá";
    const msg = `Olá ${firstName}! Segue o *Pix Copia e Cola* do seu pedido *#${target.code}* na Neubas Confeitaria no valor de *${formatBRL(target.total)}*:\n\n${pixBrCode}\n\nÉ só copiar esse código, abrir o app do seu banco → Pix → Pix Copia e Cola, e confirmar o pagamento.`;
    const digits = (target.customerWhatsapp || "").replace(/\D/g, "");
    if (digits.length >= 10) {
      const phone = digits.startsWith("55") ? digits : `55${digits}`;
      return `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`;
    }
    return buildWhatsAppUrl(msg);
  })();

  const handleUploadReceipt = async (file: File) => {
    setUploadingReceipt(true);
    setError("");
    try {
      const uploaded = await uploadMediaAsset(file, "image");
      setReceiptUrl(uploaded.url);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível enviar o comprovante agora."
      );
    } finally {
      setUploadingReceipt(false);
    }
  };

  const handleSaveExternalPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (target.previewOnly) return;
    setError("");
    setSuccessMsg("");

    const parsedAmount = Number(
      amountInput.replace(/[^\d.,]/g, "").replace(",", ".")
    );
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError("Informe o valor pago válido (ex.: 45,00).");
      return;
    }

    setSavingExternal(true);
    const res = await attachExternalPaymentToOrder(
      target.code,
      {
        source: source.trim() || "InfinitePay (fora do app)",
        amount: Math.round(parsedAmount * 100) / 100,
        reference: reference.trim() || undefined,
        notes: notes.trim() || undefined,
        receiptUrl: receiptUrl.trim() || undefined,
        paidAt: target.externalPayment?.paidAt || new Date().toISOString(),
      },
      "paid"
    );
    setSavingExternal(false);

    if (!res.ok || !res.order) {
      setError(
        res.error || "Não foi possível anexar o pagamento externo agora."
      );
      return;
    }

    onOrderUpdated?.(res.order);
    setSuccessMsg(
      `Pagamento externo (${source}) de ${formatBRL(parsedAmount)} anexado ao pedido #${target.code} e marcado como Pago!`
    );
  };

  const handleRemoveExternalPayment = async () => {
    if (target.previewOnly) return;
    setSavingExternal(true);
    setError("");
    const res = await attachExternalPaymentToOrder(target.code, null, "pending");
    setSavingExternal(false);
    if (!res.ok || !res.order) {
      setError(res.error || "Não foi possível remover o pagamento anexado.");
      return;
    }
    onOrderUpdated?.(res.order);
    setSuccessMsg("Pagamento externo removido. O pedido voltou para aguardando pagamento.");
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Cobrança Pix e Pagamento Externo do pedido ${target.code}`}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#2B1715]/60 backdrop-blur-xs p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#FDFBF8] border-t-[2.5px] sm:border-[2.5px] border-[#432724] shadow-neubas p-4 sm:p-5 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold text-[#1E5631] inline-flex items-center gap-1.5">
              <QrCode className="w-3.5 h-3.5" />
              <span>
                Pedido #{target.code} · {formatBRL(target.total)}
              </span>
            </p>
            <h3 className="font-display font-extrabold text-lg text-[#432724]">
              {activeTab === "pix_qr"
                ? "Cobrar no Pix (QR Code + Copia e Cola)"
                : "Anexar pagamento feito fora do app"}
            </h3>
            {target.customerName && (
              <p className="text-xs text-[#432724]/75 mt-0.5">
                Cliente: <strong>{target.customerName}</strong>
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela de pagamento"
            className="w-9 h-9 rounded-xl border border-[#D8C9C1] bg-white hover:bg-[#FAF7F5] flex items-center justify-center text-[#432724] shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab switcher (hidden in PDV preview-only mode) */}
        {!target.previewOnly && (
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-[#EFE6E0] border border-[#D8C9C1]">
            <button
              type="button"
              onClick={() => {
                setActiveTab("pix_qr");
                setError("");
                setSuccessMsg("");
              }}
              className={`min-h-[42px] px-3 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-colors ${
                activeTab === "pix_qr"
                  ? "bg-[#1E5631] text-white shadow-neubas-sm"
                  : "text-[#432724] hover:bg-white/60"
              }`}
            >
              <QrCode className="w-4 h-4" />
              <span>Gerar Pix (QR Code)</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab("external_payment");
                setError("");
                setSuccessMsg("");
              }}
              className={`min-h-[42px] px-3 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-colors ${
                activeTab === "external_payment"
                  ? "bg-[#B81D38] text-white shadow-neubas-sm"
                  : "text-[#432724] hover:bg-white/60"
              }`}
            >
              <Paperclip className="w-4 h-4" />
              <span>Anexar pgto externo</span>
            </button>
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-[#B81D38]/35 bg-[#FDF2F4] px-3.5 py-2.5 text-xs font-bold text-[#B81D38]">
            {error}
          </div>
        )}

        {successMsg && (
          <div className="rounded-xl border border-[#1E5631]/35 bg-[#F2F8F4] px-3.5 py-2.5 text-xs font-bold text-[#1E5631] flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* TAB 1: OFFICIAL BANCO CENTRAL PIX QR CODE + COPIA E COLA */}
        {activeTab === "pix_qr" && (
          <div className="space-y-3.5">
            {!activePixKey || editingPixKey ? (
              <form
                onSubmit={handleSavePixConfig}
                className="rounded-2xl border-2 border-[#432724] bg-white p-4 space-y-3"
              >
                <div className="flex items-start gap-2">
                  <KeyRound className="w-4 h-4 text-[#1E5631] shrink-0 mt-0.5" />
                  <div className="text-xs text-[#432724]">
                    <p className="font-extrabold">
                      Cadastre sua Chave Pix uma única vez
                    </p>
                    <p className="text-[#432724]/75 mt-0.5 leading-relaxed">
                      Pode ser a chave Pix da sua conta InfinitePay (CNPJ, CPF,
                      telefone, e-mail ou chave aleatória). O QR Code sai com o
                      valor exato do pedido!
                    </p>
                  </div>
                </div>

                <div className="space-y-2">
                  <div>
                    <label className="block text-[11px] font-bold text-[#432724]/80 mb-1">
                      Sua Chave Pix *
                    </label>
                    <input
                      type="text"
                      required
                      value={pixKeyInput}
                      onChange={(e) => setPixKeyInput(e.target.value)}
                      placeholder="Ex.: (27) 99768-2682, CPF/CNPJ, e-mail ou chave aleatória"
                      className="w-full min-h-[44px] rounded-xl border-2 border-[#D8C9C1] focus:border-[#432724] bg-[#FDFBF8] px-3 text-sm"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-bold text-[#432724]/80 mb-1">
                        Nome da loja/titular
                      </label>
                      <input
                        type="text"
                        value={merchantNameInput}
                        onChange={(e) => setMerchantNameInput(e.target.value)}
                        maxLength={25}
                        className="w-full min-h-[40px] rounded-xl border border-[#D8C9C1] bg-[#FDFBF8] px-3 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[#432724]/80 mb-1">
                        Cidade
                      </label>
                      <input
                        type="text"
                        value={merchantCityInput}
                        onChange={(e) => setMerchantCityInput(e.target.value)}
                        maxLength={15}
                        className="w-full min-h-[40px] rounded-xl border border-[#D8C9C1] bg-[#FDFBF8] px-3 text-xs"
                      />
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="submit"
                    disabled={savingPixConfig}
                    className="min-h-[44px] px-4 rounded-xl bg-[#1E5631] hover:bg-[#174627] text-white border-2 border-[#432724] shadow-neubas-sm text-xs font-extrabold active-press"
                  >
                    {savingPixConfig
                      ? "Salvando chave..."
                      : "Salvar chave e gerar QR Code"}
                  </button>
                  {activePixKey && (
                    <button
                      type="button"
                      onClick={() => setEditingPixKey(false)}
                      className="min-h-[44px] px-3.5 rounded-xl bg-white border border-[#D8C9C1] text-xs font-bold text-[#432724]"
                    >
                      Cancelar
                    </button>
                  )}
                </div>
              </form>
            ) : (
              <>
                <div className="rounded-2xl border-2 border-[#432724] bg-white p-4 text-center space-y-3">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-[#432724]/75 truncate">
                      Chave Pix: <strong className="text-[#432724]">{activePixKey}</strong>
                    </span>
                    {onUpdateBrand && (
                      <button
                        type="button"
                        onClick={() => setEditingPixKey(true)}
                        className="text-[11px] font-bold text-[#B81D38] underline shrink-0"
                      >
                        Alterar chave
                      </button>
                    )}
                  </div>

                  {qrDataUrl && (
                    <div className="inline-block rounded-2xl border-2 border-[#EFE6E0] bg-white p-3 shadow-neubas-sm">
                      <img
                        src={qrDataUrl}
                        alt={`QR Code Pix do pedido ${target.code} no valor de ${formatBRL(target.total)}`}
                        className="w-56 h-56 mx-auto"
                      />
                    </div>
                  )}

                  <div className="space-y-0.5">
                    <p className="font-display font-extrabold text-2xl text-[#1E5631] tabular-nums">
                      {formatBRL(target.total)}
                    </p>
                    <p className="text-xs text-[#432724]/70">
                      Peça para a cliente apontar a câmera do app do banco ou
                      envie o Pix Copia e Cola abaixo
                    </p>
                  </div>

                  <div className="text-left space-y-1.5">
                    <p className="text-[11px] font-bold text-[#432724]/75">
                      Pix Copia e Cola (valor já preenchido):
                    </p>
                    <div className="rounded-xl border border-[#D8C9C1] bg-[#FDFBF8] p-2.5 text-[11px] font-mono text-[#432724] break-all select-all max-h-20 overflow-y-auto">
                      {pixBrCode}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => void handleCopyPix()}
                      className="min-h-[44px] px-4 rounded-xl bg-[#432724] hover:bg-[#321B19] text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 active-press"
                    >
                      {copiedPix ? (
                        <Check className="w-4 h-4 text-[#A7F3D0]" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                      <span>
                        {copiedPix
                          ? "Pix Copia e Cola copiado!"
                          : "Copiar Pix Copia e Cola"}
                      </span>
                    </button>

                    <a
                      href={whatsappPixHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[44px] px-4 rounded-xl bg-[#1E5631] hover:bg-[#174627] text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 active-press"
                    >
                      <ExternalLink className="w-4 h-4" />
                      <span>Enviar Pix no WhatsApp</span>
                    </a>
                  </div>

                  {qrDataUrl && (
                    <a
                      href={qrDataUrl}
                      download={`pix-neubas-${target.code}.png`}
                      className="min-h-[38px] px-3.5 rounded-xl bg-[#FAF7F5] hover:bg-[#EFE6E0] border border-[#D8C9C1] text-[#432724] text-xs font-bold inline-flex items-center justify-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Salvar imagem do QR Code no celular</span>
                    </a>
                  )}
                </div>

                {!target.previewOnly && (
                  <button
                    type="button"
                    onClick={() => setActiveTab("external_payment")}
                    className="w-full min-h-[44px] px-4 rounded-xl bg-white hover:bg-[#FAF7F5] border-2 border-[#1E5631] text-[#1E5631] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 active-press"
                  >
                    <Receipt className="w-4 h-4" />
                    <span>Cliente já pagou? Anexar comprovante e marcar Pago</span>
                  </button>
                )}
              </>
            )}
          </div>
        )}

        {/* TAB 2: ATTACH EXTERNAL PAYMENT (INFINITEPAY APP, MAQUININHA, PIX DIRETO, ETC.) */}
        {activeTab === "external_payment" && !target.previewOnly && (
          <form onSubmit={handleSaveExternalPayment} className="space-y-3.5">
            <p className="text-xs text-[#432724]/80 leading-relaxed">
              Cobrou fora do aplicativo (pelo próprio app InfinitePay,
              maquininha, Pix direto ou dinheiro)? Vincule aqui para o pedido
              ficar <strong>Pago</strong> com histórico e comprovante salvos!
            </p>

            {/* Quick source chips */}
            <div className="space-y-1.5">
              <label className="block text-[11px] font-bold text-[#432724]/80">
                Onde o pagamento foi recebido *
              </label>
              <div className="flex flex-wrap gap-1.5">
                {EXTERNAL_PAYMENT_SOURCES.map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setSource(opt)}
                    className={`min-h-[36px] px-3 rounded-xl text-xs font-bold border transition-colors ${
                      source === opt
                        ? "bg-[#432724] text-white border-[#432724]"
                        : "bg-white text-[#432724] border-[#D8C9C1] hover:border-[#432724]"
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
              <input
                type="text"
                required
                value={source}
                onChange={(e) => setSource(e.target.value)}
                placeholder="Ou digite outra origem (ex.: Link avulso InfinitePay)"
                className="w-full min-h-[42px] rounded-xl border border-[#D8C9C1] bg-white px-3 text-xs sm:text-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-bold text-[#432724]/80 mb-1">
                  Valor recebido (R$) *
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  required
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  placeholder="Ex.: 45,00"
                  className="w-full min-h-[42px] rounded-xl border border-[#D8C9C1] bg-white px-3 text-sm font-extrabold tabular-nums text-[#1E5631]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#432724]/80 mb-1">
                  NSU / ID ou link do comprovante (opcional)
                </label>
                <input
                  type="text"
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                  placeholder="Ex.: NSU InfinitePay ou link recibo"
                  className="w-full min-h-[42px] rounded-xl border border-[#D8C9C1] bg-white px-3 text-xs sm:text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#432724]/80 mb-1">
                Observação (opcional)
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ex.: Cobrado direto no app InfinitePay hoje cedo"
                className="w-full min-h-[42px] rounded-xl border border-[#D8C9C1] bg-white px-3 text-xs sm:text-sm"
              />
            </div>

            {/* Optional receipt screenshot upload */}
            <div className="rounded-xl border border-[#E7DCD6] bg-white p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#432724]">
                  Print / foto do comprovante (opcional)
                </span>
                {receiptUrl && (
                  <button
                    type="button"
                    onClick={() => setReceiptUrl("")}
                    className="text-[11px] font-bold text-[#B81D38] inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Remover</span>
                  </button>
                )}
              </div>

              {receiptUrl ? (
                <div className="flex items-center gap-3">
                  <img
                    src={receiptUrl}
                    alt="Comprovante anexado"
                    className="w-16 h-16 rounded-xl object-cover border border-[#D8C9C1]"
                  />
                  <a
                    href={receiptUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs font-bold text-[#1E5631] underline inline-flex items-center gap-1"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Abrir comprovante em tela cheia</span>
                  </a>
                </div>
              ) : (
                <label className="min-h-[42px] px-3.5 rounded-xl border border-dashed border-[#432724]/45 bg-[#FDFBF8] hover:bg-[#FAF7F5] text-xs font-bold text-[#432724] inline-flex items-center gap-2 cursor-pointer">
                  <Upload className="w-4 h-4 text-[#B81D38]" />
                  <span>
                    {uploadingReceipt
                      ? "Enviando comprovante..."
                      : "Subir print do Pix / InfinitePay"}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    disabled={uploadingReceipt}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleUploadReceipt(f);
                      e.target.value = "";
                    }}
                  />
                </label>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              {target.externalPayment && (
                <button
                  type="button"
                  disabled={savingExternal}
                  onClick={() => void handleRemoveExternalPayment()}
                  className="min-h-[42px] px-3 rounded-xl bg-white hover:bg-[#FDF2F4] border border-[#B81D38]/40 text-xs font-bold text-[#B81D38]"
                >
                  Desvincular pagamento
                </button>
              )}

              <button
                type="submit"
                disabled={savingExternal || uploadingReceipt}
                className="ml-auto min-h-[44px] px-5 rounded-xl bg-[#1E5631] hover:bg-[#174627] disabled:opacity-55 text-white border-2 border-[#432724] shadow-neubas-sm text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5 active-press"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {savingExternal
                    ? "Anexando pagamento..."
                    : "Anexar pagamento e marcar Pago"}
                </span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
