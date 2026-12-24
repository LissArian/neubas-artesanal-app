import {
  AlertTriangle,
  Banknote,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  ExternalLink,
  Link2,
  MessageCircle,
  Minus,
  Paperclip,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  ShoppingBag,
  Sparkles,
  Store,
  Trash2,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { formatBRL } from "../config/neubasConfig";
import {
  createAdminPdvSale,
  fetchAdminPdvToday,
  type InfinitePayTestResult,
  type PdvSaleResponse,
  testInfinitePayConnection,
} from "../services/neonApi";
import type { BrandSettings, OrderRecord, Product } from "../types/neubas";
import { ProductMedia } from "./ArtisanalArtwork";
import {
  OrderPixAndExternalPaymentModal,
  type PixModalTarget,
} from "./OrderPixAndExternalPaymentModal";

type PdvPaymentMethod =
  | "Pix presencial (PDV)"
  | "Cartão na maquininha (PDV)"
  | "Dinheiro (PDV)"
  | "InfinitePay (Link PDV)";

interface PdvCartItem {
  id: string;
  title: string;
  subtitle: string;
  unitPrice: number;
  quantity: number;
  isCustom?: boolean;
}

interface AdminPdvPanelProps {
  products: Product[];
  brand: BrandSettings;
  onUpdateBrand?: (next: BrandSettings) => Promise<unknown> | void;
}

const PDV_PAYMENT_OPTIONS: {
  id: PdvPaymentMethod;
  label: string;
  shortDesc: string;
  icon: typeof QrCode;
}[] = [
  {
    id: "Pix presencial (PDV)",
    label: "Pix na hora",
    shortDesc: "Pago direto na chave ou QR",
    icon: QrCode,
  },
  {
    id: "Cartão na maquininha (PDV)",
    label: "Maquininha",
    shortDesc: "Crédito ou débito presencial",
    icon: CreditCard,
  },
  {
    id: "Dinheiro (PDV)",
    label: "Dinheiro",
    shortDesc: "Com calculadora de troco",
    icon: Banknote,
  },
  {
    id: "InfinitePay (Link PDV)",
    label: "Link InfinitePay",
    shortDesc: "Gera cobrança Pix/Cartão",
    icon: Link2,
  },
];

function buildReceiptWhatsAppLink(
  sale: PdvSaleResponse,
  customerWhatsapp: string
): string {
  const digits = customerWhatsapp.replace(/\D/g, "");
  const summary =
    sale.order?.whatsappSummary ||
    `Comprovante Neubas (${sale.code})\nTotal: ${formatBRL(sale.total ?? 0)}`;
  const fullText = sale.paymentUrl
    ? `${summary}\n\nLink para pagamento InfinitePay (Pix ou Cartão):\n${sale.paymentUrl}`
    : summary;
  if (digits.length >= 10) {
    const phone = digits.startsWith("55") ? digits : `55${digits}`;
    return `https://wa.me/${phone}?text=${encodeURIComponent(fullText)}`;
  }
  return `https://wa.me/?text=${encodeURIComponent(fullText)}`;
}

export function AdminPdvPanel({
  products,
  brand,
  onUpdateBrand,
}: AdminPdvPanelProps) {
  const [pixModalState, setPixModalState] = useState<{
    target: PixModalTarget;
    tab: "pix_qr" | "external_payment";
  } | null>(null);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("Todos");
  const [cart, setCart] = useState<PdvCartItem[]>([]);
  const [payment, setPayment] = useState<PdvPaymentMethod>("Pix presencial (PDV)");
  const [discountInput, setDiscountInput] = useState("");
  const [cashReceivedInput, setCashReceivedInput] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerWhatsapp, setCustomerWhatsapp] = useState("");
  const [notes, setNotes] = useState("");

  // Custom/manual item form
  const [showCustomForm, setShowCustomForm] = useState(false);
  const [customTitle, setCustomTitle] = useState("");
  const [customPrice, setCustomPrice] = useState("");

  // Submission & receipt state
  const [submitting, setSubmitting] = useState(false);
  const [saleError, setSaleError] = useState("");
  const [lastSale, setLastSale] = useState<{
    res: PdvSaleResponse;
    whatsapp: string;
  } | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  // Today's summary state
  const [loadingSummary, setLoadingSummary] = useState(true);
  const [todayTotal, setTodayTotal] = useState(0);
  const [todayCount, setTodayCount] = useState(0);
  const [byPayment, setByPayment] = useState<
    Record<string, { count: number; total: number }>
  >({});
  const [recentSales, setRecentSales] = useState<OrderRecord[]>([]);
  const [summaryUnconfigured, setSummaryUnconfigured] = useState(false);

  // Live InfinitePay diagnostic test
  const [testingInfinitePay, setTestingInfinitePay] = useState(false);
  const [infinitePayTest, setInfinitePayTest] =
    useState<InfinitePayTestResult | null>(null);

  const loadSummary = useCallback(async () => {
    setLoadingSummary(true);
    const res = await fetchAdminPdvToday();
    setLoadingSummary(false);
    if (res.unconfigured) {
      setSummaryUnconfigured(true);
      return;
    }
    setSummaryUnconfigured(false);
    if (res.ok) {
      setTodayTotal(res.todayTotal);
      setTodayCount(res.todayCount);
      setByPayment(res.byPayment);
      setRecentSales(res.sales);
    }
  }, []);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    products.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    return ["Todos", ...Array.from(set)];
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = search
      .trim()
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
    return products.filter((p) => {
      if (categoryFilter !== "Todos" && p.category !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      const hay = `${p.name} ${p.category} ${p.weight ?? ""}`
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "");
      return hay.includes(q);
    });
  }, [products, search, categoryFilter]);

  const cartQtyMap = useMemo(() => {
    const map: Record<string, number> = {};
    cart.forEach((item) => {
      map[item.id] = item.quantity;
    });
    return map;
  }, [cart]);

  const grossSubtotal = useMemo(
    () =>
      Math.round(
        cart.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0) * 100
      ) / 100,
    [cart]
  );

  const parsedDiscount = useMemo(() => {
    const n = Number(discountInput.replace(",", "."));
    if (!Number.isFinite(n) || n <= 0) return 0;
    return Math.min(grossSubtotal, Math.round(n * 100) / 100);
  }, [discountInput, grossSubtotal]);

  const netTotal = useMemo(
    () => Math.max(0, Math.round((grossSubtotal - parsedDiscount) * 100) / 100),
    [grossSubtotal, parsedDiscount]
  );

  const cashReceived = useMemo(() => {
    const n = Number(cashReceivedInput.replace(",", "."));
    return Number.isFinite(n) && n > 0 ? n : 0;
  }, [cashReceivedInput]);

  const changeDue = useMemo(
    () =>
      payment === "Dinheiro (PDV)" && cashReceived >= netTotal && netTotal > 0
        ? Math.round((cashReceived - netTotal) * 100) / 100
        : 0,
    [payment, cashReceived, netTotal]
  );

  const handleAddProduct = (product: Product) => {
    setSaleError("");
    setCart((prev) => {
      const existing = prev.find((i) => i.id === product.id);
      if (existing) {
        return prev.map((i) =>
          i.id === product.id ? { ...i, quantity: i.quantity + 1 } : i
        );
      }
      return [
        ...prev,
        {
          id: product.id,
          title: product.name,
          subtitle: product.unitLabel || product.weight || product.category,
          unitPrice: product.price,
          quantity: 1,
        },
      ];
    });
  };

  const handleUpdateQty = (id: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((i) => (i.id === id ? { ...i, quantity: i.quantity + delta } : i))
        .filter((i) => i.quantity > 0)
    );
  };

  const handleAddCustomItem = (e: React.FormEvent) => {
    e.preventDefault();
    const price = Number(customPrice.replace(",", "."));
    if (!customTitle.trim() || !Number.isFinite(price) || price <= 0) return;
    setCart((prev) => [
      ...prev,
      {
        id: `pdv-avulso-${Date.now().toString(36)}`,
        title: customTitle.trim(),
        subtitle: "Item avulso PDV",
        unitPrice: Math.round(price * 100) / 100,
        quantity: 1,
        isCustom: true,
      },
    ]);
    setCustomTitle("");
    setCustomPrice("");
    setShowCustomForm(false);
  };

  const handleClearSale = () => {
    setCart([]);
    setDiscountInput("");
    setCashReceivedInput("");
    setCustomerName("");
    setCustomerWhatsapp("");
    setNotes("");
    setSaleError("");
  };

  const handleCompleteSale = async () => {
    if (cart.length === 0) {
      setSaleError("Toque em ao menos 1 produto para iniciar a venda.");
      return;
    }
    if (netTotal <= 0) {
      setSaleError("O total líquido da venda precisa ser maior que R$ 0,00.");
      return;
    }

    setSaleError("");
    setSubmitting(true);
    const res = await createAdminPdvSale({
      items: cart.map((it) => ({
        id: it.id,
        title: it.title,
        subtitle: it.subtitle,
        unitPrice: it.unitPrice,
        quantity: it.quantity,
      })),
      payment,
      discount: parsedDiscount,
      amountReceived: payment === "Dinheiro (PDV)" ? cashReceived : undefined,
      customerName: customerName.trim() || undefined,
      customerWhatsapp: customerWhatsapp.trim() || undefined,
      notes: notes.trim() || undefined,
    });
    setSubmitting(false);

    if (!res.ok) {
      setSaleError(res.error || "Não foi possível registrar a venda no PDV.");
      return;
    }

    const usedWhatsapp = customerWhatsapp.trim();
    setLastSale({ res, whatsapp: usedWhatsapp });
    handleClearSale();
    void loadSummary();
  };

  const handleRunInfinitePayTest = async () => {
    setTestingInfinitePay(true);
    const res = await testInfinitePayConnection(brand.infinitePayHandle);
    setTestingInfinitePay(false);
    setInfinitePayTest(res);
  };

  const handleCopyPaymentUrl = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2200);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Cash Register Summary + InfinitePay Live Tester */}
      <section className="rounded-2xl border border-[#E7DCD6] bg-[#FDFBF8] p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold text-[#1E5631] inline-flex items-center gap-1.5">
              <Store className="w-4 h-4" />
              <span>Ponto de Venda Presencial · Feiras e Balcão</span>
            </p>
            <h3 className="font-display font-extrabold text-xl text-[#432724]">
              Caixa rápido Neubas
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleRunInfinitePayTest}
              disabled={testingInfinitePay}
              className="min-h-[42px] px-3.5 rounded-xl bg-[#1E5631] hover:bg-[#174627] disabled:opacity-60 text-white shadow-neubas-sm active-press text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>
                {testingInfinitePay
                  ? "Testando InfinitePay..."
                  : "Testar cobrança InfinitePay"}
              </span>
            </button>

            <button
              type="button"
              onClick={() => void loadSummary()}
              disabled={loadingSummary}
              className="min-h-[42px] px-3 rounded-xl bg-white border border-[#D8C9C1] text-xs font-bold text-[#432724] inline-flex items-center gap-1.5 active-press"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${loadingSummary ? "animate-spin" : ""}`}
              />
              <span>Atualizar caixa</span>
            </button>
          </div>
        </div>

        {/* Today's Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="rounded-xl bg-white border border-[#E7DCD6] p-3">
            <p className="text-[11px] font-bold text-[#432724]/65">
              Vendido no PDV hoje
            </p>
            <p className="font-display font-extrabold text-xl text-[#1E5631] tabular-nums mt-0.5">
              {formatBRL(todayTotal)}
            </p>
          </div>

          <div className="rounded-xl bg-white border border-[#E7DCD6] p-3">
            <p className="text-[11px] font-bold text-[#432724]/65">
              Vendas fechadas hoje
            </p>
            <p className="font-display font-extrabold text-xl text-[#432724] tabular-nums mt-0.5">
              {todayCount}
            </p>
          </div>

          <div className="rounded-xl bg-white border border-[#E7DCD6] p-3">
            <p className="text-[11px] font-bold text-[#432724]/65">
              Ticket médio hoje
            </p>
            <p className="font-display font-extrabold text-xl text-[#B81D38] tabular-nums mt-0.5">
              {todayCount > 0 ? formatBRL(todayTotal / todayCount) : "R$ 0,00"}
            </p>
          </div>

          <div className="rounded-xl bg-white border border-[#E7DCD6] p-3">
            <p className="text-[11px] font-bold text-[#432724]/65">
              InfiniteTag ativa
            </p>
            <p className="font-display font-extrabold text-sm text-[#432724] truncate mt-1">
              {brand.infinitePayHandle
                ? `$${brand.infinitePayHandle}`
                : "Não cadastrada"}
            </p>
          </div>
        </div>

        {Object.keys(byPayment).length > 0 && (
          <div className="flex flex-wrap gap-2 text-xs">
            {Object.entries(byPayment).map(([method, info]) => (
              <span
                key={method}
                className="px-2.5 py-1 rounded-lg bg-white border border-[#E7DCD6] font-bold text-[#432724] tabular-nums"
              >
                {method.replace(" (PDV)", "")}: {formatBRL(info.total)} ({info.count})
              </span>
            ))}
          </div>
        )}

        {/* InfinitePay Live Test Result */}
        {infinitePayTest && (
          <div
            className={`rounded-xl border p-3.5 text-xs space-y-2 ${
              infinitePayTest.ok
                ? "bg-[#F2F8F4] border-[#1E5631]/35 text-[#1E5631]"
                : "bg-[#FFF5F5] border-[#B81D38]/35 text-[#B81D38]"
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2">
                {infinitePayTest.ok ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                )}
                <div className="space-y-1">
                  <p className="font-display font-extrabold text-sm">
                    {infinitePayTest.ok
                      ? `InfinitePay funcionando perfeitamente para $${infinitePayTest.handle}!`
                      : "Falha no teste da InfinitePay"}
                  </p>
                  <p className="text-[#432724]/85 leading-relaxed">
                    {infinitePayTest.ok
                      ? `Link de cobrança oficial de R$ 1,00 gerado em ${infinitePayTest.latencyMs ?? 0}ms (nenhum pedido falso foi gravado no banco). ${
                          infinitePayTest.webhookConfigured
                            ? "Confirmação automática por webhook também está ativa."
                            : "Dica: o cliente já consegue pagar normalmente pelo link; para marcar como 'Pago' sozinho, configure INFINITEPAY_WEBHOOK_SECRET nas variáveis do servidor."
                        }`
                      : infinitePayTest.error}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInfinitePayTest(null)}
                className="text-xs font-bold underline shrink-0"
              >
                Fechar
              </button>
            </div>

            {infinitePayTest.ok && infinitePayTest.testUrl && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <a
                  href={infinitePayTest.testUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[38px] px-3 rounded-lg bg-[#1E5631] text-white font-bold inline-flex items-center gap-1.5"
                >
                  <span>Abrir link de teste (R$ 1,00)</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
                <button
                  type="button"
                  onClick={() => void handleCopyPaymentUrl(infinitePayTest.testUrl!)}
                  className="min-h-[38px] px-3 rounded-lg bg-white border border-[#1E5631]/30 text-[#1E5631] font-bold inline-flex items-center gap-1.5"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>{copiedLink ? "Copiado!" : "Copiar link"}</span>
                </button>
              </div>
            )}
          </div>
        )}

        {summaryUnconfigured && (
          <p className="text-xs font-medium text-[#8A6417] bg-[#FFFBEB] border border-[#C89B3C]/40 rounded-xl px-3 py-2">
            Modo local sem banco Neon conectado neste preview. No site publicado, todas as vendas do PDV salvam no Neon e aparecem também na aba Pedidos.
          </p>
        )}
      </section>

      {/* Instant Receipt Banner after closing a sale */}
      {lastSale && (
        <section className="rounded-2xl border-2 border-[#1E5631] bg-[#F2F8F4] p-4 sm:p-5 space-y-3 shadow-neubas-sm">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="w-6 h-6 text-[#1E5631] shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-bold text-[#1E5631]">
                  Venda registrada no banco Neon
                </p>
                <h4 className="font-display font-extrabold text-xl text-[#432724] tabular-nums">
                  {lastSale.res.code} · {formatBRL(lastSale.res.total ?? 0)}
                </h4>
                {(lastSale.res.changeAmount ?? 0) > 0 && (
                  <p className="text-sm font-extrabold text-[#B81D38] tabular-nums mt-0.5">
                    Troco a devolver: {formatBRL(lastSale.res.changeAmount ?? 0)}
                  </p>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setLastSale(null)}
              className="min-h-[38px] px-3 rounded-xl bg-white border border-[#1E5631]/30 text-xs font-bold text-[#432724]"
            >
              Nova venda
            </button>
          </div>

          {lastSale.res.infinitePayWarning && (
            <p className="text-xs font-bold text-[#8A6417] bg-[#FFFBEB] border border-[#C89B3C]/50 rounded-xl px-3 py-2">
              {lastSale.res.infinitePayWarning}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {lastSale.res.paymentUrl && (
              <>
                <a
                  href={lastSale.res.paymentUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[44px] px-4 rounded-xl bg-[#B81D38] hover:bg-[#9E172F] text-white font-display font-extrabold text-xs sm:text-sm inline-flex items-center gap-1.5 shadow-neubas-sm"
                >
                  <span>Abrir cobrança InfinitePay</span>
                  <ExternalLink className="w-4 h-4" />
                </a>
                <button
                  type="button"
                  onClick={() => void handleCopyPaymentUrl(lastSale.res.paymentUrl!)}
                  className="min-h-[44px] px-3.5 rounded-xl bg-white border border-[#1E5631]/35 text-[#1E5631] font-bold text-xs inline-flex items-center gap-1.5"
                >
                  {copiedLink ? (
                    <Check className="w-4 h-4" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                  <span>{copiedLink ? "Link copiado!" : "Copiar link Pix/Cartão"}</span>
                </button>
              </>
            )}

            <a
              href={buildReceiptWhatsAppLink(lastSale.res, lastSale.whatsapp)}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[44px] px-4 rounded-xl bg-[#1E5631] hover:bg-[#174627] text-white font-bold text-xs sm:text-sm inline-flex items-center gap-1.5 shadow-neubas-sm"
            >
              <MessageCircle className="w-4 h-4" />
              <span>Enviar comprovante no WhatsApp</span>
            </a>
          </div>
        </section>
      )}

      {/* Main Split PDV Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left: Product Picker (7 cols) */}
        <section className="lg:col-span-7 rounded-2xl border border-[#E7DCD6] bg-white p-4 space-y-3.5">
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#432724]/50 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar doce para lançar na venda..."
                aria-label="Buscar produto no PDV"
                className="w-full min-h-[44px] pl-9 pr-3 rounded-xl border border-[#D8C9C1] bg-[#FDFBF8] text-sm"
              />
            </div>

            <button
              type="button"
              onClick={() => setShowCustomForm((v) => !v)}
              className="min-h-[44px] px-3.5 rounded-xl bg-[#FDFBF8] border border-[#D8C9C1] hover:border-[#B81D38] text-xs font-bold text-[#432724] inline-flex items-center justify-center gap-1.5 whitespace-nowrap active-press"
            >
              <Plus className="w-4 h-4 text-[#B81D38]" />
              <span>Item avulso</span>
            </button>
          </div>

          {/* Manual Custom Item Quick Form */}
          {showCustomForm && (
            <form
              onSubmit={handleAddCustomItem}
              className="rounded-xl border border-[#C89B3C]/45 bg-[#FFFDF7] p-3 flex flex-col sm:flex-row gap-2"
            >
              <input
                type="text"
                required
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                placeholder="Ex.: Fatia extra, caixa presente..."
                className="flex-1 min-h-[42px] rounded-lg border border-[#D8C9C1] bg-white px-3 text-xs sm:text-sm"
              />
              <input
                type="text"
                inputMode="decimal"
                required
                value={customPrice}
                onChange={(e) => setCustomPrice(e.target.value)}
                placeholder="Valor (R$)"
                className="w-full sm:w-28 min-h-[42px] rounded-lg border border-[#D8C9C1] bg-white px-3 text-xs sm:text-sm tabular-nums"
              />
              <button
                type="submit"
                className="min-h-[42px] px-4 rounded-lg bg-[#B81D38] text-white font-bold text-xs whitespace-nowrap"
              >
                Lançar
              </button>
            </form>
          )}

          {/* Category Quick Filter */}
          <div className="flex gap-1.5 overflow-x-auto pb-1 no-scrollbar">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-bold whitespace-nowrap transition-colors ${
                  categoryFilter === cat
                    ? "bg-[#432724] text-white"
                    : "bg-[#FDFBF8] text-[#432724] border border-[#E7DCD6] hover:border-[#B81D38]"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {/* Product Quick Tap Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[540px] overflow-y-auto pr-0.5">
            {filteredProducts.map((product) => {
              const qty = cartQtyMap[product.id] ?? 0;
              return (
                <button
                  key={product.id}
                  type="button"
                  onClick={() => handleAddProduct(product)}
                  className={`relative text-left rounded-xl border p-2.5 flex items-center gap-3 transition-all active-press ${
                    qty > 0
                      ? "border-[#B81D38] bg-[#FFF7F8] shadow-neubas-sm"
                      : "border-[#E7DCD6] bg-white hover:border-[#B81D38]/60"
                  }`}
                >
                  <div className="w-12 h-12 rounded-lg border border-[#E7DCD6] overflow-hidden shrink-0 bg-[#FDFBF8]">
                    <ProductMedia product={product} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-display font-extrabold text-xs sm:text-sm text-[#432724] truncate">
                      {product.name}
                    </p>
                    <p className="text-[11px] text-[#432724]/65 truncate">
                      {product.unitLabel || product.weight || product.category}
                    </p>
                    <p className="font-display font-extrabold text-sm text-[#B81D38] tabular-nums mt-0.5">
                      {formatBRL(product.price)}
                    </p>
                  </div>
                  {qty > 0 ? (
                    <span className="min-w-[26px] h-7 px-1.5 rounded-lg bg-[#B81D38] text-white font-display font-extrabold text-xs tabular-nums flex items-center justify-center shrink-0">
                      {qty}×
                    </span>
                  ) : (
                    <span className="w-8 h-8 rounded-lg bg-[#FDFBF8] border border-[#E7DCD6] text-[#432724] flex items-center justify-center shrink-0">
                      <Plus className="w-4 h-4" />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </section>

        {/* Right: Current Sale Cart & Payment (5 cols) */}
        <section className="lg:col-span-5 rounded-2xl border-2 border-[#432724]/20 bg-white p-4 space-y-4 shadow-neubas-sm lg:sticky lg:top-24">
          <div className="flex items-center justify-between gap-2">
            <h4 className="font-display font-extrabold text-lg text-[#432724] inline-flex items-center gap-2">
              <ShoppingBag className="w-5 h-5 text-[#B81D38]" />
              <span>Cupom da venda</span>
            </h4>
            {cart.length > 0 && (
              <button
                type="button"
                onClick={handleClearSale}
                className="text-xs font-bold text-[#B81D38] hover:underline"
              >
                Limpar
              </button>
            )}
          </div>

          {cart.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#D8C9C1] bg-[#FDFBF8] p-5 text-center text-xs text-[#432724]/70">
              Toque nos produtos ao lado para montar a venda presencial.
            </div>
          ) : (
            <div className="space-y-2 max-h-[240px] overflow-y-auto pr-0.5">
              {cart.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-[#E7DCD6] bg-[#FDFBF8] px-3 py-2 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-extrabold text-[#432724] truncate">
                      {item.title}
                    </p>
                    <p className="text-[11px] text-[#432724]/70 tabular-nums">
                      {formatBRL(item.unitPrice)} × {item.quantity} ={" "}
                      <strong className="text-[#432724]">
                        {formatBRL(item.unitPrice * item.quantity)}
                      </strong>
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleUpdateQty(item.id, -1)}
                      aria-label={`Diminuir ${item.title}`}
                      className="w-8 h-8 rounded-lg bg-white border border-[#D8C9C1] flex items-center justify-center active-press"
                    >
                      {item.quantity === 1 ? (
                        <Trash2 className="w-3.5 h-3.5 text-[#B81D38]" />
                      ) : (
                        <Minus className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <span className="w-6 text-center font-display font-extrabold text-xs tabular-nums">
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleUpdateQty(item.id, 1)}
                      aria-label={`Aumentar ${item.title}`}
                      className="w-8 h-8 rounded-lg bg-[#B81D38] text-white flex items-center justify-center active-press"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Discount & Totals */}
          <div className="rounded-xl bg-[#FDFBF8] border border-[#E7DCD6] p-3 space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-[#432724]/75 font-medium">Subtotal</span>
              <span className="font-bold text-[#432724] tabular-nums">
                {formatBRL(grossSubtotal)}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2 text-xs">
              <label
                htmlFor="pdv-discount-input"
                className="text-[#432724]/75 font-medium"
              >
                Desconto (R$)
              </label>
              <input
                id="pdv-discount-input"
                type="text"
                inputMode="decimal"
                value={discountInput}
                onChange={(e) => setDiscountInput(e.target.value)}
                placeholder="0,00"
                className="w-24 min-h-[34px] rounded-lg border border-[#D8C9C1] bg-white px-2.5 text-right text-xs font-bold tabular-nums"
              />
            </div>

            <div className="pt-2 border-t border-[#E7DCD6] flex items-center justify-between">
              <span className="font-display font-extrabold text-sm text-[#432724]">
                Total a cobrar
              </span>
              <span className="font-display font-extrabold text-2xl text-[#1E5631] tabular-nums">
                {formatBRL(netTotal)}
              </span>
            </div>
          </div>

          {/* Payment Method Selector */}
          <div className="space-y-2">
            <p className="text-xs font-bold text-[#432724]">Forma de pagamento</p>
            <div className="grid grid-cols-2 gap-2">
              {PDV_PAYMENT_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = payment === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setPayment(opt.id)}
                    className={`min-h-[54px] px-3 py-2 rounded-xl border text-left transition-colors active-press ${
                      active
                        ? "border-[#B81D38] bg-[#B81D38] text-white shadow-neubas-sm"
                        : "border-[#E7DCD6] bg-white text-[#432724] hover:border-[#B81D38]/60"
                    }`}
                  >
                    <div className="flex items-center gap-1.5">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="font-display font-extrabold text-xs">
                        {opt.label}
                      </span>
                    </div>
                    <p
                      className={`text-[10px] mt-0.5 leading-tight ${
                        active ? "text-white/85" : "text-[#432724]/65"
                      }`}
                    >
                      {opt.shortDesc}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Cash Change Calculator */}
          {payment === "Dinheiro (PDV)" && (
            <div className="rounded-xl border border-[#1E5631]/25 bg-[#F2F8F4] p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="pdv-cash-received"
                  className="text-xs font-bold text-[#1E5631]"
                >
                  Cliente entregou (R$)
                </label>
                <input
                  id="pdv-cash-received"
                  type="text"
                  inputMode="decimal"
                  value={cashReceivedInput}
                  onChange={(e) => setCashReceivedInput(e.target.value)}
                  placeholder="Ex.: 50,00"
                  className="w-28 min-h-[38px] rounded-lg border border-[#1E5631]/35 bg-white px-2.5 text-right text-sm font-extrabold tabular-nums"
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                {[20, 50, 100, 200].map((bill) => (
                  <button
                    key={bill}
                    type="button"
                    onClick={() => setCashReceivedInput(String(bill))}
                    className="px-2.5 py-1 rounded-lg bg-white border border-[#1E5631]/25 text-[11px] font-bold text-[#1E5631] tabular-nums"
                  >
                    R$ {bill}
                  </button>
                ))}
                {netTotal > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setCashReceivedInput(netTotal.toFixed(2).replace(".", ","))
                    }
                    className="px-2.5 py-1 rounded-lg bg-white border border-[#1E5631]/25 text-[11px] font-bold text-[#1E5631]"
                  >
                    Exato
                  </button>
                )}
              </div>

              {cashReceived > 0 && (
                <p className="text-xs font-extrabold tabular-nums text-[#432724] pt-1 border-t border-[#1E5631]/20">
                  {cashReceived >= netTotal
                    ? `Troco a devolver: ${formatBRL(changeDue)}`
                    : `Faltam ${formatBRL(netTotal - cashReceived)}`}
                </p>
              )}
            </div>
          )}

          {/* Optional Customer Details */}
          <details className="rounded-xl border border-[#E7DCD6] bg-[#FDFBF8] px-3 py-2 text-xs">
            <summary className="cursor-pointer font-bold text-[#432724] select-none py-1">
              Dados do cliente / observação (opcional)
            </summary>
            <div className="space-y-2 pt-2 pb-1">
              <input
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Nome do cliente (padrão: Venda Presencial)"
                className="w-full min-h-[40px] rounded-lg border border-[#D8C9C1] bg-white px-3 text-xs"
              />
              <input
                type="tel"
                value={customerWhatsapp}
                onChange={(e) => setCustomerWhatsapp(e.target.value)}
                placeholder="WhatsApp para comprovante (opcional)"
                className="w-full min-h-[40px] rounded-lg border border-[#D8C9C1] bg-white px-3 text-xs"
              />
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Obs.: Feira de sábado, sem embalagem..."
                className="w-full min-h-[40px] rounded-lg border border-[#D8C9C1] bg-white px-3 text-xs"
              />
            </div>
          </details>

          {saleError && (
            <p className="text-xs font-bold text-[#B81D38] bg-[#FFF5F5] border border-[#B81D38]/30 rounded-xl px-3 py-2">
              {saleError}
            </p>
          )}

          {payment === "Pix presencial (PDV)" && netTotal > 0 && (
            <button
              type="button"
              onClick={() =>
                setPixModalState({
                  tab: "pix_qr",
                  target: {
                    code: `PDV${Date.now().toString(36).toUpperCase().slice(-5)}`,
                    total: netTotal,
                    customerName: customerName.trim() || "Cliente balcão",
                    customerWhatsapp: customerWhatsapp.trim() || undefined,
                    previewOnly: true,
                  },
                })
              }
              className="w-full min-h-[44px] px-4 rounded-xl bg-white hover:bg-[#FAF7F5] border-2 border-[#432724] text-[#432724] font-display font-extrabold text-xs sm:text-sm inline-flex items-center justify-center gap-2 active-press"
            >
              <QrCode className="w-4 h-4 text-[#1E5631]" />
              <span>Mostrar QR Code Pix na tela · {formatBRL(netTotal)}</span>
            </button>
          )}

          <button
            type="button"
            disabled={submitting || cart.length === 0}
            onClick={() => void handleCompleteSale()}
            className="w-full min-h-[52px] px-4 rounded-xl bg-[#1E5631] hover:bg-[#174627] disabled:opacity-45 text-white shadow-neubas-sm active-press font-display font-extrabold text-sm sm:text-base tabular-nums"
          >
            {submitting
              ? "Registrando venda..."
              : payment === "InfinitePay (Link PDV)"
              ? `Gerar cobrança InfinitePay · ${formatBRL(netTotal)}`
              : `Finalizar venda · ${formatBRL(netTotal)}`}
          </button>
        </section>
      </div>

      {/* Recent PDV Sales History */}
      {recentSales.length > 0 && (
        <section className="rounded-2xl border border-[#E7DCD6] bg-white p-4 space-y-3">
          <h4 className="font-display font-extrabold text-base text-[#432724]">
            Últimas vendas presenciais (PDV)
          </h4>
          <div className="divide-y divide-[#E7DCD6]">
            {recentSales.slice(0, 12).map((sale) => (
              <div
                key={sale.code}
                className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-display font-extrabold text-sm text-[#432724]">
                      {sale.code}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-[#FDFBF8] border border-[#E7DCD6] font-bold text-[#432724]">
                      {sale.payment}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-md font-bold ${
                        sale.paymentStatus === "paid"
                          ? "bg-[#F2F8F4] text-[#1E5631]"
                          : "bg-[#FFFBEB] text-[#8A6417]"
                      }`}
                    >
                      {sale.paymentStatus === "paid"
                        ? "Pago"
                        : "Aguardando pagamento"}
                    </span>
                  </div>
                  <p className="text-[#432724]/75 truncate">
                    {sale.customer.name} ·{" "}
                    {sale.items
                      .map((it) => `${it.quantity}× ${it.title}`)
                      .join(", ")}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <span className="font-display font-extrabold text-base text-[#1E5631] tabular-nums">
                    {formatBRL(sale.total)}
                  </span>
                  {sale.paymentStatus !== "paid" && (
                    <button
                      type="button"
                      onClick={() =>
                        setPixModalState({
                          tab: "pix_qr",
                          target: {
                            code: sale.code,
                            total: sale.total,
                            customerName: sale.customer.name,
                            customerWhatsapp: sale.customer.whatsapp,
                            paymentStatus: sale.paymentStatus,
                            externalPayment: sale.externalPayment,
                          },
                        })
                      }
                      className="min-h-[34px] px-2.5 rounded-lg bg-[#1E5631] text-white font-bold inline-flex items-center gap-1"
                    >
                      <QrCode className="w-3.5 h-3.5" />
                      <span>Pix QR</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      setPixModalState({
                        tab: "external_payment",
                        target: {
                          code: sale.code,
                          total: sale.total,
                          customerName: sale.customer.name,
                          customerWhatsapp: sale.customer.whatsapp,
                          paymentStatus: sale.paymentStatus,
                          externalPayment: sale.externalPayment,
                        },
                      })
                    }
                    className="min-h-[34px] px-2.5 rounded-lg bg-[#FDFBF8] hover:bg-white border border-[#D8C9C1] text-[#432724] font-bold inline-flex items-center gap-1"
                  >
                    <Paperclip className="w-3 h-3 text-[#B81D38]" />
                    <span>
                      {sale.externalPayment ? "Pgto anexado ✓" : "Anexar pgto"}
                    </span>
                  </button>
                  {sale.paymentUrl && sale.paymentStatus !== "paid" && (
                    <a
                      href={sale.paymentUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[34px] px-2.5 rounded-lg bg-[#B81D38] text-white font-bold inline-flex items-center gap-1"
                    >
                      <span>Link</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <OrderPixAndExternalPaymentModal
        target={pixModalState?.target ?? null}
        initialTab={pixModalState?.tab ?? "pix_qr"}
        brand={brand}
        onUpdateBrand={onUpdateBrand}
        onOrderUpdated={(updated) => {
          setRecentSales((prev) =>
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
        }}
        onClose={() => setPixModalState(null)}
      />
    </div>
  );
}
