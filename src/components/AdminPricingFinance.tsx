import {
  AlertTriangle,
  BarChart3,
  Calculator,
  CheckCircle2,
  ChefHat,
  Eye,
  Package,
  Plus,
  RefreshCw,
  ShoppingCart,
  Trash2,
  TrendingUp,
  Truck,
  Wallet,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { formatBRL } from "../config/neubasConfig";
import {
  calculateRecipeMetrics,
  DEFAULT_FINANCE_STATE,
  ensureFinanceStateUpToDate,
  getIngredientUnitCost,
} from "../data/neubasPricingData";
import {
  fetchAdminAnalyticsSummary,
  fetchAdminFinance,
  saveAdminFinance,
} from "../services/neonApi";
import type {
  FinanceState,
  FinanceTxType,
  IngredientCategory,
  IngredientItem,
  IngredientStockStatus,
  IngredientUnit,
  PageViewStats,
  RecipeItem,
} from "../types/finance";

const LOCAL_FINANCE_KEY = "neubas_admin_finance_backup_v1";

function loadLocalFinanceFallback(): FinanceState {
  try {
    const raw = localStorage.getItem(LOCAL_FINANCE_KEY);
    if (!raw) return DEFAULT_FINANCE_STATE;
    const parsed = JSON.parse(raw) as FinanceState;
    if (!Array.isArray(parsed.ingredients) || !Array.isArray(parsed.recipes)) {
      return DEFAULT_FINANCE_STATE;
    }
    return ensureFinanceStateUpToDate(parsed).state;
  } catch {
    return DEFAULT_FINANCE_STATE;
  }
}

function saveLocalFinanceFallback(state: FinanceState): void {
  try {
    localStorage.setItem(LOCAL_FINANCE_KEY, JSON.stringify(state));
  } catch {
    // ignore quota errors
  }
}

function todayYmd(): string {
  return new Date().toLocaleDateString("en-CA", {
    timeZone: "America/Sao_Paulo",
  });
}

function formatUnitRate(item: IngredientItem): string {
  const unitCost = getIngredientUnitCost(item);
  if (item.unit === "g") return `${formatBRL(unitCost * 100)} / 100g`;
  if (item.unit === "ml") return `${formatBRL(unitCost * 100)} / 100ml`;
  if (item.unit === "m") return `${formatBRL(unitCost)} / m`;
  return `${formatBRL(unitCost)} / unid.`;
}

export function AdminPricingFinance() {
  const [subTab, setSubTab] = useState<"receitas" | "estoque" | "financeiro">(
    "receitas"
  );
  const [state, setState] = useState<FinanceState>(() =>
    loadLocalFinanceFallback()
  );
  const [ordersRev, setOrdersRev] = useState({
    totalOrders: 0,
    totalRevenue: 0,
    monthRevenue: 0,
  });
  const [viewsStats, setViewsStats] = useState<PageViewStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Stock filters & new ingredient form
  const [stockFilter, setStockFilter] = useState<
    "todos" | "um_superatacado" | IngredientCategory | "baixo"
  >("todos");
  const [showNewIng, setShowNewIng] = useState(false);
  const [newIng, setNewIng] = useState<{
    name: string;
    category: IngredientCategory;
    packageSize: string;
    unit: IngredientUnit;
    packagePrice: string;
    stockQty: string;
    minStockQty: string;
    status: IngredientStockStatus;
    supplier: string;
  }>({
    name: "",
    category: "Confeitaria & Atacadão",
    packageSize: "1000",
    unit: "g",
    packagePrice: "15.00",
    stockQty: "1000",
    minStockQty: "250",
    status: "comprado",
    supplier: "",
  });

  // New recipe form
  const [showNewRecipe, setShowNewRecipe] = useState(false);
  const [newRec, setNewRec] = useState({
    name: "",
    line: "Cookies Artesanais",
    yieldUnits: "8",
    yieldLabel: "pacotinhos",
    extraPackagingCost: "0.50",
    indirectPercent: "12",
    currentPrice: "12.00",
    notes: "",
    isCraftHourly: false,
    laborHours: "2",
    hourlyRate: "20",
  });
  const [newRecIngs, setNewRecIngs] = useState<
    { ingredientId: string; qty: string }[]
  >([{ ingredientId: "ing-farinha", qty: "300" }]);

  // New transaction form
  const [txType, setTxType] = useState<FinanceTxType>("compra");
  const [txDesc, setTxDesc] = useState("");
  const [txAmount, setTxAmount] = useState("");
  const [txDate, setTxDate] = useState(() => todayYmd());

  const showNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(null), 3500);
  };

  const loadAll = useCallback(async () => {
    setLoading(true);
    const [finRes, viewsRes] = await Promise.all([
      fetchAdminFinance(),
      fetchAdminAnalyticsSummary(),
    ]);
    if (finRes.ok) {
      setOrdersRev(finRes.ordersRevenue);
      if (
        finRes.finance &&
        Array.isArray(finRes.finance.ingredients) &&
        finRes.finance.ingredients.length > 0
      ) {
        const merged = ensureFinanceStateUpToDate(finRes.finance);
        setState(merged.state);
        saveLocalFinanceFallback(merged.state);
        if (merged.changed) {
          void saveAdminFinance(merged.state);
        }
      }
    }
    if (viewsRes.ok && viewsRes.stats) {
      setViewsStats(viewsRes.stats);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const persist = async (next: FinanceState, feedbackMsg?: string) => {
    setState(next);
    saveLocalFinanceFallback(next);
    setSaving(true);
    const res = await saveAdminFinance(next);
    setSaving(false);
    if (feedbackMsg) {
      showNotice(
        res.ok
          ? feedbackMsg
          : `${feedbackMsg} (salvo localmente; sincronize quando conectar ao Neon)`
      );
    }
  };

  const ingredientMap = useMemo(
    () => new Map(state.ingredients.map((i) => [i.id, i])),
    [state.ingredients]
  );

  const lowStockCount = useMemo(
    () =>
      state.ingredients.filter(
        (i) => i.status !== "cotacao" && i.stockQty <= i.minStockQty
      ).length,
    [state.ingredients]
  );

  const umOffersCount = useMemo(
    () =>
      state.ingredients.filter((i) =>
        (i.supplier || "").toLowerCase().includes("um superatacado")
      ).length,
    [state.ingredients]
  );

  const filteredIngredients = useMemo(() => {
    return state.ingredients.filter((i) => {
      if (stockFilter === "todos") return true;
      if (stockFilter === "um_superatacado") {
        return (i.supplier || "").toLowerCase().includes("um superatacado");
      }
      if (stockFilter === "baixo") {
        return i.stockQty <= i.minStockQty;
      }
      return i.category === stockFilter;
    });
  }, [state.ingredients, stockFilter]);

  const financeSummary = useMemo(() => {
    let manualSales = 0;
    let totalPurchases = 0;
    let totalTrips = 0;
    let totalTools = 0;
    let totalOtherOut = 0;

    for (const tx of state.transactions) {
      const amt = Math.max(0, Number(tx.amount) || 0);
      if (tx.type === "venda_presencial") manualSales += amt;
      else if (tx.type === "compra") totalPurchases += amt;
      else if (tx.type === "viagem") totalTrips += amt;
      else if (tx.type === "ferramenta") totalTools += amt;
      else totalOtherOut += amt;
    }

    const totalRevenue = ordersRev.totalRevenue + manualSales;
    const totalExpenses =
      totalPurchases + totalTrips + totalTools + totalOtherOut;
    const netBalance = totalRevenue - totalExpenses;
    const toolsTarget = Math.max(1, state.initialToolsInvestment || 60);
    const toolsPaidPct = Math.min(
      100,
      Math.max(0, Math.round((Math.max(0, netBalance) / toolsTarget) * 100))
    );

    return {
      manualSales,
      totalRevenue,
      totalPurchases,
      totalTrips,
      totalTools,
      totalExpenses,
      netBalance,
      toolsPaidPct,
    };
  }, [state.transactions, state.initialToolsInvestment, ordersRev.totalRevenue]);

  // --- ACTIONS ---
  const handleRegisterPurchasePackage = async (ing: IngredientItem) => {
    const updatedIngredients = state.ingredients.map((item) =>
      item.id === ing.id
        ? {
            ...item,
            stockQty: Number((item.stockQty + item.packageSize).toFixed(2)),
            status:
              item.status === "fazenda"
                ? ("fazenda" as const)
                : ("comprado" as const),
          }
        : item
    );
    const newTx =
      ing.status === "fazenda"
        ? state.transactions
        : [
            {
              id: `tx-${Date.now().toString(36)}`,
              date: todayYmd(),
              type: "compra" as const,
              description: `Compra: ${ing.name} (+${ing.packageSize}${ing.unit})`,
              amount: ing.packagePrice,
              category: ing.category,
            },
            ...state.transactions,
          ];

    await persist(
      {
        ...state,
        ingredients: updatedIngredients,
        transactions: newTx,
      },
      `+${ing.packageSize}${ing.unit} adicionados em ${ing.name}!`
    );
  };

  const handleUpdateIngredientField = (
    id: string,
    patch: Partial<IngredientItem>
  ) => {
    setState((prev) => ({
      ...prev,
      ingredients: prev.ingredients.map((i) =>
        i.id === id ? { ...i, ...patch } : i
      ),
    }));
  };

  const handleCreateIngredient = async (e: React.FormEvent) => {
    e.preventDefault();
    const pkgSize = Number(newIng.packageSize.replace(",", "."));
    const pkgPrice = Number(newIng.packagePrice.replace(",", "."));
    const stock = Number(newIng.stockQty.replace(",", "."));
    const minStock = Number(newIng.minStockQty.replace(",", "."));
    if (!newIng.name.trim() || !Number.isFinite(pkgSize) || pkgSize <= 0) return;

    const created: IngredientItem = {
      id: `ing-${Date.now().toString(36)}`,
      name: newIng.name.trim(),
      category: newIng.category,
      packageSize: pkgSize,
      unit: newIng.unit,
      packagePrice: Number.isFinite(pkgPrice) ? pkgPrice : 0,
      stockQty: Number.isFinite(stock) ? Math.max(0, stock) : 0,
      minStockQty: Number.isFinite(minStock) ? Math.max(0, minStock) : 0,
      status: newIng.status,
      supplier: newIng.supplier.trim() || undefined,
    };

    const nextTransactions =
      created.status === "comprado" && created.packagePrice > 0
        ? [
            {
              id: `tx-${Date.now().toString(36)}`,
              date: todayYmd(),
              type: "compra" as const,
              description: `Compra: ${created.name}`,
              amount: created.packagePrice,
              category: created.category,
            },
            ...state.transactions,
          ]
        : state.transactions;

    await persist(
      {
        ...state,
        ingredients: [created, ...state.ingredients],
        transactions: nextTransactions,
      },
      `Insumo "${created.name}" salvo!`
    );
    setNewIng({
      ...newIng,
      name: "",
      supplier: "",
    });
    setShowNewIng(false);
  };

  const handleProduceBatch = async (recipe: RecipeItem) => {
    if (recipe.ingredients.length === 0) return;
    const usageMap = new Map(
      recipe.ingredients.map((u) => [u.ingredientId, u.qty])
    );
    const updatedIngredients = state.ingredients.map((ing) => {
      const used = usageMap.get(ing.id);
      if (!used) return ing;
      return {
        ...ing,
        stockQty: Math.max(0, Number((ing.stockQty - used).toFixed(2))),
      };
    });
    await persist(
      { ...state, ingredients: updatedIngredients },
      `Baixa de 1 fornada de "${recipe.name}" registrada no estoque!`
    );
  };

  const handleUpdateRecipePrice = async (id: string, nextPrice: number) => {
    const safePrice = Number(Math.max(0, nextPrice).toFixed(2));
    const nextRecipes = state.recipes.map((r) =>
      r.id === id ? { ...r, currentPrice: safePrice } : r
    );
    await persist(
      { ...state, recipes: nextRecipes },
      "Preço da receita atualizado!"
    );
  };

  const handleCreateRecipe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRec.name.trim()) return;
    const created: RecipeItem = {
      id: `rec-${Date.now().toString(36)}`,
      name: newRec.name.trim(),
      line: newRec.line.trim() || "Confeitaria",
      yieldUnits: Math.max(0.5, Number(newRec.yieldUnits.replace(",", ".")) || 1),
      yieldLabel: newRec.yieldLabel.trim() || "unidades",
      ingredients: newRecIngs
        .map((row) => ({
          ingredientId: row.ingredientId,
          qty: Number(row.qty.replace(",", ".")) || 0,
        }))
        .filter((row) => row.ingredientId && row.qty > 0),
      extraPackagingCost: Math.max(
        0,
        Number(newRec.extraPackagingCost.replace(",", ".")) || 0
      ),
      indirectPercent: Math.max(
        0,
        Number(newRec.indirectPercent.replace(",", ".")) || 12
      ),
      isCraftHourly: newRec.isCraftHourly,
      laborHours: newRec.isCraftHourly
        ? Math.max(0, Number(newRec.laborHours.replace(",", ".")) || 0)
        : undefined,
      hourlyRate: newRec.isCraftHourly
        ? Math.max(0, Number(newRec.hourlyRate.replace(",", ".")) || 20)
        : undefined,
      currentPrice: Math.max(
        0,
        Number(newRec.currentPrice.replace(",", ".")) || 10
      ),
      recommendedTier: "padrao",
      notes: newRec.notes.trim() || undefined,
    };

    await persist(
      { ...state, recipes: [created, ...state.recipes] },
      `Receita "${created.name}" adicionada à calculadora!`
    );
    setShowNewRecipe(false);
    setNewRec({
      name: "",
      line: "Cookies Artesanais",
      yieldUnits: "8",
      yieldLabel: "pacotinhos",
      extraPackagingCost: "0.50",
      indirectPercent: "12",
      currentPrice: "12.00",
      notes: "",
      isCraftHourly: false,
      laborHours: "2",
      hourlyRate: "20",
    });
  };

  const handleAddTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(txAmount.replace(",", "."));
    if (!txDesc.trim() || !Number.isFinite(amt) || amt <= 0) return;

    const tx = {
      id: `tx-${Date.now().toString(36)}`,
      date: txDate || todayYmd(),
      type: txType,
      description: txDesc.trim(),
      amount: Number(amt.toFixed(2)),
    };
    await persist(
      { ...state, transactions: [tx, ...state.transactions] },
      "Lançamento salvo no financeiro!"
    );
    setTxDesc("");
    setTxAmount("");
  };

  const handleQuickFuelTrip = async () => {
    const fuel = state.tripFuelCost || 50;
    const tx = {
      id: `tx-${Date.now().toString(36)}`,
      date: todayYmd(),
      type: "viagem" as const,
      description: "Combustível viagem Montanha ↔ Pinheiros",
      amount: fuel,
    };
    await persist(
      { ...state, transactions: [tx, ...state.transactions] },
      `Viagem (${formatBRL(fuel)}) lançada no financeiro!`
    );
  };

  return (
    <div className="space-y-5">
      {/* Header & Sub-tab Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-bold text-[#1E5631]">
            Base real Neubas · Montanha-ES ↔ Pinheiros-ES
          </p>
          <h3 className="font-display font-extrabold text-xl text-[#432724]">
            Precificação, Estoque &amp; Financeiro
          </h3>
        </div>

        <button
          type="button"
          onClick={() => void loadAll()}
          disabled={loading}
          className="min-h-[40px] px-3 rounded-xl bg-white border border-[#D8C9C1] text-xs font-bold text-[#432724] inline-flex items-center gap-1.5 active-press"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          <span>Atualizar</span>
        </button>
      </div>

      {notice && (
        <div className="rounded-xl border border-[#1E5631]/30 bg-[#F2F8F4] px-4 py-3 text-xs sm:text-sm font-bold text-[#1E5631] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      <div
        role="tablist"
        aria-label="Módulos financeiros"
        className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-[#FAF7F5] border border-[#E7DCD6]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={subTab === "receitas"}
          onClick={() => setSubTab("receitas")}
          className={`min-h-[42px] px-2 sm:px-3 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
            subTab === "receitas"
              ? "bg-[#B81D38] text-white shadow-neubas-sm"
              : "text-[#432724] hover:bg-white"
          }`}
        >
          <Calculator className="w-4 h-4 shrink-0" />
          <span className="truncate">Precificação ({state.recipes.length})</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={subTab === "estoque"}
          onClick={() => setSubTab("estoque")}
          className={`min-h-[42px] px-2 sm:px-3 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
            subTab === "estoque"
              ? "bg-[#1E5631] text-white shadow-neubas-sm"
              : "text-[#432724] hover:bg-white"
          }`}
        >
          <Package className="w-4 h-4 shrink-0" />
          <span className="truncate">
            Estoque{lowStockCount > 0 ? ` · ${lowStockCount} baixo` : ""}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={subTab === "financeiro"}
          onClick={() => setSubTab("financeiro")}
          className={`min-h-[42px] px-2 sm:px-3 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
            subTab === "financeiro"
              ? "bg-[#432724] text-white shadow-neubas-sm"
              : "text-[#432724] hover:bg-white"
          }`}
        >
          <Wallet className="w-4 h-4 shrink-0" />
          <span className="truncate">Financeiro &amp; Visitas</span>
        </button>
      </div>

      {/* TAB 1: PRECIFICAÇÃO & CAPACIDADE DE PRODUÇÃO */}
      {subTab === "receitas" && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-[#E7DCD6] bg-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-[#432724]/85 space-y-1">
              <p className="font-display font-extrabold text-sm text-[#432724]">
                Fórmula Neubas + Trava de Margem + Capacidade do Estoque
              </p>
              <p>
                Cada receita calcula automaticamente o <strong>CTU</strong> (ingredientes ÷ rendimento + embalagem + 12% gás/energia), as <strong>3 faixas de preço</strong> e quantas fornadas ainda dá para produzir com seu estoque atual.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowNewRecipe((v) => !v)}
              className="min-h-[42px] px-4 rounded-xl bg-[#B81D38] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 active-press"
            >
              <Plus className="w-4 h-4" />
              <span>{showNewRecipe ? "Fechar" : "Nova receita"}</span>
            </button>
          </div>

          {showNewRecipe && (
            <form
              onSubmit={handleCreateRecipe}
              className="rounded-2xl border-2 border-[#B81D38] bg-white p-4 space-y-3"
            >
              <h4 className="font-display font-extrabold text-base text-[#432724]">
                Cadastrar nova receita na calculadora
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  required
                  value={newRec.name}
                  onChange={(e) => setNewRec({ ...newRec, name: e.target.value })}
                  placeholder="Nome do produto / receita"
                  className="min-h-[42px] rounded-xl border border-[#D8C9C1] bg-[#FAF7F5] px-3 text-sm"
                />
                <input
                  type="text"
                  value={newRec.line}
                  onChange={(e) => setNewRec({ ...newRec, line: e.target.value })}
                  placeholder="Linha (ex.: Cookies, Bolos, Geleias)"
                  className="min-h-[42px] rounded-xl border border-[#D8C9C1] bg-[#FAF7F5] px-3 text-sm"
                />
                <input
                  type="number"
                  step="0.5"
                  min="0.5"
                  value={newRec.yieldUnits}
                  onChange={(e) =>
                    setNewRec({ ...newRec, yieldUnits: e.target.value })
                  }
                  placeholder="Rendimento (unid.)"
                  className="min-h-[42px] rounded-xl border border-[#D8C9C1] bg-[#FAF7F5] px-3 text-sm"
                />
                <input
                  type="text"
                  value={newRec.yieldLabel}
                  onChange={(e) =>
                    setNewRec({ ...newRec, yieldLabel: e.target.value })
                  }
                  placeholder="Ex.: pacotinhos c/ 6 unid."
                  className="min-h-[42px] rounded-xl border border-[#D8C9C1] bg-[#FAF7F5] px-3 text-sm"
                />
                <input
                  type="number"
                  step="0.05"
                  min="0"
                  value={newRec.extraPackagingCost}
                  onChange={(e) =>
                    setNewRec({ ...newRec, extraPackagingCost: e.target.value })
                  }
                  placeholder="Embalagem extra por unidade (R$)"
                  className="min-h-[42px] rounded-xl border border-[#D8C9C1] bg-[#FAF7F5] px-3 text-sm"
                />
                <input
                  type="number"
                  step="0.10"
                  min="0"
                  value={newRec.currentPrice}
                  onChange={(e) =>
                    setNewRec({ ...newRec, currentPrice: e.target.value })
                  }
                  placeholder="Preço de venda atual (R$)"
                  className="min-h-[42px] rounded-xl border border-[#D8C9C1] bg-[#FAF7F5] px-3 text-sm font-bold"
                />
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-bold text-[#432724]">
                <input
                  type="checkbox"
                  checked={newRec.isCraftHourly}
                  onChange={(e) =>
                    setNewRec({ ...newRec, isCraftHourly: e.target.checked })
                  }
                  className="w-4 h-4 accent-[#B81D38]"
                />
                <span>Peça artesanal por hora (ex.: Crochê — soma horas × valor/hora)</span>
              </label>

              {newRec.isCraftHourly && (
                <div className="grid grid-cols-2 gap-2.5">
                  <input
                    type="number"
                    step="0.5"
                    value={newRec.laborHours}
                    onChange={(e) =>
                      setNewRec({ ...newRec, laborHours: e.target.value })
                    }
                    placeholder="Horas trabalhadas"
                    className="min-h-[40px] rounded-xl border border-[#D8C9C1] bg-[#FAF7F5] px-3 text-sm"
                  />
                  <input
                    type="number"
                    step="1"
                    value={newRec.hourlyRate}
                    onChange={(e) =>
                      setNewRec({ ...newRec, hourlyRate: e.target.value })
                    }
                    placeholder="Valor da hora (R$)"
                    className="min-h-[40px] rounded-xl border border-[#D8C9C1] bg-[#FAF7F5] px-3 text-sm"
                  />
                </div>
              )}

              <div className="space-y-2 pt-1">
                <p className="text-xs font-bold text-[#432724]">
                  Ingredientes usados em 1 fornada (base para custo e estoque):
                </p>
                {newRecIngs.map((row, idx) => (
                  <div key={idx} className="flex gap-2">
                    <select
                      value={row.ingredientId}
                      onChange={(e) =>
                        setNewRecIngs((prev) =>
                          prev.map((r, i) =>
                            i === idx ? { ...r, ingredientId: e.target.value } : r
                          )
                        )
                      }
                      className="flex-1 min-h-[40px] rounded-xl border border-[#D8C9C1] bg-white px-2.5 text-xs"
                    >
                      {state.ingredients.map((ing) => (
                        <option key={ing.id} value={ing.id}>
                          {ing.name} ({ing.unit})
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      value={row.qty}
                      onChange={(e) =>
                        setNewRecIngs((prev) =>
                          prev.map((r, i) =>
                            i === idx ? { ...r, qty: e.target.value } : r
                          )
                        )
                      }
                      placeholder="Qtd"
                      className="w-24 min-h-[40px] rounded-xl border border-[#D8C9C1] bg-[#FAF7F5] px-2.5 text-xs tabular-nums"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setNewRecIngs((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="w-10 h-10 rounded-xl border border-[#D8C9C1] text-[#B81D38] flex items-center justify-center"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() =>
                    setNewRecIngs((prev) => [
                      ...prev,
                      {
                        ingredientId: state.ingredients[0]?.id ?? "",
                        qty: "100",
                      },
                    ])
                  }
                  className="text-xs font-bold text-[#1E5631] hover:underline"
                >
                  + Adicionar ingrediente à receita
                </button>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowNewRecipe(false)}
                  className="min-h-[42px] px-4 rounded-xl border border-[#D8C9C1] text-xs font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="min-h-[42px] px-5 rounded-xl bg-[#B81D38] text-white text-xs font-bold"
                >
                  Salvar receita
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 gap-3.5">
            {state.recipes.map((recipe) => {
              const calc = calculateRecipeMetrics(recipe, ingredientMap);
              const statusColors =
                calc.safetyStatus === "verde"
                  ? "text-[#1E5631] bg-[#F2F8F4] border-[#1E5631]/25"
                  : calc.safetyStatus === "amarelo"
                    ? "text-[#9A6B16] bg-[#FFFBEB] border-[#C89B3C]/40"
                    : "text-[#B81D38] bg-[#B81D38]/8 border-[#B81D38]/30";

              return (
                <article
                  key={recipe.id}
                  className="rounded-2xl border border-[#E7DCD6] bg-white p-4 shadow-neubas-sm space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold text-[#5A2A45]">
                        {recipe.line} · Rende {recipe.yieldUnits} {recipe.yieldLabel}
                      </p>
                      <h4 className="font-display font-extrabold text-base sm:text-lg text-[#432724]">
                        {recipe.name}
                      </h4>
                    </div>

                    <div className="flex items-center gap-2">
                      <div className="text-right">
                        <span className="block text-[10px] font-bold text-[#432724]/65">
                          Preço atual (editável)
                        </span>
                        <input
                          type="number"
                          step="0.10"
                          min="0"
                          defaultValue={recipe.currentPrice}
                          onBlur={(e) => {
                            const val = Number(e.target.value.replace(",", "."));
                            if (
                              Number.isFinite(val) &&
                              val >= 0 &&
                              val !== recipe.currentPrice
                            ) {
                              void handleUpdateRecipePrice(recipe.id, val);
                            }
                          }}
                          aria-label={`Preço de ${recipe.name}`}
                          className="w-24 min-h-[36px] rounded-lg border border-[#D8C9C1] bg-[#FAF7F5] px-2 text-right font-display font-extrabold text-sm text-[#B81D38] tabular-nums"
                        />
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          void persist(
                            {
                              ...state,
                              recipes: state.recipes.filter(
                                (r) => r.id !== recipe.id
                              ),
                            },
                            "Receita removida."
                          )
                        }
                        aria-label={`Excluir ${recipe.name}`}
                        className="w-9 h-9 rounded-lg border border-[#E7DCD6] text-[#432724]/55 hover:text-[#B81D38] flex items-center justify-center"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Cost, Profit & Margin Row */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                    <div className="rounded-xl bg-[#FAF7F5] border border-[#E7DCD6] p-2.5">
                      <span className="text-[11px] text-[#432724]/70 block">
                        CTU (c/ {recipe.indirectPercent}% gás/luz)
                      </span>
                      <strong className="font-display text-base text-[#432724] tabular-nums">
                        {formatBRL(calc.unitTotalCost)}
                      </strong>
                    </div>

                    <div className="rounded-xl bg-[#FAF7F5] border border-[#E7DCD6] p-2.5">
                      <span className="text-[11px] text-[#432724]/70 block">
                        Lucro / unidade
                      </span>
                      <strong className="font-display text-base text-[#1E5631] tabular-nums">
                        {formatBRL(calc.unitProfit)}
                      </strong>
                    </div>

                    <div className={`rounded-xl border p-2.5 ${statusColors}`}>
                      <span className="text-[11px] block font-bold">
                        Margem Bruta
                      </span>
                      <strong className="font-display text-base tabular-nums">
                        {calc.marginPercent.toFixed(1)}%
                      </strong>
                    </div>

                    <div className="rounded-xl bg-[#FAF7F5] border border-[#E7DCD6] p-2.5">
                      <span className="text-[11px] text-[#432724]/70 block">
                        Dá para fazer agora
                      </span>
                      {calc.possibleBatches !== null ? (
                        <strong
                          className={`font-display text-sm tabular-nums ${
                            calc.possibleBatches > 0
                              ? "text-[#1E5631]"
                              : "text-[#B81D38]"
                          }`}
                        >
                          {calc.possibleBatches > 0
                            ? `${calc.possibleBatches} fornada(s) · ${calc.possibleUnits} un.`
                            : "0 (falta insumo)"}
                        </strong>
                      ) : (
                        <strong className="text-xs text-[#432724]/70">
                          Por hora artesanal
                        </strong>
                      )}
                    </div>
                  </div>

                  {/* 3 Price Tiers */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() =>
                        void handleUpdateRecipePrice(
                          recipe.id,
                          calc.tierEntrada.max
                        )
                      }
                      className="rounded-xl border border-[#E7DCD6] hover:border-[#B81D38] bg-white px-3 py-2 text-left transition-colors"
                    >
                      <span className="text-[11px] font-bold text-[#432724]/70 block">
                        Faixa 1 · Entrada / Isca (2,5–3x)
                      </span>
                      <span className="font-display font-extrabold text-sm text-[#432724] tabular-nums">
                        {formatBRL(calc.tierEntrada.min)} a{" "}
                        {formatBRL(calc.tierEntrada.max)}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        void handleUpdateRecipePrice(
                          recipe.id,
                          calc.tierPadrao.min
                        )
                      }
                      className="rounded-xl border border-[#1E5631]/30 hover:border-[#1E5631] bg-[#F2F8F4]/60 px-3 py-2 text-left transition-colors"
                    >
                      <span className="text-[11px] font-bold text-[#1E5631] block">
                        Faixa 2 · Padrão (3,2–3,8x)
                      </span>
                      <span className="font-display font-extrabold text-sm text-[#432724] tabular-nums">
                        {formatBRL(calc.tierPadrao.min)} a{" "}
                        {formatBRL(calc.tierPadrao.max)}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        void handleUpdateRecipePrice(
                          recipe.id,
                          calc.tierPremium.min
                        )
                      }
                      className="rounded-xl border border-[#C89B3C]/40 hover:border-[#9A6B16] bg-[#FFFBEB]/60 px-3 py-2 text-left transition-colors"
                    >
                      <span className="text-[11px] font-bold text-[#9A6B16] block">
                        Faixa 3 · Premium / Presente (4–5x)
                      </span>
                      <span className="font-display font-extrabold text-sm text-[#432724] tabular-nums">
                        {formatBRL(calc.tierPremium.min)} a{" "}
                        {formatBRL(calc.tierPremium.max)}
                      </span>
                    </button>
                  </div>

                  {/* Safety Alert + Stock Bottleneck + Produce Batch Button */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#E7DCD6] text-xs">
                    <div className="space-y-0.5 text-[#432724]/80">
                      <p className="font-medium inline-flex items-center gap-1.5">
                        {calc.safetyStatus !== "verde" && (
                          <AlertTriangle className="w-3.5 h-3.5 text-[#B81D38] shrink-0" />
                        )}
                        <span>{calc.safetyMessage}</span>
                      </p>
                      {calc.limitingIngredient && (
                        <p className="text-[11px] text-[#432724]/65">
                          Gargalo atual: <strong>{calc.limitingIngredient.name}</strong>{" "}
                          (em estoque: {calc.limitingIngredient.stockQty}
                          {calc.limitingIngredient.unit} · usa{" "}
                          {calc.limitingIngredient.neededPerBatch}
                          {calc.limitingIngredient.unit}/fornada)
                        </p>
                      )}
                    </div>

                    {recipe.ingredients.length > 0 && (
                      <button
                        type="button"
                        disabled={saving || (calc.possibleBatches ?? 0) <= 0}
                        onClick={() => void handleProduceBatch(recipe)}
                        className="min-h-[38px] px-3.5 rounded-xl bg-[#1E5631] disabled:opacity-40 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap active-press"
                      >
                        <ChefHat className="w-3.5 h-3.5" />
                        <span>Produzi 1 fornada (-estoque)</span>
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 2: ESTOQUE & INSUMOS */}
      {subTab === "estoque" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  "todos",
                  "um_superatacado",
                  "Fazenda & Base",
                  "Confeitaria & Atacadão",
                  "Embalagens & Festa",
                  "baixo",
                ] as const
              ).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setStockFilter(cat)}
                  className={`min-h-[38px] px-3 rounded-xl text-xs font-bold whitespace-nowrap transition-colors ${
                    stockFilter === cat
                      ? cat === "um_superatacado"
                        ? "bg-[#B81D38] text-white"
                        : "bg-[#1E5631] text-white"
                      : "bg-white border border-[#D8C9C1] text-[#432724]"
                  }`}
                >
                  {cat === "todos"
                    ? `Todos (${state.ingredients.length})`
                    : cat === "um_superatacado"
                      ? `Um Superatacado (${umOffersCount} · até 26/12)`
                      : cat === "baixo"
                        ? `Baixo / Zerado`
                        : cat}
                </button>
              ))}
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() =>
                  void persist(state, "Alterações de estoque salvas no Neon!")
                }
                disabled={saving}
                className="min-h-[40px] px-3.5 rounded-xl bg-[#1E5631] text-white text-xs font-bold whitespace-nowrap active-press"
              >
                {saving ? "Salvando..." : "Salvar estoque"}
              </button>
              <button
                type="button"
                onClick={() => setShowNewIng((v) => !v)}
                className="min-h-[40px] px-3.5 rounded-xl bg-[#B81D38] text-white text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap active-press"
              >
                <Plus className="w-4 h-4" />
                <span>Novo insumo</span>
              </button>
            </div>
          </div>

          {showNewIng && (
            <form
              onSubmit={handleCreateIngredient}
              className="rounded-2xl border-2 border-[#1E5631] bg-white p-4 space-y-3"
            >
              <h4 className="font-display font-extrabold text-base text-[#432724]">
                Adicionar insumo ou embalagem
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  type="text"
                  required
                  value={newIng.name}
                  onChange={(e) => setNewIng({ ...newIng, name: e.target.value })}
                  placeholder="Nome do insumo (ex.: Cacau 50%)"
                  className="sm:col-span-2 min-h-[42px] rounded-xl border border-[#D8C9C1] bg-[#FAF7F5] px-3 text-sm"
                />
                <select
                  value={newIng.category}
                  onChange={(e) =>
                    setNewIng({
                      ...newIng,
                      category: e.target.value as IngredientCategory,
                    })
                  }
                  className="min-h-[42px] rounded-xl border border-[#D8C9C1] bg-white px-3 text-xs font-bold"
                >
                  <option value="Fazenda & Base">Fazenda &amp; Base</option>
                  <option value="Confeitaria & Atacadão">
                    Confeitaria &amp; Atacadão
                  </option>
                  <option value="Embalagens & Festa">Embalagens &amp; Festa</option>
                </select>

                <input
                  type="number"
                  step="0.01"
                  required
                  value={newIng.packageSize}
                  onChange={(e) =>
                    setNewIng({ ...newIng, packageSize: e.target.value })
                  }
                  placeholder="Tamanho pacote (ex.: 1000)"
                  className="min-h-[42px] rounded-xl border border-[#D8C9C1] bg-[#FAF7F5] px-3 text-sm"
                />
                <select
                  value={newIng.unit}
                  onChange={(e) =>
                    setNewIng({
                      ...newIng,
                      unit: e.target.value as IngredientUnit,
                    })
                  }
                  className="min-h-[42px] rounded-xl border border-[#D8C9C1] bg-white px-3 text-xs font-bold"
                >
                  <option value="g">Gramas (g)</option>
                  <option value="ml">Mililitros (ml)</option>
                  <option value="unid">Unidades (unid)</option>
                  <option value="m">Metros (m)</option>
                </select>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={newIng.packagePrice}
                  onChange={(e) =>
                    setNewIng({ ...newIng, packagePrice: e.target.value })
                  }
                  placeholder="Preço pacote (R$)"
                  className="min-h-[42px] rounded-xl border border-[#D8C9C1] bg-[#FAF7F5] px-3 text-sm"
                />
                <input
                  type="number"
                  step="0.01"
                  value={newIng.stockQty}
                  onChange={(e) =>
                    setNewIng({ ...newIng, stockQty: e.target.value })
                  }
                  placeholder="Estoque atual"
                  className="min-h-[42px] rounded-xl border border-[#D8C9C1] bg-[#FAF7F5] px-3 text-sm"
                />
                <select
                  value={newIng.status}
                  onChange={(e) =>
                    setNewIng({
                      ...newIng,
                      status: e.target.value as IngredientStockStatus,
                    })
                  }
                  className="min-h-[42px] rounded-xl border border-[#D8C9C1] bg-white px-3 text-xs font-bold"
                >
                  <option value="comprado">Comprado (lança no financeiro)</option>
                  <option value="cotacao">Apenas cotação</option>
                  <option value="fazenda">Produção própria (Fazenda)</option>
                </select>
                <input
                  type="text"
                  value={newIng.supplier}
                  onChange={(e) =>
                    setNewIng({ ...newIng, supplier: e.target.value })
                  }
                  placeholder="Loja / fornecedor (opcional)"
                  className="min-h-[42px] rounded-xl border border-[#D8C9C1] bg-[#FAF7F5] px-3 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowNewIng(false)}
                  className="min-h-[40px] px-4 rounded-xl border border-[#D8C9C1] text-xs font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="min-h-[40px] px-5 rounded-xl bg-[#1E5631] text-white text-xs font-bold"
                >
                  Salvar insumo
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredIngredients.map((ing) => {
              const isLow = ing.stockQty <= ing.minStockQty;
              return (
                <div
                  key={ing.id}
                  className="rounded-2xl border border-[#E7DCD6] bg-white p-3.5 shadow-neubas-sm space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold text-[#5A2A45]">
                        {ing.category} ·{" "}
                        {ing.status === "fazenda"
                          ? "Fazenda"
                          : ing.status === "comprado"
                            ? "Comprado"
                            : "Cotação"}
                      </p>
                      <h4 className="font-display font-extrabold text-sm text-[#432724] leading-snug">
                        {ing.name}
                      </h4>
                      <p className="text-[11px] text-[#432724]/70 tabular-nums">
                        Embalagem: {ing.packageSize}
                        {ing.unit} · {formatUnitRate(ing)}
                      </p>
                      {(ing.regularPrice || ing.promoValidUntil || ing.supplier) && (
                        <p className="text-[11px] font-bold text-[#B81D38] mt-0.5 tabular-nums">
                          {ing.regularPrice ? (
                            <>
                              <span className="line-through text-[#432724]/50 font-normal mr-1">
                                {formatBRL(ing.regularPrice)}
                              </span>
                              <span>POR {formatBRL(ing.packagePrice)}</span>
                            </>
                          ) : null}
                          {ing.supplier ? (
                            <span className="text-[#432724]/70 font-medium">
                              {ing.regularPrice ? " · " : ""}
                              {ing.supplier}
                            </span>
                          ) : null}
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleRegisterPurchasePackage(ing)}
                      disabled={saving}
                      className="min-h-[36px] px-2.5 rounded-xl bg-[#F2F8F4] border border-[#1E5631]/30 text-[#1E5631] text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0 active-press"
                    >
                      <ShoppingCart className="w-3.5 h-3.5" />
                      <span>+1 pct</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <label className="space-y-0.5">
                      <span className="text-[10px] font-bold text-[#432724]/70">
                        Preço pacote (R$)
                      </span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={ing.packagePrice}
                        onChange={(e) =>
                          handleUpdateIngredientField(ing.id, {
                            packagePrice: Math.max(
                              0,
                              Number(e.target.value) || 0
                            ),
                          })
                        }
                        className="w-full min-h-[36px] rounded-lg border border-[#D8C9C1] bg-[#FAF7F5] px-2.5 font-bold tabular-nums"
                      />
                    </label>

                    <label className="space-y-0.5">
                      <span
                        className={`text-[10px] font-bold ${
                          isLow ? "text-[#B81D38]" : "text-[#1E5631]"
                        }`}
                      >
                        Estoque atual ({ing.unit}){isLow ? " · Baixo" : ""}
                      </span>
                      <input
                        type="number"
                        step="1"
                        min="0"
                        value={ing.stockQty}
                        onChange={(e) =>
                          handleUpdateIngredientField(ing.id, {
                            stockQty: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="w-full min-h-[36px] rounded-lg border border-[#D8C9C1] bg-[#FAF7F5] px-2.5 font-bold tabular-nums"
                      />
                    </label>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 3: FINANCEIRO & VISUALIZAÇÕES */}
      {subTab === "financeiro" && (
        <div className="space-y-5">
          {/* KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-2xl border border-[#E7DCD6] bg-white p-4 shadow-neubas-sm">
              <p className="text-xs font-bold text-[#1E5631] inline-flex items-center gap-1">
                <TrendingUp className="w-3.5 h-3.5" />
                <span>Ganhos totais</span>
              </p>
              <p className="font-display font-extrabold text-2xl text-[#432724] tabular-nums mt-1">
                {formatBRL(financeSummary.totalRevenue)}
              </p>
              <p className="text-[11px] text-[#432724]/65 mt-0.5 tabular-nums">
                Site: {formatBRL(ordersRev.totalRevenue)} ({ordersRev.totalOrders} ped.) · Feira: {formatBRL(financeSummary.manualSales)}
              </p>
            </div>

            <div className="rounded-2xl border border-[#E7DCD6] bg-white p-4 shadow-neubas-sm">
              <p className="text-xs font-bold text-[#B81D38] inline-flex items-center gap-1">
                <ShoppingCart className="w-3.5 h-3.5" />
                <span>Gastos totais</span>
              </p>
              <p className="font-display font-extrabold text-2xl text-[#432724] tabular-nums mt-1">
                {formatBRL(financeSummary.totalExpenses)}
              </p>
              <p className="text-[11px] text-[#432724]/65 mt-0.5 tabular-nums">
                Insumos {formatBRL(financeSummary.totalPurchases)} · Viagens {formatBRL(financeSummary.totalTrips)}
              </p>
            </div>

            <div className="rounded-2xl border border-[#E7DCD6] bg-white p-4 shadow-neubas-sm">
              <p className="text-xs font-bold text-[#432724] inline-flex items-center gap-1">
                <Wallet className="w-3.5 h-3.5" />
                <span>Saldo líquido</span>
              </p>
              <p
                className={`font-display font-extrabold text-2xl tabular-nums mt-1 ${
                  financeSummary.netBalance >= 0
                    ? "text-[#1E5631]"
                    : "text-[#B81D38]"
                }`}
              >
                {formatBRL(financeSummary.netBalance)}
              </p>
              <p className="text-[11px] text-[#432724]/65 mt-0.5">
                Entradas menos compras, combustível e ferramentas
              </p>
            </div>

            <div className="rounded-2xl border border-[#E7DCD6] bg-white p-4 shadow-neubas-sm">
              <p className="text-xs font-bold text-[#5A2A45] inline-flex items-center gap-1">
                <Eye className="w-3.5 h-3.5" />
                <span>Visitas no site</span>
              </p>
              <p className="font-display font-extrabold text-2xl text-[#432724] tabular-nums mt-1">
                {viewsStats ? viewsStats.last7Days : "—"}
              </p>
              <p className="text-[11px] text-[#432724]/65 mt-0.5 tabular-nums">
                Hoje: {viewsStats?.today ?? 0} · 30 dias: {viewsStats?.last30Days ?? 0} · Total: {viewsStats?.total ?? 0}
              </p>
            </div>
          </div>

          {/* Logistics & Amortization Panel */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <section className="rounded-2xl border border-[#E7DCD6] bg-white p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-[#9A6B16] inline-flex items-center gap-1.5">
                    <Truck className="w-4 h-4" />
                    <span>Logística Montanha-ES ↔ Pinheiros-ES</span>
                  </p>
                  <h4 className="font-display font-extrabold text-base text-[#432724]">
                    Meta de viagem &amp; combustível
                  </h4>
                </div>
                <button
                  type="button"
                  onClick={() => void handleQuickFuelTrip()}
                  className="min-h-[36px] px-3 rounded-xl bg-[#FAF7F5] border border-[#D8C9C1] hover:border-[#B81D38] text-xs font-bold text-[#432724] whitespace-nowrap active-press"
                >
                  + Lançar viagem ({formatBRL(state.tripFuelCost)})
                </button>
              </div>
              <ul className="space-y-1 text-xs text-[#432724]/85 tabular-nums">
                <li>
                  Custo por ida e volta (combustível):{" "}
                  <strong>{formatBRL(state.tripFuelCost)}</strong>
                </li>
                <li>
                  Ponto de equilíbrio da viagem (margem 40%):{" "}
                  <strong>{formatBRL(state.tripBreakEvenSales)}</strong> em vendas
                </li>
                <li>
                  Meta mínima por viagem:{" "}
                  <strong className="text-[#1E5631]">
                    {formatBRL(state.tripTargetSales)}+
                  </strong>
                </li>
              </ul>

              <div className="pt-2 border-t border-[#E7DCD6] space-y-1.5">
                <div className="flex justify-between text-xs font-bold">
                  <span>
                    Amortização das ferramentas ({formatBRL(state.initialToolsInvestment)})
                  </span>
                  <span className="tabular-nums text-[#1E5631]">
                    {financeSummary.toolsPaidPct}%
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-[#FAF7F5] border border-[#E7DCD6] overflow-hidden">
                  <div
                    className="h-full bg-[#1E5631] transition-all"
                    style={{ width: `${financeSummary.toolsPaidPct}%` }}
                  />
                </div>
              </div>
            </section>

            {/* 7-Day Pageviews Bar Breakdown */}
            <section className="rounded-2xl border border-[#E7DCD6] bg-white p-4 space-y-3">
              <div>
                <p className="text-xs font-bold text-[#5A2A45] inline-flex items-center gap-1.5">
                  <BarChart3 className="w-4 h-4" />
                  <span>Contador interno + Google Analytics</span>
                </p>
                <h4 className="font-display font-extrabold text-base text-[#432724]">
                  Visualizações dos últimos 7 dias
                </h4>
              </div>

              {viewsStats && viewsStats.dailySeries.length > 0 ? (
                <div className="grid grid-cols-7 gap-2 items-end h-28 pt-2">
                  {viewsStats.dailySeries.slice(-7).map((pt) => {
                    const maxV = Math.max(
                      1,
                      ...viewsStats.dailySeries.map((d) => d.views)
                    );
                    const pct = Math.max(10, Math.round((pt.views / maxV) * 100));
                    return (
                      <div
                        key={pt.day}
                        className="flex flex-col items-center gap-1 h-full justify-end"
                      >
                        <span className="text-[10px] font-bold text-[#432724] tabular-nums">
                          {pt.views}
                        </span>
                        <div
                          className="w-full max-w-[28px] rounded-t-lg bg-[#B81D38]"
                          style={{ height: `${pct}%` }}
                        />
                        <span className="text-[10px] text-[#432724]/65 tabular-nums">
                          {pt.day}
                        </span>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-[#432724]/70 py-4">
                  Assim que os clientes navegarem pela loja, o gráfico diário aparece aqui automaticamente. Você também pode colar seu ID do Google Analytics (G-XXXX) na aba <strong>Logo &amp; Frete</strong>.
                </p>
              )}
            </section>
          </div>

          {/* Add Manual Transaction (Expense or In-Person Sale) */}
          <form
            onSubmit={handleAddTransaction}
            className="rounded-2xl border border-[#E7DCD6] bg-white p-4 space-y-3"
          >
            <h4 className="font-display font-extrabold text-base text-[#432724]">
              Registrar gasto ou venda presencial (Feira / Balneário)
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <select
                value={txType}
                onChange={(e) => setTxType(e.target.value as FinanceTxType)}
                className="sm:col-span-3 min-h-[42px] rounded-xl border border-[#D8C9C1] bg-white px-3 text-xs font-bold"
              >
                <option value="compra">Saída · Compra insumos</option>
                <option value="venda_presencial">Entrada · Venda presencial</option>
                <option value="viagem">Saída · Combustível / Viagem</option>
                <option value="ferramenta">Saída · Ferramentas</option>
                <option value="outro">Saída · Outro gasto</option>
              </select>

              <input
                type="text"
                required
                value={txDesc}
                onChange={(e) => setTxDesc(e.target.value)}
                placeholder="Descrição (ex.: Venda domingo no Balneário)"
                className="sm:col-span-5 min-h-[42px] rounded-xl border border-[#D8C9C1] bg-[#FAF7F5] px-3 text-sm"
              />

              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={txAmount}
                onChange={(e) => setTxAmount(e.target.value)}
                placeholder="Valor (R$)"
                className="sm:col-span-2 min-h-[42px] rounded-xl border border-[#D8C9C1] bg-[#FAF7F5] px-3 text-sm font-bold tabular-nums"
              />

              <input
                type="date"
                value={txDate}
                onChange={(e) => setTxDate(e.target.value)}
                className="sm:col-span-2 min-h-[42px] rounded-xl border border-[#D8C9C1] bg-[#FAF7F5] px-2.5 text-xs tabular-nums"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="min-h-[42px] px-5 rounded-xl bg-[#B81D38] text-white text-xs font-bold active-press"
              >
                Lançar no financeiro
              </button>
            </div>
          </form>

          {/* Transaction Ledger */}
          <div className="rounded-2xl border border-[#E7DCD6] bg-white p-4 space-y-2.5">
            <h4 className="font-display font-extrabold text-base text-[#432724]">
              Extrato de lançamentos ({state.transactions.length})
            </h4>
            {state.transactions.length === 0 ? (
              <p className="text-xs text-[#432724]/70">
                Nenhum lançamento manual ainda.
              </p>
            ) : (
              <div className="divide-y divide-[#E7DCD6]">
                {state.transactions.map((tx) => {
                  const isIn = tx.type === "venda_presencial";
                  return (
                    <div
                      key={tx.id}
                      className="py-2.5 flex items-center justify-between gap-3 text-xs sm:text-sm"
                    >
                      <div className="min-w-0">
                        <p className="font-bold text-[#432724] truncate">
                          {tx.description}
                        </p>
                        <p className="text-[11px] text-[#432724]/65 tabular-nums">
                          {tx.date} ·{" "}
                          {isIn
                            ? "Venda presencial"
                            : tx.type === "viagem"
                              ? "Viagem / Combustível"
                              : tx.type === "ferramenta"
                                ? "Ferramenta"
                                : "Compra / Saída"}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`font-display font-extrabold tabular-nums ${
                            isIn ? "text-[#1E5631]" : "text-[#B81D38]"
                          }`}
                        >
                          {isIn ? "+" : "-"}
                          {formatBRL(tx.amount)}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            void persist(
                              {
                                ...state,
                                transactions: state.transactions.filter(
                                  (t) => t.id !== tx.id
                                ),
                              },
                              "Lançamento removido."
                            )
                          }
                          aria-label="Excluir lançamento"
                          className="w-8 h-8 rounded-lg border border-[#E7DCD6] text-[#432724]/50 hover:text-[#B81D38] flex items-center justify-center"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
