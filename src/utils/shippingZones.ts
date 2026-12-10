import { DEFAULT_SHIPPING_CONFIG } from "../data/storeDefaults";
import type {
  DeliveryLocation,
  DeliveryZone,
  Product,
  ShippingConfig,
  ShippingServiceId,
  ShippingServiceOption,
} from "../types/neubas";

export const PINHEIROS_LOCAL_SHIPPING_FEE = DEFAULT_SHIPPING_CONFIG.pinheirosFee;
export const PINHEIROS_FREE_SHIPPING_THRESHOLD =
  DEFAULT_SHIPPING_CONFIG.pinheirosFreeThreshold;

export const CORREIOS_BOX_SPEC_LABEL = "Frete a calcular após finalizar o pedido";

export interface ResolvedShippingConfig extends ShippingConfig {
  esSedexFee: number;
  vitoriaSedex12Fee: number;
  brasilSedexFee: number;
}

export function formatCepInput(value: string): string {
  const digits = value.replace(/\D/g, "").slice(0, 8);
  if (digits.length > 5) {
    return `${digits.slice(0, 5)}-${digits.slice(5)}`;
  }
  return digits;
}

function normalizeText(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

/**
 * Local zone "pinheiros" represents Pinheiros - ES (CEP 29980-000):
 * no Correios; local delivery (quote after order), store pickup, or Balneário.
 */
export function detectDeliveryZone(
  cepDigits: string,
  city?: string,
  uf?: string,
  _neighborhood?: string
): DeliveryZone {
  const cleanDigits = cepDigits.replace(/\D/g, "");
  const cleanUf = (uf ?? "").trim().toUpperCase();
  const normCity = city ? normalizeText(city) : "";

  if (normCity === "pinheiros" && (!cleanUf || cleanUf === "ES")) {
    return "pinheiros";
  }

  if (cleanDigits.length === 8) {
    const num = Number(cleanDigits);
    // Pinheiros - ES (29980-000..29989-999)
    if (num >= 29980000 && num <= 29989999) {
      return "pinheiros";
    }
    if (num >= 29000000 && num <= 29999999) {
      return "es";
    }
  }

  if (cleanUf === "ES") {
    return "es";
  }

  return "brasil";
}

export function isSedex12Eligible(
  _cepDigits: string,
  _city?: string,
  _uf?: string
): boolean {
  return false;
}

export function resolveShippingConfig(
  override?: ShippingConfig
): ResolvedShippingConfig {
  const pick = (val: number | undefined, fallback: number) =>
    typeof val === "number" && Number.isFinite(val) && val >= 0
      ? Number(val.toFixed(2))
      : fallback;

  return {
    pinheirosFee: pick(override?.pinheirosFee, DEFAULT_SHIPPING_CONFIG.pinheirosFee),
    pinheirosFreeThreshold: pick(
      override?.pinheirosFreeThreshold,
      DEFAULT_SHIPPING_CONFIG.pinheirosFreeThreshold
    ),
    esFee: pick(override?.esFee, DEFAULT_SHIPPING_CONFIG.esFee),
    esSedexFee: pick(
      override?.esSedexFee,
      DEFAULT_SHIPPING_CONFIG.esSedexFee ?? 34
    ),
    vitoriaSedex12Fee: pick(
      override?.vitoriaSedex12Fee,
      DEFAULT_SHIPPING_CONFIG.vitoriaSedex12Fee ?? 48.1
    ),
    esFreeThreshold: pick(
      override?.esFreeThreshold,
      DEFAULT_SHIPPING_CONFIG.esFreeThreshold
    ),
    brasilFee: pick(override?.brasilFee, DEFAULT_SHIPPING_CONFIG.brasilFee),
    brasilSedexFee: pick(
      override?.brasilSedexFee,
      DEFAULT_SHIPPING_CONFIG.brasilSedexFee ?? 71.4
    ),
    brasilFreeThreshold: pick(
      override?.brasilFreeThreshold,
      DEFAULT_SHIPPING_CONFIG.brasilFreeThreshold
    ),
  };
}

export function normalizeServiceForZone(
  zone: DeliveryZone,
  serviceId?: ShippingServiceId
): ShippingServiceId {
  if (zone === "pinheiros") {
    if (
      serviceId === "cajazeiras_loja" ||
      serviceId === "cajazeiras_balneario" ||
      serviceId === "cajazeiras_entrega"
    ) {
      return serviceId;
    }
    return "cajazeiras_entrega";
  }

  if (serviceId === "feira_evento") {
    return "feira_evento";
  }
  return "outra_cidade_envio";
}

export function getShippingOptionsForLocation(
  location: Pick<DeliveryLocation, "cep" | "city" | "uf" | "zone">,
  _configOverride?: ShippingConfig
): ShippingServiceOption[] {
  if (location.zone === "pinheiros") {
    return [
      {
        id: "cajazeiras_entrega",
        name: "Entrega em Pinheiros - ES",
        shortName: "Entrega",
        fee: 0,
        requiresAddress: true,
        quoteAfterOrder: true,
        estimatedDays: "Frete a calcular após finalizar o pedido",
        methodLabel: "Entrega em Pinheiros - ES · Frete a calcular",
        eligibleForFreeThreshold: true,
      },
      {
        id: "cajazeiras_loja",
        name: "Retirada na loja (Pinheiros - ES)",
        shortName: "Retirar na loja",
        fee: 0,
        requiresAddress: false,
        quoteAfterOrder: false,
        estimatedDays: "Sem frete · Combinar horário no WhatsApp",
        methodLabel: "Retirada na loja (Pinheiros - ES) · Sem frete",
        eligibleForFreeThreshold: true,
      },
      {
        id: "cajazeiras_balneario",
        name: "Compra presencial no Balneário",
        shortName: "Balneário",
        fee: 0,
        requiresAddress: false,
        quoteAfterOrder: false,
        estimatedDays: "Sem frete · Entrega presencial no Balneário",
        methodLabel: "Compra presencial no Balneário · Sem frete",
        eligibleForFreeThreshold: true,
      },
    ];
  }

  const cityLabel =
    location.city && location.city !== "Brasil"
      ? `${location.city}${location.uf ? ` - ${location.uf}` : ""}`
      : "sua cidade";

  return [
    {
      id: "outra_cidade_envio",
      name: `Entrega / Envio para ${cityLabel}`,
      shortName: "Envio (a combinar)",
      fee: 0,
      requiresAddress: true,
      quoteAfterOrder: true,
      estimatedDays:
        "Frete a calcular após o pedido (buscamos a opção mais barata ou alguém que leve)",
      methodLabel: `Envio p/ ${cityLabel} · Frete a calcular após o pedido`,
      eligibleForFreeThreshold: false,
    },
    {
      id: "feira_evento",
      name: "Compra presencial em feira ou evento",
      shortName: "Feira / Evento",
      fee: 0,
      requiresAddress: false,
      quoteAfterOrder: false,
      estimatedDays: "Sem frete · Retirada quando estivermos em feira ou evento",
      methodLabel: "Compra presencial em feira ou evento · Sem frete",
      eligibleForFreeThreshold: true,
    },
  ];
}

export function getSelectedShippingOption(
  location?: DeliveryLocation | null,
  configOverride?: ShippingConfig
): ShippingServiceOption {
  if (!location) {
    return {
      id: "cajazeiras_entrega",
      name: "Entrega ou retirada",
      shortName: "A combinar",
      fee: 0,
      requiresAddress: true,
      quoteAfterOrder: true,
      estimatedDays: "Frete a calcular após finalizar o pedido",
      methodLabel: "Frete a calcular após finalizar o pedido",
      eligibleForFreeThreshold: true,
    };
  }
  const options = getShippingOptionsForLocation(location, configOverride);
  const normalized = normalizeServiceForZone(location.zone, location.shippingService);
  return options.find((o) => o.id === normalized) ?? options[0];
}

export function isPickupOrInPersonLocation(
  location?: DeliveryLocation | null
): boolean {
  if (!location) return false;
  const opt = getSelectedShippingOption(location);
  return !opt.requiresAddress;
}

export function selectLocationShippingService(
  location: DeliveryLocation,
  serviceId: ShippingServiceId,
  configOverride?: ShippingConfig
): DeliveryLocation {
  const options = getShippingOptionsForLocation(location, configOverride);
  const normalized = normalizeServiceForZone(location.zone, serviceId);
  const chosen = options.find((o) => o.id === normalized) ?? options[0];

  return {
    ...location,
    shippingService: chosen.id,
    shippingFee: 0,
    freeShippingThreshold: 0,
    methodLabel: chosen.methodLabel,
    estimatedDays: chosen.estimatedDays,
  };
}

export function applyShippingConfigToLocation(
  location: DeliveryLocation,
  configOverride?: ShippingConfig
): DeliveryLocation {
  const migratedLocation: DeliveryLocation =
    location.zone === "pinheiros" &&
    normalizeText(location.city) === "cajazeiras"
      ? {
          ...location,
          city: "Pinheiros",
          uf: "ES",
          cep: location.cep || "29980-000",
        }
      : location;

  const normalized = normalizeServiceForZone(
    migratedLocation.zone,
    migratedLocation.shippingService
  );
  return selectLocationShippingService(
    migratedLocation,
    normalized,
    configOverride
  );
}

export function buildLocationFromZone(
  params: {
    cep: string;
    city: string;
    uf: string;
    neighborhood?: string;
    street?: string;
    zone: DeliveryZone;
    shippingService?: ShippingServiceId;
  },
  configOverride?: ShippingConfig
): DeliveryLocation {
  const defaultService = normalizeServiceForZone(
    params.zone,
    params.shippingService
  );

  const base: DeliveryLocation = {
    cep: params.cep,
    city: params.city,
    uf: params.uf,
    neighborhood: params.neighborhood,
    street: params.street,
    zone: params.zone,
    shippingService: defaultService,
    shippingFee: 0,
    freeShippingThreshold: 0,
    methodLabel: "",
    estimatedDays: "",
  };

  return selectLocationShippingService(base, defaultService, configOverride);
}

export function createPinheirosPresetLocation(
  serviceId: ShippingServiceId = "cajazeiras_entrega",
  configOverride?: ShippingConfig
): DeliveryLocation {
  return buildLocationFromZone(
    {
      cep: "29980-000",
      city: "Pinheiros",
      uf: "ES",
      zone: "pinheiros",
      shippingService: serviceId,
    },
    configOverride
  );
}

// Alias preserved for compatibility
export const createCajazeirasPresetLocation = createPinheirosPresetLocation;

export function createFeiraEventoPresetLocation(
  city = "Outras cidades",
  uf = "",
  cep = "",
  configOverride?: ShippingConfig
): DeliveryLocation {
  return buildLocationFromZone(
    {
      cep,
      city,
      uf,
      zone: "es",
      shippingService: "feira_evento",
    },
    configOverride
  );
}

export async function lookupCepLocation(
  rawCep: string,
  configOverride?: ShippingConfig,
  preferredService?: ShippingServiceId
): Promise<{ location?: DeliveryLocation; error?: string }> {
  const digits = rawCep.replace(/\D/g, "");
  if (digits.length !== 8) {
    return { error: "Digite os 8 números do seu CEP (exemplo: 29980-000)." };
  }

  const formatted = formatCepInput(digits);

  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 7000);
    const res = await fetch(`https://viacep.com.br/ws/${digits}/json/`, {
      signal: controller.signal,
    });
    window.clearTimeout(timer);

    if (res.ok) {
      const data = (await res.json()) as {
        erro?: boolean;
        localidade?: string;
        uf?: string;
        bairro?: string;
        logradouro?: string;
      };

      if (data.erro) {
        return {
          error:
            "Não encontramos este CEP. Confira os números ou toque em “Estou em Pinheiros - ES”.",
        };
      }

      const city = data.localidade?.trim() || "Sua cidade";
      const uf = data.uf?.trim().toUpperCase() || "";
      const neighborhood = data.bairro?.trim() || undefined;
      const zone = detectDeliveryZone(digits, city, uf, neighborhood);

      return {
        location: buildLocationFromZone(
          {
            cep: formatted,
            city,
            uf,
            neighborhood,
            street: data.logradouro?.trim() || undefined,
            zone,
            shippingService: normalizeServiceForZone(zone, preferredService),
          },
          configOverride
        ),
      };
    }
  } catch {
    // Fallback to CEP numeric range if ViaCEP is temporarily unavailable
  }

  const zone = detectDeliveryZone(digits);
  return {
    location: buildLocationFromZone(
      {
        cep: formatted,
        city:
          zone === "pinheiros"
            ? "Pinheiros"
            : zone === "es"
              ? "Espírito Santo"
              : "Brasil",
        uf: zone === "pinheiros" || zone === "es" ? "ES" : "",
        zone,
        shippingService: normalizeServiceForZone(zone, preferredService),
      },
      configOverride
    ),
  };
}

export function isProductPinheirosOnly(product: Product): boolean {
  return Boolean(
    product.localOnlyPinheiros ||
      product.category === "Saladas de fruta" ||
      product.category === "Direto da Fazenda"
  );
}

export function isProductAvailableForLocation(
  product: Product,
  location: DeliveryLocation | null
): boolean {
  if (!location || location.zone === "pinheiros") {
    return true;
  }
  if (location.shippingService === "feira_evento") {
    return true;
  }
  return !isProductPinheirosOnly(product);
}
