import {
  ArrowRight,
  Crown,
  Flame,
  ShoppingBag,
  ShoppingBasket,
  User,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AccountAndPages, NewsletterCard } from "./components/AccountAndPages";
import { AdminPanel } from "./components/AdminPanel";
import { WickerBasketIllustration } from "./components/ArtisanalArtwork";
import { BagDrawer, type LiveBasketPreview } from "./components/BagDrawer";
import { CheckoutModal } from "./components/CheckoutModal";
import { ClubNeubas } from "./components/ClubNeubas";
import { MesaBuilder } from "./components/MesaBuilder";
import { OfflineIndicator, PWAInstallButton } from "./components/PWAInstallButton";
import { ReelsCarousel } from "./components/ReelsCarousel";
import {
  formatBRL,
  GIFT_PACKAGING_FEE,
  STORAGE_KEYS,
} from "./config/neubasConfig";
import { BASKET_TIERS, INITIAL_PRODUCTS } from "./data/initialProducts";
import { useResolvedMedia } from "./services/mediaStore";
import {
  fetchProductsCatalog,
  loadBrandSettings,
  saveBrandSettings,
  saveLocalProducts,
  syncBrandSettingsToSheets,
  syncProductMutation,
} from "./services/sheetsApi";
import type {
  ActiveBasketState,
  AppTab,
  BagItem,
  BasketTierId,
  BrandSettings,
  ClubPlan,
  CustomerProfile,
  OrderRecord,
  PackagingId,
  Product,
} from "./types/neubas";

const DEFAULT_FAVICON_URL = "/icon.svg";
const DEFAULT_APPLE_ICON_URL = "/apple-touch-icon.png";
const APP_TAB_ORDER: AppTab[] = ["destaques", "mesa", "club", "conta"];

const DEFAULT_BASKET: ActiveBasketState = {
  tierId: "classica",
  items: {},
  packaging: "kraft",
  cardMessage: "",
};

const FESTIM_PARTICLES = [
  { tx: "-36px", ty: "-22px", rot: "-120deg", color: "#F28C28", shape: "circle" },
  { tx: "-18px", ty: "-34px", rot: "80deg", color: "#A9C93A", shape: "rect" },
  { tx: "6px", ty: "-38px", rot: "160deg", color: "#E98A7B", shape: "circle" },
  { tx: "28px", ty: "-28px", rot: "210deg", color: "#FBF1DE", shape: "rect" },
  { tx: "38px", ty: "6px", rot: "110deg", color: "#F28C28", shape: "circle" },
  { tx: "24px", ty: "28px", rot: "-90deg", color: "#A9C93A", shape: "rect" },
  { tx: "-8px", ty: "32px", rot: "150deg", color: "#B3243F", shape: "circle" },
  { tx: "-32px", ty: "20px", rot: "-145deg", color: "#E98A7B", shape: "rect" },
] as const;

function loadJsonStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [products, setProducts] = useState<Product[]>(INITIAL_PRODUCTS);
  const [activeTab, setActiveTab] = useState<AppTab>("destaques");
  const [isAdminRoute, setIsAdminRoute] = useState(
    () => window.location.hash === "#/admin"
  );
  // Keep staff auth strictly in React memory (never persisted to web storage)
  const [isStaffAuthenticated, setIsStaffAuthenticated] = useState(false);

  const [brand, setBrand] = useState<BrandSettings>(() => loadBrandSettings());
  const [sheetsStatus, setSheetsStatus] = useState<{
    source: "sheets" | "local";
    count: number;
  }>({ source: "local", count: INITIAL_PRODUCTS.length });
  const [logoImgFailed, setLogoImgFailed] = useState(false);

  const resolvedLogoUrl = useResolvedMedia(brand.logoUrl);
  const resolvedAppIconUrl = useResolvedMedia(brand.appIconUrl);

  const [basket, setBasket] = useState<ActiveBasketState>(() =>
    loadJsonStorage(STORAGE_KEYS.BASKET, DEFAULT_BASKET)
  );
  const [bag, setBag] = useState<BagItem[]>(() =>
    loadJsonStorage(STORAGE_KEYS.BAG, [])
  );
  const [customer, setCustomer] = useState<CustomerProfile | null>(() =>
    loadJsonStorage<CustomerProfile | null>(STORAGE_KEYS.CUSTOMER, null)
  );
  const [orders, setOrders] = useState<OrderRecord[]>(() =>
    loadJsonStorage<OrderRecord[]>(STORAGE_KEYS.ORDERS, [])
  );

  const [bagOpen, setBagOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [bagBurstKey, setBagBurstKey] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const tabSwipeStartRef = useRef<{ x: number; y: number; time: number } | null>(null);

  const triggerBagFestim = useCallback(() => {
    setBagBurstKey((k) => k + 1);
  }, []);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 2800);
  }, []);

  // Reset logo fallback state whenever the custom logo URL changes
  useEffect(() => {
    setLogoImgFailed(false);
  }, [resolvedLogoUrl]);

  // Dynamically sync browser favicon and iOS/Android home-screen icon
  useEffect(() => {
    const favicon = document.getElementById(
      "neubas-favicon"
    ) as HTMLLinkElement | null;
    if (favicon) {
      if (resolvedAppIconUrl) {
        favicon.type = "image/png";
        favicon.href = resolvedAppIconUrl;
      } else {
        favicon.type = "image/svg+xml";
        favicon.href = DEFAULT_FAVICON_URL;
      }
    }

    const appleIcon = document.getElementById(
      "neubas-apple-icon"
    ) as HTMLLinkElement | null;
    if (appleIcon) {
      appleIcon.href = resolvedAppIconUrl || DEFAULT_APPLE_ICON_URL;
    }
  }, [resolvedAppIconUrl]);

  // Load products from Google Sheets (or offline Neubas fallback)
  const refreshProducts = useCallback(async () => {
    const { products: loaded, source } = await fetchProductsCatalog();
    setProducts(loaded);
    setSheetsStatus({ source, count: loaded.length });
  }, []);

  useEffect(() => {
    refreshProducts();
  }, [refreshProducts]);

  // Listen to /#/admin hash navigation
  useEffect(() => {
    const onHashChange = () => {
      setIsAdminRoute(window.location.hash === "#/admin");
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  // Persist basket and bag
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.BASKET, JSON.stringify(basket));
    } catch {
      // ignore storage errors
    }
  }, [basket]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.BAG, JSON.stringify(bag));
    } catch {
      // ignore storage errors
    }
  }, [bag]);

  const activeTier = useMemo(
    () => BASKET_TIERS.find((t) => t.id === basket.tierId) ?? BASKET_TIERS[1],
    [basket.tierId]
  );

  const productMap = useMemo(() => {
    const m = new Map<string, Product>();
    products.forEach((p) => m.set(p.id, p));
    return m;
  }, [products]);

  const flatBasketProducts = useMemo(() => {
    const list: Product[] = [];
    Object.entries(basket.items).forEach(([id, qty]) => {
      const p = productMap.get(id);
      if (!p) return;
      for (let i = 0; i < qty; i++) list.push(p);
    });
    return list;
  }, [basket.items, productMap]);

  const liveBasket: LiveBasketPreview | null = useMemo(() => {
    const lines = Object.entries(basket.items)
      .filter(([, qty]) => qty > 0)
      .map(([id, qty]) => {
        const product = productMap.get(id);
        return product ? { product, qty } : null;
      })
      .filter((l): l is { product: Product; qty: number } => l !== null);

    const itemCount = lines.reduce((sum, l) => sum + l.qty, 0);
    if (itemCount === 0) return null;

    const subtotalBeforeDiscount = lines.reduce(
      (sum, l) => sum + l.product.price * l.qty,
      0
    );
    const discountAmount = Number(
      ((subtotalBeforeDiscount * activeTier.discountPercent) / 100).toFixed(2)
    );
    const packagingFee = basket.packaging === "presente" ? GIFT_PACKAGING_FEE : 0;
    const total = Number(
      Math.max(0, subtotalBeforeDiscount - discountAmount + packagingFee).toFixed(2)
    );

    return {
      tier: activeTier,
      basket,
      lines,
      itemCount,
      subtotalBeforeDiscount,
      discountAmount,
      packagingFee,
      total,
    };
  }, [basket, productMap, activeTier]);

  const basketCount = flatBasketProducts.length;
  const savedBagCount = bag.reduce((sum, item) => sum + item.quantity, 0);
  // Live Sacola badge always updates immediately with every sweet added!
  const topSacolaCount = savedBagCount + basketCount;

  const buildBagItemFromLiveBasket = useCallback((): BagItem | null => {
    if (!liveBasket) return null;
    return {
      id: `basket-${Date.now().toString(36)}`,
      type: "basket",
      title: `Cesta ${liveBasket.tier.name} (${liveBasket.itemCount} doces)`,
      subtitle:
        liveBasket.tier.discountPercent > 0
          ? `${liveBasket.tier.discountPercent}% de desconto aplicado`
          : "Seleção artesanal da Mesa da Neubas",
      unitPrice: liveBasket.total,
      quantity: 1,
      accentColor: liveBasket.tier.accentColor,
      basketDetails: {
        tierName: liveBasket.tier.name,
        discountPercent: liveBasket.tier.discountPercent,
        subtotalBeforeDiscount: liveBasket.subtotalBeforeDiscount,
        discountAmount: liveBasket.discountAmount,
        packagingLabel:
          liveBasket.basket.packaging === "presente"
            ? "Caixa presente com laço e cartão"
            : "Caixa kraft",
        packagingFee: liveBasket.packagingFee,
        cardMessage: liveBasket.basket.cardMessage.trim(),
        lines: liveBasket.lines.map((l) => ({
          productId: l.product.id,
          name: l.product.name,
          qty: l.qty,
          unitPrice: l.product.price,
        })),
      },
    };
  }, [liveBasket]);

  const checkoutItems = useMemo(() => {
    const liveEntry = buildBagItemFromLiveBasket();
    return liveEntry ? [liveEntry, ...bag] : bag;
  }, [buildBagItemFromLiveBasket, bag]);

  const switchTab = (tab: AppTab) => {
    if (isAdminRoute) {
      window.location.hash = "";
      setIsAdminRoute(false);
    }
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // Native Android swipe left/right between the 4 main tabs (never blocks carousels or inputs)
  const handleMainTouchStart = (e: React.TouchEvent<HTMLElement>) => {
    if (isAdminRoute || bagOpen || checkoutOpen) return;
    const target = e.target as HTMLElement | null;
    if (
      target?.closest(
        '[data-horizontal-scroll="true"], input, textarea, select, [contenteditable="true"]'
      )
    ) {
      tabSwipeStartRef.current = null;
      return;
    }
    const t = e.touches[0];
    if (!t) return;
    tabSwipeStartRef.current = { x: t.clientX, y: t.clientY, time: Date.now() };
  };

  const handleMainTouchEnd = (e: React.TouchEvent<HTMLElement>) => {
    const start = tabSwipeStartRef.current;
    tabSwipeStartRef.current = null;
    if (!start || isAdminRoute || bagOpen || checkoutOpen) return;

    const t = e.changedTouches[0];
    if (!t) return;
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    const elapsed = Date.now() - start.time;

    // Require clear intentional horizontal swipe
    if (elapsed > 650 || Math.abs(dx) < 68 || Math.abs(dx) < Math.abs(dy) * 1.6) {
      return;
    }

    const currentIdx = APP_TAB_ORDER.indexOf(activeTab);
    if (currentIdx === -1) return;
    const nextIdx = dx < 0 ? currentIdx + 1 : currentIdx - 1;
    if (nextIdx >= 0 && nextIdx < APP_TAB_ORDER.length) {
      if (typeof navigator !== "undefined" && "vibrate" in navigator) {
        try {
          navigator.vibrate(10);
        } catch {
          // ignore vibration unsupported
        }
      }
      switchTab(APP_TAB_ORDER[nextIdx]);
    }
  };

  const handleSelectTier = (tierId: BasketTierId) => {
    const targetTier = BASKET_TIERS.find((t) => t.id === tierId);
    if (!targetTier) return;

    setBasket((prev) => {
      const currentTotal = Object.values(prev.items).reduce((a, b) => a + b, 0);
      if (currentTotal <= targetTier.capacity) {
        return { ...prev, tierId };
      }

      const trimmed: Record<string, number> = {};
      let remaining = targetTier.capacity;
      for (const [id, qty] of Object.entries(prev.items)) {
        if (remaining <= 0) break;
        const keep = Math.min(qty, remaining);
        if (keep > 0) {
          trimmed[id] = keep;
          remaining -= keep;
        }
      }
      showToast(`Cesta ajustada para ${targetTier.capacity} itens.`);
      return { ...prev, tierId, items: trimmed };
    });
  };

  const handleAddToBasket = (product: Product) => {
    const tier = activeTier;
    const currentTotal = Object.values(basket.items).reduce((a, b) => a + b, 0);

    if (currentTotal >= tier.capacity) {
      triggerBagFestim();
      showToast(
        `Cesta ${tier.name} completa! Abra a Sacola lá em cima para finalizar.`
      );
      return;
    }

    const nextTotal = currentTotal + 1;
    setBasket((prev) => ({
      ...prev,
      items: {
        ...prev.items,
        [product.id]: (prev.items[product.id] ?? 0) + 1,
      },
    }));

    triggerBagFestim();

    if (nextTotal >= tier.capacity) {
      showToast(
        `Cesta ${tier.name} completa (${nextTotal}/${tier.capacity})! Toque na Sacola para finalizar.`
      );
    } else {
      showToast(`${product.name} na cesta (${nextTotal}/${tier.capacity})`);
    }
  };

  const handleRemoveFromBasket = (productId: string) => {
    setBasket((prev) => {
      const curr = prev.items[productId] ?? 0;
      if (curr <= 1) {
        const nextItems = { ...prev.items };
        delete nextItems[productId];
        return { ...prev, items: nextItems };
      }
      return {
        ...prev,
        items: {
          ...prev.items,
          [productId]: curr - 1,
        },
      };
    });
  };

  const handleSurpriseMe = () => {
    const visible = products.filter((p) => p.visible);
    if (visible.length === 0) return;

    const currentTotal = Object.values(basket.items).reduce((a, b) => a + b, 0);
    const slotsLeft = activeTier.capacity - currentTotal;
    if (slotsLeft <= 0) return;

    setBasket((prev) => {
      const nextItems = { ...prev.items };
      const shuffled = [...visible].sort(() => Math.random() - 0.5);
      for (let i = 0; i < slotsLeft; i++) {
        const pick = shuffled[i % shuffled.length];
        nextItems[pick.id] = (nextItems[pick.id] ?? 0) + 1;
      }
      return { ...prev, items: nextItems };
    });

    triggerBagFestim();
    showToast(
      `Cesta preenchida com ${slotsLeft} favoritos! Toque na Sacola lá em cima para finalizar.`
    );
  };

  const handleClearBasket = () => {
    setBasket((prev) => ({
      ...prev,
      items: {},
      cardMessage: "",
    }));
    showToast("Cesta esvaziada.");
  };

  const handleChangePackaging = (packaging: PackagingId) => {
    setBasket((prev) => ({ ...prev, packaging }));
  };

  const handleChangeCardMessage = (cardMessage: string) => {
    setBasket((prev) => ({ ...prev, cardMessage }));
  };

  const handleCommitBasketToBag = (openDrawer = true) => {
    const bagEntry = buildBagItemFromLiveBasket();
    if (!bagEntry) return;

    setBag((prev) => [bagEntry, ...prev]);
    setBasket({
      tierId: basket.tierId,
      items: {},
      packaging: "kraft",
      cardMessage: "",
    });
    triggerBagFestim();
    if (openDrawer) {
      setBagOpen(true);
    }
    showToast(`Cesta ${activeTier.name} salva! Você já pode montar outra se quiser.`);
  };

  const handleSubscribePlan = (plan: ClubPlan) => {
    setBag((prev) => {
      const existing = prev.find((i) => i.id === plan.id);
      if (existing) {
        return prev.map((i) =>
          i.id === plan.id ? { ...i, quantity: i.quantity + 1 } : i
        );
      }
      const newEntry: BagItem = {
        id: plan.id,
        type: "club",
        title: plan.name,
        subtitle: `Assinatura mensal · Frete grátis`,
        unitPrice: plan.price,
        quantity: 1,
        accentColor: plan.accentColor,
        freeShippingEligible: true,
      };
      return [newEntry, ...prev];
    });
    triggerBagFestim();
    setBagOpen(true);
    showToast(`${plan.name} adicionado com frete grátis!`);
  };

  const handleUpdateBagQty = (itemId: string, delta: number) => {
    setBag((prev) =>
      prev
        .map((item) =>
          item.id === itemId ? { ...item, quantity: item.quantity + delta } : item
        )
        .filter((item) => item.quantity > 0)
    );
  };

  const handleRemoveBagItem = (itemId: string) => {
    setBag((prev) => prev.filter((item) => item.id !== itemId));
  };

  const handleSaveCustomer = (profile: CustomerProfile) => {
    setCustomer(profile);
    try {
      localStorage.setItem(STORAGE_KEYS.CUSTOMER, JSON.stringify(profile));
    } catch {
      // ignore storage errors
    }
  };

  const handleLogoutCustomer = () => {
    setCustomer(null);
    setOrders([]);
    localStorage.removeItem(STORAGE_KEYS.CUSTOMER);
    localStorage.removeItem(STORAGE_KEYS.ORDERS);
    showToast("Dados e histórico removidos deste aparelho.");
  };

  const handleOrderCompleted = (
    order: OrderRecord,
    updatedCustomer: CustomerProfile
  ) => {
    setBag([]);
    setBasket({
      tierId: basket.tierId,
      items: {},
      packaging: "kraft",
      cardMessage: "",
    });
    handleSaveCustomer(updatedCustomer);
    setOrders((prev) => [order, ...prev].slice(0, 15));
  };

  // Staff / Admin handlers
  const handleStaffAuthenticated = () => {
    setIsStaffAuthenticated(true);
    showToast("Acesso da equipe liberado!");
  };

  const handleOpenAdmin = () => {
    window.location.hash = "#/admin";
    setIsAdminRoute(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleExitAdmin = () => {
    window.location.hash = "";
    setIsAdminRoute(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleLogoutStaff = () => {
    setIsStaffAuthenticated(false);
    if (isAdminRoute) {
      window.location.hash = "";
      setIsAdminRoute(false);
    }
    showToast("Sessão da equipe encerrada.");
  };

  const handleUpdateBrand = async (next: BrandSettings) => {
    setBrand(next);
    saveBrandSettings(next);
    await syncBrandSettingsToSheets(next);
    showToast("Identidade visual atualizada!");
  };

  const handleCreateProduct = async (product: Product) => {
    setProducts((prev) => {
      const next = [product, ...prev];
      saveLocalProducts(next);
      return next;
    });
    await syncProductMutation("create", product);
    showToast(`${product.name} criado!`);
  };

  const handleUpdateProduct = async (product: Product) => {
    setProducts((prev) => {
      const next = prev.map((p) => (p.id === product.id ? product : p));
      saveLocalProducts(next);
      return next;
    });
    await syncProductMutation("update", product);
    showToast(`${product.name} atualizado!`);
  };

  const handleToggleProductVisibility = async (product: Product) => {
    const updated = { ...product, visible: !product.visible };
    setProducts((prev) => {
      const next = prev.map((p) => (p.id === product.id ? updated : p));
      saveLocalProducts(next);
      return next;
    });
    await syncProductMutation("toggle", updated);
    showToast(
      updated.visible ? `${updated.name} visível na loja.` : `${updated.name} ocultado.`
    );
  };

  const handleDeleteProduct = async (product: Product) => {
    setProducts((prev) => {
      const next = prev.filter((p) => p.id !== product.id);
      saveLocalProducts(next);
      return next;
    });
    await syncProductMutation("delete", product);
    showToast(`${product.name} excluído.`);
  };

  const bagPlanIds = bag.filter((i) => i.type === "club").map((i) => i.id);

  return (
    <div className="min-h-dvh w-full bg-gingham-fine flex flex-col">
      {/* Unified Full-Width Sticky Top App Bar */}
      <header className="sticky top-0 z-30 w-full safe-top bg-white/95 backdrop-blur-sm border-b-[2.5px] border-[#3b1f1c]">
        <div className="max-w-6xl mx-auto min-h-[76px] sm:min-h-[92px] md:min-h-[108px] py-1.5 px-4 sm:px-6 flex items-center justify-between gap-3 sm:gap-6">
          <button
            type="button"
            onClick={() => switchTab("destaques")}
            aria-label="Ir para a tela inicial Neubas"
            className="flex items-center whitespace-nowrap shrink-0 text-left"
          >
            {resolvedLogoUrl && !logoImgFailed ? (
              <span className="block w-[160px] h-[64px] sm:w-[215px] sm:h-[86px] md:w-[250px] md:h-[100px] shrink-0 overflow-hidden flex items-center">
                <img
                  src={resolvedLogoUrl}
                  alt="Logo Neubas"
                  referrerPolicy="no-referrer"
                  onError={() => setLogoImgFailed(true)}
                  className="w-full h-full object-contain object-left"
                />
              </span>
            ) : (
              <span className="font-display font-extrabold text-3xl sm:text-4xl tracking-tight text-[#B3243F]">
                Neubas
              </span>
            )}
          </button>

          {/* Desktop Navigation Tabs */}
          <nav
            aria-label="Navegação principal desktop"
            className="hidden md:flex items-center gap-6"
          >
            {(
              [
                { id: "destaques", label: "Destaques" },
                { id: "mesa", label: "Montar Cesta" },
                { id: "club", label: "Club" },
                { id: "conta", label: "Conta" },
              ] as const
            ).map((tab) => {
              const isActive = !isAdminRoute && activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => switchTab(tab.id)}
                  aria-current={isActive ? "page" : undefined}
                  className={`relative py-2 text-sm font-bold whitespace-nowrap shrink-0 transition-colors ${
                    isActive
                      ? "text-[#B3243F] underline decoration-[2.5px] underline-offset-8"
                      : "text-[#3b1f1c]/80 hover:text-[#3b1f1c]"
                  }`}
                >
                  <span>{tab.label}</span>
                  {tab.id === "mesa" && basketCount > 0 && (
                    <span className="ml-1.5 inline-flex items-center justify-center min-w-[20px] h-5 px-1 rounded-md bg-[#F28C28] text-[#3b1f1c] border border-[#3b1f1c] font-display font-extrabold text-[11px] tabular-nums">
                      {basketCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right Actions: Install App (Android/iOS) + Sacola with Festive Burst */}
          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton compact />

            <div className="relative shrink-0">
              {bagBurstKey > 0 && (
                <div
                  key={`festim-${bagBurstKey}`}
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-visible z-40"
                >
                  {FESTIM_PARTICLES.map((p, idx) => (
                    <span
                      key={idx}
                      className={`animate-confetti absolute ${
                        p.shape === "circle"
                          ? "w-2.5 h-2.5 rounded-full"
                          : "w-2.5 h-1.5 rounded-xs"
                      } border border-[#3b1f1c]/60`}
                      style={
                        {
                          backgroundColor: p.color,
                          "--tx": p.tx,
                          "--ty": p.ty,
                          "--rot": p.rot,
                        } as React.CSSProperties
                      }
                    />
                  ))}
                </div>
              )}

              <button
                key={`bag-btn-${bagBurstKey}`}
                type="button"
                onClick={() => setBagOpen(true)}
                aria-label={`Abrir sacola com ${topSacolaCount} itens`}
                className={`min-h-[42px] px-3.5 py-1.5 rounded-xl bg-[#B3243F] hover:bg-[#9c1d35] text-[#FBF1DE] border-2 border-[#3b1f1c] shadow-neubas-sm active-press flex items-center gap-2 whitespace-nowrap shrink-0 ${
                  bagBurstKey > 0 ? "animate-bag-pop" : ""
                }`}
              >
                <ShoppingBag className="w-4 h-4" />
                <span className="text-xs font-bold">Sacola</span>
                <span className="min-w-[22px] h-[22px] px-1 rounded-md bg-[#FBF1DE] text-[#3b1f1c] border border-[#3b1f1c] font-display font-extrabold text-xs tabular-nums flex items-center justify-center">
                  {topSacolaCount}
                </span>
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Unified Full-Screen Scrollable Content (supports horizontal swipe between tabs on mobile) */}
      <main
        onTouchStart={handleMainTouchStart}
        onTouchEnd={handleMainTouchEnd}
        className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 pt-5 pb-[calc(6rem+env(safe-area-inset-bottom,0px))] md:pb-12"
      >
        {isAdminRoute ? (
          <AdminPanel
            isAuthenticated={isStaffAuthenticated}
            products={products}
            brand={brand}
            sheetsStatus={sheetsStatus}
            onAuthenticated={handleStaffAuthenticated}
            onExitAdmin={handleExitAdmin}
            onCreateProduct={handleCreateProduct}
            onUpdateProduct={handleUpdateProduct}
            onToggleVisibility={handleToggleProductVisibility}
            onDeleteProduct={handleDeleteProduct}
            onUpdateBrand={handleUpdateBrand}
            onRefreshFromSheets={async () => {
              await refreshProducts();
              showToast("Cardápio sincronizado!");
            }}
          />
        ) : activeTab === "destaques" ? (
          <div className="space-y-7 pb-4">
            <div className="max-w-2xl">
              <p className="text-xs font-medium text-[#5A2A45]">
                Cookies, bakes e patisserie artesanais
              </p>
              <h1 className="font-display font-extrabold text-[28px] sm:text-4xl leading-[1.12] text-[#3b1f1c] mt-1">
                Feito à mão, quentinho e com recheio de verdade.
              </h1>
            </div>

            <ReelsCarousel
              products={products}
              basketQuantities={basket.items}
              onAddToBasket={handleAddToBasket}
            />

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
              <section className="rounded-2xl border-[3px] border-[#3b1f1c] bg-white p-4 sm:p-5 shadow-neubas flex flex-col justify-between gap-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="space-y-1">
                    <p className="text-xs font-bold text-[#B3243F]">
                      A Mesa da Neubas
                    </p>
                    <h2 className="font-display font-extrabold text-xl sm:text-2xl leading-tight text-[#3b1f1c]">
                      Monte sua cesta com até 10% off
                    </h2>
                    <p className="text-xs sm:text-sm text-[#3b1f1c]/80 leading-relaxed">
                      {basketCount > 0
                        ? `Você já escolheu ${basketCount} de ${activeTier.capacity} itens na Cesta ${activeTier.name}.`
                        : "Escolha Mini (4), Clássica (8) ou Festa (12) com embalagem presente e recado."}
                    </p>
                  </div>
                  <div className="shrink-0">
                    <WickerBasketIllustration
                      capacity={activeTier.capacity}
                      items={flatBasketProducts}
                      compact
                    />
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => switchTab("mesa")}
                  className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-[#B3243F] hover:bg-[#9c1d35] text-[#FBF1DE] border-2 border-[#3b1f1c] shadow-neubas-sm active-press font-display font-extrabold text-sm flex items-center justify-center gap-2"
                >
                  <span>
                    {basketCount > 0
                      ? `Continuar cesta (${basketCount}/${activeTier.capacity})`
                      : "Ir para a Mesa da Neubas"}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </section>

              <section className="rounded-2xl border-[3px] border-[#3b1f1c] bg-white p-4 sm:p-5 shadow-neubas flex flex-col justify-between gap-4">
                <div className="space-y-1.5">
                  <p className="text-xs font-bold text-[#5A2A45]">
                    Assinatura mensal · Frete grátis
                  </p>
                  <h2 className="font-display font-extrabold text-xl sm:text-2xl text-[#3b1f1c] leading-tight">
                    Club Neubas a partir de {formatBRL(59)}/mês
                  </h2>
                  <p className="text-xs sm:text-sm text-[#3b1f1c]/75 leading-relaxed">
                    Receba fornadas fresquinhas todo mês com curadoria da confeiteira e frete grátis garantido em qualquer plano.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => switchTab("club")}
                  className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-[#F28C28] hover:bg-[#df7d1e] text-[#3b1f1c] border-2 border-[#3b1f1c] shadow-neubas-sm active-press font-display font-extrabold text-sm flex items-center justify-center gap-2"
                >
                  <span>Conhecer planos do Club</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </section>
            </div>

            <NewsletterCard onToast={showToast} />
          </div>
        ) : activeTab === "mesa" ? (
          <MesaBuilder
            products={products}
            basket={basket}
            onSelectTier={handleSelectTier}
            onAddProduct={handleAddToBasket}
            onRemoveProduct={handleRemoveFromBasket}
            onSurpriseMe={handleSurpriseMe}
            onClearBasket={handleClearBasket}
            onChangePackaging={handleChangePackaging}
            onChangeCardMessage={handleChangeCardMessage}
            onCommitBasketToBag={() => handleCommitBasketToBag(true)}
          />
        ) : activeTab === "club" ? (
          <ClubNeubas
            bagPlanIds={bagPlanIds}
            onSubscribePlan={handleSubscribePlan}
          />
        ) : (
          <AccountAndPages
            customer={customer}
            orders={orders}
            isStaffAuthenticated={isStaffAuthenticated}
            onSaveCustomer={handleSaveCustomer}
            onLogoutCustomer={handleLogoutCustomer}
            onStaffAuthenticated={handleStaffAuthenticated}
            onOpenAdmin={handleOpenAdmin}
            onLogoutStaff={handleLogoutStaff}
            onToast={showToast}
          />
        )}
      </main>

      {/* Tactile Feedback Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-[78px] md:bottom-6 left-4 right-4 z-40 pointer-events-none flex justify-center"
        >
          <div className="px-4 py-2.5 rounded-xl bg-[#3b1f1c] text-[#FBF1DE] border-2 border-[#FBF1DE] shadow-lg text-xs font-bold text-center max-w-md">
            {toast}
          </div>
        </div>
      )}

      {/* Offline Mode Indicator (only appears when disconnected) */}
      <OfflineIndicator />

      {/* Fixed Native Mobile Bottom Tab Bar */}
      <nav
        aria-label="Navegação principal"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-white border-t-[2.5px] border-[#3b1f1c] safe-bottom"
      >
        <div className="h-[66px] grid grid-cols-4 items-center px-1.5">
          {(
            [
              { id: "destaques", label: "Destaques", icon: Flame },
              { id: "mesa", label: "Montar Cesta", icon: ShoppingBasket },
              { id: "club", label: "Club", icon: Crown },
              { id: "conta", label: "Conta", icon: User },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const isActive = !isAdminRoute && activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => switchTab(tab.id)}
                aria-current={isActive ? "page" : undefined}
                className={`relative min-h-[52px] rounded-xl flex flex-col items-center justify-center gap-0.5 transition-colors ${
                  isActive
                    ? "bg-[#B3243F] text-[#FBF1DE] border-2 border-[#3b1f1c] shadow-neubas-sm"
                    : "text-[#3b1f1c]/75 hover:text-[#3b1f1c]"
                }`}
              >
                <div className="relative">
                  <Icon className="w-5 h-5" />
                  {tab.id === "mesa" && basketCount > 0 && (
                    <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-[#F28C28] text-[#3b1f1c] border border-[#3b1f1c] font-display font-extrabold text-[10px] leading-none tabular-nums flex items-center justify-center">
                      {basketCount}
                    </span>
                  )}
                </div>
                <span className="text-[10px] font-bold tracking-tight whitespace-nowrap">
                  {tab.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Slide-over Shopping Bag Drawer (shows live active basket + saved baskets/club) */}
      <BagDrawer
        isOpen={bagOpen}
        items={bag}
        liveBasket={liveBasket}
        onClose={() => setBagOpen(false)}
        onUpdateQty={handleUpdateBagQty}
        onRemoveItem={handleRemoveBagItem}
        onAddBasketProduct={handleAddToBasket}
        onRemoveBasketProduct={handleRemoveFromBasket}
        onClearActiveBasket={handleClearBasket}
        onChangeBasketPackaging={handleChangePackaging}
        onChangeBasketCardMessage={handleChangeCardMessage}
        onCommitAndStartAnotherBasket={() => {
          handleCommitBasketToBag(false);
          setBagOpen(false);
          switchTab("mesa");
        }}
        onProceedToCheckout={() => {
          setBagOpen(false);
          setCheckoutOpen(true);
        }}
        onGoToMesa={() => switchTab("mesa")}
      />

      {/* Checkout Modal (automatically includes live active basket + saved bag items) */}
      <CheckoutModal
        isOpen={checkoutOpen}
        items={checkoutItems}
        savedCustomer={customer}
        onClose={() => setCheckoutOpen(false)}
        onOrderCompleted={handleOrderCompleted}
      />
    </div>
  );
}
