import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useMap,
  useMapsLibrary,
} from "@vis.gl/react-google-maps";
import { ExternalLink, MapPin, Navigation, Search } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { InPersonEvent } from "../types/neubas";

const MAPS_API_KEY = (
  import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined
)?.trim();

// Default camera center for Espírito Santo / Pinheiros region when opening an interactive map
const DEFAULT_MAP_CENTER = { lat: -18.4094, lng: -40.2194 };
const GMP_ATTRIBUTION_IDS = ["gmp_mcp_codeassist_v1_aistudio"];

export function isGoogleMapsConfigured(): boolean {
  return Boolean(MAPS_API_KEY);
}

export function buildGoogleMapsDirectionsUrl(ev: {
  lat?: number;
  lng?: number;
  address?: string;
  location?: string;
  city?: string;
  placeId?: string;
}): string {
  if (typeof ev.lat === "number" && typeof ev.lng === "number") {
    const base = `https://www.google.com/maps/dir/?api=1&destination=${ev.lat},${ev.lng}`;
    return ev.placeId
      ? `${base}&destination_place_id=${encodeURIComponent(ev.placeId)}`
      : base;
  }
  const query = [ev.address || ev.location, ev.city].filter(Boolean).join(", ");
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    query || "Pinheiros - ES"
  )}`;
}

function EventMarkerPin({
  event,
  selected,
  onSelect,
}: {
  event: InPersonEvent;
  selected: boolean;
  onSelect: () => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();

  if (typeof event.lat !== "number" || typeof event.lng !== "number") {
    return null;
  }

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: event.lat, lng: event.lng }}
        title={event.title}
        onClick={onSelect}
      >
        <Pin
          background={selected ? "#B81D38" : "#1E5631"}
          borderColor={selected ? "#7E1024" : "#123820"}
          glyphColor="#FFFFFF"
          scale={selected ? 1.25 : 1.05}
        />
      </AdvancedMarker>

      {selected && marker && (
        <InfoWindow anchor={marker} maxWidth={250} onCloseClick={onSelect}>
          <div className="p-1 space-y-1 text-[#432724]">
            <p className="font-bold text-sm leading-snug">{event.title}</p>
            <p className="text-xs font-semibold text-[#B81D38]">
              {event.dateLabel}
              {event.timeLabel ? ` · ${event.timeLabel}` : ""}
            </p>
            {(event.address || event.location) && (
              <p className="text-xs text-[#432724]/80 leading-snug">
                {event.address || `${event.location} · ${event.city}`}
              </p>
            )}
            <a
              href={buildGoogleMapsDirectionsUrl(event)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs font-bold text-[#1E5631] underline pt-0.5"
            >
              <span>Abrir rotas</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

function MapCameraFollower({
  lat,
  lng,
  zoom,
}: {
  lat: number;
  lng: number;
  zoom: number;
}) {
  const map = useMap();
  useEffect(() => {
    if (!map) return;
    map.panTo({ lat, lng });
    map.setZoom(zoom);
  }, [map, lat, lng, zoom]);
  return null;
}

interface EventLocationMapProps {
  events: InPersonEvent[];
  selectedEventId: string | null;
  onSelectEvent: (eventId: string) => void;
}

export function EventLocationMap({
  events,
  selectedEventId,
  onSelectEvent,
}: EventLocationMapProps) {
  const pinnedEvents = events.filter(
    (ev) => typeof ev.lat === "number" && typeof ev.lng === "number"
  );
  const activeEvent =
    pinnedEvents.find((ev) => ev.id === selectedEventId) ??
    pinnedEvents[0] ??
    null;

  const targetLat = activeEvent?.lat ?? DEFAULT_MAP_CENTER.lat;
  const targetLng = activeEvent?.lng ?? DEFAULT_MAP_CENTER.lng;
  const targetZoom = activeEvent ? 16 : 13;

  if (!MAPS_API_KEY) {
    return (
      <div className="h-[260px] sm:h-[320px] rounded-2xl border border-[#E7DCD6] bg-white flex flex-col items-center justify-center p-5 text-center gap-2">
        <MapPin className="w-7 h-7 text-[#B81D38]" />
        <p className="font-display font-extrabold text-base text-[#432724]">
          Mapa de localização
        </p>
        <p className="text-xs text-[#432724]/75 max-w-xs">
          Toque em “Como chegar” em qualquer evento para abrir a rota direto no Google Maps.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="h-[260px] sm:h-[320px] w-full rounded-2xl overflow-hidden border border-[#1E5631]/25 shadow-neubas-sm bg-[#F5F2EE]">
        <APIProvider
          apiKey={MAPS_API_KEY}
          language="pt-BR"
          region="BR"
          libraries={["marker"]}
        >
          <GoogleMap
            mapId="DEMO_MAP_ID"
            defaultCenter={{ lat: targetLat, lng: targetLng }}
            defaultZoom={targetZoom}
            gestureHandling="cooperative"
            streetViewControl={false}
            mapTypeControl={false}
            internalUsageAttributionIds={GMP_ATTRIBUTION_IDS}
            className="w-full h-full"
          >
            <MapCameraFollower lat={targetLat} lng={targetLng} zoom={targetZoom} />
            {pinnedEvents.map((ev) => (
              <EventMarkerPin
                key={ev.id}
                event={ev}
                selected={ev.id === activeEvent?.id}
                onSelect={() => onSelectEvent(ev.id)}
              />
            ))}
          </GoogleMap>
        </APIProvider>
      </div>

      {activeEvent ? (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#432724]/85 px-1">
          <span className="inline-flex items-center gap-1.5 font-semibold min-w-0 truncate">
            <MapPin className="w-3.5 h-3.5 text-[#B81D38] shrink-0" />
            <span className="truncate">
              {activeEvent.address || activeEvent.location || activeEvent.city}
            </span>
          </span>
          <a
            href={buildGoogleMapsDirectionsUrl(activeEvent)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-extrabold text-[#1E5631] hover:underline whitespace-nowrap shrink-0"
          >
            <Navigation className="w-3.5 h-3.5" />
            <span>Traçar rota no Google Maps</span>
          </a>
        </div>
      ) : (
        <p className="text-[11px] text-[#432724]/70 px-1">
          Região de Pinheiros - ES · Selecione o ponto exato de cada feira pelo Painel Admin para fixar o pino no mapa.
        </p>
      )}
    </div>
  );
}

interface PickedPlacePayload {
  address: string;
  city?: string;
  locationName?: string;
  lat: number;
  lng: number;
  placeId?: string;
}

/**
 * Imperatively mounts Places API (New) PlaceAutocompleteElement (CF8 compliant — never legacy Autocomplete).
 */
function ImperativePlaceAutocomplete({
  onPlacePicked,
  onError,
}: {
  onPlacePicked: (payload: PickedPlacePayload) => void;
  onError: (msg: string) => void;
}) {
  const placesLib = useMapsLibrary("places");
  const hostRef = useRef<HTMLDivElement | null>(null);
  const onPlacePickedRef = useRef(onPlacePicked);
  const onErrorRef = useRef(onError);

  useEffect(() => {
    onPlacePickedRef.current = onPlacePicked;
    onErrorRef.current = onError;
  });

  useEffect(() => {
    if (!placesLib || !hostRef.current) return;

    const host = hostRef.current;
    host.replaceChildren();

    const PlaceAutocompleteCtor = (
      placesLib as unknown as {
        PlaceAutocompleteElement?: new (opts?: Record<string, unknown>) => HTMLElement & {
          includedRegionCodes?: string[];
          placeholder?: string;
        };
      }
    ).PlaceAutocompleteElement;

    if (!PlaceAutocompleteCtor) {
      return;
    }

    const autocompleteEl = new PlaceAutocompleteCtor();
    autocompleteEl.setAttribute(
      "internal-usage-attribution-ids",
      "gmp_mcp_codeassist_v1_aistudio"
    );
    autocompleteEl.includedRegionCodes = ["br"];
    autocompleteEl.placeholder =
      "Buscar rua, praça, balneário ou cidade no Google Maps...";
    autocompleteEl.style.width = "100%";

    const handleSelect = async (rawEvent: Event) => {
      const event = rawEvent as unknown as {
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

      const prediction = event.placePrediction;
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

        const lat = loc.lat();
        const lng = loc.lng();
        const components = place.addressComponents ?? [];
        const locality = components.find((c) =>
          c.types?.includes("administrative_area_level_2") ||
          c.types?.includes("locality")
        )?.longText;
        const uf = components.find((c) =>
          c.types?.includes("administrative_area_level_1")
        )?.shortText;

        const city =
          locality && uf ? `${locality} - ${uf}` : locality || undefined;

        onPlacePickedRef.current({
          address: place.formattedAddress || place.displayName || "",
          locationName: place.displayName || undefined,
          city,
          lat,
          lng,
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
        console.error("Place detail fetch halted:", err);
        onErrorRef.current(
          "Não foi possível carregar esse endereço agora. Você pode clicar diretamente no mapa abaixo para marcar o ponto."
        );
      }
    };

    autocompleteEl.addEventListener("gmp-select", handleSelect);
    host.appendChild(autocompleteEl);

    return () => {
      autocompleteEl.removeEventListener("gmp-select", handleSelect);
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

interface AdminEventLocationPickerProps {
  lat?: number;
  lng?: number;
  address?: string;
  onChange: (patch: {
    lat: number;
    lng: number;
    address?: string;
    city?: string;
    location?: string;
    placeId?: string;
  }) => void;
}

export function AdminEventLocationPicker({
  lat,
  lng,
  address,
  onChange,
}: AdminEventLocationPickerProps) {
  const [pickerError, setPickerError] = useState("");
  const hasCoords = typeof lat === "number" && typeof lng === "number";
  const centerLat = hasCoords ? lat : DEFAULT_MAP_CENTER.lat;
  const centerLng = hasCoords ? lng : DEFAULT_MAP_CENTER.lng;

  if (!MAPS_API_KEY) {
    return (
      <p className="text-xs text-[#432724]/70 rounded-xl border border-[#E7DCD6] bg-white px-3 py-2">
        Mapa interativo indisponível neste ambiente sem chave configurada.
      </p>
    );
  }

  return (
    <div className="space-y-2.5 rounded-xl border border-[#1E5631]/25 bg-white p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-extrabold text-[#1E5631] inline-flex items-center gap-1.5">
          <Search className="w-3.5 h-3.5" />
          <span>Escolher endereço no Google Maps</span>
        </p>
        {hasCoords && (
          <span className="text-[11px] font-bold text-[#1E5631] tabular-nums">
            Pino salvo ({lat.toFixed(4)}, {lng.toFixed(4)})
          </span>
        )}
      </div>

      <APIProvider
        apiKey={MAPS_API_KEY}
        language="pt-BR"
        region="BR"
        libraries={["places", "marker"]}
      >
        <ImperativePlaceAutocomplete
          onPlacePicked={(picked) => {
            setPickerError("");
            onChange({
              lat: picked.lat,
              lng: picked.lng,
              address: picked.address,
              city: picked.city,
              location: picked.locationName,
              placeId: picked.placeId,
            });
          }}
          onError={(msg) => setPickerError(msg)}
        />

        {pickerError && (
          <p className="text-[11px] font-bold text-[#B81D38]">{pickerError}</p>
        )}

        <div className="h-[220px] w-full rounded-xl overflow-hidden border border-[#E7DCD6]">
          <GoogleMap
            mapId="DEMO_MAP_ID"
            defaultCenter={{ lat: centerLat, lng: centerLng }}
            defaultZoom={hasCoords ? 16 : 13}
            gestureHandling="cooperative"
            streetViewControl={false}
            mapTypeControl={false}
            internalUsageAttributionIds={GMP_ATTRIBUTION_IDS}
            onClick={(e) => {
              const clicked = e.detail.latLng;
              if (!clicked) return;
              setPickerError("");
              onChange({
                lat: clicked.lat,
                lng: clicked.lng,
              });
            }}
            className="w-full h-full"
          >
            <MapCameraFollower
              lat={centerLat}
              lng={centerLng}
              zoom={hasCoords ? 16 : 13}
            />
            {hasCoords && (
              <AdvancedMarker position={{ lat, lng }} title="Local do evento Neubas">
                <Pin
                  background="#B81D38"
                  borderColor="#7E1024"
                  glyphColor="#FFFFFF"
                  scale={1.15}
                />
              </AdvancedMarker>
            )}
          </GoogleMap>
        </div>
      </APIProvider>

      <p className="text-[11px] text-[#432724]/70 leading-snug">
        {address
          ? `Endereço marcado: ${address}. Você também pode tocar em qualquer ponto do mapa para ajustar o pino.`
          : "Busque um endereço acima ou toque diretamente no mapa para fixar o pino onde vocês estarão."}
      </p>
    </div>
  );
}
