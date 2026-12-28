import {
  AlertTriangle,
  ArrowRightLeft,
  BarChart3,
  Calculator,
  Camera,
  Check,
  CheckCircle2,
  ChefHat,
  Eye,
  Link2,
  Loader2,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Search,
  ShoppingCart,
  Store,
  Tag,
  Target,
  Trash2,
  TrendingDown,
  TrendingUp,
  Truck,
  Upload,
  Wallet,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { formatBRL } from "../config/neubasConfig";
import {
  calculateRecipeMetrics,
  DEFAULT_FINANCE_STATE,
  ensureFinanceStateUpToDate,
  getIngredientUnitCost,
} from "../data/neubasPricingData";
import {
  isGooglePhotosShareUrl,
  isStoredMediaUrl,
  normalizeExternalMediaUrl,
} from "../services/mediaStore";
import {
  fetchAdminAnalyticsSummary,
  fetchAdminFinance,
  resolveExternalMediaLink,
  saveAdminFinance,
  uploadMediaAsset,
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
import type { Product } from "../types/neubas";
import {
  IngredientPhotoLightbox,
  IngredientPhotoThumb,
  PackagingVisualPicker,
} from "./PackagingVisualPicker";

const LOCAL_FINANCE_KEY = "neubas_admin_finance_backup_v1";
const AUTO_SYNC_STORE_KEY = "neubas_pricing_autosync_store_v1";

const MATCH_STOP_WORDS = new Set([
  "de",
  "da",
  "do",
  "das",
  "dos",
  "com",
  "e",
  "a",
  "o",
  "em",
  "para",
  "por",
  "un",
  "und",
  "unid",
  "unidade",
  "unidades",
  "c",
  "na",
  "no",
  "artesanal",
  "artesanais",
  "neubas",
]);

function normalizeMatchText(text: string): string {
  return String(text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenizeMatchText(text: string): string[] {
  return normalizeMatchText(text)
    .split(" ")
    .filter((token) => token.length >= 2 && !MATCH_STOP_WORDS.has(token));
}

function findSuggestedProductForRecipe(
  recipe: Pick<RecipeItem, "name" | "line">,
  products: Product[]
): Product | null {
  if (!products.length) return null;
  const recNorm = normalizeMatchText(recipe.name);
  if (!recNorm) return null;
  const recTokens = tokenizeMatchText(`${recipe.name} ${recipe.line}`);
  const recNameTokens = tokenizeMatchText(recipe.name);

  let bestProduct: Product | null = null;
  let bestScore = 0;

  for (const prod of products) {
    const prodNorm = normalizeMatchText(prod.name);
    if (!prodNorm) continue;

    if (recNorm === prodNorm) {
      return prod;
    }

    let score = 0;
    if (recNorm.includes(prodNorm) || prodNorm.includes(recNorm)) {
      const lenRatio =
        Math.min(recNorm.length, prodNorm.length) /
        Math.max(recNorm.length, prodNorm.length);
      score = Math.max(score, 0.72 + lenRatio * 0.25);
    }

    const prodTokens = tokenizeMatchText(`${prod.name} ${prod.category}`);
    const prodNameTokens = tokenizeMatchText(prod.name);
    if (recNameTokens.length > 0 && prodNameTokens.length > 0) {
      const prodSet = new Set(prodNameTokens);
      let exactOverlap = 0;
      let partialOverlap = 0;
      for (const tok of recNameTokens) {
        if (prodSet.has(tok)) {
          exactOverlap += 1;
        } else if (
          prodNameTokens.some(
            (pt) =>
              (pt.length >= 4 && tok.length >= 4 && (pt.startsWith(tok) || tok.startsWith(pt)))
          )
        ) {
          partialOverlap += 0.65;
        }
      }
      const unionSize = new Set([...recNameTokens, ...prodNameTokens]).size;
      const jaccard = unionSize > 0 ? (exactOverlap + partialOverlap) / unionSize : 0;
      const coverage =
        (exactOverlap + partialOverlap) /
        Math.max(1, Math.min(recNameTokens.length, prodNameTokens.length));
      score = Math.max(score, jaccard * 0.6 + coverage * 0.4);
    }

    // Slight bonus if category/line also shares tokens
    if (score > 0.3 && recTokens.length > 0 && prodTokens.length > 0) {
      const prodAllSet = new Set(prodTokens);
      const sharedAll = recTokens.filter((t) => prodAllSet.has(t)).length;
      score += Math.min(0.12, sharedAll * 0.03);
    }

    if (score > bestScore) {
      bestScore = score;
      bestProduct = prod;
    }
  }

  return bestScore >= 0.48 ? bestProduct : null;
}

interface RealStoreMetrics {
  storePrice: number;
  profit: number;
  marginPercent: number;
  status: "prejuizo" | "baixo" | "atencao" | "saudavel";
}

function computeRealStoreMetrics(
  storePrice: number,
  unitTotalCost: number
): RealStoreMetrics {
  const safePrice = Number(Math.max(0, storePrice).toFixed(2));
  const profit = Number((safePrice - unitTotalCost).toFixed(2));
  const marginPercent =
    safePrice > 0 ? Number(((profit / safePrice) * 100).toFixed(1)) : -100;
  let status: RealStoreMetrics["status"] = "saudavel";
  if (profit < 0) status = "prejuizo";
  else if (marginPercent < 55) status = "baixo";
  else if (marginPercent < 68) status = "atencao";

  return {
    storePrice: safePrice,
    profit,
    marginPercent,
    status,
  };
}

function loadAutoSyncPref(): boolean {
  try {
    const raw = localStorage.getItem(AUTO_SYNC_STORE_KEY);
    if (raw === null) return true;
    return raw === "true";
  } catch {
    return true;
  }
}

const INGREDIENT_CATEGORIES: IngredientCategory[] = [
  "Fazenda & Base",
  "Laticínios & Gorduras",
  "Confeitaria & Atacadão",
  "Embalagens & Festa",
];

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

function formatUnitRate(item: Pick<IngredientItem, "packageSize" | "packagePrice" | "unit">): string {
  const unitCost =
    item.packageSize > 0 ? item.packagePrice / item.packageSize : 0;
  if (item.unit === "g") return `${formatBRL(unitCost * 100)} / 100g`;
  if (item.unit === "ml") return `${formatBRL(unitCost * 100)} / 100ml`;
  if (item.unit === "m") return `${formatBRL(unitCost)} / m`;
  return `${formatBRL(unitCost)} / unid.`;
}

function parseNum(value: string, fallback = 0): number {
  const parsed = Number(String(value ?? "").replace(",", "."));
  return Number.isFinite(parsed) ? parsed : fallback;
}

interface IngredientDraft {
  id: string;
  name: string;
  category: IngredientCategory;
  packageSize: string;
  unit: IngredientUnit;
  packagePrice: string;
  regularPrice: string;
  stockQty: string;
  minStockQty: string;
  status: IngredientStockStatus;
  supplier: string;
  notes: string;
  imageUrl: string;
}

interface RecipeDraft {
  id: string;
  name: string;
  line: string;
  linkedProductId: string;
  yieldUnits: string;
  yieldLabel: string;
  packagingIngredientId: string;
  packagingQtyPerUnit: string;
  stickerUnitCost: string;
  stickerQtyPerUnit: string;
  extraPackagingCost: string;
  indirectPercent: string;
  currentPrice: string;
  notes: string;
  isCraftHourly: boolean;
  laborHours: string;
  hourlyRate: string;
  ingredients: { ingredientId: string; qty: string }[];
}

export interface AdminPricingFinanceProps {
  products?: Product[];
  onUpdateProduct?: (product: Product) => Promise<void>;
}

export function AdminPricingFinance({
  products = [],
  onUpdateProduct,
}: AdminPricingFinanceProps = {}) {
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

  // Storefront catalog price sync & profitability filter
  const [autoSyncToStore, setAutoSyncToStore] = useState<boolean>(() =>
    loadAutoSyncPref()
  );
  const [recipeHealthFilter, setRecipeHealthFilter] = useState<
    "todos" | "prejuizo" | "margem_baixa" | "divergente" | "sem_vinculo"
  >("todos");
  const [syncingProductId, setSyncingProductId] = useState<string | null>(null);
  const [syncingAllPrices, setSyncingAllPrices] = useState(false);
  const [showUnlinkedCatalog, setShowUnlinkedCatalog] = useState(false);

  // Recipe search, global sticker tool & editing
  const [recipeSearch, setRecipeSearch] = useState("");
  const [globalStickerPrice, setGlobalStickerPrice] = useState("0.30");
  const [editingRecipeId, setEditingRecipeId] = useState<string | null>(null);
  const [recipeDraft, setRecipeDraft] = useState<RecipeDraft | null>(null);

  // Stock filters, search, new ingredient form & inline editing
  const [stockSearch, setStockSearch] = useState("");
  const [stockFilter, setStockFilter] = useState<
    | "todos"
    | "comprados"
    | "possiveis_compras"
    | "um_superatacado"
    | IngredientCategory
    | "baixo"
  >("todos");
  const [editingIngId, setEditingIngId] = useState<string | null>(null);
  const [ingDraft, setIngDraft] = useState<IngredientDraft | null>(null);
  const [confirmDeleteIngId, setConfirmDeleteIngId] = useState<string | null>(
    null
  );
  const [uploadingIngPhotoId, setUploadingIngPhotoId] = useState<string | null>(
    null
  );
  const [uploadingDraftPhoto, setUploadingDraftPhoto] = useState(false);
  const [uploadingNewIngPhoto, setUploadingNewIngPhoto] = useState(false);
  const [photoUploadProgress, setPhotoUploadProgress] = useState(0);
  const [zoomIngredient, setZoomIngredient] = useState<IngredientItem | null>(
    null
  );
  const quickPhotoTargetIdRef = useRef<string | null>(null);
  const quickPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const draftPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const newIngPhotoInputRef = useRef<HTMLInputElement | null>(null);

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
    notes: string;
    imageUrl: string;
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
    notes: "",
    imageUrl: "",
  });

  // New recipe form
  const [showNewRecipe, setShowNewRecipe] = useState(false);
  const [newRec, setNewRec] = useState({
    name: "",
    line: "Cookies Artesanais",
    linkedProductId: "",
    yieldUnits: "8",
    yieldLabel: "pacotinhos",
    packagingIngredientId: "ing-saco-p3",
    packagingQtyPerUnit: "1",
    stickerUnitCost: "0.30",
    stickerQtyPerUnit: "1",
    extraPackagingCost: "0.00",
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
    window.setTimeout(() => setNotice(null), 4200);
  };

  const toggleAutoSyncToStore = (nextVal: boolean) => {
    setAutoSyncToStore(nextVal);
    try {
      localStorage.setItem(AUTO_SYNC_STORE_KEY, String(nextVal));
    } catch {
      // ignore storage errors
    }
    showNotice(
      nextVal
        ? "Sincronização automática ativada: alterar o preço de uma receita vinculada atualiza o produto na loja na hora."
        : "Modo simulação ativado: suas edições ficam só na precificação até você clicar em Aplicar na loja."
    );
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

  const sortedIngredientsForSelect = useMemo(
    () =>
      [...state.ingredients].sort((a, b) =>
        a.name.localeCompare(b.name, "pt-BR")
      ),
    [state.ingredients]
  );

  const packagingOptions = useMemo(() => {
    const allPkg = state.ingredients
      .filter((i) => i.category === "Embalagens & Festa")
      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    return {
      bought: allPkg.filter((i) => i.status === "comprado"),
      quotes: allPkg.filter((i) => i.status !== "comprado"),
      all: allPkg,
    };
  }, [state.ingredients]);

  const lowStockCount = useMemo(
    () =>
      state.ingredients.filter(
        (i) => i.status !== "cotacao" && i.stockQty <= i.minStockQty
      ).length,
    [state.ingredients]
  );

  const purchasedCount = useMemo(
    () => state.ingredients.filter((i) => i.status === "comprado").length,
    [state.ingredients]
  );

  const quoteCount = useMemo(
    () => state.ingredients.filter((i) => i.status === "cotacao").length,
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
    const q = stockSearch.trim().toLowerCase();
    return state.ingredients.filter((i) => {
      if (stockFilter === "comprados" && i.status !== "comprado") return false;
      if (stockFilter === "possiveis_compras" && i.status !== "cotacao")
        return false;
      if (
        stockFilter === "um_superatacado" &&
        !(i.supplier || "").toLowerCase().includes("um superatacado")
      ) {
        return false;
      }
      if (stockFilter === "baixo" && i.stockQty > i.minStockQty) return false;
      if (
        stockFilter !== "todos" &&
        stockFilter !== "comprados" &&
        stockFilter !== "possiveis_compras" &&
        stockFilter !== "um_superatacado" &&
        stockFilter !== "baixo" &&
        i.category !== stockFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        i.name.toLowerCase().includes(q) ||
        (i.supplier || "").toLowerCase().includes(q) ||
        (i.notes || "").toLowerCase().includes(q) ||
        i.category.toLowerCase().includes(q)
      );
    });
  }, [state.ingredients, stockFilter, stockSearch]);

  const productMap = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products]
  );

  const sortedCatalogProducts = useMemo(
    () =>
      [...products].sort((a, b) => a.name.localeCompare(b.name, "pt-BR")),
    [products]
  );

  const recipeStoreAnalysisMap = useMemo(() => {
    const map = new Map<
      string,
      {
        linkedProduct: Product | null;
        suggestedProduct: Product | null;
        realMetrics: RealStoreMetrics | null;
        suggestedMetrics: RealStoreMetrics | null;
        hasPriceDiff: boolean;
        unitTotalCost: number;
      }
    >();

    for (const r of state.recipes) {
      const calc = calculateRecipeMetrics(r, ingredientMap);
      const linkedProduct = r.linkedProductId
        ? productMap.get(r.linkedProductId) ?? null
        : null;
      const suggestedProduct = !linkedProduct
        ? findSuggestedProductForRecipe(r, products)
        : null;
      const realMetrics = linkedProduct
        ? computeRealStoreMetrics(linkedProduct.price, calc.unitTotalCost)
        : null;
      const suggestedMetrics =
        !linkedProduct && suggestedProduct
          ? computeRealStoreMetrics(suggestedProduct.price, calc.unitTotalCost)
          : null;
      const hasPriceDiff = Boolean(
        linkedProduct && Math.abs(r.currentPrice - linkedProduct.price) >= 0.01
      );

      map.set(r.id, {
        linkedProduct,
        suggestedProduct,
        realMetrics,
        suggestedMetrics,
        hasPriceDiff,
        unitTotalCost: calc.unitTotalCost,
      });
    }
    return map;
  }, [state.recipes, ingredientMap, productMap, products]);

  const storeHealthSummary = useMemo(() => {
    let linkedCount = 0;
    let lossCount = 0;
    let lowMarginCount = 0;
    let healthyCount = 0;
    let divergentCount = 0;
    let unlinkedRecipesCount = 0;
    let autoLinkableCount = 0;
    const linkedProductIds = new Set<string>();

    for (const r of state.recipes) {
      const info = recipeStoreAnalysisMap.get(r.id);
      if (!info) continue;
      if (info.linkedProduct && info.realMetrics) {
        linkedCount += 1;
        linkedProductIds.add(info.linkedProduct.id);
        if (info.realMetrics.status === "prejuizo") lossCount += 1;
        else if (info.realMetrics.status === "baixo") lowMarginCount += 1;
        else healthyCount += 1;
        if (info.hasPriceDiff) divergentCount += 1;
      } else {
        unlinkedRecipesCount += 1;
        if (info.suggestedProduct) autoLinkableCount += 1;
      }
    }

    const unlinkedCatalogProducts = sortedCatalogProducts.filter(
      (p) => !linkedProductIds.has(p.id)
    );

    return {
      linkedCount,
      lossCount,
      lowMarginCount,
      healthyCount,
      divergentCount,
      unlinkedRecipesCount,
      autoLinkableCount,
      unlinkedCatalogProducts,
    };
  }, [state.recipes, recipeStoreAnalysisMap, sortedCatalogProducts]);

  const filteredRecipes = useMemo(() => {
    const q = recipeSearch.trim().toLowerCase();
    return state.recipes.filter((r) => {
      const info = recipeStoreAnalysisMap.get(r.id);
      if (recipeHealthFilter === "prejuizo") {
        const metrics = info?.realMetrics ?? info?.suggestedMetrics;
        if (!metrics || metrics.status !== "prejuizo") return false;
      } else if (recipeHealthFilter === "margem_baixa") {
        const metrics = info?.realMetrics ?? info?.suggestedMetrics;
        if (!metrics || (metrics.status !== "baixo" && metrics.status !== "prejuizo")) {
          return false;
        }
      } else if (recipeHealthFilter === "divergente") {
        if (!info?.hasPriceDiff) return false;
      } else if (recipeHealthFilter === "sem_vinculo") {
        if (info?.linkedProduct) return false;
      }

      if (!q) return true;
      if (
        r.name.toLowerCase().includes(q) ||
        r.line.toLowerCase().includes(q) ||
        (r.notes || "").toLowerCase().includes(q) ||
        (info?.linkedProduct?.name.toLowerCase().includes(q) ?? false)
      ) {
        return true;
      }
      return r.ingredients.some((u) => {
        const ing = ingredientMap.get(u.ingredientId);
        return ing ? ing.name.toLowerCase().includes(q) : false;
      });
    });
  }, [
    state.recipes,
    recipeSearch,
    recipeHealthFilter,
    recipeStoreAnalysisMap,
    ingredientMap,
  ]);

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

    const sprintBudgetCap = 500;
    const sprintRevenueGoal = 2000;
    const sprintBudgetPct = Math.min(
      100,
      Math.round((totalPurchases / sprintBudgetCap) * 100)
    );
    const sprintRevenuePct = Math.min(
      100,
      Math.round((totalRevenue / sprintRevenueGoal) * 100)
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
      sprintBudgetCap,
      sprintRevenueGoal,
      sprintBudgetRemaining: Math.max(0, sprintBudgetCap - totalPurchases),
      sprintBudgetPct,
      sprintRevenuePct,
    };
  }, [state.transactions, state.initialToolsInvestment, ordersRev.totalRevenue]);

  // --- INGREDIENT ACTIONS ---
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

  const resolveIngredientImageUrlInput = async (
    raw: string
  ): Promise<string | undefined> => {
    const trimmed = raw.trim();
    if (!trimmed) return undefined;
    if (isStoredMediaUrl(trimmed)) return trimmed;
    if (isGooglePhotosShareUrl(trimmed)) {
      const resolved = await resolveExternalMediaLink(trimmed, "image");
      if (resolved.ok && resolved.url) return resolved.url;
      showNotice(
        resolved.error ||
          "Não foi possível converter o link do Google Fotos. Envie a foto direto do celular."
      );
      return undefined;
    }
    const normalized = normalizeExternalMediaUrl(trimmed, "image");
    if (!normalized) {
      showNotice("Link de foto inválido. Use um link HTTPS ou envie o arquivo.");
      return undefined;
    }
    return normalized;
  };

  const handleQuickUploadIngredientPhoto = async (
    ingredientId: string,
    file: File
  ) => {
    const target = state.ingredients.find((i) => i.id === ingredientId);
    if (!target) return;
    setUploadingIngPhotoId(ingredientId);
    setPhotoUploadProgress(10);
    try {
      const uploaded = await uploadMediaAsset(file, "image", (pct) =>
        setPhotoUploadProgress(pct)
      );
      const updatedIngredients = state.ingredients.map((item) =>
        item.id === ingredientId ? { ...item, imageUrl: uploaded.url } : item
      );
      setIngDraft((prev) =>
        prev && prev.id === ingredientId
          ? { ...prev, imageUrl: uploaded.url }
          : prev
      );
      await persist(
        { ...state, ingredients: updatedIngredients },
        `Foto de "${target.name}" salva!`
      );
    } catch (err) {
      showNotice(
        err instanceof Error
          ? err.message
          : "Não foi possível enviar a foto agora."
      );
    } finally {
      setUploadingIngPhotoId(null);
      setPhotoUploadProgress(0);
    }
  };

  const handleUploadDraftPhoto = async (file: File) => {
    setUploadingDraftPhoto(true);
    setPhotoUploadProgress(10);
    try {
      const uploaded = await uploadMediaAsset(file, "image", (pct) =>
        setPhotoUploadProgress(pct)
      );
      setIngDraft((prev) =>
        prev ? { ...prev, imageUrl: uploaded.url } : prev
      );
      showNotice("Foto carregada! Clique em Salvar para confirmar.");
    } catch (err) {
      showNotice(
        err instanceof Error
          ? err.message
          : "Não foi possível enviar a foto agora."
      );
    } finally {
      setUploadingDraftPhoto(false);
      setPhotoUploadProgress(0);
    }
  };

  const handleUploadNewIngPhoto = async (file: File) => {
    setUploadingNewIngPhoto(true);
    setPhotoUploadProgress(10);
    try {
      const uploaded = await uploadMediaAsset(file, "image", (pct) =>
        setPhotoUploadProgress(pct)
      );
      setNewIng((prev) => ({ ...prev, imageUrl: uploaded.url }));
      showNotice("Foto da embalagem anexada! Agora clique em Salvar insumo.");
    } catch (err) {
      showNotice(
        err instanceof Error
          ? err.message
          : "Não foi possível enviar a foto agora."
      );
    } finally {
      setUploadingNewIngPhoto(false);
      setPhotoUploadProgress(0);
    }
  };

  const startEditIngredient = (ing: IngredientItem) => {
    setEditingIngId(ing.id);
    setConfirmDeleteIngId(null);
    setIngDraft({
      id: ing.id,
      name: ing.name,
      category: ing.category,
      packageSize: String(ing.packageSize),
      unit: ing.unit,
      packagePrice: String(ing.packagePrice),
      regularPrice:
        ing.regularPrice !== undefined ? String(ing.regularPrice) : "",
      stockQty: String(ing.stockQty),
      minStockQty: String(ing.minStockQty),
      status: ing.status,
      supplier: ing.supplier ?? "",
      notes: ing.notes ?? "",
      imageUrl: ing.imageUrl ?? "",
    });
  };

  const handleSaveIngredientDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ingDraft || !ingDraft.name.trim()) return;
    const pkgSize = Math.max(0.01, parseNum(ingDraft.packageSize, 1));
    const pkgPrice = Math.max(0, parseNum(ingDraft.packagePrice, 0));
    const regPriceRaw = ingDraft.regularPrice.trim();
    const regPrice = regPriceRaw ? Math.max(0, parseNum(regPriceRaw, 0)) : undefined;
    const stock = Math.max(0, parseNum(ingDraft.stockQty, 0));
    const minStock = Math.max(0, parseNum(ingDraft.minStockQty, 0));
    const resolvedImageUrl = ingDraft.imageUrl.trim()
      ? await resolveIngredientImageUrlInput(ingDraft.imageUrl)
      : undefined;

    const updatedIngredients = state.ingredients.map((item) =>
      item.id === ingDraft.id
        ? {
            ...item,
            name: ingDraft.name.trim(),
            category: ingDraft.category,
            packageSize: pkgSize,
            unit: ingDraft.unit,
            packagePrice: Number(pkgPrice.toFixed(2)),
            regularPrice:
              regPrice && regPrice > 0 ? Number(regPrice.toFixed(2)) : undefined,
            stockQty: Number(stock.toFixed(2)),
            minStockQty: Number(minStock.toFixed(2)),
            status: ingDraft.status,
            supplier: ingDraft.supplier.trim() || undefined,
            notes: ingDraft.notes.trim() || undefined,
            imageUrl: resolvedImageUrl,
          }
        : item
    );

    await persist(
      { ...state, ingredients: updatedIngredients },
      `Insumo "${ingDraft.name.trim()}" atualizado!`
    );
    setEditingIngId(null);
    setIngDraft(null);
  };

  const handleDeleteIngredient = async (id: string, name: string) => {
    const nextIngredients = state.ingredients.filter((i) => i.id !== id);
    const nextRecipes = state.recipes.map((r) => ({
      ...r,
      ingredients: r.ingredients.filter((u) => u.ingredientId !== id),
    }));
    await persist(
      { ...state, ingredients: nextIngredients, recipes: nextRecipes },
      `Insumo "${name}" removido.`
    );
    setEditingIngId(null);
    setIngDraft(null);
    setConfirmDeleteIngId(null);
  };

  const handleCreateIngredient = async (e: React.FormEvent) => {
    e.preventDefault();
    const pkgSize = parseNum(newIng.packageSize, 0);
    const pkgPrice = parseNum(newIng.packagePrice, 0);
    const stock = parseNum(newIng.stockQty, 0);
    const minStock = parseNum(newIng.minStockQty, 0);
    if (!newIng.name.trim() || pkgSize <= 0) return;

    const resolvedImageUrl = newIng.imageUrl.trim()
      ? await resolveIngredientImageUrlInput(newIng.imageUrl)
      : undefined;

    const created: IngredientItem = {
      id: `ing-${Date.now().toString(36)}`,
      name: newIng.name.trim(),
      category: newIng.category,
      packageSize: pkgSize,
      unit: newIng.unit,
      packagePrice: Math.max(0, Number(pkgPrice.toFixed(2))),
      stockQty: Math.max(0, Number(stock.toFixed(2))),
      minStockQty: Math.max(0, Number(minStock.toFixed(2))),
      status: newIng.status,
      supplier: newIng.supplier.trim() || undefined,
      notes: newIng.notes.trim() || undefined,
      imageUrl: resolvedImageUrl,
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
      notes: "",
      imageUrl: "",
    });
    setShowNewIng(false);
  };

  // --- RECIPE ACTIONS ---
  const handleProduceBatch = async (recipe: RecipeItem) => {
    if (recipe.ingredients.length === 0 && !recipe.packagingIngredientId) return;
    const usageMap = new Map(
      recipe.ingredients.map((u) => [u.ingredientId, u.qty])
    );
    if (recipe.packagingIngredientId) {
      const pkgIng = ingredientMap.get(recipe.packagingIngredientId);
      if (pkgIng && pkgIng.status === "comprado") {
        const neededPkg =
          Math.max(0, recipe.packagingQtyPerUnit ?? 1) *
          Math.max(0.1, recipe.yieldUnits || 1);
        if (neededPkg > 0) {
          usageMap.set(
            pkgIng.id,
            (usageMap.get(pkgIng.id) ?? 0) + neededPkg
          );
        }
      }
    }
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

  const syncPriceToStoreProduct = async (
    product: Product,
    nextPrice: number
  ): Promise<boolean> => {
    if (!onUpdateProduct) return false;
    const safePrice = Number(Math.max(0, nextPrice).toFixed(2));
    setSyncingProductId(product.id);
    try {
      await onUpdateProduct({
        ...product,
        price: safePrice,
      });
      return true;
    } catch {
      return false;
    } finally {
      setSyncingProductId(null);
    }
  };

  const handleUpdateRecipePrice = async (
    id: string,
    nextPrice: number,
    options?: { forceSyncStore?: boolean; skipStoreSync?: boolean }
  ) => {
    const safePrice = Number(Math.max(0, nextPrice).toFixed(2));
    const targetRecipe = state.recipes.find((r) => r.id === id);
    const linkedProduct = targetRecipe?.linkedProductId
      ? productMap.get(targetRecipe.linkedProductId) ?? null
      : null;

    const nextRecipes = state.recipes.map((r) =>
      r.id === id ? { ...r, currentPrice: safePrice } : r
    );

    const shouldSyncStore =
      Boolean(linkedProduct && onUpdateProduct) &&
      !options?.skipStoreSync &&
      (options?.forceSyncStore ?? autoSyncToStore);

    if (shouldSyncStore && linkedProduct) {
      await persist({ ...state, recipes: nextRecipes });
      const synced = await syncPriceToStoreProduct(linkedProduct, safePrice);
      showNotice(
        synced
          ? `Preço de "${linkedProduct.name}" atualizado na loja para ${formatBRL(safePrice)}!`
          : `Preço salvo na precificação (${formatBRL(safePrice)}), mas não foi possível atualizar o catálogo agora.`
      );
      return;
    }

    await persist(
      { ...state, recipes: nextRecipes },
      linkedProduct
        ? `Simulação atualizada para ${formatBRL(safePrice)} (clique em "Aplicar na loja" para mudar o produto real).`
        : "Preço da receita atualizado!"
    );
  };

  const handleApplyRecipePriceToStore = async (
    recipe: RecipeItem,
    product: Product
  ) => {
    if (!onUpdateProduct) return;
    const safePrice = Number(Math.max(0, recipe.currentPrice).toFixed(2));
    const synced = await syncPriceToStoreProduct(product, safePrice);
    showNotice(
      synced
        ? `Preço real de "${product.name}" na loja atualizado para ${formatBRL(safePrice)}!`
        : `Erro ao atualizar "${product.name}" na loja. Tente novamente.`
    );
  };

  const handlePullStorePriceToRecipe = async (
    recipe: RecipeItem,
    product: Product
  ) => {
    await handleUpdateRecipePrice(recipe.id, product.price, {
      skipStoreSync: true,
    });
    showNotice(
      `Preço real da loja (${formatBRL(product.price)}) puxado para a ficha "${recipe.name}".`
    );
  };

  const handleLinkRecipeToProduct = async (
    recipeId: string,
    productId: string,
    pullPriceIfConfirmed?: boolean
  ) => {
    const product = productId ? productMap.get(productId) ?? null : null;
    const nextRecipes = state.recipes.map((r) => {
      if (r.id !== recipeId) return r;
      return {
        ...r,
        linkedProductId: product ? product.id : undefined,
        currentPrice:
          pullPriceIfConfirmed && product ? product.price : r.currentPrice,
      };
    });
    await persist(
      { ...state, recipes: nextRecipes },
      product
        ? `Receita vinculada ao produto "${product.name}" (${formatBRL(product.price)} na loja)!`
        : "Vínculo com produto da loja removido."
    );
  };

  const handleAutoLinkAllSuggested = async () => {
    let linkedNow = 0;
    const nextRecipes = state.recipes.map((r) => {
      if (r.linkedProductId && productMap.has(r.linkedProductId)) return r;
      const suggested = findSuggestedProductForRecipe(r, products);
      if (!suggested) return r;
      linkedNow += 1;
      return {
        ...r,
        linkedProductId: suggested.id,
      };
    });

    if (linkedNow === 0) {
      showNotice("Nenhuma nova correspondência automática encontrada.");
      return;
    }

    await persist(
      { ...state, recipes: nextRecipes },
      `${linkedNow} receita(s) vinculada(s) automaticamente aos produtos reais da loja!`
    );
  };

  const handleSyncAllDivergentPrices = async () => {
    if (!onUpdateProduct) return;
    const toSync: { recipe: RecipeItem; product: Product }[] = [];
    for (const r of state.recipes) {
      const info = recipeStoreAnalysisMap.get(r.id);
      if (info?.linkedProduct && info.hasPriceDiff) {
        toSync.push({ recipe: r, product: info.linkedProduct });
      }
    }
    if (toSync.length === 0) return;

    setSyncingAllPrices(true);
    let updatedCount = 0;
    try {
      for (const item of toSync) {
        const safePrice = Number(Math.max(0, item.recipe.currentPrice).toFixed(2));
        await onUpdateProduct({
          ...item.product,
          price: safePrice,
        });
        updatedCount += 1;
      }
      showNotice(
        `${updatedCount} produto(s) atualizado(s) na loja com os preços da precificação!`
      );
    } catch {
      showNotice(
        `Atualizados ${updatedCount} de ${toSync.length} produtos. Tente novamente para o restante.`
      );
    } finally {
      setSyncingAllPrices(false);
    }
  };

  const handleStartRecipeFromProduct = (product: Product) => {
    setNewRec({
      name: product.name,
      line: product.category || "Confeitaria",
      linkedProductId: product.id,
      yieldUnits: "8",
      yieldLabel: "unidades",
      packagingIngredientId: "ing-saco-p3",
      packagingQtyPerUnit: "1",
      stickerUnitCost: globalStickerPrice || "0.30",
      stickerQtyPerUnit: "1",
      extraPackagingCost: "0.00",
      indirectPercent: "12",
      currentPrice: Number(product.price || 0).toFixed(2),
      notes: "",
      isCraftHourly: false,
      laborHours: "2",
      hourlyRate: "20",
    });
    setShowNewRecipe(true);
    setShowUnlinkedCatalog(false);
  };

  const handleQuickPatchRecipe = async (
    id: string,
    patch: Partial<RecipeItem>,
    msg?: string
  ) => {
    const nextRecipes = state.recipes.map((r) => {
      if (r.id !== id) return r;
      const nextPkgId =
        patch.packagingIngredientId !== undefined
          ? patch.packagingIngredientId || undefined
          : r.packagingIngredientId;
      // Avoid double-counting if the chosen packaging was also listed inside ingredients
      const cleanedIngredients = nextPkgId
        ? r.ingredients.filter((u) => u.ingredientId !== nextPkgId)
        : r.ingredients;
      return {
        ...r,
        ...patch,
        packagingIngredientId: nextPkgId,
        ingredients: cleanedIngredients,
      };
    });
    await persist({ ...state, recipes: nextRecipes }, msg);
  };

  const handleApplyGlobalStickerPrice = async () => {
    const unitCost = Math.max(0, Number(parseNum(globalStickerPrice, 0).toFixed(2)));
    const nextRecipes = state.recipes.map((r) => ({
      ...r,
      stickerUnitCost: unitCost,
      stickerQtyPerUnit: r.stickerQtyPerUnit ?? 1,
    }));
    await persist(
      { ...state, recipes: nextRecipes },
      `Adesivo de ${formatBRL(unitCost)}/unid. aplicado em todas as ${nextRecipes.length} receitas!`
    );
  };

  const startEditRecipe = (recipe: RecipeItem) => {
    setEditingRecipeId(recipe.id);
    setRecipeDraft({
      id: recipe.id,
      name: recipe.name,
      line: recipe.line,
      linkedProductId: recipe.linkedProductId ?? "",
      yieldUnits: String(recipe.yieldUnits),
      yieldLabel: recipe.yieldLabel,
      packagingIngredientId: recipe.packagingIngredientId ?? "",
      packagingQtyPerUnit: String(recipe.packagingQtyPerUnit ?? 1),
      stickerUnitCost: String(recipe.stickerUnitCost ?? 0.3),
      stickerQtyPerUnit: String(recipe.stickerQtyPerUnit ?? 1),
      extraPackagingCost: String(recipe.extraPackagingCost),
      indirectPercent: String(recipe.indirectPercent),
      currentPrice: String(recipe.currentPrice),
      notes: recipe.notes ?? "",
      isCraftHourly: Boolean(recipe.isCraftHourly),
      laborHours: String(recipe.laborHours ?? 2),
      hourlyRate: String(recipe.hourlyRate ?? 20),
      ingredients: recipe.ingredients.map((u) => ({
        ingredientId: u.ingredientId,
        qty: String(u.qty),
      })),
    });
  };

  const buildRecipeFromDraft = (
    draft: RecipeDraft,
    base?: RecipeItem
  ): RecipeItem => {
    const pkgId = draft.packagingIngredientId || undefined;
    return {
      id: draft.id,
      name: draft.name.trim() || base?.name || "Receita",
      line: draft.line.trim() || "Confeitaria",
      linkedProductId: draft.linkedProductId || undefined,
      yieldUnits: Math.max(0.1, parseNum(draft.yieldUnits, 1)),
      yieldLabel: draft.yieldLabel.trim() || "unidades",
      packagingIngredientId: pkgId,
      packagingQtyPerUnit: pkgId
        ? Math.max(0, parseNum(draft.packagingQtyPerUnit, 1))
        : undefined,
      stickerUnitCost: Math.max(
        0,
        Number(parseNum(draft.stickerUnitCost, 0).toFixed(2))
      ),
      stickerQtyPerUnit: Math.max(0, parseNum(draft.stickerQtyPerUnit, 0)),
      ingredients: draft.ingredients
        .map((row) => ({
          ingredientId: row.ingredientId,
          qty: Math.max(0, parseNum(row.qty, 0)),
        }))
        .filter(
          (row) => row.ingredientId && row.qty > 0 && row.ingredientId !== pkgId
        ),
      extraPackagingCost: Math.max(0, parseNum(draft.extraPackagingCost, 0)),
      indirectPercent: Math.max(0, parseNum(draft.indirectPercent, 12)),
      isCraftHourly: draft.isCraftHourly,
      laborHours: draft.isCraftHourly
        ? Math.max(0, parseNum(draft.laborHours, 0))
        : undefined,
      hourlyRate: draft.isCraftHourly
        ? Math.max(0, parseNum(draft.hourlyRate, 20))
        : undefined,
      currentPrice: Math.max(
        0,
        Number(parseNum(draft.currentPrice, 0).toFixed(2))
      ),
      recommendedTier: base?.recommendedTier ?? "padrao",
      notes: draft.notes.trim() || undefined,
    };
  };

  const handleSaveRecipeDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recipeDraft || !recipeDraft.name.trim()) return;
    const prevRecipe = state.recipes.find((r) => r.id === recipeDraft.id);
    const updatedRecipe = buildRecipeFromDraft(recipeDraft, prevRecipe);
    const nextRecipes = state.recipes.map((r) =>
      r.id === recipeDraft.id ? updatedRecipe : r
    );

    const linkedProduct = updatedRecipe.linkedProductId
      ? productMap.get(updatedRecipe.linkedProductId) ?? null
      : null;
    const priceChangedFromStore =
      linkedProduct &&
      Math.abs(updatedRecipe.currentPrice - linkedProduct.price) >= 0.01;

    if (autoSyncToStore && linkedProduct && priceChangedFromStore && onUpdateProduct) {
      await persist({ ...state, recipes: nextRecipes });
      const synced = await syncPriceToStoreProduct(
        linkedProduct,
        updatedRecipe.currentPrice
      );
      showNotice(
        synced
          ? `Receita salva e preço de "${linkedProduct.name}" atualizado na loja para ${formatBRL(updatedRecipe.currentPrice)}!`
          : `Receita "${updatedRecipe.name}" salva!`
      );
    } else {
      await persist(
        { ...state, recipes: nextRecipes },
        `Receita "${recipeDraft.name.trim()}" atualizada!`
      );
    }
    setEditingRecipeId(null);
    setRecipeDraft(null);
  };

  const handleCreateRecipe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRec.name.trim()) return;
    const pkgId = newRec.packagingIngredientId || undefined;
    const linkedId = newRec.linkedProductId || undefined;
    const created: RecipeItem = {
      id: `rec-${Date.now().toString(36)}`,
      name: newRec.name.trim(),
      line: newRec.line.trim() || "Confeitaria",
      linkedProductId: linkedId,
      yieldUnits: Math.max(0.5, parseNum(newRec.yieldUnits, 1)),
      yieldLabel: newRec.yieldLabel.trim() || "unidades",
      packagingIngredientId: pkgId,
      packagingQtyPerUnit: pkgId
        ? Math.max(0, parseNum(newRec.packagingQtyPerUnit, 1))
        : undefined,
      stickerUnitCost: Math.max(
        0,
        Number(parseNum(newRec.stickerUnitCost, 0).toFixed(2))
      ),
      stickerQtyPerUnit: Math.max(0, parseNum(newRec.stickerQtyPerUnit, 1)),
      ingredients: newRecIngs
        .map((row) => ({
          ingredientId: row.ingredientId,
          qty: parseNum(row.qty, 0),
        }))
        .filter(
          (row) => row.ingredientId && row.qty > 0 && row.ingredientId !== pkgId
        ),
      extraPackagingCost: Math.max(0, parseNum(newRec.extraPackagingCost, 0)),
      indirectPercent: Math.max(0, parseNum(newRec.indirectPercent, 12)),
      isCraftHourly: newRec.isCraftHourly,
      laborHours: newRec.isCraftHourly
        ? Math.max(0, parseNum(newRec.laborHours, 0))
        : undefined,
      hourlyRate: newRec.isCraftHourly
        ? Math.max(0, parseNum(newRec.hourlyRate, 20))
        : undefined,
      currentPrice: Math.max(0, parseNum(newRec.currentPrice, 10)),
      recommendedTier: "padrao",
      notes: newRec.notes.trim() || undefined,
    };

    const linkedProduct = linkedId ? productMap.get(linkedId) ?? null : null;
    if (
      autoSyncToStore &&
      linkedProduct &&
      onUpdateProduct &&
      Math.abs(created.currentPrice - linkedProduct.price) >= 0.01
    ) {
      await persist({ ...state, recipes: [created, ...state.recipes] });
      const synced = await syncPriceToStoreProduct(
        linkedProduct,
        created.currentPrice
      );
      showNotice(
        synced
          ? `Receita "${created.name}" criada e preço de "${linkedProduct.name}" atualizado na loja para ${formatBRL(created.currentPrice)}!`
          : `Receita "${created.name}" adicionada à calculadora!`
      );
    } else {
      await persist(
        { ...state, recipes: [created, ...state.recipes] },
        `Receita "${created.name}" adicionada à calculadora!`
      );
    }

    setShowNewRecipe(false);
    setNewRec({
      name: "",
      line: "Cookies Artesanais",
      linkedProductId: "",
      yieldUnits: "8",
      yieldLabel: "pacotinhos",
      packagingIngredientId: "ing-saco-p3",
      packagingQtyPerUnit: "1",
      stickerUnitCost: globalStickerPrice || "0.30",
      stickerQtyPerUnit: "1",
      extraPackagingCost: "0.00",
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
    const amt = parseNum(txAmount, 0);
    if (!txDesc.trim() || amt <= 0) return;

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
            Base atualizada 21/12/2026 · Montanha-ES ↔ Pinheiros-ES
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
            Insumos &amp; Estoque ({state.ingredients.length})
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
          <span className="truncate">Financeiro &amp; Sprint</span>
        </button>
      </div>

      {/* TAB 1: PRECIFICAÇÃO & CAPACIDADE DE PRODUÇÃO */}
      {subTab === "receitas" && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-[#E7DCD6] bg-white p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs text-[#432724]/85 space-y-1">
                <p className="font-display font-extrabold text-sm text-[#432724]">
                  Calculadora Real: Ingredientes + Embalagem + Adesivo + 12% Gás/Luz
                </p>
                <p>
                  Escolha em cada receita qualquer <strong>embalagem já comprada ou possível compra (cotação)</strong> e o custo do <strong>adesivo/etiqueta</strong> para descobrir o preço real antes mesmo de comprar!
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

            {/* Auto-Sync Storefront Price Switch */}
            <div className="pt-2.5 border-t border-[#E7DCD6] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
              <div className="flex items-start sm:items-center gap-2 text-[#432724]">
                <Store className="w-4 h-4 text-[#1E5631] shrink-0 mt-0.5 sm:mt-0" />
                <span>
                  <strong>Atualizar preço real na loja automaticamente:</strong>{" "}
                  {autoSyncToStore
                    ? "ao mudar o preço ou clicar numa faixa de uma receita vinculada, o produto real na loja muda na hora."
                    : "desligado (modo simulação) — você testa valores aqui e só altera a loja quando clicar em Aplicar na loja."}
                </span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={autoSyncToStore}
                onClick={() => toggleAutoSyncToStore(!autoSyncToStore)}
                className={`min-h-[36px] px-3.5 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-colors active-press ${
                  autoSyncToStore
                    ? "border-[#1E5631] bg-[#1E5631] text-white"
                    : "border-[#D8C9C1] bg-[#FAF7F5] text-[#432724]"
                }`}
              >
                <ArrowRightLeft className="w-3.5 h-3.5" />
                <span>{autoSyncToStore ? "Sincronia automática: LIGADA" : "Modo simulação (manual)"}</span>
              </button>
            </div>

            {/* Global Sticker Cost Quick Bar */}
            <div className="pt-2.5 border-t border-[#E7DCD6] flex flex-wrap items-center justify-between gap-2.5 text-xs">
              <div className="flex items-center gap-2 text-[#432724]">
                <Tag className="w-4 h-4 text-[#B81D38] shrink-0" />
                <span>
                  <strong>Adesivo / Etiqueta padrão:</strong> informe quanto sai cada adesivo (mesmo antes de mandar imprimir) para simular em todas as receitas:
                </span>
              </div>
              <div className="flex items-center gap-2">
                <div className="relative">
                  <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-bold text-[#432724]/60">
                    R$
                  </span>
                  <input
                    type="number"
                    step="0.05"
                    min="0"
                    value={globalStickerPrice}
                    onChange={(e) => setGlobalStickerPrice(e.target.value)}
                    aria-label="Valor padrão do adesivo por unidade"
                    className="w-24 min-h-[36px] rounded-lg border border-[#D8C9C1] bg-[#FAF7F5] pl-8 pr-2 text-right font-bold tabular-nums"
                  />
                </div>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleApplyGlobalStickerPrice()}
                  className="min-h-[36px] px-3 rounded-lg bg-[#432724] text-white text-xs font-bold whitespace-nowrap active-press"
                >
                  Aplicar em todas
                </button>
              </div>
            </div>
          </div>

          {/* Live Storefront Profitability Overview Card */}
          {products.length > 0 && (
            <div className="rounded-2xl border border-[#E7DCD6] bg-white p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] font-bold text-[#1E5631] inline-flex items-center gap-1.5">
                    <Store className="w-3.5 h-3.5" />
                    <span>Raio-X do Lucro Real na Loja</span>
                  </p>
                  <p className="text-xs text-[#432724]/75">
                    Comparando o custo real (CTU) com o <strong>preço real</strong> que está publicado no seu cardápio agora ({storeHealthSummary.linkedCount} de {state.recipes.length} receitas vinculadas).
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {storeHealthSummary.autoLinkableCount > 0 && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleAutoLinkAllSuggested()}
                      className="min-h-[36px] px-3 rounded-xl bg-[#1E5631] text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap active-press"
                    >
                      <Link2 className="w-3.5 h-3.5" />
                      <span>
                        Vincular {storeHealthSummary.autoLinkableCount} automaticamente
                      </span>
                    </button>
                  )}

                  {storeHealthSummary.divergentCount > 0 && onUpdateProduct && (
                    <button
                      type="button"
                      disabled={syncingAllPrices}
                      onClick={() => void handleSyncAllDivergentPrices()}
                      className="min-h-[36px] px-3 rounded-xl bg-[#B81D38] text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap active-press"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${syncingAllPrices ? "animate-spin" : ""}`}
                      />
                      <span>
                        {syncingAllPrices
                          ? "Atualizando loja..."
                          : `Aplicar ${storeHealthSummary.divergentCount} preço(s) na loja`}
                      </span>
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setRecipeHealthFilter("todos")}
                  className={`rounded-xl border p-2.5 text-left transition-colors ${
                    recipeHealthFilter === "todos"
                      ? "border-[#432724] bg-[#432724] text-white"
                      : "border-[#E7DCD6] bg-[#FAF7F5] text-[#432724] hover:border-[#432724]/50"
                  }`}
                >
                  <span className="block text-[11px] opacity-80">Todas as receitas</span>
                  <strong className="font-display text-base tabular-nums">
                    {state.recipes.length}
                  </strong>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setRecipeHealthFilter((f) =>
                      f === "prejuizo" ? "todos" : "prejuizo"
                    )
                  }
                  className={`rounded-xl border p-2.5 text-left transition-colors ${
                    recipeHealthFilter === "prejuizo"
                      ? "border-[#B81D38] bg-[#B81D38] text-white"
                      : storeHealthSummary.lossCount > 0
                        ? "border-[#B81D38]/40 bg-[#B81D38]/8 text-[#B81D38]"
                        : "border-[#E7DCD6] bg-[#FAF7F5] text-[#432724]"
                  }`}
                >
                  <span className="block text-[11px] font-bold">Em prejuízo na loja</span>
                  <strong className="font-display text-base tabular-nums">
                    {storeHealthSummary.lossCount}
                  </strong>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setRecipeHealthFilter((f) =>
                      f === "margem_baixa" ? "todos" : "margem_baixa"
                    )
                  }
                  className={`rounded-xl border p-2.5 text-left transition-colors ${
                    recipeHealthFilter === "margem_baixa"
                      ? "border-[#9A6B16] bg-[#9A6B16] text-white"
                      : storeHealthSummary.lowMarginCount > 0
                        ? "border-[#C89B3C]/50 bg-[#FFFBEB] text-[#9A6B16]"
                        : "border-[#E7DCD6] bg-[#FAF7F5] text-[#432724]"
                  }`}
                >
                  <span className="block text-[11px] font-bold">Margem &lt; 55%</span>
                  <strong className="font-display text-base tabular-nums">
                    {storeHealthSummary.lowMarginCount}
                  </strong>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setRecipeHealthFilter((f) =>
                      f === "divergente" ? "todos" : "divergente"
                    )
                  }
                  className={`rounded-xl border p-2.5 text-left transition-colors ${
                    recipeHealthFilter === "divergente"
                      ? "border-[#5A2A45] bg-[#5A2A45] text-white"
                      : storeHealthSummary.divergentCount > 0
                        ? "border-[#5A2A45]/35 bg-[#5A2A45]/8 text-[#5A2A45]"
                        : "border-[#E7DCD6] bg-[#FAF7F5] text-[#432724]"
                  }`}
                >
                  <span className="block text-[11px] font-bold">Preço diferente na loja</span>
                  <strong className="font-display text-base tabular-nums">
                    {storeHealthSummary.divergentCount}
                  </strong>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setRecipeHealthFilter((f) =>
                      f === "sem_vinculo" ? "todos" : "sem_vinculo"
                    )
                  }
                  className={`col-span-2 sm:col-span-1 rounded-xl border p-2.5 text-left transition-colors ${
                    recipeHealthFilter === "sem_vinculo"
                      ? "border-[#432724] bg-[#432724] text-white"
                      : "border-[#E7DCD6] bg-[#FAF7F5] text-[#432724]"
                  }`}
                >
                  <span className="block text-[11px] font-bold">Sem vínculo</span>
                  <strong className="font-display text-base tabular-nums">
                    {storeHealthSummary.unlinkedRecipesCount}
                  </strong>
                </button>
              </div>

              {storeHealthSummary.unlinkedCatalogProducts.length > 0 && (
                <div className="pt-2 border-t border-[#E7DCD6]">
                  <button
                    type="button"
                    onClick={() => setShowUnlinkedCatalog((v) => !v)}
                    className="text-xs font-bold text-[#5A2A45] hover:underline inline-flex items-center gap-1.5"
                  >
                    <Store className="w-3.5 h-3.5" />
                    <span>
                      {showUnlinkedCatalog ? "Ocultar" : "Ver"}{" "}
                      {storeHealthSummary.unlinkedCatalogProducts.length} produto(s) da loja ainda sem ficha de precificação
                    </span>
                  </button>

                  {showUnlinkedCatalog && (
                    <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {storeHealthSummary.unlinkedCatalogProducts.map((prod) => (
                        <div
                          key={prod.id}
                          className="rounded-xl border border-[#E7DCD6] bg-[#FAF7F5] px-3 py-2 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-bold text-[#432724] truncate">
                              {prod.name}
                            </p>
                            <p className="text-[11px] text-[#432724]/70 tabular-nums">
                              Na loja: <strong>{formatBRL(prod.price)}</strong>
                              {prod.visible === false ? " · (Oculto)" : ""}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleStartRecipeFromProduct(prod)}
                            className="min-h-[32px] px-2.5 rounded-lg bg-[#B81D38] text-white text-[11px] font-bold whitespace-nowrap shrink-0 active-press"
                          >
                            + Precificar
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Recipe Search Bar */}
          <div className="relative">
            <Search className="w-4 h-4 text-[#432724]/45 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={recipeSearch}
              onChange={(e) => setRecipeSearch(e.target.value)}
              placeholder="Buscar receita, produto da loja, linha ou ingrediente..."
              className="w-full min-h-[42px] rounded-xl border border-[#D8C9C1] bg-white pl-10 pr-3 text-sm text-[#432724]"
            />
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
                {sortedCatalogProducts.length > 0 && (
                  <label className="sm:col-span-2 space-y-1 text-xs">
                    <span className="font-bold text-[#1E5631] inline-flex items-center gap-1.5">
                      <Store className="w-3.5 h-3.5" />
                      <span>Vincular a um produto real da loja (opcional)</span>
                    </span>
                    <select
                      value={newRec.linkedProductId}
                      onChange={(e) => {
                        const prodId = e.target.value;
                        const prod = prodId ? productMap.get(prodId) : undefined;
                        setNewRec((prev) => ({
                          ...prev,
                          linkedProductId: prodId,
                          name:
                            prod && !prev.name.trim() ? prod.name : prev.name,
                          line:
                            prod && prev.line === "Cookies Artesanais"
                              ? prod.category || prev.line
                              : prev.line,
                          currentPrice: prod
                            ? Number(prod.price || 0).toFixed(2)
                            : prev.currentPrice,
                        }));
                      }}
                      className="w-full min-h-[42px] rounded-xl border border-[#1E5631]/40 bg-[#F2F8F4]/50 px-3 text-xs font-bold text-[#432724]"
                    >
                      <option value="">Sem vínculo com produto da loja por enquanto</option>
                      {sortedCatalogProducts.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} — {formatBRL(p.price)} na loja
                          {p.visible === false ? " (Oculto)" : ""}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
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
                <div className="sm:col-span-2">
                  <PackagingVisualPicker
                    value={newRec.packagingIngredientId}
                    bought={packagingOptions.bought}
                    quotes={packagingOptions.quotes}
                    emptyLabel="Sem embalagem cadastrada (usar só extra)"
                    onChange={(nextPkgId) =>
                      setNewRec({
                        ...newRec,
                        packagingIngredientId: nextPkgId,
                      })
                    }
                    onUploadPhoto={handleQuickUploadIngredientPhoto}
                    uploadingIngredientId={uploadingIngPhotoId}
                  />
                </div>
                <input
                  type="number"
                  step="0.05"
                  min="0"
                  value={newRec.stickerUnitCost}
                  onChange={(e) =>
                    setNewRec({ ...newRec, stickerUnitCost: e.target.value })
                  }
                  placeholder="Custo do adesivo por unid. (R$)"
                  className="min-h-[42px] rounded-xl border border-[#D8C9C1] bg-[#FAF7F5] px-3 text-sm"
                />
                <input
                  type="number"
                  step="1"
                  min="0"
                  value={newRec.stickerQtyPerUnit}
                  onChange={(e) =>
                    setNewRec({ ...newRec, stickerQtyPerUnit: e.target.value })
                  }
                  placeholder="Qtd. de adesivos por unidade"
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
                  placeholder="Outros extras de embalagem/unid. (R$)"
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
                <span>
                  Peça artesanal por hora (ex.: Crochê — soma horas × valor/hora)
                </span>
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
                      {sortedIngredientsForSelect.map((ing) => (
                        <option key={ing.id} value={ing.id}>
                          {ing.name} ({ing.unit} · {formatBRL(ing.packagePrice)})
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
                        ingredientId: sortedIngredientsForSelect[0]?.id ?? "",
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
            {filteredRecipes.length === 0 && (
              <div className="rounded-2xl border border-[#E7DCD6] bg-white p-6 text-center space-y-2">
                <p className="font-display font-extrabold text-sm text-[#432724]">
                  {recipeHealthFilter === "prejuizo"
                    ? "Boa notícia: nenhuma receita vinculada está dando prejuízo na loja!"
                    : "Nenhuma receita encontrada com esse filtro."}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setRecipeHealthFilter("todos");
                    setRecipeSearch("");
                  }}
                  className="min-h-[36px] px-4 rounded-xl bg-[#432724] text-white text-xs font-bold"
                >
                  Mostrar todas as receitas
                </button>
              </div>
            )}
            {filteredRecipes.map((recipe) => {
              const isEditingThis =
                editingRecipeId === recipe.id && recipeDraft !== null;
              const liveRecipeForCalc = isEditingThis
                ? buildRecipeFromDraft(recipeDraft, recipe)
                : recipe;
              const calc = calculateRecipeMetrics(
                liveRecipeForCalc,
                ingredientMap
              );
              const storeInfo = recipeStoreAnalysisMap.get(recipe.id);
              const linkedProduct = liveRecipeForCalc.linkedProductId
                ? productMap.get(liveRecipeForCalc.linkedProductId) ?? null
                : null;
              const suggestedProduct = !linkedProduct
                ? storeInfo?.suggestedProduct ?? null
                : null;
              const liveRealMetrics = linkedProduct
                ? computeRealStoreMetrics(linkedProduct.price, calc.unitTotalCost)
                : null;
              const suggestedMetrics =
                !linkedProduct && suggestedProduct
                  ? computeRealStoreMetrics(
                      suggestedProduct.price,
                      calc.unitTotalCost
                    )
                  : null;
              const hasPriceDiff = Boolean(
                linkedProduct &&
                  Math.abs(liveRecipeForCalc.currentPrice - linkedProduct.price) >=
                    0.01
              );
              const isSyncingThisProduct =
                Boolean(linkedProduct) && syncingProductId === linkedProduct?.id;
              const statusColors =
                calc.safetyStatus === "verde"
                  ? "text-[#1E5631] bg-[#F2F8F4] border-[#1E5631]/25"
                  : calc.safetyStatus === "amarelo"
                    ? "text-[#9A6B16] bg-[#FFFBEB] border-[#C89B3C]/40"
                    : "text-[#B81D38] bg-[#B81D38]/8 border-[#B81D38]/30";

              return (
                <article
                  key={recipe.id}
                  className={`rounded-2xl border bg-white p-4 shadow-neubas-sm space-y-3 ${
                    isEditingThis
                      ? "border-2 border-[#B81D38]"
                      : liveRealMetrics?.status === "prejuizo"
                        ? "border-2 border-[#B81D38]/75"
                        : "border-[#E7DCD6]"
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold text-[#5A2A45]">
                        {recipe.line} · Rende {recipe.yieldUnits}{" "}
                        {recipe.yieldLabel}
                      </p>
                      <h4 className="font-display font-extrabold text-base sm:text-lg text-[#432724]">
                        {recipe.name}
                      </h4>
                      {recipe.notes && !isEditingThis && (
                        <p className="text-[11px] text-[#432724]/70 mt-0.5">
                          {recipe.notes}
                        </p>
                      )}
                    </div>

                    <div className="flex items-end gap-2">
                      {!isEditingThis && (
                        <div className="text-right">
                          <span className="block text-[10px] font-bold text-[#432724]/65">
                            {linkedProduct && autoSyncToStore
                              ? "Preço (atualiza loja)"
                              : "Preço simulado"}
                          </span>
                          <input
                            type="number"
                            step="0.10"
                            min="0"
                            key={`${recipe.id}-${recipe.currentPrice}`}
                            defaultValue={recipe.currentPrice}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.currentTarget.blur();
                              }
                            }}
                            onBlur={(e) => {
                              const val = parseNum(e.target.value, -1);
                              if (val >= 0 && val !== recipe.currentPrice) {
                                void handleUpdateRecipePrice(recipe.id, val);
                              }
                            }}
                            aria-label={`Preço de ${recipe.name}`}
                            className="w-24 min-h-[36px] rounded-lg border border-[#D8C9C1] bg-[#FAF7F5] px-2 text-right font-display font-extrabold text-sm text-[#B81D38] tabular-nums"
                          />
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          if (isEditingThis) {
                            setEditingRecipeId(null);
                            setRecipeDraft(null);
                          } else {
                            startEditRecipe(recipe);
                          }
                        }}
                        className={`min-h-[36px] px-3 rounded-lg border text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap active-press ${
                          isEditingThis
                            ? "border-[#432724] bg-[#432724] text-white"
                            : "border-[#D8C9C1] bg-[#FAF7F5] text-[#432724] hover:border-[#B81D38]"
                        }`}
                      >
                        {isEditingThis ? (
                          <>
                            <X className="w-3.5 h-3.5" />
                            <span>Fechar</span>
                          </>
                        ) : (
                          <>
                            <Pencil className="w-3.5 h-3.5" />
                            <span>Editar receita</span>
                          </>
                        )}
                      </button>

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

                  {/* Storefront Real Product Link & Live Profit / Loss Panel */}
                  {sortedCatalogProducts.length > 0 && !isEditingThis && (
                    <div
                      className={`rounded-xl border p-3 space-y-2.5 text-xs ${
                        liveRealMetrics?.status === "prejuizo"
                          ? "border-[#B81D38]/55 bg-[#B81D38]/6"
                          : liveRealMetrics?.status === "baixo"
                            ? "border-[#C89B3C]/55 bg-[#FFFBEB]"
                            : linkedProduct
                              ? "border-[#1E5631]/30 bg-[#F2F8F4]/70"
                              : "border-dashed border-[#D8C9C1] bg-[#FAF7F5]/70"
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <label className="flex-1 flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2 min-w-0">
                          <span className="text-[11px] font-bold text-[#432724] inline-flex items-center gap-1.5 whitespace-nowrap">
                            <Store className="w-3.5 h-3.5 text-[#1E5631] shrink-0" />
                            <span>Produto real na loja:</span>
                          </span>
                          <select
                            value={recipe.linkedProductId ?? ""}
                            onChange={(e) =>
                              void handleLinkRecipeToProduct(
                                recipe.id,
                                e.target.value
                              )
                            }
                            aria-label={`Produto da loja vinculado à receita ${recipe.name}`}
                            className="flex-1 min-w-0 min-h-[36px] rounded-lg border border-[#D8C9C1] bg-white px-2.5 text-xs font-bold text-[#432724]"
                          >
                            <option value="">
                              Não vinculado (selecione o produto do cardápio)
                            </option>
                            {sortedCatalogProducts.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name} — {formatBRL(p.price)} na loja
                                {p.visible === false ? " (Oculto)" : ""}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>

                      {/* Linked Product: Real Storefront Profit / Loss Readout */}
                      {linkedProduct && liveRealMetrics && (
                        <div className="space-y-2">
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                            <div className="rounded-lg bg-white/90 border border-[#E7DCD6] px-2.5 py-2">
                              <span className="block text-[10px] font-bold text-[#432724]/70">
                                Preço REAL na loja
                              </span>
                              <strong className="font-display text-sm sm:text-base text-[#432724] tabular-nums">
                                {formatBRL(liveRealMetrics.storePrice)}
                              </strong>
                              {linkedProduct.visible === false && (
                                <span className="block text-[10px] font-bold text-[#9A6B16]">
                                  Produto oculto
                                </span>
                              )}
                            </div>

                            <div className="rounded-lg bg-white/90 border border-[#E7DCD6] px-2.5 py-2">
                              <span className="block text-[10px] font-bold text-[#432724]/70">
                                Custo real (CTU)
                              </span>
                              <strong className="font-display text-sm sm:text-base text-[#432724] tabular-nums">
                                {formatBRL(calc.unitTotalCost)}
                              </strong>
                            </div>

                            <div
                              className={`rounded-lg border px-2.5 py-2 ${
                                liveRealMetrics.profit < 0
                                  ? "bg-[#B81D38] text-white border-[#B81D38]"
                                  : liveRealMetrics.status === "baixo"
                                    ? "bg-white border-[#C89B3C]/60 text-[#9A6B16]"
                                    : "bg-white border-[#1E5631]/30 text-[#1E5631]"
                              }`}
                            >
                              <span className="block text-[10px] font-bold opacity-90">
                                {liveRealMetrics.profit < 0
                                  ? "PREJUÍZO real na loja"
                                  : "Lucro REAL na loja"}
                              </span>
                              <strong className="font-display text-sm sm:text-base tabular-nums inline-flex items-center gap-1">
                                {liveRealMetrics.profit < 0 ? (
                                  <TrendingDown className="w-3.5 h-3.5 shrink-0" />
                                ) : (
                                  <TrendingUp className="w-3.5 h-3.5 shrink-0" />
                                )}
                                <span>
                                  {liveRealMetrics.profit >= 0 ? "+" : ""}
                                  {formatBRL(liveRealMetrics.profit)}/un.
                                </span>
                              </strong>
                            </div>

                            <div
                              className={`rounded-lg border px-2.5 py-2 ${
                                liveRealMetrics.status === "prejuizo"
                                  ? "bg-[#B81D38]/12 border-[#B81D38]/40 text-[#B81D38]"
                                  : liveRealMetrics.status === "baixo"
                                    ? "bg-white border-[#C89B3C]/60 text-[#9A6B16]"
                                    : "bg-white border-[#1E5631]/30 text-[#1E5631]"
                              }`}
                            >
                              <span className="block text-[10px] font-bold">
                                Margem REAL na loja
                              </span>
                              <strong className="font-display text-sm sm:text-base tabular-nums">
                                {liveRealMetrics.marginPercent.toFixed(1)}%
                              </strong>
                              <span className="block text-[10px] font-bold">
                                {liveRealMetrics.status === "prejuizo"
                                  ? "Pagando p/ vender!"
                                  : liveRealMetrics.status === "baixo"
                                    ? "Abaixo do seguro"
                                    : liveRealMetrics.status === "atencao"
                                      ? "Margem razoável"
                                      : "Lucro saudável"}
                              </span>
                            </div>
                          </div>

                          {/* Price Divergence Sync Controls */}
                          {hasPriceDiff ? (
                            <div className="rounded-lg border border-[#B81D38]/35 bg-white px-3 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                              <p className="text-[11px] text-[#432724]">
                                Na precificação está{" "}
                                <strong className="text-[#B81D38] tabular-nums">
                                  {formatBRL(recipe.currentPrice)}
                                </strong>
                                , mas na loja ainda está{" "}
                                <strong className="tabular-nums">
                                  {formatBRL(linkedProduct.price)}
                                </strong>
                                .
                              </p>
                              <div className="flex flex-wrap items-center gap-1.5">
                                {onUpdateProduct && (
                                  <button
                                    type="button"
                                    disabled={isSyncingThisProduct}
                                    onClick={() =>
                                      void handleApplyRecipePriceToStore(
                                        recipe,
                                        linkedProduct
                                      )
                                    }
                                    className="min-h-[34px] px-3 rounded-lg bg-[#B81D38] text-white text-[11px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap active-press"
                                  >
                                    <Store className="w-3.5 h-3.5" />
                                    <span>
                                      {isSyncingThisProduct
                                        ? "Aplicando..."
                                        : `Aplicar ${formatBRL(recipe.currentPrice)} na loja`}
                                    </span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handlePullStorePriceToRecipe(
                                      recipe,
                                      linkedProduct
                                    )
                                  }
                                  className="min-h-[34px] px-2.5 rounded-lg border border-[#D8C9C1] bg-[#FAF7F5] text-[#432724] text-[11px] font-bold whitespace-nowrap active-press"
                                >
                                  Usar {formatBRL(linkedProduct.price)} da loja
                                </button>
                              </div>
                            </div>
                          ) : (
                            <p className="text-[11px] font-bold text-[#1E5631] inline-flex items-center gap-1.5">
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                              <span>
                                Preço sincronizado com o cardápio real da loja ({formatBRL(linkedProduct.price)}).
                              </span>
                            </p>
                          )}
                        </div>
                      )}

                      {/* Unlinked Recipe: Auto-Matched Suggestion Preview */}
                      {!linkedProduct && suggestedProduct && suggestedMetrics && (
                        <div className="rounded-lg border border-[#1E5631]/25 bg-white px-3 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div className="space-y-0.5">
                            <p className="text-[11px] font-bold text-[#432724]">
                              Encontramos na loja:{" "}
                              <span className="text-[#1E5631]">
                                {suggestedProduct.name}
                              </span>{" "}
                              ({formatBRL(suggestedProduct.price)})
                            </p>
                            <p
                              className={`text-[11px] font-bold tabular-nums ${
                                suggestedMetrics.profit < 0
                                  ? "text-[#B81D38]"
                                  : suggestedMetrics.status === "baixo"
                                    ? "text-[#9A6B16]"
                                    : "text-[#1E5631]"
                              }`}
                            >
                              {suggestedMetrics.profit < 0
                                ? `Alerta: no preço atual da loja, dá PREJUÍZO de ${formatBRL(suggestedMetrics.profit)}/un.`
                                : `No preço atual da loja: lucro real de +${formatBRL(suggestedMetrics.profit)}/un. (${suggestedMetrics.marginPercent.toFixed(1)}%)`}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              void handleLinkRecipeToProduct(
                                recipe.id,
                                suggestedProduct.id
                              )
                            }
                            className="min-h-[34px] px-3 rounded-lg bg-[#1E5631] text-white text-[11px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 active-press"
                          >
                            <Link2 className="w-3.5 h-3.5" />
                            <span>Vincular agora</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Full Inline Recipe Editor */}
                  {isEditingThis && recipeDraft && (
                    <form
                      onSubmit={handleSaveRecipeDraft}
                      className="rounded-xl border border-[#E7DCD6] bg-[#FAF7F5] p-3.5 space-y-3"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
                        {sortedCatalogProducts.length > 0 && (
                          <label className="sm:col-span-2 lg:col-span-3 space-y-1">
                            <span className="font-bold text-[#1E5631] inline-flex items-center gap-1.5">
                              <Store className="w-3.5 h-3.5" />
                              <span>Produto real vinculado na loja</span>
                            </span>
                            <select
                              value={recipeDraft.linkedProductId}
                              onChange={(e) =>
                                setRecipeDraft({
                                  ...recipeDraft,
                                  linkedProductId: e.target.value,
                                })
                              }
                              className="w-full min-h-[38px] rounded-lg border border-[#1E5631]/40 bg-white px-2.5 text-xs font-bold text-[#432724]"
                            >
                              <option value="">Sem vínculo com produto da loja</option>
                              {sortedCatalogProducts.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.name} — {formatBRL(p.price)} na loja
                                  {p.visible === false ? " (Oculto)" : ""}
                                </option>
                              ))}
                            </select>
                          </label>
                        )}
                        <label className="sm:col-span-2 space-y-1">
                          <span className="font-bold text-[#432724]">
                            Nome da receita
                          </span>
                          <input
                            type="text"
                            required
                            value={recipeDraft.name}
                            onChange={(e) =>
                              setRecipeDraft({
                                ...recipeDraft,
                                name: e.target.value,
                              })
                            }
                            className="w-full min-h-[38px] rounded-lg border border-[#D8C9C1] bg-white px-2.5 text-sm font-bold text-[#432724]"
                          />
                        </label>
                        <label className="space-y-1">
                          <span className="font-bold text-[#432724]">Linha</span>
                          <input
                            type="text"
                            value={recipeDraft.line}
                            onChange={(e) =>
                              setRecipeDraft({
                                ...recipeDraft,
                                line: e.target.value,
                              })
                            }
                            className="w-full min-h-[38px] rounded-lg border border-[#D8C9C1] bg-white px-2.5 text-sm"
                          />
                        </label>
                        <label className="space-y-1">
                          <span className="font-bold text-[#432724]">
                            Rendimento (qtd.)
                          </span>
                          <input
                            type="number"
                            step="0.5"
                            min="0.1"
                            value={recipeDraft.yieldUnits}
                            onChange={(e) =>
                              setRecipeDraft({
                                ...recipeDraft,
                                yieldUnits: e.target.value,
                              })
                            }
                            className="w-full min-h-[38px] rounded-lg border border-[#D8C9C1] bg-white px-2.5 text-sm tabular-nums"
                          />
                        </label>
                        <label className="space-y-1">
                          <span className="font-bold text-[#432724]">
                            Descrição do rendimento
                          </span>
                          <input
                            type="text"
                            value={recipeDraft.yieldLabel}
                            onChange={(e) =>
                              setRecipeDraft({
                                ...recipeDraft,
                                yieldLabel: e.target.value,
                              })
                            }
                            className="w-full min-h-[38px] rounded-lg border border-[#D8C9C1] bg-white px-2.5 text-sm"
                          />
                        </label>
                        <label className="space-y-1">
                          <span className="font-bold text-[#432724]">
                            Preço de venda (R$)
                          </span>
                          <input
                            type="number"
                            step="0.10"
                            min="0"
                            value={recipeDraft.currentPrice}
                            onChange={(e) =>
                              setRecipeDraft({
                                ...recipeDraft,
                                currentPrice: e.target.value,
                              })
                            }
                            className="w-full min-h-[38px] rounded-lg border border-[#D8C9C1] bg-white px-2.5 text-sm font-extrabold text-[#B81D38] tabular-nums"
                          />
                        </label>
                        <div className="sm:col-span-2 space-y-1">
                          <span className="font-bold text-[#432724] block">
                            Embalagem por unidade (escolha pela foto)
                          </span>
                          <PackagingVisualPicker
                            value={recipeDraft.packagingIngredientId}
                            bought={packagingOptions.bought}
                            quotes={packagingOptions.quotes}
                            emptyLabel="Sem embalagem cadastrada (só extra)"
                            onChange={(nextPkgId) =>
                              setRecipeDraft({
                                ...recipeDraft,
                                packagingIngredientId: nextPkgId,
                              })
                            }
                            onUploadPhoto={handleQuickUploadIngredientPhoto}
                            uploadingIngredientId={uploadingIngPhotoId}
                          />
                        </div>
                        <label className="space-y-1">
                          <span className="font-bold text-[#432724]">
                            Qtd. embalagem / unid.
                          </span>
                          <input
                            type="number"
                            step="1"
                            min="0"
                            value={recipeDraft.packagingQtyPerUnit}
                            onChange={(e) =>
                              setRecipeDraft({
                                ...recipeDraft,
                                packagingQtyPerUnit: e.target.value,
                              })
                            }
                            className="w-full min-h-[38px] rounded-lg border border-[#D8C9C1] bg-white px-2.5 text-sm tabular-nums"
                          />
                        </label>
                        <label className="space-y-1">
                          <span className="font-bold text-[#432724]">
                            Custo do adesivo (R$/un.)
                          </span>
                          <input
                            type="number"
                            step="0.05"
                            min="0"
                            value={recipeDraft.stickerUnitCost}
                            onChange={(e) =>
                              setRecipeDraft({
                                ...recipeDraft,
                                stickerUnitCost: e.target.value,
                              })
                            }
                            className="w-full min-h-[38px] rounded-lg border border-[#D8C9C1] bg-white px-2.5 text-sm tabular-nums"
                          />
                        </label>
                        <label className="space-y-1">
                          <span className="font-bold text-[#432724]">
                            Qtd. adesivos / unid.
                          </span>
                          <input
                            type="number"
                            step="1"
                            min="0"
                            value={recipeDraft.stickerQtyPerUnit}
                            onChange={(e) =>
                              setRecipeDraft({
                                ...recipeDraft,
                                stickerQtyPerUnit: e.target.value,
                              })
                            }
                            className="w-full min-h-[38px] rounded-lg border border-[#D8C9C1] bg-white px-2.5 text-sm tabular-nums"
                          />
                        </label>
                        <label className="space-y-1">
                          <span className="font-bold text-[#432724]">
                            Extras embalagem / unid. (R$)
                          </span>
                          <input
                            type="number"
                            step="0.05"
                            min="0"
                            value={recipeDraft.extraPackagingCost}
                            onChange={(e) =>
                              setRecipeDraft({
                                ...recipeDraft,
                                extraPackagingCost: e.target.value,
                              })
                            }
                            className="w-full min-h-[38px] rounded-lg border border-[#D8C9C1] bg-white px-2.5 text-sm tabular-nums"
                          />
                        </label>
                        <label className="space-y-1">
                          <span className="font-bold text-[#432724]">
                            Custos indiretos (% gás/luz)
                          </span>
                          <input
                            type="number"
                            step="1"
                            min="0"
                            value={recipeDraft.indirectPercent}
                            onChange={(e) =>
                              setRecipeDraft({
                                ...recipeDraft,
                                indirectPercent: e.target.value,
                              })
                            }
                            className="w-full min-h-[38px] rounded-lg border border-[#D8C9C1] bg-white px-2.5 text-sm tabular-nums"
                          />
                        </label>
                        <label className="sm:col-span-2 space-y-1">
                          <span className="font-bold text-[#432724]">
                            Observações
                          </span>
                          <input
                            type="text"
                            value={recipeDraft.notes}
                            onChange={(e) =>
                              setRecipeDraft({
                                ...recipeDraft,
                                notes: e.target.value,
                              })
                            }
                            placeholder="Opcional"
                            className="w-full min-h-[38px] rounded-lg border border-[#D8C9C1] bg-white px-2.5 text-sm"
                          />
                        </label>
                      </div>

                      <label className="inline-flex items-center gap-2 text-xs font-bold text-[#432724]">
                        <input
                          type="checkbox"
                          checked={recipeDraft.isCraftHourly}
                          onChange={(e) =>
                            setRecipeDraft({
                              ...recipeDraft,
                              isCraftHourly: e.target.checked,
                            })
                          }
                          className="w-4 h-4 accent-[#B81D38]"
                        />
                        <span>
                          Cálculo por hora artesanal (ex.: Crochê)
                        </span>
                      </label>

                      {recipeDraft.isCraftHourly && (
                        <div className="grid grid-cols-2 gap-2.5 text-xs">
                          <label className="space-y-1">
                            <span className="font-bold text-[#432724]">
                              Horas trabalhadas
                            </span>
                            <input
                              type="number"
                              step="0.5"
                              min="0"
                              value={recipeDraft.laborHours}
                              onChange={(e) =>
                                setRecipeDraft({
                                  ...recipeDraft,
                                  laborHours: e.target.value,
                                })
                              }
                              className="w-full min-h-[38px] rounded-lg border border-[#D8C9C1] bg-white px-2.5 text-sm tabular-nums"
                            />
                          </label>
                          <label className="space-y-1">
                            <span className="font-bold text-[#432724]">
                              Valor da hora (R$)
                            </span>
                            <input
                              type="number"
                              step="1"
                              min="0"
                              value={recipeDraft.hourlyRate}
                              onChange={(e) =>
                                setRecipeDraft({
                                  ...recipeDraft,
                                  hourlyRate: e.target.value,
                                })
                              }
                              className="w-full min-h-[38px] rounded-lg border border-[#D8C9C1] bg-white px-2.5 text-sm tabular-nums"
                            />
                          </label>
                        </div>
                      )}

                      {/* Editable Ingredients List for this Recipe */}
                      <div className="space-y-2 pt-2 border-t border-[#E7DCD6]">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-xs font-bold text-[#432724]">
                            Ingredientes da fornada (custo total da massa:{" "}
                            <span className="text-[#B81D38] tabular-nums">
                              {formatBRL(calc.batchIngredientsCost)}
                            </span>
                            )
                          </p>
                          <button
                            type="button"
                            onClick={() =>
                              setRecipeDraft({
                                ...recipeDraft,
                                ingredients: [
                                  ...recipeDraft.ingredients,
                                  {
                                    ingredientId:
                                      sortedIngredientsForSelect[0]?.id ?? "",
                                    qty: "100",
                                  },
                                ],
                              })
                            }
                            className="min-h-[32px] px-2.5 rounded-lg bg-[#1E5631] text-white text-[11px] font-bold inline-flex items-center gap-1"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Adicionar ingrediente</span>
                          </button>
                        </div>

                        {recipeDraft.ingredients.length === 0 ? (
                          <p className="text-xs text-[#432724]/65">
                            Nenhum ingrediente vinculado (clique em Adicionar ingrediente acima).
                          </p>
                        ) : (
                          <div className="space-y-1.5">
                            {recipeDraft.ingredients.map((row, idx) => {
                              const selectedIng = ingredientMap.get(
                                row.ingredientId
                              );
                              const rowQty = Math.max(0, parseNum(row.qty, 0));
                              const rowCost = selectedIng
                                ? getIngredientUnitCost(selectedIng) * rowQty
                                : 0;
                              return (
                                <div
                                  key={`${idx}-${row.ingredientId}`}
                                  className="grid grid-cols-12 gap-1.5 items-center"
                                >
                                  <select
                                    value={row.ingredientId}
                                    onChange={(e) =>
                                      setRecipeDraft({
                                        ...recipeDraft,
                                        ingredients:
                                          recipeDraft.ingredients.map((r, i) =>
                                            i === idx
                                              ? {
                                                  ...r,
                                                  ingredientId: e.target.value,
                                                }
                                              : r
                                          ),
                                      })
                                    }
                                    className="col-span-12 sm:col-span-7 min-h-[38px] rounded-lg border border-[#D8C9C1] bg-white px-2 text-xs text-[#432724]"
                                  >
                                    {sortedIngredientsForSelect.map((ing) => (
                                      <option key={ing.id} value={ing.id}>
                                        {ing.name} ({formatBRL(ing.packagePrice)} /{" "}
                                        {ing.packageSize}
                                        {ing.unit})
                                      </option>
                                    ))}
                                  </select>
                                  <div className="col-span-6 sm:col-span-2 relative">
                                    <input
                                      type="number"
                                      step="0.5"
                                      min="0"
                                      value={row.qty}
                                      onChange={(e) =>
                                        setRecipeDraft({
                                          ...recipeDraft,
                                          ingredients:
                                            recipeDraft.ingredients.map(
                                              (r, i) =>
                                                i === idx
                                                  ? { ...r, qty: e.target.value }
                                                  : r
                                            ),
                                        })
                                      }
                                      className="w-full min-h-[38px] rounded-lg border border-[#D8C9C1] bg-white pl-2 pr-8 text-xs font-bold tabular-nums"
                                    />
                                    <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-bold text-[#432724]/55">
                                      {selectedIng?.unit ?? ""}
                                    </span>
                                  </div>
                                  <span className="col-span-4 sm:col-span-2 text-right text-xs font-bold text-[#432724]/80 tabular-nums">
                                    {formatBRL(rowCost)}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setRecipeDraft({
                                        ...recipeDraft,
                                        ingredients:
                                          recipeDraft.ingredients.filter(
                                            (_, i) => i !== idx
                                          ),
                                      })
                                    }
                                    aria-label="Remover ingrediente"
                                    className="col-span-2 sm:col-span-1 h-[38px] rounded-lg border border-[#D8C9C1] bg-white text-[#B81D38] flex items-center justify-center"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[#E7DCD6]">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingRecipeId(null);
                            setRecipeDraft(null);
                          }}
                          className="min-h-[38px] px-4 rounded-xl border border-[#D8C9C1] bg-white text-xs font-bold text-[#432724]"
                        >
                          Cancelar
                        </button>
                        <button
                          type="submit"
                          disabled={saving}
                          className="min-h-[38px] px-4 rounded-xl bg-[#B81D38] text-white text-xs font-bold inline-flex items-center gap-1.5 active-press"
                        >
                          <Save className="w-3.5 h-3.5" />
                          <span>
                            {saving ? "Salvando..." : "Salvar alterações"}
                          </span>
                        </button>
                      </div>
                    </form>
                  )}

                  {/* Direct Packaging & Sticker Simulator Bar (when not in full edit mode) */}
                  {!isEditingThis && (
                    <div className="rounded-xl border border-[#E7DCD6] bg-[#FAF7F5]/90 p-3 space-y-2 text-xs">
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                        <div className="sm:col-span-6 space-y-1">
                          <span className="text-[11px] font-bold text-[#432724] inline-flex items-center gap-1">
                            <Package className="w-3.5 h-3.5 text-[#1E5631]" />
                            <span>Embalagem escolhida (toque para ver fotos)</span>
                          </span>
                          <PackagingVisualPicker
                            compact
                            value={recipe.packagingIngredientId ?? ""}
                            bought={packagingOptions.bought}
                            quotes={packagingOptions.quotes}
                            emptyLabel="Sem embalagem cadastrada"
                            onChange={(nextPkgId) =>
                              void handleQuickPatchRecipe(
                                recipe.id,
                                {
                                  packagingIngredientId: nextPkgId || undefined,
                                  packagingQtyPerUnit:
                                    recipe.packagingQtyPerUnit ?? 1,
                                },
                                "Embalagem da receita atualizada!"
                              )
                            }
                            onUploadPhoto={handleQuickUploadIngredientPhoto}
                            uploadingIngredientId={uploadingIngPhotoId}
                          />
                        </div>

                        <label className="sm:col-span-2 space-y-1">
                          <span className="text-[11px] font-bold text-[#432724]">
                            Qtd. emb.
                          </span>
                          <input
                            type="number"
                            step="1"
                            min="0"
                            key={`${recipe.id}-pkgqty-${recipe.packagingQtyPerUnit ?? 1}`}
                            defaultValue={recipe.packagingQtyPerUnit ?? 1}
                            onBlur={(e) => {
                              const val = Math.max(0, parseNum(e.target.value, 1));
                              if (val !== (recipe.packagingQtyPerUnit ?? 1)) {
                                void handleQuickPatchRecipe(recipe.id, {
                                  packagingQtyPerUnit: val,
                                });
                              }
                            }}
                            className="w-full min-h-[36px] rounded-lg border border-[#D8C9C1] bg-white px-2 text-center font-bold tabular-nums"
                          />
                        </label>

                        <label className="sm:col-span-2 space-y-1">
                          <span className="text-[11px] font-bold text-[#432724] inline-flex items-center gap-1">
                            <Tag className="w-3 h-3 text-[#B81D38]" />
                            <span>Adesivos</span>
                          </span>
                          <input
                            type="number"
                            step="1"
                            min="0"
                            key={`${recipe.id}-stqty-${recipe.stickerQtyPerUnit ?? 1}`}
                            defaultValue={recipe.stickerQtyPerUnit ?? 1}
                            onBlur={(e) => {
                              const val = Math.max(0, parseNum(e.target.value, 0));
                              if (val !== (recipe.stickerQtyPerUnit ?? 1)) {
                                void handleQuickPatchRecipe(recipe.id, {
                                  stickerQtyPerUnit: val,
                                });
                              }
                            }}
                            className="w-full min-h-[36px] rounded-lg border border-[#D8C9C1] bg-white px-2 text-center font-bold tabular-nums"
                          />
                        </label>

                        <label className="sm:col-span-2 space-y-1">
                          <span className="text-[11px] font-bold text-[#432724]">
                            R$ / adesivo
                          </span>
                          <input
                            type="number"
                            step="0.05"
                            min="0"
                            key={`${recipe.id}-stcost-${recipe.stickerUnitCost ?? 0.3}`}
                            defaultValue={recipe.stickerUnitCost ?? 0.3}
                            onBlur={(e) => {
                              const val = Math.max(
                                0,
                                Number(parseNum(e.target.value, 0).toFixed(2))
                              );
                              if (val !== (recipe.stickerUnitCost ?? 0.3)) {
                                void handleQuickPatchRecipe(recipe.id, {
                                  stickerUnitCost: val,
                                });
                              }
                            }}
                            className="w-full min-h-[36px] rounded-lg border border-[#D8C9C1] bg-white px-2 text-right font-bold tabular-nums"
                          />
                        </label>
                      </div>

                      {calc.selectedPackaging && (
                        <p
                          className={`text-[11px] font-bold ${
                            calc.selectedPackaging.status === "comprado" &&
                            calc.selectedPackaging.stockQty > 0
                              ? "text-[#1E5631]"
                              : "text-[#9A6B16]"
                          }`}
                        >
                          {calc.selectedPackaging.status === "comprado" &&
                          calc.selectedPackaging.stockQty > 0
                            ? `Embalagem em estoque (${calc.selectedPackaging.stockQty} ${calc.selectedPackaging.unit}) · soma ${formatBRL(calc.unitPackagingItemCost)}/unid.`
                            : `Simulação com possível compra (cotação) · soma ${formatBRL(calc.unitPackagingItemCost)}/unid. ao preço real`}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Cost, Profit & Margin Row (Simulator / Target Price) */}
                  <div className="space-y-1.5">
                    {linkedProduct && hasPriceDiff && (
                      <p className="text-[11px] font-bold text-[#5A2A45]">
                        Simulação com o preço da precificação ({formatBRL(liveRecipeForCalc.currentPrice)}):
                      </p>
                    )}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                      <div className="rounded-xl bg-[#FAF7F5] border border-[#E7DCD6] p-2.5">
                        <span className="text-[11px] text-[#432724]/70 block">
                          CTU Real (c/ emb. + adesivo)
                        </span>
                        <strong className="font-display text-base text-[#432724] tabular-nums">
                          {formatBRL(calc.unitTotalCost)}
                        </strong>
                      </div>

                      <div className="rounded-xl bg-[#FAF7F5] border border-[#E7DCD6] p-2.5">
                        <span className="text-[11px] text-[#432724]/70 block">
                          {linkedProduct && hasPriceDiff
                            ? "Lucro simulado / un."
                            : "Lucro / unidade"}
                        </span>
                        <strong
                          className={`font-display text-base tabular-nums ${
                            calc.unitProfit >= 0 ? "text-[#1E5631]" : "text-[#B81D38]"
                          }`}
                        >
                          {calc.unitProfit >= 0 ? "+" : ""}
                          {formatBRL(calc.unitProfit)}
                        </strong>
                      </div>

                      <div className={`rounded-xl border p-2.5 ${statusColors}`}>
                        <span className="text-[11px] block font-bold">
                          {linkedProduct && hasPriceDiff
                            ? "Margem simulada"
                            : "Margem Bruta"}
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
                  </div>

                  {/* Transparent CTU Anatomy Strip */}
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#432724]/85 bg-[#FAF7F5] rounded-xl px-3 py-2 border border-[#E7DCD6] tabular-nums">
                    <span>
                      <strong>Ingredientes:</strong> {formatBRL(calc.unitIngredientsCost)}
                    </span>
                    <span>+</span>
                    <span>
                      <strong>Embalagem:</strong> {formatBRL(calc.unitTotalPackagingCost)}
                    </span>
                    <span>+</span>
                    <span>
                      <strong>Adesivo:</strong> {formatBRL(calc.unitStickerCost)}
                    </span>
                    <span>+</span>
                    <span>
                      <strong>Gás/luz ({liveRecipeForCalc.indirectPercent}%):</strong>{" "}
                      {formatBRL(calc.unitIndirectCost)}
                    </span>
                    <span>=</span>
                    <strong className="text-[#432724]">
                      CTU {formatBRL(calc.unitTotalCost)}
                    </strong>
                  </div>

                  {/* Compact ingredient summary when not editing */}
                  {!isEditingThis && recipe.ingredients.length > 0 && (
                    <div className="text-[11px] text-[#432724]/75 bg-white rounded-xl px-3 py-1.5 border border-[#E7DCD6]/70">
                      <span className="font-bold text-[#432724]">
                        Massa/Recheio da fornada ({formatBRL(calc.batchIngredientsCost)}):{" "}
                      </span>
                      {recipe.ingredients
                        .map((u) => {
                          const ing = ingredientMap.get(u.ingredientId);
                          if (!ing) return null;
                          return `${ing.name} (${u.qty}${ing.unit})`;
                        })
                        .filter(Boolean)
                        .join(" · ")}
                    </div>
                  )}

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
                          Gargalo atual:{" "}
                          <strong>{calc.limitingIngredient.name}</strong> (em
                          estoque: {calc.limitingIngredient.stockQty}
                          {calc.limitingIngredient.unit} · usa{" "}
                          {calc.limitingIngredient.neededPerBatch}
                          {calc.limitingIngredient.unit}/fornada)
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {calc.safetyStatus !== "verde" && (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() =>
                            void handleUpdateRecipePrice(
                              recipe.id,
                              calc.tierPadrao.min
                            )
                          }
                          className="min-h-[38px] px-3 rounded-xl bg-[#B81D38] text-white text-xs font-bold whitespace-nowrap active-press"
                        >
                          Reajustar p/ {formatBRL(calc.tierPadrao.min)}
                        </button>
                      )}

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
          {/* Search + Action Bar */}
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#432724]/45 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={stockSearch}
                onChange={(e) => setStockSearch(e.target.value)}
                placeholder="Buscar ingrediente, loja ou observação (ex.: Qualy, mascavo, Brieg, Ecoplastic)..."
                className="w-full min-h-[42px] rounded-xl border border-[#D8C9C1] bg-white pl-10 pr-3 text-sm text-[#432724]"
              />
            </div>

            <div className="flex gap-2 shrink-0">
              <button
                type="button"
                onClick={() =>
                  void persist(state, "Alterações de estoque salvas no Neon!")
                }
                disabled={saving}
                className="min-h-[42px] px-3.5 rounded-xl bg-[#1E5631] text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap active-press"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{saving ? "Salvando..." : "Salvar estoque"}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowNewIng((v) => !v)}
                className="min-h-[42px] px-3.5 rounded-xl bg-[#B81D38] text-white text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap active-press"
              >
                <Plus className="w-4 h-4" />
                <span>Novo insumo</span>
              </button>
            </div>
          </div>

          {/* Category Filters */}
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                "todos",
                "comprados",
                "possiveis_compras",
                "um_superatacado",
                "Fazenda & Base",
                "Laticínios & Gorduras",
                "Confeitaria & Atacadão",
                "Embalagens & Festa",
                "baixo",
              ] as const
            ).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setStockFilter(cat)}
                className={`min-h-[36px] px-3 rounded-xl text-xs font-bold whitespace-nowrap transition-colors ${
                  stockFilter === cat
                    ? cat === "um_superatacado"
                      ? "bg-[#B81D38] text-white"
                      : cat === "possiveis_compras"
                        ? "bg-[#9A6B16] text-white"
                        : "bg-[#1E5631] text-white"
                    : "bg-white border border-[#D8C9C1] text-[#432724]"
                }`}
              >
                {cat === "todos"
                  ? `Todos (${state.ingredients.length})`
                  : cat === "comprados"
                    ? `Comprados (${purchasedCount})`
                    : cat === "possiveis_compras"
                      ? `Possíveis compras (${quoteCount})`
                      : cat === "um_superatacado"
                        ? `Um Superatacado (${umOffersCount} · até 26/12)`
                        : cat === "Embalagens & Festa"
                          ? `Embalagens & Festa (${packagingOptions.all.length})`
                          : cat === "baixo"
                            ? `Baixo / Zerado (${lowStockCount})`
                            : cat}
              </button>
            ))}
          </div>

          {showNewIng && (
            <form
              onSubmit={handleCreateIngredient}
              className="rounded-2xl border-2 border-[#1E5631] bg-white p-4 space-y-3"
            >
              <h4 className="font-display font-extrabold text-base text-[#432724]">
                Adicionar insumo, cotação ou embalagem
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  type="text"
                  required
                  value={newIng.name}
                  onChange={(e) => setNewIng({ ...newIng, name: e.target.value })}
                  placeholder="Nome do insumo ou embalagem (ex.: Caixa visor 4 doces)"
                  className="sm:col-span-2 min-h-[42px] rounded-xl border border-[#D8C9C1] bg-[#FAF7F5] px-3 text-sm"
                />
                <select
                  value={newIng.category}
                  onChange={(e) => {
                    const nextCat = e.target.value as IngredientCategory;
                    const shouldSwitchUnit =
                      nextCat === "Embalagens & Festa" &&
                      newIng.unit === "g" &&
                      newIng.packageSize === "1000";
                    setNewIng({
                      ...newIng,
                      category: nextCat,
                      ...(shouldSwitchUnit
                        ? { unit: "unid", packageSize: "50", stockQty: "50", minStockQty: "10" }
                        : {}),
                    });
                  }}
                  className="min-h-[42px] rounded-xl border border-[#D8C9C1] bg-white px-3 text-xs font-bold"
                >
                  {INGREDIENT_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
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
                <input
                  type="text"
                  value={newIng.notes}
                  onChange={(e) =>
                    setNewIng({ ...newIng, notes: e.target.value })
                  }
                  placeholder="Observação (ex.: promoção, medidas, marca)..."
                  className="sm:col-span-3 min-h-[42px] rounded-xl border border-[#D8C9C1] bg-[#FAF7F5] px-3 text-sm"
                />

                {/* Photo upload for new ingredient / packaging */}
                <div className="sm:col-span-3 rounded-xl border border-[#E7DCD6] bg-[#FAF7F5] p-3 flex flex-col sm:flex-row sm:items-center gap-3">
                  <IngredientPhotoThumb
                    imageUrl={newIng.imageUrl}
                    alt={newIng.name || "Foto do insumo"}
                    isPackaging={newIng.category === "Embalagens & Festa"}
                    className="w-16 h-16 rounded-xl"
                    iconClassName="w-6 h-6 text-[#432724]/35"
                  />
                  <div className="flex-1 min-w-0 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={uploadingNewIngPhoto}
                        onClick={() => newIngPhotoInputRef.current?.click()}
                        className="min-h-[36px] px-3 rounded-lg bg-[#432724] text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-60"
                      >
                        {uploadingNewIngPhoto ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Upload className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {uploadingNewIngPhoto
                            ? `Enviando ${photoUploadProgress}%...`
                            : newIng.imageUrl
                              ? "Trocar foto"
                              : "Enviar foto da embalagem / insumo"}
                        </span>
                      </button>
                      {newIng.imageUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            setNewIng((prev) => ({ ...prev, imageUrl: "" }))
                          }
                          className="min-h-[36px] px-2.5 rounded-lg border border-[#B81D38]/35 bg-white text-[#B81D38] text-xs font-bold"
                        >
                          Remover foto
                        </button>
                      )}
                      <input
                        ref={newIngPhotoInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = "";
                          if (file) void handleUploadNewIngPhoto(file);
                        }}
                      />
                    </div>
                    <input
                      type="url"
                      value={newIng.imageUrl}
                      onChange={(e) =>
                        setNewIng({ ...newIng, imageUrl: e.target.value })
                      }
                      placeholder="Ou cole o link da foto (opcional)"
                      className="w-full min-h-[34px] rounded-lg border border-[#D8C9C1] bg-white px-2.5 text-xs"
                    />
                  </div>
                </div>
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
                  disabled={uploadingNewIngPhoto || saving}
                  className="min-h-[40px] px-5 rounded-xl bg-[#1E5631] text-white text-xs font-bold disabled:opacity-60"
                >
                  Salvar insumo
                </button>
              </div>
            </form>
          )}

          <p className="text-xs text-[#432724]/70">
            Mostrando <strong>{filteredIngredients.length}</strong> de{" "}
            <strong>{state.ingredients.length}</strong> itens. Toque em{" "}
            <strong>+ Foto</strong> no card para adicionar a foto da embalagem em 1 toque, ou em{" "}
            <strong>Editar</strong> para alterar dados e foto.
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredIngredients.map((ing) => {
              const isLow = ing.stockQty <= ing.minStockQty;
              const isEditingThis =
                editingIngId === ing.id && ingDraft !== null;
              const isAvoid = (ing.notes || "").toUpperCase().includes("EVITAR");

              if (isEditingThis && ingDraft) {
                const draftRate = formatUnitRate({
                  packageSize: Math.max(0.01, parseNum(ingDraft.packageSize, 1)),
                  packagePrice: Math.max(0, parseNum(ingDraft.packagePrice, 0)),
                  unit: ingDraft.unit,
                });

                return (
                  <form
                    key={ing.id}
                    onSubmit={handleSaveIngredientDraft}
                    className="rounded-2xl border-2 border-[#1E5631] bg-[#FAF7F5] p-3.5 shadow-neubas-sm space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-[#1E5631]">
                        Editando insumo · {draftRate}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingIngId(null);
                          setIngDraft(null);
                          setConfirmDeleteIngId(null);
                        }}
                        className="w-7 h-7 rounded-lg border border-[#D8C9C1] bg-white text-[#432724] flex items-center justify-center"
                        aria-label="Fechar edição"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="rounded-xl border border-[#E7DCD6] bg-white p-2.5 flex items-center gap-3">
                      <IngredientPhotoThumb
                        imageUrl={ingDraft.imageUrl}
                        alt={ingDraft.name || "Foto do insumo"}
                        isPackaging={ingDraft.category === "Embalagens & Festa"}
                        className="w-16 h-16 rounded-xl"
                        iconClassName="w-6 h-6 text-[#432724]/35"
                      />
                      <div className="flex-1 min-w-0 space-y-1.5">
                        <span className="text-[10px] font-bold text-[#432724]/75 block">
                          Foto da embalagem / insumo (aparece ao escolher na precificação)
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            disabled={uploadingDraftPhoto}
                            onClick={() => draftPhotoInputRef.current?.click()}
                            className="min-h-[32px] px-2.5 rounded-lg bg-[#432724] text-white text-[11px] font-bold inline-flex items-center gap-1.5 disabled:opacity-60"
                          >
                            {uploadingDraftPhoto ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Camera className="w-3.5 h-3.5" />
                            )}
                            <span>
                              {uploadingDraftPhoto
                                ? `Enviando ${photoUploadProgress}%...`
                                : ingDraft.imageUrl
                                  ? "Trocar foto"
                                  : "Enviar foto"}
                            </span>
                          </button>
                          {ingDraft.imageUrl && (
                            <button
                              type="button"
                              onClick={() =>
                                setIngDraft({ ...ingDraft, imageUrl: "" })
                              }
                              className="min-h-[32px] px-2.5 rounded-lg border border-[#B81D38]/35 text-[#B81D38] bg-white text-[11px] font-bold"
                            >
                              Remover
                            </button>
                          )}
                          <input
                            ref={draftPhotoInputRef}
                            type="file"
                            accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              e.target.value = "";
                              if (file) void handleUploadDraftPhoto(file);
                            }}
                          />
                        </div>
                        <input
                          type="url"
                          value={ingDraft.imageUrl}
                          onChange={(e) =>
                            setIngDraft({
                              ...ingDraft,
                              imageUrl: e.target.value,
                            })
                          }
                          placeholder="Ou cole o link da foto (opcional)"
                          className="w-full min-h-[30px] rounded-lg border border-[#D8C9C1] bg-[#FAF7F5] px-2 text-[11px]"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <label className="col-span-2 space-y-0.5">
                        <span className="text-[10px] font-bold text-[#432724]/75">
                          Nome do insumo / embalagem
                        </span>
                        <input
                          type="text"
                          required
                          value={ingDraft.name}
                          onChange={(e) =>
                            setIngDraft({ ...ingDraft, name: e.target.value })
                          }
                          className="w-full min-h-[36px] rounded-lg border border-[#D8C9C1] bg-white px-2.5 text-sm font-bold text-[#432724]"
                        />
                      </label>

                      <label className="space-y-0.5">
                        <span className="text-[10px] font-bold text-[#432724]/75">
                          Categoria
                        </span>
                        <select
                          value={ingDraft.category}
                          onChange={(e) =>
                            setIngDraft({
                              ...ingDraft,
                              category: e.target.value as IngredientCategory,
                            })
                          }
                          className="w-full min-h-[36px] rounded-lg border border-[#D8C9C1] bg-white px-2 text-xs font-bold"
                        >
                          {INGREDIENT_CATEGORIES.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="space-y-0.5">
                        <span className="text-[10px] font-bold text-[#432724]/75">
                          Status
                        </span>
                        <select
                          value={ingDraft.status}
                          onChange={(e) =>
                            setIngDraft({
                              ...ingDraft,
                              status: e.target.value as IngredientStockStatus,
                            })
                          }
                          className="w-full min-h-[36px] rounded-lg border border-[#D8C9C1] bg-white px-2 text-xs font-bold"
                        >
                          <option value="comprado">Comprado</option>
                          <option value="cotacao">Cotação</option>
                          <option value="fazenda">Fazenda</option>
                        </select>
                      </label>

                      <label className="space-y-0.5">
                        <span className="text-[10px] font-bold text-[#432724]/75">
                          Tamanho pacote
                        </span>
                        <input
                          type="number"
                          step="0.01"
                          min="0.01"
                          required
                          value={ingDraft.packageSize}
                          onChange={(e) =>
                            setIngDraft({
                              ...ingDraft,
                              packageSize: e.target.value,
                            })
                          }
                          className="w-full min-h-[36px] rounded-lg border border-[#D8C9C1] bg-white px-2.5 font-bold tabular-nums"
                        />
                      </label>

                      <label className="space-y-0.5">
                        <span className="text-[10px] font-bold text-[#432724]/75">
                          Unidade
                        </span>
                        <select
                          value={ingDraft.unit}
                          onChange={(e) =>
                            setIngDraft({
                              ...ingDraft,
                              unit: e.target.value as IngredientUnit,
                            })
                          }
                          className="w-full min-h-[36px] rounded-lg border border-[#D8C9C1] bg-white px-2 text-xs font-bold"
                        >
                          <option value="g">Gramas (g)</option>
                          <option value="ml">Mililitros (ml)</option>
                          <option value="unid">Unidades (unid)</option>
                          <option value="m">Metros (m)</option>
                        </select>
                      </label>

                      <label className="space-y-0.5">
                        <span className="text-[10px] font-bold text-[#432724]/75">
                          Preço pacote (R$)
                        </span>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          required
                          value={ingDraft.packagePrice}
                          onChange={(e) =>
                            setIngDraft({
                              ...ingDraft,
                              packagePrice: e.target.value,
                            })
                          }
                          className="w-full min-h-[36px] rounded-lg border border-[#D8C9C1] bg-white px-2.5 font-bold tabular-nums text-[#B81D38]"
                        />
                      </label>

                      <label className="space-y-0.5">
                        <span className="text-[10px] font-bold text-[#432724]/75">
                          Preço "DE" (opcional)
                        </span>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={ingDraft.regularPrice}
                          onChange={(e) =>
                            setIngDraft({
                              ...ingDraft,
                              regularPrice: e.target.value,
                            })
                          }
                          placeholder="Sem promo"
                          className="w-full min-h-[36px] rounded-lg border border-[#D8C9C1] bg-white px-2.5 tabular-nums"
                        />
                      </label>

                      <label className="space-y-0.5">
                        <span className="text-[10px] font-bold text-[#432724]/75">
                          Estoque atual ({ingDraft.unit})
                        </span>
                        <input
                          type="number"
                          step="0.5"
                          min="0"
                          value={ingDraft.stockQty}
                          onChange={(e) =>
                            setIngDraft({
                              ...ingDraft,
                              stockQty: e.target.value,
                            })
                          }
                          className="w-full min-h-[36px] rounded-lg border border-[#D8C9C1] bg-white px-2.5 font-bold tabular-nums"
                        />
                      </label>

                      <label className="space-y-0.5">
                        <span className="text-[10px] font-bold text-[#432724]/75">
                          Alerta estoque mínimo
                        </span>
                        <input
                          type="number"
                          step="0.5"
                          min="0"
                          value={ingDraft.minStockQty}
                          onChange={(e) =>
                            setIngDraft({
                              ...ingDraft,
                              minStockQty: e.target.value,
                            })
                          }
                          className="w-full min-h-[36px] rounded-lg border border-[#D8C9C1] bg-white px-2.5 tabular-nums"
                        />
                      </label>

                      <label className="col-span-2 space-y-0.5">
                        <span className="text-[10px] font-bold text-[#432724]/75">
                          Loja / Fornecedor
                        </span>
                        <input
                          type="text"
                          value={ingDraft.supplier}
                          onChange={(e) =>
                            setIngDraft({
                              ...ingDraft,
                              supplier: e.target.value,
                            })
                          }
                          placeholder="Ex.: Lojinha da Rua da Feira, Um Superatacado..."
                          className="w-full min-h-[36px] rounded-lg border border-[#D8C9C1] bg-white px-2.5"
                        />
                      </label>

                      <label className="col-span-2 space-y-0.5">
                        <span className="text-[10px] font-bold text-[#432724]/75">
                          Observações
                        </span>
                        <input
                          type="text"
                          value={ingDraft.notes}
                          onChange={(e) =>
                            setIngDraft({ ...ingDraft, notes: e.target.value })
                          }
                          placeholder="Notas de qualidade, promoção ou 'EVITAR'"
                          className="w-full min-h-[36px] rounded-lg border border-[#D8C9C1] bg-white px-2.5"
                        />
                      </label>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E7DCD6]">
                      {confirmDeleteIngId === ing.id ? (
                        <button
                          type="button"
                          onClick={() =>
                            void handleDeleteIngredient(ing.id, ing.name)
                          }
                          className="min-h-[36px] px-3 rounded-lg bg-[#B81D38] text-white text-xs font-bold inline-flex items-center gap-1"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Confirmar exclusão</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteIngId(ing.id)}
                          className="min-h-[36px] px-2.5 rounded-lg border border-[#B81D38]/35 text-[#B81D38] bg-white text-xs font-bold inline-flex items-center gap-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Excluir</span>
                        </button>
                      )}

                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingIngId(null);
                            setIngDraft(null);
                            setConfirmDeleteIngId(null);
                          }}
                          className="min-h-[36px] px-3 rounded-lg border border-[#D8C9C1] bg-white text-xs font-bold text-[#432724]"
                        >
                          Cancelar
                        </button>
                        <button
                          type="submit"
                          disabled={saving}
                          className="min-h-[36px] px-3.5 rounded-lg bg-[#1E5631] text-white text-xs font-bold inline-flex items-center gap-1"
                        >
                          <Save className="w-3.5 h-3.5" />
                          <span>Salvar</span>
                        </button>
                      </div>
                    </div>
                  </form>
                );
              }

              return (
                <div
                  key={ing.id}
                  className={`rounded-2xl border bg-white p-3.5 shadow-neubas-sm space-y-2.5 ${
                    isAvoid ? "border-[#B81D38]/40" : "border-[#E7DCD6]"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div className="relative shrink-0">
                        {ing.imageUrl ? (
                          <>
                            <button
                              type="button"
                              onClick={() => setZoomIngredient(ing)}
                              className="block rounded-xl focus:outline-none focus:ring-2 focus:ring-[#1E5631]/40"
                              title="Ver foto maior"
                            >
                              <IngredientPhotoThumb
                                imageUrl={ing.imageUrl}
                                alt={ing.name}
                                isPackaging={
                                  ing.category === "Embalagens & Festa"
                                }
                                className="w-16 h-16 rounded-xl"
                              />
                            </button>
                            <button
                              type="button"
                              disabled={uploadingIngPhotoId === ing.id}
                              onClick={() => {
                                quickPhotoTargetIdRef.current = ing.id;
                                quickPhotoInputRef.current?.click();
                              }}
                              className="absolute -bottom-1.5 -right-1.5 w-6 h-6 rounded-full bg-white border border-[#D8C9C1] text-[#432724] shadow-sm flex items-center justify-center hover:border-[#432724]"
                              title="Trocar foto"
                              aria-label={`Trocar foto de ${ing.name}`}
                            >
                              {uploadingIngPhotoId === ing.id ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <Camera className="w-3 h-3" />
                              )}
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            disabled={uploadingIngPhotoId === ing.id}
                            onClick={() => {
                              quickPhotoTargetIdRef.current = ing.id;
                              quickPhotoInputRef.current?.click();
                            }}
                            className={`w-16 h-16 rounded-xl border border-dashed flex flex-col items-center justify-center gap-1 transition active-press ${
                              ing.category === "Embalagens & Festa"
                                ? "border-[#1E5631]/45 bg-[#F2F8F4]/70 text-[#1E5631] hover:border-[#1E5631]"
                                : "border-[#D8C9C1] bg-[#FAF7F5] text-[#432724]/55 hover:border-[#432724] hover:text-[#432724]"
                            }`}
                            title="Adicionar foto"
                          >
                            {uploadingIngPhotoId === ing.id ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <Camera className="w-4 h-4" />
                            )}
                            <span className="text-[10px] font-extrabold leading-none">
                              {uploadingIngPhotoId === ing.id
                                ? `${photoUploadProgress}%`
                                : "+ Foto"}
                            </span>
                          </button>
                        )}
                      </div>

                      <div className="min-w-0">
                      <p className="text-[11px] font-bold text-[#5A2A45]">
                        {ing.category} ·{" "}
                        <span
                          className={
                            ing.status === "comprado"
                              ? "text-[#1E5631]"
                              : ing.status === "fazenda"
                                ? "text-[#9A6B16]"
                                : "text-[#432724]/70"
                          }
                        >
                          {ing.status === "fazenda"
                            ? "Fazenda"
                            : ing.status === "comprado"
                              ? "Comprado"
                              : "Cotação"}
                        </span>
                      </p>
                      <h4 className="font-display font-extrabold text-sm text-[#432724] leading-snug">
                        {ing.name}
                      </h4>
                      <p className="text-[11px] text-[#432724]/70 tabular-nums">
                        Embalagem: {ing.packageSize}
                        {ing.unit} · {formatUnitRate(ing)}
                      </p>
                      {(ing.regularPrice ||
                        ing.promoValidUntil ||
                        ing.supplier) && (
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
                      {ing.notes && (
                        <p
                          className={`text-[11px] mt-0.5 ${
                            isAvoid
                              ? "font-bold text-[#B81D38]"
                              : "text-[#432724]/65"
                          }`}
                        >
                          {ing.notes}
                        </p>
                      )}
                    </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => startEditIngredient(ing)}
                        className="min-h-[34px] px-2.5 rounded-xl bg-[#FAF7F5] border border-[#D8C9C1] hover:border-[#432724] text-[#432724] text-[11px] font-bold inline-flex items-center gap-1 active-press"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>Editar</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleRegisterPurchasePackage(ing)}
                        disabled={saving}
                        className="min-h-[34px] px-2.5 rounded-xl bg-[#F2F8F4] border border-[#1E5631]/30 text-[#1E5631] text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap active-press"
                      >
                        <ShoppingCart className="w-3 h-3" />
                        <span>+1 pct</span>
                      </button>
                    </div>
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

      {/* TAB 3: FINANCEIRO, SPRINT & VISUALIZAÇÕES */}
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
                Site: {formatBRL(ordersRev.totalRevenue)} (
                {ordersRev.totalOrders} ped.) · Feira:{" "}
                {formatBRL(financeSummary.manualSales)}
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
                Insumos {formatBRL(financeSummary.totalPurchases)} · Viagens{" "}
                {formatBRL(financeSummary.totalTrips)}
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
                Hoje: {viewsStats?.today ?? 0} · 30 dias:{" "}
                {viewsStats?.last30Days ?? 0} · Total: {viewsStats?.total ?? 0}
              </p>
            </div>
          </div>

          {/* Sprint até 08/01/2027 Tracker */}
          <section className="rounded-2xl border border-[#1E5631]/25 bg-[#F2F8F4]/70 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-[#1E5631] inline-flex items-center gap-1.5">
                  <Target className="w-4 h-4" />
                  <span>Sprint de Vendas até 08/01/2027</span>
                </p>
                <h4 className="font-display font-extrabold text-base text-[#432724]">
                  Teto R$ 500 de produção → Meta R$ 2.000+ (3 viagens · R$ 150 gasolina)
                </h4>
              </div>
              <span className="text-xs font-extrabold text-[#1E5631] bg-white border border-[#1E5631]/25 px-3 py-1 rounded-lg tabular-nums">
                Saldo livre p/ compras: {formatBRL(financeSummary.sprintBudgetRemaining)}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl bg-white border border-[#E7DCD6] p-3 space-y-1.5">
                <div className="flex justify-between font-bold text-[#432724]">
                  <span>Compras de insumos vs. teto (R$ 500,00)</span>
                  <span className="tabular-nums text-[#B81D38]">
                    {formatBRL(financeSummary.totalPurchases)} ({financeSummary.sprintBudgetPct}%)
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-[#FAF7F5] border border-[#E7DCD6] overflow-hidden">
                  <div
                    className="h-full bg-[#B81D38] transition-all"
                    style={{ width: `${financeSummary.sprintBudgetPct}%` }}
                  />
                </div>
              </div>

              <div className="rounded-xl bg-white border border-[#E7DCD6] p-3 space-y-1.5">
                <div className="flex justify-between font-bold text-[#432724]">
                  <span>Faturamento acumulado vs. meta (R$ 2.000,00)</span>
                  <span className="tabular-nums text-[#1E5631]">
                    {formatBRL(financeSummary.totalRevenue)} ({financeSummary.sprintRevenuePct}%)
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-[#FAF7F5] border border-[#E7DCD6] overflow-hidden">
                  <div
                    className="h-full bg-[#1E5631] transition-all"
                    style={{ width: `${financeSummary.sprintRevenuePct}%` }}
                  />
                </div>
              </div>
            </div>
          </section>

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
                  <strong>{formatBRL(state.tripBreakEvenSales)}</strong> em
                  vendas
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
                    Amortização das ferramentas (
                    {formatBRL(state.initialToolsInvestment)})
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
                  Assim que os clientes navegarem pela loja, o gráfico diário
                  aparece aqui automaticamente. Você também pode colar seu ID do
                  Google Analytics (G-XXXX) na aba <strong>Logo &amp; Frete</strong>.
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

      <input
        ref={quickPhotoInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          const targetId = quickPhotoTargetIdRef.current;
          e.target.value = "";
          quickPhotoTargetIdRef.current = null;
          if (file && targetId) {
            void handleQuickUploadIngredientPhoto(targetId, file);
          }
        }}
      />

      <IngredientPhotoLightbox
        item={zoomIngredient}
        onClose={() => setZoomIngredient(null)}
      />
    </div>
  );
}
