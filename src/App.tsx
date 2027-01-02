import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Crown,
  ExternalLink,
  Flame,
  HeartHandshake,
  HelpCircle,
  MapPin,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  ShoppingBasket,
  User,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AccountAndPages, NewsletterCard } from "./components/AccountAndPages";
import { AdminPanel } from "./components/AdminPanel";
import {
  ProductMedia,
  WickerBasketIllustration,
} from "./components/ArtisanalArtwork";
import {
  BagDrawer,
  calculateBagTotals,
  type LiveBasketPreview,
} from "./components/BagDrawer";
import { BestSellersStories } from "./components/BestSellersStories";
import { CheckoutModal } from "./components/CheckoutModal";
import {
  ChristmasGarlandStrip,
  ChristmasHollyAccent,
  ChristmasWreathBadge,
} from "./components/ChristmasDecor";
import { ClubNeubas } from "./components/ClubNeubas";
import { CookieConsentBanner } from "./components/CookieConsentBanner";
import {
  HowToBuyModal,
  LocationOnboardingModal,
} from "./components/LocationAndTutorial";
import { MesaBuilder } from "./components/MesaBuilder";
import { NeubasBenefitsSection } from "./components/NeubasBenefitsSection";
import {
  NewYearBurstAccent,
  NewYearGarlandStrip,
  NewYearSparkleBadge,
} from "./components/NewYearDecor";
import { OndeEstamosSection } from "./components/OndeEstamosSection";
import { OfflineIndicator, PWAInstallButton } from "./components/PWAInstallButton";
import { ReelsCarousel } from "./components/ReelsCarousel";
import { buildWhatsAppUrl, formatBRL, STORAGE_KEYS } from "./config/neubasConfig";
import {
  applyGa4Consent,
  type CookieConsentChoice,
  DEFAULT_GA4_MEASUREMENT_ID,
  readCookieConsent,
  saveCookieConsent,
} from "./utils/cookieConsent";
import {
  getDeliveryScheduleSummaryText,
  getHomeAnnouncementBanner,
} from "./utils/deliverySchedule";
import {
  BASKET_TIERS,
  CLUB_PLANS,
  DEFAULT_IN_PERSON_EVENTS,
  DEFAULT_PACKAGING_OPTIONS,
  resolveHomeShowcase,
  resolveSeasonalDecor,
  resolveThemePalette,
} from "./data/storeDefaults";
import { onAuthStateChanged, type User as FirebaseUser } from "firebase/auth";
import {
  auth,
  checkIsFirebaseAdmin,
  consumeGoogleRedirectResult,
  describeFirebaseAuthError,
  signInWithGoogle,
  signOutFirebase,
} from "./firebase";
import { useResolvedMedia } from "./services/mediaStore";
import {
  clearAdminBearerToken,
  fetchAdminProducts,
  fetchMyNeonOrders,
  fetchMyNeonProfile,
  recordPageViewToNeon,
  saveBrandToNeon,
  saveMyNeonProfile,
  saveProductToNeon,
  syncCartSessionToNeon,
} from "./services/neonApi";
import {
  fetchProductsCatalog,
  loadBrandSettings,
  loadCachedProductsOnly,
  saveBrandSettings,
  saveLocalProducts,
} from "./services/sheetsApi";
import type {
  ActiveBasketState,
  AppTab,
  BagItem,
  BasketTierId,
  BrandSettings,
  CategoryFilter,
  ClubPlan,
  CustomerProfile,
  DeliveryLocation,
  OrderRecord,
  PackagingId,
  Product,
} from "./types/neubas";
import {
  applyShippingConfigToLocation,
  isProductAvailableForLocation,
  resolveShippingConfig,
} from "./utils/shippingZones";

const DEFAULT_FAVICON_URL = "/api/app-icon";
const DEFAULT_APPLE_ICON_URL = "/api/app-icon";
const APP_TAB_ORDER: AppTab[] = ["destaques", "mesa", "club", "conta"];

const DEFAULT_BASKET: ActiveBasketState = {
  tierId: "classica",
  items: {},
  packaging: "kraft",
  cardMessage: "",
};

const FESTIM_PARTICLES = [
  { tx: "-36px", ty: "-22px", rot: "-120deg", color: "#C89B3C", shape: "circle" },
  { tx: "-18px", ty: "-34px", rot: "80deg", color: "#1E5631", shape: "rect" },
  { tx: "6px", ty: "-38px", rot: "160deg", color: "#B81D38", shape: "circle" },
  { tx: "28px", ty: "-28px", rot: "210deg", color: "#F6DA8B", shape: "rect" },
  { tx: "38px", ty: "6px", rot: "110deg", color: "#C89B3C", shape: "circle" },
  { tx: "24px", ty: "28px", rot: "-90deg", color: "#1E5631", shape: "rect" },
  { tx: "-8px", ty: "32px", rot: "150deg", color: "#B81D38", shape: "circle" },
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
  const [products, setProducts] = useState<Product[]>(
    () => loadCachedProductsOnly() ?? []
  );
  const [adminProducts, setAdminProducts] = useState<Product[] | null>(null);
  const [catalogLoaded, setCatalogLoaded] = useState<boolean>(
    () => Boolean(loadCachedProductsOnly())
  );
  const [initialTrackCode] = useState<string>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      return (params.get("pedido") || "").trim().toUpperCase();
    } catch {
      return "";
    }
  });
  const [activeTab, setActiveTab] = useState<AppTab>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get("pedido")?.trim()) return "conta";
    } catch {
      // ignore
    }
    return "destaques";
  });
  const [mesaInitialCategory, setMesaInitialCategory] =
    useState<CategoryFilter>("Todos");
  const [isAdminRoute, setIsAdminRoute] = useState(
    () => window.location.hash === "#/admin"
  );
  // Keep staff auth strictly in React memory; Firebase Google Admin stays persistently signed in via browserLocalPersistence
  const [isStaffAuthenticated, setIsStaffAuthenticated] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [isFirebaseAdmin, setIsFirebaseAdmin] = useState(false);
  const [isAuthChecking, setIsAuthChecking] = useState(true);

  const [brand, setBrand] = useState<BrandSettings>(() => loadBrandSettings());
  const [sheetsStatus, setSheetsStatus] = useState<{
    source: "neon" | "local";
    count: number;
  }>({ source: "local", count: 0 });
  const [logoImgFailed, setLogoImgFailed] = useState(false);

  const resolvedLogoUrl = useResolvedMedia(brand.logoUrl);
  const resolvedAppIconUrl = useResolvedMedia(brand.appIconUrl);

  const activeClubPlans = useMemo(
    () => (brand.clubPlans && brand.clubPlans.length > 0 ? brand.clubPlans : CLUB_PLANS),
    [brand.clubPlans]
  );

  const activeBasketTiers = useMemo(
    () =>
      brand.basketTiers && brand.basketTiers.length > 0
        ? brand.basketTiers
        : BASKET_TIERS,
    [brand.basketTiers]
  );

  const activePackagingOptions = useMemo(
    () =>
      brand.packagingOptions && brand.packagingOptions.length > 0
        ? brand.packagingOptions
        : DEFAULT_PACKAGING_OPTIONS,
    [brand.packagingOptions]
  );

  const activeShippingConfig = useMemo(
    () => resolveShippingConfig(brand.shippingConfig),
    [brand.shippingConfig]
  );

  const activeInPersonEvents = useMemo(
    () =>
      Array.isArray(brand.inPersonEvents)
        ? brand.inPersonEvents
        : DEFAULT_IN_PERSON_EVENTS,
    [brand.inPersonEvents]
  );

  const activeHomeShowcase = useMemo(
    () => resolveHomeShowcase(brand.homeShowcase),
    [brand.homeShowcase]
  );

  const activeThemePalette = useMemo(
    () => resolveThemePalette(brand.themePalette),
    [brand.themePalette]
  );

  const activeSeasonalDecor = useMemo(
    () => resolveSeasonalDecor(brand),
    [brand]
  );

  const christmasEnabled = activeSeasonalDecor === "natal";

  const [deliveryLocation, setDeliveryLocation] = useState<DeliveryLocation | null>(
    () => loadJsonStorage<DeliveryLocation | null>(STORAGE_KEYS.LOCATION, null)
  );

  const effectiveDeliveryLocation = useMemo(
    () =>
      deliveryLocation
        ? applyShippingConfigToLocation(deliveryLocation, activeShippingConfig)
        : null,
    [deliveryLocation, activeShippingConfig]
  );

  const [locationModalOpen, setLocationModalOpen] = useState(() => {
    if (window.location.hash === "#/admin") return false;
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get("pedido")?.trim()) return false;
      const seen = localStorage.getItem(STORAGE_KEYS.ONBOARDING_SEEN);
      const savedLoc = localStorage.getItem(STORAGE_KEYS.LOCATION);
      return !seen && !savedLoc;
    } catch {
      return false;
    }
  });
  const [tutorialOpen, setTutorialOpen] = useState(false);
  const [paymentReturnBanner, setPaymentReturnBanner] = useState<{
    orderCode: string;
    receiptUrl?: string;
  } | null>(null);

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
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);
  const [isStandalonePwa, setIsStandalonePwa] = useState(() => {
    if (typeof window === "undefined") return false;
    return (
      window.matchMedia?.("(display-mode: standalone)").matches ||
      Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone)
    );
  });
  const toastTimerRef = useRef<number | null>(null);
  const tabSwipeStartRef = useRef<{ x: number; y: number; time: number } | null>(
    null
  );

  // Apply active theme palette to CSS custom properties across site & PWA
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty("--neubas-primary", activeThemePalette.primary);
    root.style.setProperty("--neubas-secondary", activeThemePalette.secondary);
    root.style.setProperty("--neubas-accent", activeThemePalette.accent);
    root.style.setProperty("--neubas-ink", activeThemePalette.ink);
    root.style.setProperty("--neubas-surface", activeThemePalette.surface);
    root.style.setProperty("--neubas-soft", activeThemePalette.softSurface);
  }, [activeThemePalette]);

  // LGPD Cookie Consent state ("accepted" | "rejected" | null)
  const [cookieConsent, setCookieConsent] = useState<CookieConsentChoice | null>(
    () => readCookieConsent()
  );
  const [cookiePrefsOpen, setCookiePrefsOpen] = useState(false);

  // Inject / sync Google Analytics 4 (GA4) with strict LGPD Google Consent Mode v2
  const configuredGa4 = brand.analytics?.ga4MeasurementId;
  const ga4Id =
    configuredGa4 === ""
      ? ""
      : configuredGa4?.trim().toUpperCase() || DEFAULT_GA4_MEASUREMENT_ID;

  useEffect(() => {
    const win = window as unknown as {
      dataLayer?: unknown[];
      gtag?: (...args: unknown[]) => void;
      [key: string]: unknown;
    };

    if (!/^G-[A-Z0-9]{6,20}$/.test(ga4Id)) {
      win[`ga-disable-${DEFAULT_GA4_MEASUREMENT_ID}`] = true;
      applyGa4Consent("rejected", DEFAULT_GA4_MEASUREMENT_ID);
      return;
    }

    const existingScript = document.querySelector<HTMLScriptElement>(
      `script[src*="googletagmanager.com/gtag/js?id=${encodeURIComponent(ga4Id)}"]`
    );
    if (!existingScript) {
      const s = document.createElement("script");
      s.id = `neubas-ga4-gtag-${ga4Id}`;
      s.async = true;
      s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(ga4Id)}`;
      document.head.appendChild(s);
    }

    win.dataLayer = win.dataLayer || [];
    if (typeof win.gtag !== "function") {
      win.gtag = function gtag(...args: unknown[]) {
        win.dataLayer?.push(args);
      };
      win.gtag("js", new Date());
    }

    applyGa4Consent(cookieConsent, ga4Id);

    if (cookieConsent !== "rejected") {
      win.gtag("config", ga4Id, {
        send_page_view: false,
        app_mode: isStandalonePwa ? "app_instalado" : "site_navegador",
      });
    }
  }, [ga4Id, isStandalonePwa, cookieConsent]);

  // Track storefront views (built-in Neon counter + GA4 only when visitor accepted cookies)
  useEffect(() => {
    if (isAdminRoute) return;
    const viewPath = `/${activeTab}`;
    void recordPageViewToNeon(viewPath);
    if (cookieConsent === "accepted" && /^G-[A-Z0-9]{6,20}$/.test(ga4Id)) {
      const win = window as unknown as {
        gtag?: (...args: unknown[]) => void;
      };
      win.gtag?.("event", "page_view", {
        page_path: viewPath,
        page_title: `Neubas · ${activeTab}`,
        app_mode: isStandalonePwa ? "app_instalado" : "site_navegador",
      });
    }
  }, [activeTab, isAdminRoute, ga4Id, isStandalonePwa, cookieConsent]);

  const handleAcceptCookies = useCallback(() => {
    saveCookieConsent("accepted");
    setCookieConsent("accepted");
    setCookiePrefsOpen(false);
    applyGa4Consent("accepted", ga4Id);
  }, [ga4Id]);

  const handleRejectCookies = useCallback(() => {
    saveCookieConsent("rejected");
    setCookieConsent("rejected");
    setCookiePrefsOpen(false);
    applyGa4Consent("rejected", ga4Id);
  }, [ga4Id]);

  // Debounced abandoned-cart / active-bag sync for recovery in Admin Panel
  useEffect(() => {
    if (isAdminRoute) return;
    const itemsSummary: { title: string; qty: number; unitPrice: number }[] = [];
    for (const bagItem of bag) {
      itemsSummary.push({
        title: bagItem.title,
        qty: bagItem.quantity,
        unitPrice: bagItem.unitPrice,
      });
    }
    for (const [pid, qty] of Object.entries(basket.items)) {
      if (qty <= 0) continue;
      const prod = products.find((p) => p.id === pid);
      if (prod) {
        itemsSummary.push({
          title: prod.name,
          qty,
          unitPrice: prod.price,
        });
      }
    }
    if (itemsSummary.length === 0) return;

    const subtotal = itemsSummary.reduce(
      (acc, item) => acc + item.unitPrice * item.qty,
      0
    );
    const timer = window.setTimeout(() => {
      void syncCartSessionToNeon({
        items: itemsSummary,
        subtotal,
        customerName: customer?.name || firebaseUser?.displayName || "",
        customerWhatsapp: customer?.whatsapp || "",
        customerEmail: customer?.email || firebaseUser?.email || "",
        city: effectiveDeliveryLocation?.city || "",
      });
    }, 1800);

    return () => window.clearTimeout(timer);
  }, [
    bag,
    basket.items,
    products,
    customer,
    firebaseUser,
    effectiveDeliveryLocation,
    isAdminRoute,
  ]);

  // Google Maps Platform Demo Key quota defense listener
  useEffect(() => {
    const onQuotaExceeded = () => setMapsQuotaExceeded(true);
    window.addEventListener("gmp-quota-exceeded", onQuotaExceeded);
    return () =>
      window.removeEventListener("gmp-quota-exceeded", onQuotaExceeded);
  }, []);

  // Track installed PWA standalone display mode
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(display-mode: standalone)");
    const onChange = (e: MediaQueryListEvent) => setIsStandalonePwa(e.matches);
    mq.addEventListener?.("change", onChange);
    return () => mq.removeEventListener?.("change", onChange);
  }, []);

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
    }, 3000);
  }, []);

  // Detect return from InfinitePay Checkout Integrado
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const orderNsu = params.get("order_nsu")?.trim();
      const paymentSource = params.get("pagamento");
      const rawReceipt = params.get("receipt_url")?.trim();
      if (orderNsu && (paymentSource === "infinitepay" || rawReceipt)) {
        const safeReceipt =
          rawReceipt && rawReceipt.startsWith("https://")
            ? rawReceipt
            : undefined;
        setPaymentReturnBanner({ orderCode: orderNsu, receiptUrl: safeReceipt });
        window.history.replaceState(
          {},
          document.title,
          window.location.pathname + window.location.hash
        );
      }
    } catch {
      // ignore URL parsing issues
    }
  }, []);

  useEffect(() => {
    setLogoImgFailed(false);
  }, [resolvedLogoUrl]);

  // Dynamically sync browser favicon and iOS/Android home-screen icon
  useEffect(() => {
    const favicon = document.getElementById(
      "neubas-favicon"
    ) as HTMLLinkElement | null;
    if (favicon) {
      favicon.removeAttribute("type");
      favicon.href = resolvedAppIconUrl || DEFAULT_FAVICON_URL;
    }

    const appleIcon = document.getElementById(
      "neubas-apple-icon"
    ) as HTMLLinkElement | null;
    if (appleIcon) {
      appleIcon.href = resolvedAppIconUrl || DEFAULT_APPLE_ICON_URL;
    }
  }, [resolvedAppIconUrl]);

  // Subscribe to Firebase Authentication (strictly Google Sign-In; persistent across reloads & PWA restarts)
  useEffect(() => {
    void consumeGoogleRedirectResult().then(({ error }) => {
      if (error && !error.cancelled) {
        showToast(error.message);
      }
    });

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user && user.emailVerified) {
        const admin = checkIsFirebaseAdmin(user);
        setIsFirebaseAdmin(admin);
        if (admin) {
          setIsStaffAuthenticated(true);
        }
        setIsAuthChecking(false);

        // Hydrate saved customer profile & order history from Neon Postgres
        try {
          const remoteProfile = await fetchMyNeonProfile();
          if (remoteProfile) {
            setCustomer(remoteProfile);
            localStorage.setItem(
              STORAGE_KEYS.CUSTOMER,
              JSON.stringify(remoteProfile)
            );
          } else {
            setCustomer((prev) =>
              prev ?? {
                name: user.displayName ?? "",
                email: user.email ?? "",
                whatsapp: "",
                cep: "",
                number: "",
                address: "",
              }
            );
          }
        } catch {
          // ignore non-fatal profile load issues
        }

        try {
          const remoteOrders = await fetchMyNeonOrders();
          if (remoteOrders.length > 0) {
            setOrders((prev) => {
              const seen = new Set(remoteOrders.map((o) => o.code));
              const merged = [
                ...remoteOrders,
                ...prev.filter((o) => !seen.has(o.code)),
              ].slice(0, 25);
              return merged;
            });
          }
        } catch {
          // ignore non-fatal order history load issues
        }
      } else {
        setIsFirebaseAdmin(false);
        setIsAuthChecking(false);
      }
    });
    return unsubscribe;
  }, []);

  const refreshAdminCatalog = useCallback(async () => {
    const res = await fetchAdminProducts();
    if (res.ok) {
      setAdminProducts(res.products);
      setSheetsStatus({ source: "neon", count: res.products.length });
    }
  }, []);

  // Load live visible products & brand identity from Neon Postgres
  const refreshProducts = useCallback(async (forceFresh = false) => {
    const {
      products: loaded,
      brand: remoteBrand,
      source,
    } = await fetchProductsCatalog(forceFresh);
    setProducts(loaded);
    setCatalogLoaded(true);
    if (remoteBrand) {
      setBrand(remoteBrand);
    }
    setSheetsStatus({ source, count: loaded.length });
  }, []);

  // Fetch live Neon catalog immediately on mount (never block on Firebase Auth)
  useEffect(() => {
    void refreshProducts();
  }, [refreshProducts]);

  // Load full catalog (visible + hidden) for Admin Panel once authenticated
  useEffect(() => {
    if (isStaffAuthenticated) {
      void refreshAdminCatalog();
    } else {
      setAdminProducts(null);
    }
  }, [isStaffAuthenticated, refreshAdminCatalog]);

  // Publish live Schema.org JSON-LD catalog for visible Neon products and active events
  useEffect(() => {
    if (!catalogLoaded || products.length === 0) return;
    const visibleItems = products.filter((p) => p.visible);
    const upcomingEvents = activeInPersonEvents.filter((ev) => ev.active);

    const graph: Record<string, unknown>[] = [
      {
        "@type": "ItemList",
        name: `${brand.brandName || "Neubas"} — Cardápio`,
        itemListElement: visibleItems.map((p, idx) => ({
          "@type": "ListItem",
          position: idx + 1,
          item: {
            "@type": "Product",
            name: p.name,
            category: p.category,
            description: p.description,
            offers: {
              "@type": "Offer",
              priceCurrency: "BRL",
              price: Number(p.price).toFixed(2),
              availability: "https://schema.org/InStock",
            },
          },
        })),
      },
      ...upcomingEvents.map((ev) => ({
        "@type": "Event",
        name: `${brand.brandName || "Neubas"} — ${ev.title}`,
        description: ev.note || `${ev.dateLabel} ${ev.timeLabel || ""}`.trim(),
        eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
        eventStatus: "https://schema.org/EventScheduled",
        location: {
          "@type": "Place",
          name: ev.location || ev.city,
          address: {
            "@type": "PostalAddress",
            streetAddress: ev.address || ev.location,
            addressLocality: ev.city || "Pinheiros",
            addressRegion: "ES",
            addressCountry: "BR",
          },
          ...(typeof ev.lat === "number" && typeof ev.lng === "number"
            ? {
                geo: {
                  "@type": "GeoCoordinates",
                  latitude: ev.lat,
                  longitude: ev.lng,
                },
              }
            : {}),
        },
        organizer: {
          "@type": "Organization",
          name: brand.brandName || "Neubas Confeitaria Artesanal",
        },
      })),
    ];

    const ldData = {
      "@context": "https://schema.org",
      "@graph": graph,
    };

    let script = document.getElementById(
      "neubas-catalog-jsonld"
    ) as HTMLScriptElement | null;
    if (!script) {
      script = document.createElement("script");
      script.id = "neubas-catalog-jsonld";
      script.type = "application/ld+json";
      document.head.appendChild(script);
    }
    script.textContent = JSON.stringify(ldData);
  }, [catalogLoaded, products, brand.brandName, activeInPersonEvents]);

  // Automatically pull fresh catalog/logo/prices when switching back to the app on mobile
  // (skip while inside /#/admin so returning from the phone's gallery picker never overwrites a newly uploaded icon/logo)
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible" && !isAdminRoute) {
        void refreshProducts();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () =>
      document.removeEventListener("visibilitychange", onVisibilityChange);
  }, [isAdminRoute, refreshProducts]);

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

  const handleSelectLocation = (loc: DeliveryLocation) => {
    setDeliveryLocation(loc);
    try {
      localStorage.setItem(STORAGE_KEYS.LOCATION, JSON.stringify(loc));
      localStorage.setItem(STORAGE_KEYS.ONBOARDING_SEEN, "1");
    } catch {
      // ignore storage errors
    }
    if (loc.zone !== "pinheiros") {
      setBasket((prev) => {
        const cleaned: Record<string, number> = {};
        let changed = false;
        Object.entries(prev.items).forEach(([id, qty]) => {
          const prod = productMap.get(id);
          if (prod && isProductAvailableForLocation(prod, loc)) {
            cleaned[id] = qty;
          } else {
            changed = true;
          }
        });
        return changed ? { ...prev, items: cleaned } : prev;
      });
    }
    showToast(loc.methodLabel);
  };

  const handleCloseLocationModal = () => {
    setLocationModalOpen(false);
    try {
      localStorage.setItem(STORAGE_KEYS.ONBOARDING_SEEN, "1");
    } catch {
      // ignore storage errors
    }
  };

  const activeTier = useMemo(
    () =>
      activeBasketTiers.find((t) => t.id === basket.tierId) ??
      activeBasketTiers[1] ??
      activeBasketTiers[0],
    [activeBasketTiers, basket.tierId]
  );

  const selectedPackaging = useMemo(
    () =>
      activePackagingOptions.find((p) => p.id === basket.packaging) ??
      activePackagingOptions[0],
    [activePackagingOptions, basket.packaging]
  );

  const productMap = useMemo(() => {
    const m = new Map<string, Product>();
    products.forEach((p) => m.set(p.id, p));
    return m;
  }, [products]);

  const seasonalProducts = useMemo(() => {
    const manualIds = activeHomeShowcase.seasonal.productIds;
    if (manualIds && manualIds.length > 0) {
      const picked: Product[] = [];
      for (const id of manualIds) {
        const prod = productMap.get(id);
        if (
          prod &&
          prod.visible &&
          isProductAvailableForLocation(prod, effectiveDeliveryLocation)
        ) {
          picked.push(prod);
        }
      }
      return picked;
    }
    return products.filter(
      (p) =>
        p.visible &&
        p.availability === "encomenda" &&
        isProductAvailableForLocation(p, effectiveDeliveryLocation)
    );
  }, [
    products,
    productMap,
    effectiveDeliveryLocation,
    activeHomeShowcase.seasonal.productIds,
  ]);

  const lowestClubPrice = useMemo(() => {
    if (activeClubPlans.length === 0) return 59;
    return Math.min(...activeClubPlans.map((p) => p.price));
  }, [activeClubPlans]);

  const maxTierDiscount = useMemo(() => {
    if (activeBasketTiers.length === 0) return 10;
    return Math.max(...activeBasketTiers.map((t) => t.discountPercent));
  }, [activeBasketTiers]);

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
    const packagingFee = selectedPackaging?.fee ?? 0;
    const packagingLabel = selectedPackaging?.name ?? "Caixa Kraft";
    const total = Number(
      Math.max(
        0,
        subtotalBeforeDiscount - discountAmount + packagingFee
      ).toFixed(2)
    );

    return {
      tier: activeTier,
      basket,
      lines,
      itemCount,
      subtotalBeforeDiscount,
      discountAmount,
      packagingFee,
      packagingLabel,
      total,
    };
  }, [basket, productMap, activeTier, selectedPackaging]);

  const basketCount = flatBasketProducts.length;
  const savedBagCount = bag.reduce((sum, item) => sum + item.quantity, 0);
  const topSacolaCount = savedBagCount + basketCount;

  const { subtotal: combinedSubtotal } = useMemo(
    () =>
      calculateBagTotals(
        bag,
        liveBasket?.total ?? 0,
        effectiveDeliveryLocation,
        activeShippingConfig
      ),
    [bag, liveBasket, effectiveDeliveryLocation, activeShippingConfig]
  );

  const buildBagItemFromLiveBasket = useCallback((): BagItem | null => {
    if (!liveBasket) return null;
    return {
      id: `basket-${Date.now().toString(36)}`,
      type: "basket",
      title: `Cesta ${liveBasket.tier.name} (${liveBasket.itemCount} itens)`,
      subtitle:
        liveBasket.tier.discountPercent > 0
          ? `${liveBasket.tier.discountPercent}% de desconto aplicado`
          : "Seleção artesanal Neubas",
      unitPrice: liveBasket.total,
      quantity: 1,
      accentColor: liveBasket.tier.accentColor,
      basketDetails: {
        tierName: liveBasket.tier.name,
        discountPercent: liveBasket.tier.discountPercent,
        subtotalBeforeDiscount: liveBasket.subtotalBeforeDiscount,
        discountAmount: liveBasket.discountAmount,
        packagingLabel: liveBasket.packagingLabel,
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

  const switchTab = (tab: AppTab, categoryOverride?: CategoryFilter) => {
    if (isAdminRoute) {
      window.location.hash = "";
      setIsAdminRoute(false);
    }
    if (tab === "mesa") {
      setMesaInitialCategory(categoryOverride ?? "Todos");
    }
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // Native mobile swipe left/right between the 4 main tabs
  const handleMainTouchStart = (e: React.TouchEvent<HTMLElement>) => {
    if (
      isAdminRoute ||
      bagOpen ||
      checkoutOpen ||
      locationModalOpen ||
      tutorialOpen
    ) {
      return;
    }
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
    if (
      !start ||
      isAdminRoute ||
      bagOpen ||
      checkoutOpen ||
      locationModalOpen ||
      tutorialOpen
    ) {
      return;
    }

    const t = e.changedTouches[0];
    if (!t) return;
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    const elapsed = Date.now() - start.time;

    if (
      elapsed > 650 ||
      Math.abs(dx) < 68 ||
      Math.abs(dx) < Math.abs(dy) * 1.6
    ) {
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
    const targetTier = activeBasketTiers.find((t) => t.id === tierId);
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
    if (!isProductAvailableForLocation(product, effectiveDeliveryLocation)) {
      showToast(
        `${product.name} é exclusivo para entrega/retirada em Pinheiros - ES ou presencial em feiras e eventos.`
      );
      return;
    }

    const tier = activeTier;
    const currentTotal = Object.values(basket.items).reduce((a, b) => a + b, 0);

    if (currentTotal >= tier.capacity) {
      triggerBagFestim();
      showToast(
        `Cesta ${tier.name} completa! Toque em “Ver cesta e finalizar” lá embaixo.`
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
        `Cesta ${tier.name} completa (${nextTotal}/${tier.capacity})! Toque na barra abaixo para finalizar.`
      );
    } else {
      showToast(
        `${product.name} colocado na cesta (${nextTotal}/${tier.capacity})`
      );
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
    const visible = products.filter(
      (p) =>
        p.visible &&
        p.availability !== "encomenda" &&
        isProductAvailableForLocation(p, effectiveDeliveryLocation)
    );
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
      `Cesta preenchida com ${slotsLeft} favoritos da semana! Toque em “Ver cesta e finalizar” abaixo.`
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
      tierId: activeTier.id,
      items: {},
      packaging: activePackagingOptions[0]?.id ?? "kraft",
      cardMessage: "",
    });
    triggerBagFestim();
    if (openDrawer) {
      setBagOpen(true);
    }
    showToast(`Cesta ${activeTier.name} pronta na sacola!`);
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
          item.id === itemId
            ? { ...item, quantity: item.quantity + delta }
            : item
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
    if (firebaseUser?.emailVerified) {
      void saveMyNeonProfile(profile);
    }
  };

  const handleGoogleSignIn = (
    openAdminIfAuthorized = false,
    forceAccountPicker = false
  ): Promise<{
    ok: boolean;
    error?: string;
    needsAuthorizedDomain?: boolean;
    hostname?: string;
  }> => {
    // Invoke signInWithGoogle synchronously before any await so mobile browsers preserve user gesture
    return signInWithGoogle({ forceAccountPicker })
      .then((user) => {
        const admin = checkIsFirebaseAdmin(user);
        setIsFirebaseAdmin(admin);
        if (admin) {
          setIsStaffAuthenticated(true);
          if (openAdminIfAuthorized) {
            handleOpenAdmin();
          }
          showToast(
            `Bem-vinda, ${user.displayName?.split(" ")[0] || "equipe Neubas"}! Você continuará conectada neste aparelho.`
          );
          return { ok: true };
        } else if (openAdminIfAuthorized) {
          const msg = `A conta ${user.email || ""} não tem permissão de administradora. Entre com alissaarian@gmail.com ou use o código da equipe.`;
          showToast(msg);
          return { ok: false, error: msg };
        } else {
          showToast(
            `Conectado com Google como ${user.displayName?.split(" ")[0] || user.email}!`
          );
          return { ok: true };
        }
      })
      .catch((err) => {
        const elapsedMs =
          typeof err === "object" && err !== null && "__elapsedMs" in err
            ? Number((err as { __elapsedMs?: unknown }).__elapsedMs)
            : undefined;
        const info = describeFirebaseAuthError(err, elapsedMs);
        if (!info.cancelled) {
          showToast(info.message);
        }
        return {
          ok: false,
          error: info.cancelled ? undefined : info.message,
          needsAuthorizedDomain: info.needsAuthorizedDomain,
          hostname: info.hostname,
        };
      });
  };

  const handleGoogleSignOut = async () => {
    try {
      await signOutFirebase();
    } catch {
      // ignore sign-out error
    }
    setIsFirebaseAdmin(false);
    setIsStaffAuthenticated(false);
    if (isAdminRoute) {
      window.location.hash = "";
      setIsAdminRoute(false);
    }
    showToast("Conta Google desconectada.");
  };

  const handleLogoutCustomer = () => {
    if (firebaseUser) {
      void signOutFirebase().catch(() => {});
      setIsFirebaseAdmin(false);
    }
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
      tierId: activeTier.id,
      items: {},
      packaging: activePackagingOptions[0]?.id ?? "kraft",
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
    clearAdminBearerToken();
    if (isFirebaseAdmin) {
      void signOutFirebase().catch(() => {});
      setIsFirebaseAdmin(false);
    }
    setIsStaffAuthenticated(false);
    if (isAdminRoute) {
      window.location.hash = "";
      setIsAdminRoute(false);
    }
    showToast("Sessão da equipe encerrada.");
  };

  const handleUpdateBrand = async (
    next: BrandSettings
  ): Promise<{ ok: boolean; synced: boolean; error?: string }> => {
    setBrand(next);
    saveBrandSettings(next);
    const neonRes = await saveBrandToNeon(next);
    if (neonRes.synced) {
      setSheetsStatus((prev) => ({ ...prev, source: "neon" }));
      showToast("Configurações salvas no Neon para todos os aparelhos!");
      return { ok: true, synced: true };
    }
    if (neonRes.error && !neonRes.unconfigured) {
      showToast(neonRes.error);
      return { ok: false, synced: false, error: neonRes.error };
    }
    showToast("Configurações atualizadas localmente!");
    return { ok: true, synced: false };
  };

  const handleCreateProduct = async (product: Product) => {
    setAdminProducts((prev) => (prev ? [product, ...prev] : null));
    setProducts((prev) => {
      const next = product.visible ? [product, ...prev] : prev;
      saveLocalProducts(next);
      return next;
    });
    const neonRes = await saveProductToNeon("create", product);
    if (neonRes.synced) {
      setSheetsStatus((prev) => ({ source: "neon", count: prev.count + 1 }));
      showToast(`${product.name} salvo no Neon!`);
      return;
    }
    if (neonRes.error && !neonRes.unconfigured) {
      showToast(neonRes.error);
      return;
    }
    showToast(`${product.name} criado localmente!`);
  };

  const handleUpdateProduct = async (product: Product) => {
    setAdminProducts((prev) =>
      prev ? prev.map((p) => (p.id === product.id ? product : p)) : null
    );
    setProducts((prev) => {
      const exists = prev.some((p) => p.id === product.id);
      const next = product.visible
        ? exists
          ? prev.map((p) => (p.id === product.id ? product : p))
          : [product, ...prev]
        : prev.filter((p) => p.id !== product.id);
      saveLocalProducts(next);
      return next;
    });
    const neonRes = await saveProductToNeon("update", product);
    if (neonRes.synced) {
      setSheetsStatus((prev) => ({ ...prev, source: "neon" }));
      showToast(`${product.name} atualizado no Neon!`);
      return;
    }
    if (neonRes.error && !neonRes.unconfigured) {
      showToast(neonRes.error);
      return;
    }
    showToast(`${product.name} atualizado localmente!`);
  };

  const handleToggleProductVisibility = async (product: Product) => {
    const updated = { ...product, visible: !product.visible };
    setAdminProducts((prev) =>
      prev ? prev.map((p) => (p.id === product.id ? updated : p)) : null
    );
    setProducts((prev) => {
      const exists = prev.some((p) => p.id === product.id);
      const next = updated.visible
        ? exists
          ? prev.map((p) => (p.id === product.id ? updated : p))
          : [updated, ...prev]
        : prev.filter((p) => p.id !== product.id);
      saveLocalProducts(next);
      return next;
    });
    const neonRes = await saveProductToNeon("update", updated);
    if (neonRes.synced) {
      setSheetsStatus((prev) => ({ ...prev, source: "neon" }));
      showToast(
        updated.visible
          ? `${updated.name} visível no Neon.`
          : `${updated.name} ocultado no Neon.`
      );
      return;
    }
    if (neonRes.error && !neonRes.unconfigured) {
      showToast(neonRes.error);
      return;
    }
    showToast(
      updated.visible
        ? `${updated.name} visível na loja.`
        : `${updated.name} ocultado.`
    );
  };

  const handleDeleteProduct = async (product: Product) => {
    setAdminProducts((prev) =>
      prev ? prev.filter((p) => p.id !== product.id) : null
    );
    setProducts((prev) => {
      const next = prev.filter((p) => p.id !== product.id);
      saveLocalProducts(next);
      return next;
    });
    const neonRes = await saveProductToNeon("delete", product);
    if (neonRes.synced) {
      setSheetsStatus((prev) => ({
        source: "neon",
        count: Math.max(0, prev.count - 1),
      }));
      showToast(`${product.name} excluído no Neon.`);
      return;
    }
    if (neonRes.error && !neonRes.unconfigured) {
      showToast(neonRes.error);
      return;
    }
    showToast(`${product.name} excluído localmente.`);
  };

  const bagPlanIds = bag.filter((i) => i.type === "club").map((i) => i.id);
  const showFloatingBasketBar =
    !isAdminRoute &&
    !bagOpen &&
    !checkoutOpen &&
    !locationModalOpen &&
    !tutorialOpen &&
    topSacolaCount > 0;

  return (
    <div className="min-h-dvh w-full bg-white flex flex-col">
      {/* Google Maps Platform Demo Key Quota Defense Banner */}
      {mapsQuotaExceeded && (
        <div
          role="alert"
          className="sticky top-0 z-50 flex items-center justify-between gap-3 bg-amber-50 border-b border-amber-300 px-4 py-2 text-xs text-amber-950"
        >
          <span>
            <strong>Google Maps daily quota reached.</strong> Maps features are
            temporarily paused until quota resets.{" "}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-medium"
            >
              Use your own API key
            </a>
          </span>
          <button
            type="button"
            onClick={() => setMapsQuotaExceeded(false)}
            className="shrink-0 px-2 py-0.5 rounded hover:bg-amber-100"
            aria-label="Dismiss"
          >
            ✕
          </button>
        </div>
      )}

      {/* Slim Top Brand Strip (Oficial Neubas 60·30·10 or Seasonal, hidden in standalone mobile app) */}
      {!isAdminRoute && !isStandalonePwa && activeSeasonalDecor === "ano_novo" && (
        <NewYearGarlandStrip />
      )}
      {!isAdminRoute && !isStandalonePwa && activeSeasonalDecor === "natal" && (
        <ChristmasGarlandStrip />
      )}
      {!isAdminRoute && !isStandalonePwa && activeSeasonalDecor === "nenhum" && (
        <div
          aria-label="Neubas Confeitaria Artesanal em Pinheiros - ES"
          className="w-full h-7 sm:h-8 bg-[#4B2E22] border-b border-[#B3122F]/70 flex items-center justify-center px-3"
        >
          <span className="text-[10px] sm:text-[11px] font-display font-bold tracking-[0.14em] uppercase text-[#FAF6F0] whitespace-nowrap truncate">
            ✦ Doces Artesanais da Roça · Pinheiros - ES ✦
          </span>
        </div>
      )}

      {/* Unified Full-Width Sticky Top Bar (compact native app bar on mobile/PWA, editorial storefront header on desktop) */}
      <header className="sticky top-0 z-30 w-full safe-top bg-white/95 backdrop-blur-sm border-b border-[#E7DCD6] shadow-[0_2px_10px_rgba(67,39,36,0.04)]">
        <div className="max-w-7xl mx-auto pwa-compact-header min-h-[60px] md:min-h-[96px] py-1 md:py-2 px-3.5 sm:px-6 flex items-center justify-between gap-2.5 sm:gap-6">
          <button
            type="button"
            onClick={() => switchTab("destaques")}
            aria-label="Ir para a tela inicial Neubas"
            className="flex items-center whitespace-nowrap shrink-0 text-left"
          >
            {resolvedLogoUrl && !logoImgFailed ? (
              <span className="block w-[132px] h-[48px] sm:w-[175px] sm:h-[68px] md:w-[225px] md:h-[86px] shrink-0 overflow-hidden flex items-center">
                <img
                  src={resolvedLogoUrl}
                  alt="Logo Neubas"
                  referrerPolicy="no-referrer"
                  onError={() => setLogoImgFailed(true)}
                  className="w-full h-full object-contain object-left"
                />
              </span>
            ) : (
              <span className="font-display font-extrabold text-2xl sm:text-3xl md:text-4xl tracking-tight text-[#B81D38]">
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
                      ? "text-[#B81D38] underline decoration-[2.5px] underline-offset-8"
                      : "text-[#432724]/75 hover:text-[#432724]"
                  }`}
                >
                  <span>{tab.label}</span>
                  {tab.id === "mesa" && basketCount > 0 && (
                    <span className="ml-1.5 inline-flex items-center justify-center min-w-[20px] h-5 px-1 rounded-md bg-[#1E5631] text-white font-display font-extrabold text-[11px] tabular-nums">
                      {basketCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right Actions: Quick Admin Shortcut (when logged in) + Install App + Sacola */}
          <div className="flex items-center gap-2 shrink-0">
            {(isFirebaseAdmin || isStaffAuthenticated) && !isAdminRoute && (
              <button
                type="button"
                onClick={handleOpenAdmin}
                aria-label="Abrir Painel Admin"
                className="min-h-[42px] px-3 rounded-xl bg-[#1E5631] hover:bg-[#174627] text-white shadow-neubas-sm active-press text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>Admin</span>
              </button>
            )}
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
                      }`}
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
                className={`min-h-[44px] px-3.5 py-1.5 rounded-xl bg-[#B81D38] hover:bg-[#9E172F] text-white shadow-neubas-sm active-press flex items-center gap-2 whitespace-nowrap shrink-0 ${
                  bagBurstKey > 0 ? "animate-bag-pop" : ""
                }`}
              >
                <ShoppingBag className="w-4 h-4" />
                <span className="text-xs font-bold">Sacola</span>
                <span className="min-w-[22px] h-[22px] px-1 rounded-md bg-white text-[#B81D38] font-display font-extrabold text-xs tabular-nums flex items-center justify-center">
                  {topSacolaCount}
                </span>
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Non-Sticky Regional Delivery & Schedule Strip + "Como comprar?" Senior Help Button */}
      {!isAdminRoute && (
        <div className="w-full bg-[#FDFBF8] border-b border-[#E7DCD6]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <button
                type="button"
                onClick={() => setLocationModalOpen(true)}
                className="min-h-[36px] inline-flex items-center gap-1.5 text-left text-[#432724] hover:text-[#B81D38] transition-colors"
              >
                <MapPin className="w-4 h-4 text-[#B81D38] shrink-0" />
                <span>
                  {effectiveDeliveryLocation ? (
                    <>
                      <strong>
                        {effectiveDeliveryLocation.city}
                        {effectiveDeliveryLocation.uf
                          ? ` - ${effectiveDeliveryLocation.uf}`
                          : ""}
                      </strong>{" "}
                      <span className="text-[#1E5631] font-medium">
                        ({effectiveDeliveryLocation.methodLabel})
                      </span>
                    </>
                  ) : (
                    <strong>Onde você está? (Pinheiros ou CEP)</strong>
                  )}
                </span>
                <span className="underline font-bold text-[#B81D38] ml-1 whitespace-nowrap">
                  {effectiveDeliveryLocation ? "Trocar" : "Informar"}
                </span>
              </button>

              <span className="hidden lg:inline text-[#D8C9C1]" aria-hidden="true">
                |
              </span>
              <span className="hidden lg:inline text-xs font-medium text-[#432724]/80">
                {getHomeAnnouncementBanner().compactText}
              </span>
            </div>

            <div className="flex items-center gap-2">
              {activeInPersonEvents.some((ev) => ev.active) && (
                <button
                  type="button"
                  onClick={() => {
                    if (activeTab !== "destaques") {
                      switchTab("destaques");
                      window.setTimeout(() => {
                        document
                          .getElementById("onde-vamos-estar")
                          ?.scrollIntoView({ behavior: "smooth", block: "start" });
                      }, 120);
                    } else {
                      document
                        .getElementById("onde-vamos-estar")
                        ?.scrollIntoView({ behavior: "smooth", block: "start" });
                    }
                  }}
                  className="min-h-[36px] px-3 rounded-lg bg-[#F2F8F4] border border-[#1E5631]/25 text-xs font-bold text-[#1E5631] hover:border-[#1E5631] inline-flex items-center gap-1.5 whitespace-nowrap active-press"
                >
                  <CalendarClock className="w-4 h-4 shrink-0" />
                  <span>Onde estaremos</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setTutorialOpen(true)}
                className="min-h-[36px] px-3 rounded-lg bg-white border border-[#E7DCD6] text-xs font-bold text-[#432724] hover:border-[#B81D38] inline-flex items-center gap-1.5 whitespace-nowrap active-press"
              >
                <HelpCircle className="w-4 h-4 text-[#1E5631]" />
                <span>Como comprar?</span>
              </button>
            </div>
          </div>

          {/* Home Announcement Banner (auto-switches after 30/12 8h and on 01/01 BRT) */}
          {(() => {
            const banner = getHomeAnnouncementBanner();
            const isReveillon = banner.phase !== "normal";
            return (
              <div
                role="status"
                className={`w-full border-t px-4 sm:px-6 py-2.5 text-center text-xs sm:text-sm font-bold leading-snug ${
                  isReveillon
                    ? "bg-[#1B2A4A] border-[#D4AF37]/60 text-[#FAF8F3]"
                    : "bg-[#FAF7F5] border-[#E7DCD6] text-[#432724]"
                }`}
              >
                <p className="max-w-5xl mx-auto">{banner.text}</p>
              </div>
            );
          })()}
        </div>
      )}

      {/* InfinitePay Return Confirmation Banner */}
      {paymentReturnBanner && (
        <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 pt-4">
          <div className="rounded-2xl border border-[#1E5631]/30 bg-[#F2F8F4] p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 text-sm text-[#432724]">
              <CheckCircle2 className="w-5 h-5 text-[#1E5631] shrink-0 mt-0.5" />
              <div>
                <p className="font-display font-extrabold text-base text-[#1E5631]">
                  Pagamento recebido na InfinitePay! Pedido{" "}
                  {paymentReturnBanner.orderCode}
                </p>
                <p className="text-xs sm:text-sm text-[#432724]/85">
                  Obrigado pela sua compra na Neubas! Já estamos cuidando da sua fornada com todo carinho.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {paymentReturnBanner.receiptUrl && (
                <a
                  href={paymentReturnBanner.receiptUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[42px] px-3.5 rounded-xl bg-white border border-[#E7DCD6] text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <span>Ver comprovante</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
              <button
                type="button"
                onClick={() => setPaymentReturnBanner(null)}
                aria-label="Fechar aviso de pagamento"
                className="w-10 h-10 rounded-xl bg-white border border-[#E7DCD6] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Unified Full-Screen Scrollable Content */}
      <main
        onTouchStart={handleMainTouchStart}
        onTouchEnd={handleMainTouchEnd}
        className={`flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 pt-5 md:pb-24 ${
          showFloatingBasketBar
            ? "pb-[calc(10.5rem+env(safe-area-inset-bottom,0px))]"
            : "pb-[calc(6rem+env(safe-area-inset-bottom,0px))]"
        }`}
      >
        {isAdminRoute ? (
          <AdminPanel
            isAuthenticated={isStaffAuthenticated}
            isAuthChecking={isAuthChecking}
            isFirebaseAdmin={isFirebaseAdmin}
            firebaseUserEmail={firebaseUser?.email ?? undefined}
            products={adminProducts ?? products}
            brand={brand}
            sheetsStatus={sheetsStatus}
            onAuthenticated={handleStaffAuthenticated}
            onGoogleSignIn={(forcePicker) => handleGoogleSignIn(true, forcePicker)}
            onExitAdmin={handleExitAdmin}
            onCreateProduct={handleCreateProduct}
            onUpdateProduct={handleUpdateProduct}
            onToggleVisibility={handleToggleProductVisibility}
            onDeleteProduct={handleDeleteProduct}
            onUpdateBrand={handleUpdateBrand}
            onRefreshFromSheets={async () => {
              await Promise.all([refreshProducts(true), refreshAdminCatalog()]);
              showToast("Cardápio sincronizado com o Neon!");
            }}
          />
        ) : !catalogLoaded && products.length === 0 ? (
          <div className="py-12 space-y-5">
            <div className="space-y-2">
              <div className="h-4 w-44 rounded-lg bg-[#EFE6E0] animate-pulse" />
              <div className="h-8 w-64 rounded-xl bg-[#EFE6E0] animate-pulse" />
            </div>
            <div className="flex gap-4 overflow-hidden">
              {[0, 1, 2].map((skeletonIdx) => (
                <div
                  key={skeletonIdx}
                  className="shrink-0 w-[272px] sm:w-[280px] aspect-[9/13] rounded-2xl bg-[#F5EFEA] border border-[#E7DCD6] animate-pulse"
                />
              ))}
            </div>
          </div>
        ) : activeTab === "destaques" ? (
          <div className="space-y-7 pb-4">
            {/* Video Shop Carousel directly at the top of the home screen (untouched) */}
            <ReelsCarousel
              products={products}
              basketQuantities={basket.items}
              deliveryLocation={effectiveDeliveryLocation}
              headerOrnament={
                activeSeasonalDecor === "ano_novo" ? (
                  <NewYearSparkleBadge className="w-8 h-8 shrink-0" />
                ) : activeSeasonalDecor === "natal" ? (
                  <ChristmasWreathBadge className="w-8 h-8 shrink-0" />
                ) : undefined
              }
              onAddToBasket={handleAddToBasket}
              onRemoveFromBasket={handleRemoveFromBasket}
            />

            {/* Curated Best-Sellers 9:16 Showcase (mobile snap stories / desktop editorial grid) */}
            <BestSellersStories
              products={products}
              basketQuantities={basket.items}
              deliveryLocation={effectiveDeliveryLocation}
              config={activeHomeShowcase.favorites}
              onAddToBasket={handleAddToBasket}
              onRemoveFromBasket={handleRemoveFromBasket}
              onOpenFullCatalog={() => switchTab("mesa", "Todos")}
            />

            {/* Artisanal Brand Pillars ("O que faz um doce Neubas ser diferente?") */}
            <NeubasBenefitsSection config={activeHomeShowcase.benefits} />

            {/* Dedicated In-Person Schedule Section: Onde Vamos Estar + Google Maps */}
            <OndeEstamosSection events={activeInPersonEvents} />

            {/* Seasonal / Made-to-Order Showcase Section */}
            {activeHomeShowcase.seasonal.enabled && seasonalProducts.length > 0 && (
              <section
                aria-label={activeHomeShowcase.seasonal.title}
                className="rounded-3xl border border-[#C89B3C]/35 bg-[#FDFBF8] p-4 sm:p-5 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
                  <div>
                    {activeHomeShowcase.seasonal.kicker.trim() && (
                      <p className="text-xs font-bold text-[#9A6B16] inline-flex items-center gap-1.5">
                        <CalendarClock className="w-4 h-4" />
                        <span>{activeHomeShowcase.seasonal.kicker}</span>
                      </p>
                    )}
                    <h2 className="font-display font-extrabold text-2xl sm:text-[26px] leading-tight text-[#432724] mt-0.5">
                      {activeHomeShowcase.seasonal.title}
                    </h2>
                    {activeHomeShowcase.seasonal.subtitle.trim() && (
                      <p className="text-xs sm:text-sm text-[#432724]/75 mt-0.5">
                        {activeHomeShowcase.seasonal.subtitle}
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => switchTab("mesa", "Todos")}
                    className="self-start sm:self-auto min-h-[40px] px-3.5 rounded-xl bg-white border border-[#C89B3C]/45 text-xs font-extrabold text-[#432724] hover:border-[#B81D38] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 active-press"
                  >
                    <span>Ver todos ({seasonalProducts.length})</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div
                  data-horizontal-scroll="true"
                  className="flex gap-3.5 overflow-x-auto snap-x snap-mandatory pb-2 -mx-2 px-2 sm:mx-0 sm:px-0 no-scrollbar swipe-scroll-x"
                >
                  {seasonalProducts.slice(0, 12).map((product) => {
                    const qty = basket.items[product.id] ?? 0;
                    const available = isProductAvailableForLocation(
                      product,
                      effectiveDeliveryLocation
                    );
                    const cardNote =
                      activeHomeShowcase.seasonal.cardNotes?.[product.id]?.trim() ||
                      "";
                    const cardLabel =
                      activeHomeShowcase.seasonal.defaultCardLabel.trim();
                    return (
                      <article
                        key={product.id}
                        className="shrink-0 snap-start w-[235px] sm:w-[250px] rounded-2xl border border-[#E7DCD6] bg-white shadow-neubas-sm overflow-hidden flex flex-col"
                      >
                        <div className="relative aspect-[4/3] w-full overflow-hidden border-b border-[#E7DCD6] bg-[#FDFBF8]">
                          <ProductMedia
                            product={product}
                            imgClassName="w-full h-full object-cover"
                          />
                          {qty > 0 && (
                            <span className="absolute top-2 right-2 min-w-[26px] h-[26px] px-1.5 rounded-lg bg-[#B81D38] text-white font-display font-extrabold text-xs tabular-nums flex items-center justify-center">
                              {qty}
                            </span>
                          )}
                        </div>

                        <div className="p-3 flex-1 flex flex-col justify-between gap-2.5">
                          <div className="space-y-0.5">
                            {cardLabel && (
                              <p className="text-[11px] font-bold text-[#9A6B16]">
                                {cardLabel}
                              </p>
                            )}
                            <h3 className="font-display font-extrabold text-sm leading-snug text-[#432724] line-clamp-2">
                              {product.name}
                            </h3>
                            {cardNote ? (
                              <p className="text-xs text-[#1F1916]/75 leading-snug line-clamp-2 pt-0.5">
                                {cardNote}
                              </p>
                            ) : (product.unitLabel || (product.category !== "Cookies" && product.weight)) ? (
                              <p className="text-xs text-[#4B2E22]/80 font-medium truncate">
                                {product.unitLabel || product.weight}
                              </p>
                            ) : null}
                          </div>

                          <div className="space-y-2">
                            <div className="font-display font-extrabold text-lg text-[#432724] tabular-nums">
                              {formatBRL(product.price)}
                            </div>

                            {!available ? (
                              <div className="w-full min-h-[40px] px-2.5 py-1.5 rounded-xl bg-[#FDFBF8] border border-[#E7DCD6] text-[11px] font-bold text-[#5A2A45] flex items-center justify-center gap-1 text-center">
                                <MapPin className="w-3.5 h-3.5 shrink-0" />
                                <span>Exclusivo Pinheiros - ES / Feiras</span>
                              </div>
                            ) : qty === 0 ? (
                              <button
                                type="button"
                                onClick={() => handleAddToBasket(product)}
                                className="w-full min-h-[40px] px-3 rounded-xl bg-[#B81D38] hover:bg-[#9E172F] text-white active-press text-xs font-extrabold flex items-center justify-center gap-1"
                              >
                                <Plus className="w-4 h-4 stroke-[2.75]" />
                                <span>Encomendar</span>
                              </button>
                            ) : (
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleRemoveFromBasket(product.id)
                                  }
                                  aria-label={`Remover ${product.name}`}
                                  className="w-10 h-10 rounded-xl bg-white border border-[#D8C9C1] flex items-center justify-center"
                                >
                                  <Minus className="w-4 h-4" />
                                </button>
                                <span className="flex-1 text-center font-display font-extrabold text-sm tabular-nums">
                                  {qty}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleAddToBasket(product)}
                                  aria-label={`Adicionar mais ${product.name}`}
                                  className="w-10 h-10 rounded-xl bg-[#B81D38] text-white flex items-center justify-center"
                                >
                                  <Plus className="w-4 h-4" />
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            )}

            {/* 3 Feature Cards: Monte sua Cesta, Linha Fitness & Club Neubas */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch">
              <section className="rounded-2xl border border-[#E7DCD6] bg-white p-5 shadow-neubas flex flex-col justify-between gap-4 relative overflow-hidden">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <p className="text-xs font-bold text-[#B81D38]">
                      Cestas Artesanais
                    </p>
                    <h2 className="font-display font-extrabold text-xl leading-tight text-[#432724]">
                      Monte sua cesta
                      {maxTierDiscount > 0 ? ` com até ${maxTierDiscount}% off` : ""}
                    </h2>
                    <p className="text-sm text-[#432724]/80 leading-relaxed">
                      {basketCount > 0
                        ? `Você já escolheu ${basketCount} de ${activeTier.capacity} itens na Cesta ${activeTier.name}.`
                        : `Escolha entre ${activeBasketTiers
                            .map((t) => `${t.name} (${t.capacity})`)
                            .join(", ")} com embalagem presenteável ou festiva.`}
                    </p>
                  </div>
                  <div className="shrink-0 hidden sm:block">
                    <WickerBasketIllustration
                      capacity={activeTier.capacity}
                      items={flatBasketProducts}
                      compact
                    />
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => switchTab("mesa", "Todos")}
                  className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-[#B81D38] hover:bg-[#9E172F] text-white shadow-neubas-sm active-press font-display font-extrabold text-sm flex items-center justify-center gap-2"
                >
                  <span>
                    {basketCount > 0
                      ? `Continuar cesta (${basketCount}/${activeTier.capacity})`
                      : "Montar minha cesta"}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </section>

              <section className="rounded-2xl border border-[#1E5631]/25 bg-[#F2F8F4] p-5 shadow-neubas flex flex-col justify-between gap-4">
                <div className="space-y-1.5">
                  <p className="text-xs font-bold text-[#1E5631] inline-flex items-center gap-1.5">
                    <HeartHandshake className="w-4 h-4" />
                    <span>Zero açúcar &amp; Sem glúten</span>
                  </p>
                  <h2 className="font-display font-extrabold text-xl text-[#432724] leading-tight">
                    Linha Fitness &amp; Restrições Alimentares
                  </h2>
                  <p className="text-sm text-[#432724]/80 leading-relaxed">
                    Cookies, brownies e bolos preparados para quem faz dieta, tem diabetes ou alergia a glúten — sem abrir mão do sabor.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => switchTab("mesa", "Linha Fitness")}
                  className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-[#1E5631] hover:bg-[#174627] text-white shadow-neubas-sm active-press font-display font-extrabold text-sm flex items-center justify-center gap-2"
                >
                  <span>Ver Linha Fitness</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </section>

              <section className="rounded-2xl border border-[#C89B3C]/40 bg-[#FDFBF8] p-5 shadow-neubas flex flex-col justify-between gap-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1.5">
                    <p className="text-xs font-bold text-[#9A6B16]">
                      Assinatura mensal · Frete grátis
                    </p>
                    <h2 className="font-display font-extrabold text-xl text-[#432724] leading-tight">
                      Club Neubas a partir de {formatBRL(lowestClubPrice)}/mês
                    </h2>
                    <p className="text-sm text-[#432724]/80 leading-relaxed">
                      Receba fornadas fresquinhas todo mês com curadoria da confeiteira e frete grátis garantido em qualquer plano.
                    </p>
                  </div>
                  {activeSeasonalDecor === "ano_novo" ? (
                    <NewYearBurstAccent className="w-12 h-8 shrink-0" />
                  ) : activeSeasonalDecor === "natal" ? (
                    <ChristmasHollyAccent className="w-12 h-8 shrink-0" />
                  ) : null}
                </div>

                <button
                  type="button"
                  onClick={() => switchTab("club")}
                  className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-[#C89B3C] hover:bg-[#b5892f] text-white shadow-neubas-sm active-press font-display font-extrabold text-sm flex items-center justify-center gap-2"
                >
                  <span>Conhecer planos do Club</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </section>
            </div>

            {/* Perguntas Frequentes (FAQ) — Encomendas por agendamento, Retirada e Entrega */}
            <section
              id="faq"
              aria-label="Perguntas frequentes"
              className="rounded-2xl border border-[#4B2E22]/15 bg-white p-5 sm:p-6 shadow-neubas-sm space-y-4"
            >
              <div className="space-y-1">
                <p className="text-xs font-bold text-[#B3122F]">
                  Tire suas dúvidas
                </p>
                <h2 className="font-display font-extrabold text-xl sm:text-2xl text-[#4B2E22]">
                  Perguntas frequentes
                </h2>
              </div>

              <div className="divide-y divide-[#4B2E22]/12">
                <details open className="py-3 first:pt-0">
                  <summary className="cursor-pointer list-none font-display font-extrabold text-sm sm:text-base text-[#4B2E22] flex items-center justify-between gap-3">
                    <span>Como funcionam as encomendas da Neubas?</span>
                    <span className="text-[#B3122F] text-lg leading-none shrink-0">+</span>
                  </summary>
                  <p className="mt-2 text-xs sm:text-sm text-[#1F1916]/85 leading-relaxed">
                    As encomendas são por agendamento pelo site, direct do Instagram ou WhatsApp. Retirada grátis em Pinheiros - ES ou entrega por {formatBRL(activeShippingConfig.pinheirosFee)} em pedidos a partir de R$ 50,00.
                  </p>
                </details>

                <details className="py-3">
                  <summary className="cursor-pointer list-none font-display font-extrabold text-sm sm:text-base text-[#4B2E22] flex items-center justify-between gap-3">
                    <span>Como funcionam a retirada e a entrega em Pinheiros - ES?</span>
                    <span className="text-[#B3122F] text-lg leading-none shrink-0">+</span>
                  </summary>
                  <p className="mt-2 text-xs sm:text-sm text-[#1F1916]/85 leading-relaxed">
                    {getDeliveryScheduleSummaryText(
                      formatBRL(activeShippingConfig.pinheirosFee)
                    )}
                  </p>
                </details>

                <details className="py-3 last:pb-0">
                  <summary className="cursor-pointer list-none font-display font-extrabold text-sm sm:text-base text-[#4B2E22] flex items-center justify-between gap-3">
                    <span>Quais doces artesanais a Neubas prepara sob encomenda?</span>
                    <span className="text-[#B3122F] text-lg leading-none shrink-0">+</span>
                  </summary>
                  <p className="mt-2 text-xs sm:text-sm text-[#1F1916]/85 leading-relaxed">
                    Preparamos torta holandesa, pudim artesanal da roça, bolos retrô e caseiros, cookies artesanais, tortinhas, brownies, geleias de tacho, Linha Fitness sem açúcar e sem glúten e cestas presenteáveis personalizadas.
                  </p>
                </details>
              </div>
            </section>

            <NewsletterCard onToast={showToast} />
          </div>
        ) : activeTab === "mesa" ? (
          <MesaBuilder
            products={products}
            basket={basket}
            basketTiers={activeBasketTiers}
            packagingOptions={activePackagingOptions}
            christmasTheme={christmasEnabled}
            seasonalDecor={activeSeasonalDecor}
            deliveryLocation={effectiveDeliveryLocation}
            initialCategory={mesaInitialCategory}
            onSelectTier={handleSelectTier}
            onAddProduct={handleAddToBasket}
            onRemoveProduct={handleRemoveFromBasket}
            onSurpriseMe={handleSurpriseMe}
            onClearBasket={handleClearBasket}
            onChangePackaging={handleChangePackaging}
            onChangeCardMessage={handleChangeCardMessage}
            onCommitBasketToBag={() => handleCommitBasketToBag(true)}
            onOpenLocationModal={() => setLocationModalOpen(true)}
          />
        ) : activeTab === "club" ? (
          <ClubNeubas
            plans={activeClubPlans}
            christmasTheme={christmasEnabled}
            seasonalDecor={activeSeasonalDecor}
            bagPlanIds={bagPlanIds}
            onSubscribePlan={handleSubscribePlan}
          />
        ) : (
          <AccountAndPages
            customer={customer}
            orders={orders}
            shippingConfig={activeShippingConfig}
            googleReviewUrl={brand.googleReviewUrl}
            initialTrackCode={initialTrackCode}
            isStaffAuthenticated={isStaffAuthenticated}
            firebaseUser={firebaseUser}
            isFirebaseAdmin={isFirebaseAdmin}
            onGoogleSignIn={() => handleGoogleSignIn(false)}
            onGoogleAdminSignIn={() => handleGoogleSignIn(true)}
            onGoogleSignOut={handleGoogleSignOut}
            onSaveCustomer={handleSaveCustomer}
            onLogoutCustomer={handleLogoutCustomer}
            onStaffAuthenticated={handleStaffAuthenticated}
            onOpenAdmin={handleOpenAdmin}
            onLogoutStaff={handleLogoutStaff}
            onToast={showToast}
          />
        )}
      </main>

      {/* Desktop Website Storefront Footer (hidden on mobile & installed PWA app) */}
      {!isAdminRoute && !isStandalonePwa && (
        <footer className="hidden md:block pwa-hide-in-app border-t border-[#E7DCD6] bg-[#FDFBF8] text-[#432724]">
          <div className="max-w-7xl mx-auto px-6 py-10 grid grid-cols-1 md:grid-cols-12 gap-8">
            <div className="md:col-span-5 space-y-2.5">
              <p className="font-display font-extrabold text-2xl text-[#B81D38]">
                {brand.brandName || "Neubas Confeitaria Artesanal"}
              </p>
              <p className="text-sm text-[#432724]/80 leading-relaxed max-w-md">
                Cookies artesanais recheados, bolos caseiros, geleias de tacho, linha fitness e cestas presenteáveis preparados sob encomenda em Pinheiros - ES.
              </p>
              <p className="text-xs font-bold text-[#1E5631]">
                Pinheiros, Espírito Santo · CEP 29980-000
              </p>
            </div>

            <div className="md:col-span-4 space-y-2 text-sm">
              <p className="font-display font-extrabold text-base text-[#432724]">
                Entregas e encomendas
              </p>
              <ul className="space-y-1.5 text-xs text-[#432724]/80 leading-relaxed">
                <li>
                  {getDeliveryScheduleSummaryText(
                    formatBRL(activeShippingConfig.pinheirosFee)
                  )}
                </li>
                <li>
                  <strong>Rastreio no app:</strong> Acompanhe seu pedido (Agendado, Em preparo, Saiu para entrega e Entregue) na aba Conta.
                </li>
              </ul>
            </div>

            <div className="md:col-span-3 space-y-2.5 text-sm">
              <p className="font-display font-extrabold text-base text-[#432724]">
                Navegação rápida
              </p>
              <div className="flex flex-col items-start gap-1.5 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => switchTab("destaques")}
                  className="text-[#432724]/80 hover:text-[#B81D38] transition-colors"
                >
                  Destaques e vídeo shop
                </button>
                <button
                  type="button"
                  onClick={() => switchTab("mesa", "Todos")}
                  className="text-[#432724]/80 hover:text-[#B81D38] transition-colors"
                >
                  Montar cesta completa
                </button>
                <button
                  type="button"
                  onClick={() => switchTab("mesa", "Linha Fitness")}
                  className="text-[#432724]/80 hover:text-[#B81D38] transition-colors"
                >
                  Linha Fitness &amp; Restrições
                </button>
                <button
                  type="button"
                  onClick={() => switchTab("club")}
                  className="text-[#432724]/80 hover:text-[#B81D38] transition-colors"
                >
                  Club Neubas (assinatura)
                </button>
                <a
                  href={buildWhatsAppUrl("Olá Neubas! Vim pelo site e quero fazer uma encomenda.")}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#1E5631] hover:underline"
                >
                  Falar no WhatsApp
                </a>
                <button
                  type="button"
                  onClick={() => setCookiePrefsOpen(true)}
                  className="text-[#432724]/70 hover:text-[#B81D38] transition-colors"
                >
                  Preferências de cookies
                </button>
              </div>
            </div>
          </div>
        </footer>
      )}

      {/* Persistent High-Visibility Bottom Basket Bar */}
      {showFloatingBasketBar && (
        <div
          role="region"
          aria-label="Resumo rápido da sua cesta"
          className="fixed bottom-[calc(70px+env(safe-area-inset-bottom,0px))] md:bottom-5 left-3 right-3 z-30 flex justify-center pointer-events-none"
        >
          <div className="pointer-events-auto w-full max-w-2xl rounded-2xl border-2 border-[#B81D38]/30 bg-white shadow-neubas-lg px-3.5 py-2.5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-bold text-[#1E5631] tabular-nums">
                {topSacolaCount === 1
                  ? "1 item na sua cesta"
                  : `${topSacolaCount} itens na sua cesta`}
              </p>
              <p className="font-display font-extrabold text-lg text-[#432724] tabular-nums leading-tight">
                {formatBRL(combinedSubtotal)}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setBagOpen(true)}
              className="min-h-[48px] px-4 sm:px-5 rounded-xl bg-[#B81D38] hover:bg-[#9E172F] text-white shadow-neubas-sm active-press font-display font-extrabold text-sm sm:text-base inline-flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              <span>Ver cesta e finalizar</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Tactile Feedback Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed left-4 right-4 z-40 pointer-events-none flex justify-center ${
            showFloatingBasketBar
              ? "bottom-[144px] md:bottom-24"
              : "bottom-[78px] md:bottom-6"
          }`}
        >
          <div className="px-4 py-2.5 rounded-xl bg-[#1E5631] text-white shadow-lg text-xs font-bold text-center max-w-md">
            {toast}
          </div>
        </div>
      )}

      {/* Offline Mode Indicator */}
      <OfflineIndicator />

      {/* Fixed Native Mobile Bottom Tab Bar */}
      <nav
        aria-label="Navegação principal"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-white border-t border-[#E7DCD6] shadow-[0_-4px_14px_rgba(67,39,36,0.06)] safe-bottom"
      >
        <div className="h-[60px] grid grid-cols-4 items-center px-1.5">
          {(
            [
              { id: "destaques", label: "Início", icon: Flame },
              { id: "mesa", label: "Cesta", icon: ShoppingBasket },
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
                className={`relative min-h-[48px] rounded-xl flex flex-col items-center justify-center gap-0.5 transition-colors ${
                  isActive
                    ? "bg-[#B81D38] text-white shadow-neubas-sm"
                    : "text-[#432724]/70 hover:text-[#432724]"
                }`}
              >
                <div className="relative">
                  <Icon className="w-5 h-5" />
                  {tab.id === "mesa" && basketCount > 0 && (
                    <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-[#1E5631] text-white font-display font-extrabold text-[10px] leading-none tabular-nums flex items-center justify-center">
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

      {/* CEP / City Onboarding Modal */}
      <LocationOnboardingModal
        isOpen={locationModalOpen}
        currentLocation={effectiveDeliveryLocation}
        shippingConfig={activeShippingConfig}
        onSelectLocation={handleSelectLocation}
        onClose={handleCloseLocationModal}
        onOpenTutorial={() => setTutorialOpen(true)}
      />

      {/* 3-Step "Como comprar?" Tutorial Modal */}
      <HowToBuyModal
        isOpen={tutorialOpen}
        onClose={() => setTutorialOpen(false)}
        onGoToMesa={() => switchTab("mesa", "Todos")}
      />

      {/* Slide-over Shopping Bag Drawer */}
      <BagDrawer
        isOpen={bagOpen}
        items={bag}
        liveBasket={liveBasket}
        deliveryLocation={effectiveDeliveryLocation}
        packagingOptions={activePackagingOptions}
        shippingConfig={activeShippingConfig}
        onSelectLocation={handleSelectLocation}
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
          switchTab("mesa", "Todos");
        }}
        onProceedToCheckout={() => {
          setBagOpen(false);
          setCheckoutOpen(true);
        }}
        onGoToMesa={() => switchTab("mesa", "Todos")}
        onOpenLocationModal={() => setLocationModalOpen(true)}
      />

      {/* Checkout Modal with InfinitePay Integration */}
      <CheckoutModal
        isOpen={checkoutOpen}
        items={checkoutItems}
        savedCustomer={customer}
        deliveryLocation={effectiveDeliveryLocation}
        shippingConfig={activeShippingConfig}
        onLocationDetected={handleSelectLocation}
        onClose={() => setCheckoutOpen(false)}
        onOrderCompleted={handleOrderCompleted}
      />

      {/* LGPD Cookie Consent Card */}
      <CookieConsentBanner
        visible={
          !isAdminRoute &&
          !locationModalOpen &&
          !checkoutOpen &&
          !bagOpen &&
          (cookieConsent === null || cookiePrefsOpen)
        }
        currentChoice={cookieConsent}
        hasFloatingBasketBar={showFloatingBasketBar}
        onAccept={handleAcceptCookies}
        onReject={handleRejectCookies}
        onClose={() => setCookiePrefsOpen(false)}
      />
    </div>
  );
}
