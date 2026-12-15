import { formatBRL } from "../config/neubasConfig";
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
export const MIN_ORDER_FOR_DELIVERY = 50;

export const CORREIOS_BOX_SPEC_LABEL = "Caixa 27 × 18 × 9 cm · até 1 kg";

export interface ResolvedShippingConfig extends ShippingConfig {
  correiosEnabled: boolean;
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
 * local delivery (default R$ 5,00) or free scheduled store pickup.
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
  cepDigits: string,
  city?: string,
  uf?: string
): boolean {
  const cleanDigits = cepDigits.replace(/\D/g, "");
  const cleanUf = (uf ?? "").trim().toUpperCase();
  const normCity = city ? normalizeText(city) : "";

  if (normCity === "vitoria" && (!cleanUf || cleanUf === "ES")) {
    return true;
  }
  if (cleanDigits.length === 8) {
    const num = Number(cleanDigits);
    // Vitória - ES CEP range (29000-000..29099-999)
    if (num >= 29000000 && num <= 29099999) {
      return true;
    }
  }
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
    pinheirosFee: pick(
      override?.pinheirosFee,
      DEFAULT_SHIPPING_CONFIG.pinheirosFee
    ),
    pinheirosFreeThreshold: pick(
      override?.pinheirosFreeThreshold,
      DEFAULT_SHIPPING_CONFIG.pinheirosFreeThreshold
    ),
    correiosEnabled: Boolean(override?.correiosEnabled),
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
  serviceId?: ShippingServiceId,
  configOverride?: ShippingConfig,
  sedex12Eligible = false
): ShippingServiceId {
  if (zone === "pinheiros") {
    if (serviceId === "cajazeiras_entrega") {
      return "cajazeiras_entrega";
    }
    return "cajazeiras_loja";
  }

  const cfg = resolveShippingConfig(configOverride);
  if (!cfg.correiosEnabled) {
    return "outra_cidade_envio";
  }

  if (serviceId === "sedex12" && zone === "es" && sedex12Eligible) {
    return "sedex12";
  }
  if (serviceId === "sedex") {
    return "sedex";
  }
  return "pac";
}

export function getShippingOptionsForLocation(
  location: Pick<DeliveryLocation, "cep" | "city" | "uf" | "zone">,
  configOverride?: ShippingConfig
): ShippingServiceOption[] {
  const cfg = resolveShippingConfig(configOverride);

  if (location.zone === "pinheiros") {
    const feeLabel = cfg.pinheirosFee > 0 ? formatBRL(cfg.pinheirosFee) : "Grátis";
    return [
      {
        id: "cajazeiras_loja",
        name: "Retirada na loja",
        shortName: "Retirar na loja (Grátis)",
        fee: 0,
        requiresAddress: false,
        quoteAfterOrder: false,
        estimatedDays:
          "Grátis · Seg–Sex à noite (após 18h), Sáb após 13h30, Dom o dia todo",
        methodLabel: "Retirada na loja (Grátis)",
        eligibleForFreeThreshold: true,
      },
      {
        id: "cajazeiras_entrega",
        name: "Entrega em Pinheiros",
        shortName: `Entrega (${feeLabel})`,
        fee: cfg.pinheirosFee,
        requiresAddress: true,
        quoteAfterOrder: false,
        estimatedDays: `Pedidos a partir de ${formatBRL(MIN_ORDER_FOR_DELIVERY)} · Taxa ${feeLabel} · Prazo 40 min a 1h`,
        methodLabel: `Entrega em Pinheiros (${feeLabel})`,
        eligibleForFreeThreshold: false,
      },
    ];
  }

  const cityLabel =
    location.city && location.city !== "Brasil"
      ? `${location.city}${location.uf ? ` - ${location.uf}` : ""}`
      : "sua cidade";

  if (!cfg.correiosEnabled) {
    return [
      {
        id: "outra_cidade_envio",
        name: `Envio para ${cityLabel}`,
        shortName: "Frete a combinar",
        fee: 0,
        requiresAddress: true,
        quoteAfterOrder: true,
        estimatedDays: "Frete a combinar pelo WhatsApp após finalizar o pedido",
        methodLabel: `Envio p/ ${cityLabel} · Frete a combinar`,
        eligibleForFreeThreshold: false,
      },
    ];
  }

  if (location.zone === "es") {
    const options: ShippingServiceOption[] = [
      {
        id: "pac",
        name: "Correios PAC",
        shortName: "PAC",
        fee: cfg.esFee,
        requiresAddress: true,
        quoteAfterOrder: false,
        estimatedDays: "Postagem + 6 dias úteis",
        methodLabel: `Correios PAC · ${cityLabel}`,
        eligibleForFreeThreshold: false,
      },
      {
        id: "sedex",
        name: "Correios SEDEX",
        shortName: "SEDEX",
        fee: cfg.esSedexFee,
        requiresAddress: true,
        quoteAfterOrder: false,
        estimatedDays: "Postagem + 2 dias úteis",
        methodLabel: `Correios SEDEX · ${cityLabel}`,
        eligibleForFreeThreshold: false,
      },
    ];

    if (isSedex12Eligible(location.cep, location.city, location.uf)) {
      options.push({
        id: "sedex12",
        name: "Correios SEDEX 12",
        shortName: "SEDEX 12",
        fee: cfg.vitoriaSedex12Fee,
        requiresAddress: true,
        quoteAfterOrder: false,
        estimatedDays: "Até 12h do dia útil seguinte",
        methodLabel: `Correios SEDEX 12 · ${cityLabel}`,
        eligibleForFreeThreshold: false,
      });
    }

    return options;
  }

  return [
    {
      id: "pac",
      name: "Correios PAC",
      shortName: "PAC",
      fee: cfg.brasilFee,
      requiresAddress: true,
      quoteAfterOrder: false,
      estimatedDays: "Postagem + 8 dias úteis",
      methodLabel: `Correios PAC · ${cityLabel}`,
      eligibleForFreeThreshold: false,
    },
    {
      id: "sedex",
      name: "Correios SEDEX",
      shortName: "SEDEX",
      fee: cfg.brasilSedexFee,
      requiresAddress: true,
      quoteAfterOrder: false,
      estimatedDays: "Postagem + 4 dias úteis",
      methodLabel: `Correios SEDEX · ${cityLabel}`,
      eligibleForFreeThreshold: false,
    },
  ];
}

export function getSelectedShippingOption(
  location?: DeliveryLocation | null,
  configOverride?: ShippingConfig
): ShippingServiceOption {
  const cfg = resolveShippingConfig(configOverride);
  if (!location) {
    return {
      id: "cajazeiras_loja",
      name: "Retirada na loja",
      shortName: "Retirar na loja (Grátis)",
      fee: 0,
      requiresAddress: false,
      quoteAfterOrder: false,
      estimatedDays:
        "Grátis · Seg–Sex à noite (após 18h), Sáb após 13h30, Dom o dia todo",
      methodLabel: "Retirada na loja (Grátis)",
      eligibleForFreeThreshold: true,
    };
  }
  const options = getShippingOptionsForLocation(location, configOverride);
  const sedex12Ok = isSedex12Eligible(location.cep, location.city, location.uf);
  const normalized = normalizeServiceForZone(
    location.zone,
    location.shippingService,
    configOverride,
    sedex12Ok
  );
  return options.find((o) => o.id === normalized) ?? options[0];
}

export function isPickupOrInPersonLocation(
  location?: DeliveryLocation | null,
  configOverride?: ShippingConfig
): boolean {
  if (!location) return false;
  const opt = getSelectedShippingOption(location, configOverride);
  return !opt.requiresAddress;
}

export function selectLocationShippingService(
  location: DeliveryLocation,
  serviceId: ShippingServiceId,
  configOverride?: ShippingConfig
): DeliveryLocation {
  const options = getShippingOptionsForLocation(location, configOverride);
  const sedex12Ok = isSedex12Eligible(location.cep, location.city, location.uf);
  const normalized = normalizeServiceForZone(
    location.zone,
    serviceId,
    configOverride,
    sedex12Ok
  );
  const chosen = options.find((o) => o.id === normalized) ?? options[0];

  return {
    ...location,
    shippingService: chosen.id,
    shippingFee: chosen.fee,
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

  const sedex12Ok = isSedex12Eligible(
    migratedLocation.cep,
    migratedLocation.city,
    migratedLocation.uf
  );
  const normalized = normalizeServiceForZone(
    migratedLocation.zone,
    migratedLocation.shippingService,
    configOverride,
    sedex12Ok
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
  const sedex12Ok = isSedex12Eligible(params.cep, params.city, params.uf);
  const defaultService = normalizeServiceForZone(
    params.zone,
    params.shippingService,
    configOverride,
    sedex12Ok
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
  serviceId: ShippingServiceId = "cajazeiras_loja",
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

// Compatibility aliases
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
      shippingService: "outra_cidade_envio",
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
            "CEP não encontrado. Confira os números ou toque em “Estou em Pinheiros”.",
        };
      }

      const city = data.localidade?.trim() || "Sua cidade";
      const uf = data.uf?.trim().toUpperCase() || "";
      const neighborhood = data.bairro?.trim() || undefined;
      const zone = detectDeliveryZone(digits, city, uf, neighborhood);
      const sedex12Ok = isSedex12Eligible(digits, city, uf);

      return {
        location: buildLocationFromZone(
          {
            cep: formatted,
            city,
            uf,
            neighborhood,
            street: data.logradouro?.trim() || undefined,
            zone,
            shippingService: normalizeServiceForZone(
              zone,
              preferredService,
              configOverride,
              sedex12Ok
            ),
          },
          configOverride
        ),
      };
    }
  } catch {
    // Fallback to CEP numeric range if ViaCEP is temporarily unavailable
  }

  const zone = detectDeliveryZone(digits);
  const sedex12Ok = isSedex12Eligible(digits);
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
        shippingService: normalizeServiceForZone(
          zone,
          preferredService,
          configOverride,
          sedex12Ok
        ),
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
  return !isProductPinheirosOnly(product);
}
