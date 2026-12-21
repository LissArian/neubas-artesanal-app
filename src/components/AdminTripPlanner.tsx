import {
  APIProvider,
  AdvancedMarker,
  Map as GoogleMap,
  Pin,
  useMap,
  useMapsLibrary,
} from "@vis.gl/react-google-maps";
import {
  Calendar,
  Car,
  CheckCircle2,
  Clock,
  Compass,
  ExternalLink,
  Fuel,
  Lock,
  MapPin,
  Navigation,
  Plus,
  Route as RouteIcon,
  Search,
  Trash2,
  Wallet,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { formatBRL } from "../config/neubasConfig";
import {
  DEFAULT_FINANCE_STATE,
  DEFAULT_ORIGIN_ADDRESS,
  DEFAULT_TRIP_PLANNER,
  ensureFinanceStateUpToDate,
} from "../data/neubasPricingData";
import { fetchAdminFinance, saveAdminFinance } from "../services/neonApi";
import type {
  FinanceState,
  TripDestination,
  TripDestinationKind,
  TripPlannerConfig,
} from "../types/finance";

const MAPS_API_KEY = (
  import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined
)?.trim();

const GMP_ATTRIBUTION_IDS = ["gmp_mcp_codeassist_v1_aistudio"];
const DEFAULT_CENTER = { lat: -18.4094, lng: -40.2194 };
const LOCAL_FINANCE_KEY = "neubas_admin_finance_backup_v1";

const KIND_LABELS: Record<TripDestinationKind, string> = {
  feira: "Feira livre",
  evento: "Evento / Festival",
  balneario: "Praia / Balneário",
  cidade: "Cidade / Entrega",
  outro: "Outro destino",
};

function todayYmd(): string {
  return new Date().toLocaleDateString("en-CA", {
    timeZone: "America/Sao_Paulo",
  });
}

function loadLocalFinanceState(): FinanceState {
  try {
    const raw = localStorage.getItem(LOCAL_FINANCE_KEY);
    if (!raw) return DEFAULT_FINANCE_STATE;
    const parsed = JSON.parse(raw) as FinanceState;
    return ensureFinanceStateUpToDate(parsed).state;
  } catch {
    return DEFAULT_FINANCE_STATE;
  }
}

function saveLocalFinanceState(state: FinanceState): void {
  try {
    localStorage.setItem(LOCAL_FINANCE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

function formatDuration(minutes?: number): string {
  if (!minutes || minutes <= 0) return "—";
  const hrs = Math.floor(minutes / 60);
  const mins = Math.round(minutes % 60);
  if (hrs === 0) return `${mins} min`;
  return `${hrs}h ${mins.toString().padStart(2, "0")}min`;
}

function buildDirectionsExternalUrl(origin: string, destination: TripDestination): string {
  const destParam =
    typeof destination.lat === "number" && typeof destination.lng === "number"
      ? `${destination.lat},${destination.lng}`
      : destination.address || destination.city;
  return `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(
    origin
  )}&destination=${encodeURIComponent(destParam)}&travelmode=driving`;
}

interface ComputedRouteMetrics {
  distanceOneWayKm: number;
  durationMinutes: number;
  originPos?: { lat: number; lng: number };
  destPos?: { lat: number; lng: number };
}

interface TripRouteRendererProps {
  originAddress: string;
  destinationQuery: string;
  destLat?: number;
  destLng?: number;
  recalcNonce: number;
  onComputed: (metrics: ComputedRouteMetrics) => void;
  onRouteError: (msg: string) => void;
}

interface RoutePolylineLike {
  getMap: () => unknown;
  setMap: (map: unknown) => void;
  setOptions: (opts: {
    strokeColor: string;
    strokeOpacity: number;
    strokeWeight: number;
  }) => void;
}

interface RouteResultLike {
  distanceMeters?: number;
  durationMillis?: number;
  viewport?: Parameters<NonNullable<ReturnType<typeof useMap>>["fitBounds"]>[0];
  path?: unknown[];
  legs?: Array<{
    startLocation?: unknown;
    endLocation?: unknown;
  }>;
  createPolylines?: () => RoutePolylineLike[];
}

function extractLatLng(
  raw: unknown
): { lat: number; lng: number } | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const obj = raw as Record<string, unknown>;
  if ("latLng" in obj && obj.latLng) {
    return extractLatLng(obj.latLng);
  }
  if ("location" in obj && obj.location) {
    return extractLatLng(obj.location);
  }
  const latVal =
    typeof obj.lat === "function"
      ? (obj.lat as () => unknown)()
      : typeof obj.lat === "number"
        ? obj.lat
        : typeof obj.latitude === "number"
          ? obj.latitude
          : undefined;
  const lngVal =
    typeof obj.lng === "function"
      ? (obj.lng as () => unknown)()
      : typeof obj.lng === "number"
        ? obj.lng
        : typeof obj.longitude === "number"
          ? obj.longitude
          : undefined;

  if (
    typeof latVal === "number" &&
    typeof lngVal === "number" &&
    Number.isFinite(latVal) &&
    Number.isFinite(lngVal)
  ) {
    return { lat: latVal, lng: lngVal };
  }
  return undefined;
}

/**
 * Computes and draws the driving route using the modern Google Maps Routes API
 * (`google.maps.routes.Route.computeRoutes`), never legacy DirectionsService.
 */
function TripRouteRenderer({
  originAddress,
  destinationQuery,
  destLat,
  destLng,
  recalcNonce,
  onComputed,
  onRouteError,
}: TripRouteRendererProps) {
  const map = useMap();
  const routesLib = useMapsLibrary("routes");
  const polylinesRef = useRef<RoutePolylineLike[]>([]);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const inFlightRef = useRef<{
    key: string;
    promise: Promise<{ routes?: RouteResultLike[] }>;
  } | null>(null);
  const onComputedRef = useRef(onComputed);
  const onErrorRef = useRef(onRouteError);

  useEffect(() => {
    onComputedRef.current = onComputed;
    onErrorRef.current = onRouteError;
  });

  const [pins, setPins] = useState<{
    origin?: { lat: number; lng: number };
    dest?: { lat: number; lng: number };
  }>({});

  const hasCoords = typeof destLat === "number" && typeof destLng === "number";
  const destKey = hasCoords ? `${destLat},${destLng}` : destinationQuery.trim();

  useEffect(() => {
    if (!routesLib || !map || !originAddress.trim() || !destKey) {
      return;
    }

    const requestKey = `${originAddress.trim()}=>${destKey}#${recalcNonce}`;
    if (lastFetchedKeyRef.current === requestKey) {
      polylinesRef.current.forEach((p) => {
        if (p.getMap() !== map) p.setMap(map);
      });
      return;
    }

    const RouteCtor = (
      routesLib as unknown as {
        Route?: {
          computeRoutes: (req: Record<string, unknown>) => Promise<{
            routes?: RouteResultLike[];
          }>;
        };
      }
    ).Route;

    if (!RouteCtor?.computeRoutes) {
      return;
    }

    let cancelled = false;
    let activePromise: Promise<{ routes?: RouteResultLike[] }>;

    if (inFlightRef.current?.key === requestKey) {
      activePromise = inFlightRef.current.promise;
    } else {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastFetchedKeyRef.current = null;

      const request: Record<string, unknown> = {
        origin: originAddress.trim(),
        destination: hasCoords
          ? { lat: destLat, lng: destLng }
          : destinationQuery.trim(),
        travelMode: "DRIVING",
        fields: ["path", "distanceMeters", "durationMillis", "viewport", "legs"],
      };

      activePromise = RouteCtor.computeRoutes(request);
      inFlightRef.current = { key: requestKey, promise: activePromise };
    }

    activePromise
      .then((res) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
        lastFetchedKeyRef.current = requestKey;

        const route = res.routes?.[0];

        if (!route) {
          onErrorRef.current(
            "Não encontramos rota de carro para esse endereço. Você pode editar os km manualmente abaixo."
          );
          return;
        }

        if (typeof route.createPolylines === "function") {
          const lines = route.createPolylines();
          lines.forEach((line) => {
            line.setOptions({
              strokeColor: "#B81D38",
              strokeOpacity: 0.92,
              strokeWeight: 5,
            });
            line.setMap(map);
          });
          polylinesRef.current = lines;
        }

        if (route.viewport) {
          map.fitBounds(route.viewport, 44);
        }

        const firstLeg = route.legs?.[0];
        const lastLeg = route.legs?.[route.legs.length - 1] ?? firstLeg;
        const pathStart = Array.isArray(route.path) ? route.path[0] : undefined;
        const pathEnd = Array.isArray(route.path)
          ? route.path[route.path.length - 1]
          : undefined;

        const originPos =
          extractLatLng(firstLeg?.startLocation) ?? extractLatLng(pathStart);
        const destPos =
          extractLatLng(lastLeg?.endLocation) ??
          extractLatLng(pathEnd) ??
          (hasCoords ? { lat: destLat, lng: destLng } : undefined);

        setPins({ origin: originPos, dest: destPos });

        const km = Number(((route.distanceMeters ?? 0) / 1000).toFixed(1));
        const mins = Math.round((route.durationMillis ?? 0) / 60000);
        if (km > 0) {
          onComputedRef.current({
            distanceOneWayKm: km,
            durationMinutes: mins,
            originPos,
            destPos,
          });
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
        lastFetchedKeyRef.current = requestKey;
        const text = String(err ?? "");
        if (
          text.includes("RESOURCE_EXHAUSTED") ||
          text.includes("429") ||
          text.includes("OVER_QUERY_LIMIT") ||
          text.includes("Quota")
        ) {
          window.dispatchEvent(new CustomEvent("gmp-quota-exceeded"));
        }
        console.error("Trip route calculation failed:", err);
        onErrorRef.current(
          "Não foi possível calcular a rota automática agora. Digite a distância (km) manualmente abaixo ou abra a rota no Google Maps."
        );
      });

    return () => {
      cancelled = true;
    };
  }, [
    routesLib,
    map,
    originAddress,
    destKey,
    destinationQuery,
    hasCoords,
    destLat,
    destLng,
    recalcNonce,
  ]);

  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, []);

  return (
    <>
      {pins.origin && (
        <AdvancedMarker position={pins.origin} title="Saída (sua casa)">
          <Pin
            background="#1E5631"
            borderColor="#123820"
            glyphColor="#FFFFFF"
            glyphText="A"
          />
        </AdvancedMarker>
      )}
      {pins.dest && (
        <AdvancedMarker position={pins.dest} title="Destino da viagem">
          <Pin
            background="#B81D38"
            borderColor="#7E1024"
            glyphColor="#FFFFFF"
            glyphText="B"
          />
        </AdvancedMarker>
      )}
    </>
  );
}

interface BrazilPlaceSearchProps {
  onPicked: (place: {
    name: string;
    city: string;
    address: string;
    lat: number;
    lng: number;
    placeId?: string;
  }) => void;
}

/**
 * Imperatively mounts Places API (New) PlaceAutocompleteElement (CF8 compliant)
 * for searching any fair, venue, street, or city anywhere in Brazil.
 */
function BrazilPlaceSearch({ onPicked }: BrazilPlaceSearchProps) {
  const placesLib = useMapsLibrary("places");
  const hostRef = useRef<HTMLDivElement | null>(null);
  const onPickedRef = useRef(onPicked);

  useEffect(() => {
    onPickedRef.current = onPicked;
  });

  useEffect(() => {
    if (!placesLib || !hostRef.current) return;
    const host = hostRef.current;
    host.replaceChildren();

    const Ctor = (
      placesLib as unknown as {
        PlaceAutocompleteElement?: new () => HTMLElement & {
          includedRegionCodes?: string[];
          placeholder?: string;
        };
      }
    ).PlaceAutocompleteElement;

    if (!Ctor) return;

    const el = new Ctor();
    el.setAttribute(
      "internal-usage-attribution-ids",
      "gmp_mcp_codeassist_v1_aistudio"
    );
    el.includedRegionCodes = ["br"];
    el.placeholder =
      "Buscar qualquer feira, praça, evento ou cidade no Brasil...";
    el.style.width = "100%";

    const handleSelect = async (rawEvent: Event) => {
      const ev = rawEvent as unknown as {
        placePrediction?: {
          toPlace: () => {
            id?: string;
            displayName?: string | null;
            formattedAddress?: string | null;
            location?: { lat: () => number; lng: () => number } | null;
            addressComponents?: Array<{
              longText?: string;
              shortText?: string;
              types?: string[];
            }>;
            fetchFields: (opts: { fields: string[] }) => Promise<unknown>;
          };
        };
      };

      const prediction = ev.placePrediction;
      if (!prediction) return;

      try {
        const place = prediction.toPlace();
        await place.fetchFields({
          fields: [
            "id",
            "displayName",
            "formattedAddress",
            "location",
            "addressComponents",
          ],
        });
        const loc = place.location;
        if (!loc) return;

        const comps = place.addressComponents ?? [];
        const locality = comps.find(
          (c) =>
            c.types?.includes("administrative_area_level_2") ||
            c.types?.includes("locality")
        )?.longText;
        const uf = comps.find((c) =>
          c.types?.includes("administrative_area_level_1")
        )?.shortText;

        const city =
          locality && uf
            ? `${locality} - ${uf}`
            : locality || place.displayName || "Brasil";

        onPickedRef.current({
          name: place.displayName || city,
          city,
          address: place.formattedAddress || place.displayName || city,
          lat: loc.lat(),
          lng: loc.lng(),
          placeId: place.id || undefined,
        });
      } catch (err: unknown) {
        const text = String(err ?? "");
        if (
          text.includes("RESOURCE_EXHAUSTED") ||
          text.includes("429") ||
          text.includes("OVER_QUERY_LIMIT") ||
          text.includes("Quota")
        ) {
          window.dispatchEvent(new CustomEvent("gmp-quota-exceeded"));
        }
        console.error("Brazil destination place fetch failed:", err);
      }
    };

    el.addEventListener("gmp-select", handleSelect);
    host.appendChild(el);

    return () => {
      el.removeEventListener("gmp-select", handleSelect);
      host.replaceChildren();
    };
  }, [placesLib]);

  return (
    <div
      ref={hostRef}
      className="w-full min-h-[44px] rounded-xl border border-[#D8C9C1] bg-white overflow-hidden"
    />
  );
}

export function AdminTripPlanner() {
  const [finance, setFinance] = useState<FinanceState>(() =>
    loadLocalFinanceState()
  );
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [routeError, setRouteError] = useState<string>("");
  const [recalcNonce, setRecalcNonce] = useState(0);
  const [showAddForm, setShowAddForm] = useState(false);

  // Add new destination draft (anywhere in Brazil — fair or not!)
  const [newDest, setNewDest] = useState<{
    name: string;
    city: string;
    kind: TripDestinationKind;
    daySchedule: string;
    hours: string;
    address: string;
    notes: string;
    distanceOneWayKm: string;
    lat?: number;
    lng?: number;
    placeId?: string;
  }>({
    name: "",
    city: "",
    kind: "feira",
    daySchedule: "Sábados",
    hours: "06h às 13h",
    address: "",
    notes: "",
    distanceOneWayKm: "",
  });

  const planner: TripPlannerConfig = finance.tripPlanner ?? DEFAULT_TRIP_PLANNER;

  const selectedDest = useMemo(() => {
    return (
      planner.destinations.find((d) => d.id === planner.selectedDestinationId) ??
      planner.destinations[0]
    );
  }, [planner.destinations, planner.selectedDestinationId]);

  const showNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(null), 4000);
  };

  useEffect(() => {
    let active = true;
    fetchAdminFinance().then((res) => {
      if (!active) return;
      if (res.ok && res.finance) {
        const merged = ensureFinanceStateUpToDate(res.finance);
        setFinance(merged.state);
        saveLocalFinanceState(merged.state);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const persistPlanner = useCallback(
    async (
      nextPlanner: TripPlannerConfig,
      extraFinancePatch?: Partial<FinanceState>,
      msg?: string
    ) => {
      const nextState: FinanceState = {
        ...finance,
        ...extraFinancePatch,
        tripPlanner: nextPlanner,
      };
      setFinance(nextState);
      saveLocalFinanceState(nextState);
      setSaving(true);
      const res = await saveAdminFinance(nextState);
      setSaving(false);
      if (msg) {
        showNotice(
          res.ok ? msg : `${msg} (salvo localmente; sincronizará com o Neon)`
        );
      }
    },
    [finance]
  );

  const updatePlannerLocal = (patch: Partial<TripPlannerConfig>) => {
    const nextPlanner: TripPlannerConfig = {
      ...planner,
      ...patch,
    };
    const nextState: FinanceState = {
      ...finance,
      tripPlanner: nextPlanner,
    };
    setFinance(nextState);
    saveLocalFinanceState(nextState);
  };

  const handleSelectDestination = (destId: string) => {
    setRouteError("");
    const nextPlanner: TripPlannerConfig = {
      ...planner,
      selectedDestinationId: destId,
    };
    void persistPlanner(nextPlanner);
  };

  const handleRouteComputed = useCallback(
    (metrics: ComputedRouteMetrics) => {
      if (!selectedDest) return;
      setRouteError("");
      setFinance((prev) => {
        const curPlanner = prev.tripPlanner ?? DEFAULT_TRIP_PLANNER;
        const nextDestinations = curPlanner.destinations.map((d) =>
          d.id === selectedDest.id
            ? {
                ...d,
                distanceOneWayKm: metrics.distanceOneWayKm,
                durationMinutes: metrics.durationMinutes,
                lat: d.lat ?? metrics.destPos?.lat,
                lng: d.lng ?? metrics.destPos?.lng,
              }
            : d
        );
        const nextState: FinanceState = {
          ...prev,
          tripPlanner: {
            ...curPlanner,
            destinations: nextDestinations,
          },
        };
        saveLocalFinanceState(nextState);
        void saveAdminFinance(nextState);
        return nextState;
      });
    },
    [selectedDest]
  );

  const handleManualKmChange = (val: string) => {
    if (!selectedDest) return;
    const km = Number(val.replace(",", "."));
    const nextDestinations = planner.destinations.map((d) =>
      d.id === selectedDest.id
        ? {
            ...d,
            distanceOneWayKm: Number.isFinite(km) && km >= 0 ? km : 0,
          }
        : d
    );
    updatePlannerLocal({ destinations: nextDestinations });
  };

  const handleAddDestination = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDest.name.trim() || !newDest.address.trim()) return;
    const manualKm = Number(newDest.distanceOneWayKm.replace(",", "."));
    const created: TripDestination = {
      id: `dest-${Date.now().toString(36)}`,
      name: newDest.name.trim(),
      city: newDest.city.trim() || newDest.name.trim(),
      kind: newDest.kind,
      daySchedule: newDest.daySchedule.trim() || "A combinar",
      hours: newDest.hours.trim() || undefined,
      address: newDest.address.trim(),
      notes: newDest.notes.trim() || undefined,
      distanceOneWayKm:
        Number.isFinite(manualKm) && manualKm > 0 ? manualKm : undefined,
      lat: newDest.lat,
      lng: newDest.lng,
      placeId: newDest.placeId,
    };

    const nextPlanner: TripPlannerConfig = {
      ...planner,
      selectedDestinationId: created.id,
      destinations: [...planner.destinations, created],
    };

    await persistPlanner(
      nextPlanner,
      undefined,
      `Destino "${created.name}" adicionado ao seu roteiro!`
    );

    setNewDest({
      name: "",
      city: "",
      kind: "feira",
      daySchedule: "Sábados",
      hours: "06h às 13h",
      address: "",
      notes: "",
      distanceOneWayKm: "",
    });
    setShowAddForm(false);
  };

  const handleDeleteDestination = async (destId: string) => {
    if (planner.destinations.length <= 1) return;
    const remaining = planner.destinations.filter((d) => d.id !== destId);
    const nextSelected =
      planner.selectedDestinationId === destId
        ? remaining[0].id
        : planner.selectedDestinationId;
    await persistPlanner(
      {
        ...planner,
        selectedDestinationId: nextSelected,
        destinations: remaining,
      },
      undefined,
      "Destino removido da lista."
    );
  };

  // Fuel & Trip Math
  const oneWayKm = Math.max(0, selectedDest?.distanceOneWayKm ?? 0);
  const totalKm = planner.roundTrip ? oneWayKm * 2 : oneWayKm;
  const kmPerLiter = Math.max(1, planner.vehicleKmPerLiter || 11);
  const gasPrice = Math.max(0, planner.gasPricePerLiter || 0);
  const litersNeeded = totalKm / kmPerLiter;
  const fuelCost = litersNeeded * gasPrice;
  const extraCost = Math.max(0, planner.extraTripCost || 0);
  const totalTripCost = fuelCost + extraCost;
  // Break-even assuming ~65% gross margin on Neubas sweets; target = 2.5x break-even for healthy profit
  const breakEvenSales = totalTripCost > 0 ? totalTripCost / 0.65 : 0;
  const healthyTargetSales = breakEvenSales * 2.5;

  const handleLogTripToFinance = async () => {
    if (!selectedDest) return;
    const amount = Number(totalTripCost.toFixed(2));
    if (amount <= 0) {
      showNotice(
        "Calcule ou informe a distância (km) e o preço da gasolina antes de lançar."
      );
      return;
    }
    const newTx = {
      id: `tx-trip-${Date.now().toString(36)}`,
      date: todayYmd(),
      type: "viagem" as const,
      description: `Viagem ${selectedDest.name} (${totalKm.toFixed(1)} km ${
        planner.roundTrip ? "ida+volta" : "só ida"
      } · Gasolina ${formatBRL(gasPrice)}/L)`,
      amount,
      category: "Viagem & Feiras",
    };

    await persistPlanner(
      planner,
      {
        tripFuelCost: amount,
        tripBreakEvenSales: Number(breakEvenSales.toFixed(2)),
        tripTargetSales: Number(healthyTargetSales.toFixed(2)),
        transactions: [newTx, ...finance.transactions],
      },
      `Viagem para ${selectedDest.name} (${formatBRL(amount)}) lançada no Financeiro!`
    );
  };

  return (
    <div className="space-y-5">
      {/* Header + Privacy Guarantee */}
      <div className="rounded-2xl border border-[#1E5631]/25 bg-white p-4 sm:p-5 space-y-2.5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#1E5631] inline-flex items-center gap-1.5">
              <Compass className="w-3.5 h-3.5" />
              <span>Planejamento interno de rotas e feiras</span>
            </p>
            <h3 className="font-display font-extrabold text-xl text-[#432724]">
              Para onde vamos · Km de casa &amp; Gasolina
            </h3>
            <p className="text-xs text-[#432724]/75 mt-0.5 max-w-2xl leading-relaxed">
              Escolha a feira ou qualquer destino do Brasil para calcular automaticamente a distância saindo da sua casa em Pinheiros, o gasto real de gasolina e quanto precisa vender para compensar a viagem.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowAddForm((v) => !v)}
            className="min-h-[42px] px-4 rounded-xl bg-[#B81D38] hover:bg-[#99172E] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-neubas-sm active-press whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>{showAddForm ? "Fechar formulário" : "Novo destino no Brasil"}</span>
          </button>
        </div>

        <div className="rounded-xl bg-[#FAF7F5] border border-[#E7DCD6] px-3 py-2 text-[11px] text-[#432724]/85 flex items-center gap-2">
          <Lock className="w-3.5 h-3.5 text-[#1E5631] shrink-0" />
          <span>
            <strong>Área 100% privada do painel admin:</strong> nem este roteiro nem seu endereço de saída aparecem para as clientes. O bloco público <em>&ldquo;Onde nos achar&rdquo;</em> continua separado na aba Vitrine / Paleta.
          </span>
        </div>
      </div>

      {notice && (
        <div className="rounded-xl border border-[#1E5631]/30 bg-[#F2F8F4] px-4 py-3 text-xs sm:text-sm font-bold text-[#1E5631] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Origin + Fuel Settings Card */}
      <section className="rounded-2xl border border-[#E7DCD6] bg-white p-4 sm:p-5 space-y-3.5 shadow-neubas-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="font-display font-extrabold text-base text-[#432724] inline-flex items-center gap-2">
            <Fuel className="w-4 h-4 text-[#B81D38]" />
            <span>Ponto de partida e preço atual da gasolina</span>
          </h4>
          <button
            type="button"
            disabled={saving}
            onClick={() =>
              void persistPlanner(
                planner,
                undefined,
                "Base de partida e preço da gasolina salvos!"
              )
            }
            className="min-h-[38px] px-3.5 rounded-xl bg-[#1E5631] text-white text-xs font-bold active-press"
          >
            {saving ? "Salvando..." : "Salvar parâmetros"}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-6">
            <label className="block text-[11px] font-bold text-[#432724] mb-1">
              Endereço de saída (sua casa)
            </label>
            <input
              type="text"
              value={planner.originAddress}
              onChange={(e) =>
                updatePlannerLocal({ originAddress: e.target.value })
              }
              placeholder={DEFAULT_ORIGIN_ADDRESS}
              className="w-full min-h-[42px] rounded-xl border border-[#D8C9C1] bg-[#FAF7F5] px-3 text-xs sm:text-sm text-[#432724]"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-[11px] font-bold text-[#B81D38] mb-1">
              Gasolina (R$ / litro)
            </label>
            <input
              type="number"
              step="0.01"
              min="0"
              value={planner.gasPricePerLiter}
              onChange={(e) =>
                updatePlannerLocal({
                  gasPricePerLiter: Math.max(
                    0,
                    Number(e.target.value.replace(",", ".")) || 0
                  ),
                })
              }
              className="w-full min-h-[42px] rounded-xl border-2 border-[#B81D38]/40 bg-white px-3 text-sm font-extrabold text-[#B81D38] tabular-nums"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-[11px] font-bold text-[#432724] mb-1">
              Consumo (km / L)
            </label>
            <input
              type="number"
              step="0.5"
              min="1"
              value={planner.vehicleKmPerLiter}
              onChange={(e) =>
                updatePlannerLocal({
                  vehicleKmPerLiter: Math.max(
                    1,
                    Number(e.target.value.replace(",", ".")) || 10
                  ),
                })
              }
              className="w-full min-h-[42px] rounded-xl border border-[#D8C9C1] bg-[#FAF7F5] px-3 text-sm font-bold text-[#432724] tabular-nums"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-[11px] font-bold text-[#432724] mb-1">
              Extras / Pedágio (R$)
            </label>
            <input
              type="number"
              step="1"
              min="0"
              value={planner.extraTripCost}
              onChange={(e) =>
                updatePlannerLocal({
                  extraTripCost: Math.max(
                    0,
                    Number(e.target.value.replace(",", ".")) || 0
                  ),
                })
              }
              className="w-full min-h-[42px] rounded-xl border border-[#D8C9C1] bg-[#FAF7F5] px-3 text-sm font-bold text-[#432724] tabular-nums"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => updatePlannerLocal({ vehicleKmPerLiter: 10 })}
              className="px-2.5 py-1 rounded-lg bg-[#FAF7F5] border border-[#E7DCD6] text-[11px] font-bold text-[#432724] hover:border-[#B81D38]"
            >
              Carro cidade (10 km/L)
            </button>
            <button
              type="button"
              onClick={() => updatePlannerLocal({ vehicleKmPerLiter: 13 })}
              className="px-2.5 py-1 rounded-lg bg-[#FAF7F5] border border-[#E7DCD6] text-[11px] font-bold text-[#432724] hover:border-[#B81D38]"
            >
              Carro estrada (13 km/L)
            </button>
            <button
              type="button"
              onClick={() => updatePlannerLocal({ vehicleKmPerLiter: 32 })}
              className="px-2.5 py-1 rounded-lg bg-[#FAF7F5] border border-[#E7DCD6] text-[11px] font-bold text-[#432724] hover:border-[#B81D38]"
            >
              Moto (32 km/L)
            </button>
          </div>

          <label className="inline-flex items-center gap-2 font-bold text-[#432724] cursor-pointer">
            <input
              type="checkbox"
              checked={planner.roundTrip}
              onChange={(e) =>
                updatePlannerLocal({ roundTrip: e.target.checked })
              }
              className="w-4 h-4 accent-[#1E5631]"
            />
            <span>Calcular ida e volta (2× os km)</span>
          </label>
        </div>
      </section>

      {/* Add Custom Destination anywhere in Brazil */}
      {showAddForm && (
        <form
          onSubmit={handleAddDestination}
          className="rounded-2xl border-2 border-[#B81D38] bg-white p-4 sm:p-5 space-y-3.5 shadow-neubas-sm"
        >
          <div>
            <h4 className="font-display font-extrabold text-base text-[#432724]">
              Adicionar nova feira, evento ou qualquer lugar do Brasil
            </h4>
            <p className="text-xs text-[#432724]/75">
              Busque pelo Google Maps abaixo (qualquer cidade, bairro, feira, praia ou evento do Brasil) ou preencha manualmente.
            </p>
          </div>

          {MAPS_API_KEY && (
            <div className="space-y-1">
              <label className="block text-xs font-bold text-[#1E5631] inline-flex items-center gap-1.5">
                <Search className="w-3.5 h-3.5" />
                <span>Buscar endereço ou cidade no Google Maps (Brasil inteiro)</span>
              </label>
              <APIProvider
                apiKey={MAPS_API_KEY}
                language="pt-BR"
                region="BR"
                libraries={["places"]}
              >
                <BrazilPlaceSearch
                  onPicked={(place) => {
                    setNewDest((prev) => ({
                      ...prev,
                      name: prev.name.trim() ? prev.name : place.name,
                      city: place.city,
                      address: place.address,
                      lat: place.lat,
                      lng: place.lng,
                      placeId: place.placeId,
                    }));
                  }}
                />
              </APIProvider>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input
              type="text"
              required
              value={newDest.name}
              onChange={(e) => setNewDest({ ...newDest, name: e.target.value })}
              placeholder="Nome do local (ex.: Feira de Linhares, Festa de Vitória...)"
              className="min-h-[42px] rounded-xl border border-[#D8C9C1] bg-[#FAF7F5] px-3 text-sm"
            />
            <select
              value={newDest.kind}
              onChange={(e) =>
                setNewDest({
                  ...newDest,
                  kind: e.target.value as TripDestinationKind,
                })
              }
              className="min-h-[42px] rounded-xl border border-[#D8C9C1] bg-white px-3 text-xs font-bold"
            >
              {Object.entries(KIND_LABELS).map(([key, label]) => (
                <option key={key} value={key}>
                  Tipo: {label}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={newDest.city}
              onChange={(e) => setNewDest({ ...newDest, city: e.target.value })}
              placeholder="Cidade - UF (ex.: Vitória - ES, Teixeira de Freitas - BA)"
              className="min-h-[42px] rounded-xl border border-[#D8C9C1] bg-[#FAF7F5] px-3 text-sm"
            />
            <input
              type="text"
              value={newDest.daySchedule}
              onChange={(e) =>
                setNewDest({ ...newDest, daySchedule: e.target.value })
              }
              placeholder="Dias (ex.: Domingos, 15/01, Fim de semana)"
              className="min-h-[42px] rounded-xl border border-[#D8C9C1] bg-[#FAF7F5] px-3 text-sm"
            />
            <input
              type="text"
              required
              value={newDest.address}
              onChange={(e) =>
                setNewDest({ ...newDest, address: e.target.value })
              }
              placeholder="Endereço completo ou ponto de referência"
              className="sm:col-span-2 min-h-[42px] rounded-xl border border-[#D8C9C1] bg-[#FAF7F5] px-3 text-sm"
            />
            <input
              type="text"
              value={newDest.hours}
              onChange={(e) =>
                setNewDest({ ...newDest, hours: e.target.value })
              }
              placeholder="Horário (ex.: 06h às 13h)"
              className="min-h-[42px] rounded-xl border border-[#D8C9C1] bg-[#FAF7F5] px-3 text-sm"
            />
            <input
              type="number"
              step="0.5"
              min="0"
              value={newDest.distanceOneWayKm}
              onChange={(e) =>
                setNewDest({ ...newDest, distanceOneWayKm: e.target.value })
              }
              placeholder="Km só ida (opcional — calcula automático)"
              className="min-h-[42px] rounded-xl border border-[#D8C9C1] bg-[#FAF7F5] px-3 text-sm tabular-nums"
            />
            <input
              type="text"
              value={newDest.notes}
              onChange={(e) =>
                setNewDest({ ...newDest, notes: e.target.value })
              }
              placeholder="Observações (taxa de barraca, contato, dicas...)"
              className="sm:col-span-2 min-h-[42px] rounded-xl border border-[#D8C9C1] bg-[#FAF7F5] px-3 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="min-h-[42px] px-4 rounded-xl border border-[#D8C9C1] text-xs font-bold"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="min-h-[42px] px-5 rounded-xl bg-[#B81D38] text-white text-xs font-bold"
            >
              Salvar destino e calcular rota
            </button>
          </div>
        </form>
      )}

      {/* Destinations Picker Grid + Selected Route Dashboard */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left: Saved Fairs & Places List */}
        <div className="lg:col-span-5 space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <p className="text-xs font-extrabold text-[#432724]">
              Feiras e destinos salvos ({planner.destinations.length})
            </p>
            <span className="text-[11px] text-[#432724]/65">
              Toque para selecionar
            </span>
          </div>

          <div className="space-y-2 max-h-[620px] overflow-y-auto pr-0.5">
            {planner.destinations.map((dest) => {
              const isSelected = selectedDest?.id === dest.id;
              const estTotalKm = dest.distanceOneWayKm
                ? planner.roundTrip
                  ? dest.distanceOneWayKm * 2
                  : dest.distanceOneWayKm
                : null;
              const estFuel =
                estTotalKm !== null
                  ? (estTotalKm / kmPerLiter) * gasPrice
                  : null;

              return (
                <div
                  key={dest.id}
                  onClick={() => handleSelectDestination(dest.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      handleSelectDestination(dest.id);
                    }
                  }}
                  className={`rounded-2xl border p-3.5 transition-all cursor-pointer space-y-1.5 ${
                    isSelected
                      ? "border-2 border-[#B81D38] bg-[#FFF8F8] shadow-neubas-sm"
                      : "border-[#E7DCD6] bg-white hover:border-[#432724]/40"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#FAF7F5] border border-[#E7DCD6] text-[#432724]">
                          {KIND_LABELS[dest.kind]}
                        </span>
                        <span className="text-[11px] font-bold text-[#1E5631] inline-flex items-center gap-1">
                          <Calendar className="w-3 h-3" />
                          {dest.daySchedule}
                        </span>
                      </div>
                      <h5 className="font-display font-extrabold text-sm text-[#432724] mt-1 leading-snug">
                        {dest.name}
                      </h5>
                    </div>

                    {planner.destinations.length > 1 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleDeleteDestination(dest.id);
                        }}
                        aria-label={`Remover ${dest.name}`}
                        className="w-8 h-8 rounded-lg text-[#432724]/45 hover:text-[#B81D38] flex items-center justify-center shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <p className="text-[11px] text-[#432724]/75 leading-snug">
                    {dest.address}
                    {dest.hours ? ` · ${dest.hours}` : ""}
                  </p>

                  {estTotalKm !== null && estFuel !== null && (
                    <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px] font-bold tabular-nums">
                      <span className="text-[#432724]">
                        {dest.distanceOneWayKm} km só ida ({estTotalKm.toFixed(1)}{" "}
                        km {planner.roundTrip ? "ida+volta" : "trecho"})
                      </span>
                      <span className="text-[#B81D38]">
                        ~{formatBRL(estFuel)} gasolina
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Right: Active Trip Calculator + Live Google Maps Route */}
        {selectedDest && (
          <div className="lg:col-span-7 space-y-4">
            <section className="rounded-2xl border border-[#E7DCD6] bg-white p-4 sm:p-5 space-y-4 shadow-neubas-sm">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <span className="text-[11px] font-bold text-[#1E5631]">
                    {selectedDest.city} · {selectedDest.daySchedule}
                    {selectedDest.hours ? ` (${selectedDest.hours})` : ""}
                  </span>
                  <h4 className="font-display font-extrabold text-lg text-[#432724]">
                    {selectedDest.name}
                  </h4>
                  <p className="text-xs text-[#432724]/75 mt-0.5">
                    {selectedDest.address}
                  </p>
                  {selectedDest.notes && (
                    <p className="text-xs text-[#5A2A45] bg-[#FAF7F5] border border-[#E7DCD6] rounded-xl px-3 py-2 mt-2">
                      {selectedDest.notes}
                    </p>
                  )}
                </div>
              </div>

              {/* KPI Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="rounded-xl bg-[#FAF7F5] border border-[#E7DCD6] p-3">
                  <span className="text-[11px] text-[#432724]/70 block">
                    Distância ({planner.roundTrip ? "Ida + Volta" : "Só ida"})
                  </span>
                  <strong className="font-display text-lg text-[#432724] tabular-nums">
                    {totalKm > 0 ? `${totalKm.toFixed(1)} km` : "Calculando..."}
                  </strong>
                  <span className="block text-[10px] text-[#432724]/60 tabular-nums">
                    Só ida: {oneWayKm > 0 ? `${oneWayKm.toFixed(1)} km` : "—"}
                  </span>
                </div>

                <div className="rounded-xl bg-[#FAF7F5] border border-[#E7DCD6] p-3">
                  <span className="text-[11px] text-[#432724]/70 inline-flex items-center gap-1">
                    <Clock className="w-3 h-3" /> Tempo (só ida)
                  </span>
                  <strong className="font-display text-lg text-[#432724] block tabular-nums">
                    {formatDuration(selectedDest.durationMinutes)}
                  </strong>
                  <span className="block text-[10px] text-[#432724]/60 tabular-nums">
                    Consumo: {litersNeeded > 0 ? `${litersNeeded.toFixed(1)} L` : "—"}
                  </span>
                </div>

                <div className="rounded-xl bg-[#FFF5F6] border border-[#B81D38]/25 p-3">
                  <span className="text-[11px] font-bold text-[#B81D38] block">
                    Custo da viagem
                  </span>
                  <strong className="font-display text-lg text-[#B81D38] tabular-nums">
                    {formatBRL(totalTripCost)}
                  </strong>
                  <span className="block text-[10px] text-[#432724]/70 tabular-nums">
                    Gasolina: {formatBRL(fuelCost)}
                  </span>
                </div>

                <div className="rounded-xl bg-[#F2F8F4] border border-[#1E5631]/25 p-3">
                  <span className="text-[11px] font-bold text-[#1E5631] block">
                    Meta saudável vendas
                  </span>
                  <strong className="font-display text-lg text-[#1E5631] tabular-nums">
                    {formatBRL(healthyTargetSales)}
                  </strong>
                  <span className="block text-[10px] text-[#432724]/70 tabular-nums">
                    Empate mín.: {formatBRL(breakEvenSales)}
                  </span>
                </div>
              </div>

              {/* Manual Km Override + Recalculate + Log Expense */}
              <div className="flex flex-wrap items-end gap-2.5 pt-1 border-t border-[#E7DCD6]">
                <div>
                  <label className="block text-[10px] font-bold text-[#432724]/70 mb-1">
                    Ajustar km (só ida) manualmente
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    value={selectedDest.distanceOneWayKm ?? ""}
                    onChange={(e) => handleManualKmChange(e.target.value)}
                    placeholder="Ex.: 48"
                    className="w-32 min-h-[40px] rounded-xl border border-[#D8C9C1] bg-[#FAF7F5] px-3 text-sm font-bold tabular-nums"
                  />
                </div>

                {MAPS_API_KEY && (
                  <button
                    type="button"
                    onClick={() => {
                      setRouteError("");
                      setRecalcNonce((n) => n + 1);
                    }}
                    className="min-h-[40px] px-3.5 rounded-xl bg-white border border-[#D8C9C1] text-xs font-bold text-[#432724] inline-flex items-center gap-1.5 active-press"
                  >
                    <RouteIcon className="w-3.5 h-3.5 text-[#B81D38]" />
                    <span>Recalcular rota</span>
                  </button>
                )}

                <a
                  href={buildDirectionsExternalUrl(
                    planner.originAddress,
                    selectedDest
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[40px] px-3.5 rounded-xl bg-white border border-[#1E5631]/40 text-xs font-bold text-[#1E5631] inline-flex items-center gap-1.5"
                >
                  <Navigation className="w-3.5 h-3.5" />
                  <span>Abrir GPS no Google Maps</span>
                  <ExternalLink className="w-3 h-3" />
                </a>

                <button
                  type="button"
                  disabled={saving || totalTripCost <= 0}
                  onClick={() => void handleLogTripToFinance()}
                  className="min-h-[40px] px-4 rounded-xl bg-[#1E5631] hover:bg-[#174627] disabled:opacity-45 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-neubas-sm active-press"
                >
                  <Wallet className="w-3.5 h-3.5" />
                  <span>Lançar viagem no Financeiro</span>
                </button>
              </div>

              {routeError && (
                <p className="text-xs font-bold text-[#B81D38]">{routeError}</p>
              )}

              {/* Interactive Admin-Only Route Map */}
              {MAPS_API_KEY ? (
                <div className="space-y-1.5">
                  <div className="h-[290px] sm:h-[340px] w-full rounded-2xl overflow-hidden border border-[#E7DCD6] bg-[#F5F2EE]">
                    <APIProvider
                      apiKey={MAPS_API_KEY}
                      language="pt-BR"
                      region="BR"
                      libraries={["routes", "marker"]}
                    >
                      <GoogleMap
                        mapId="DEMO_MAP_ID"
                        defaultCenter={DEFAULT_CENTER}
                        defaultZoom={9}
                        gestureHandling="cooperative"
                        streetViewControl={false}
                        mapTypeControl={false}
                        internalUsageAttributionIds={GMP_ATTRIBUTION_IDS}
                        className="w-full h-full"
                      >
                        <TripRouteRenderer
                          originAddress={planner.originAddress}
                          destinationQuery={selectedDest.address || selectedDest.city}
                          destLat={selectedDest.lat}
                          destLng={selectedDest.lng}
                          recalcNonce={recalcNonce}
                          onComputed={handleRouteComputed}
                          onRouteError={setRouteError}
                        />
                      </GoogleMap>
                    </APIProvider>
                  </div>
                  <p className="text-[11px] text-[#432724]/65 flex items-center gap-1.5">
                    <Car className="w-3.5 h-3.5 text-[#1E5631] shrink-0" />
                    <span>
                      Pino verde (A): saída da sua casa · Pino vermelho (B):{" "}
                      {selectedDest.name}. Rota calculada automaticamente de carro.
                    </span>
                  </p>
                </div>
              ) : (
                <div className="rounded-xl border border-[#E7DCD6] bg-[#FAF7F5] p-4 text-xs text-[#432724]/75 flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-[#B81D38] shrink-0" />
                  <span>
                    Digite a quilometragem acima ou clique em &ldquo;Abrir GPS no Google Maps&rdquo; para conferir a distância exata saindo da Rua Bia Forte, 184.
                  </span>
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
