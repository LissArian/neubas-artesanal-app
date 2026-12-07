import { DEFAULT_SHIPPING_CONFIG } from "../data/initialProducts";
import type {
  DeliveryLocation,
  DeliveryZone,
  Product,
  ShippingConfig,
} from "../types/neubas";

export const PINHEIROS_LOCAL_SHIPPING_FEE = DEFAULT_SHIPPING_CONFIG.pinheirosFee;
export const PINHEIROS_FREE_SHIPPING_THRESHOLD =
  DEFAULT_SHIPPING_CONFIG.pinheirosFreeThreshold;

export function formatCepInput(value: string): string {
  const digits = value.replace(/\D/g, "").slice(0, 8);
  if (digits.length > 5) {
    return `${digits.slice(0, 5)}-${digits.slice(5)}`;
  }
  return digits;
}

function normalizeCityName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export function detectDeliveryZone(
  cepDigits: string,
  city?: string,
  uf?: string
): DeliveryZone {
  const cleanDigits = cepDigits.replace(/\D/g, "");
  const cleanUf = (uf ?? "").trim().toUpperCase();
  const normCity = city ? normalizeCityName(city) : "";

  if (normCity === "pinheiros" && cleanUf === "ES") {
    return "pinheiros";
  }

  if (cleanDigits.length === 8) {
    const num = Number(cleanDigits);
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

export function resolveShippingConfig(
  override?: ShippingConfig
): ShippingConfig {
  return {
    pinheirosFee:
      typeof override?.pinheirosFee === "number" && override.pinheirosFee >= 0
        ? override.pinheirosFee
        : DEFAULT_SHIPPING_CONFIG.pinheirosFee,
    pinheirosFreeThreshold:
      typeof override?.pinheirosFreeThreshold === "number" &&
      override.pinheirosFreeThreshold >= 0
        ? override.pinheirosFreeThreshold
        : DEFAULT_SHIPPING_CONFIG.pinheirosFreeThreshold,
    esFee:
      typeof override?.esFee === "number" && override.esFee >= 0
        ? override.esFee
        : DEFAULT_SHIPPING_CONFIG.esFee,
    esFreeThreshold:
      typeof override?.esFreeThreshold === "number" &&
      override.esFreeThreshold >= 0
        ? override.esFreeThreshold
        : DEFAULT_SHIPPING_CONFIG.esFreeThreshold,
    brasilFee:
      typeof override?.brasilFee === "number" && override.brasilFee >= 0
        ? override.brasilFee
        : DEFAULT_SHIPPING_CONFIG.brasilFee,
    brasilFreeThreshold:
      typeof override?.brasilFreeThreshold === "number" &&
      override.brasilFreeThreshold >= 0
        ? override.brasilFreeThreshold
        : DEFAULT_SHIPPING_CONFIG.brasilFreeThreshold,
  };
}

export function applyShippingConfigToLocation(
  location: DeliveryLocation,
  configOverride?: ShippingConfig
): DeliveryLocation {
  const cfg = resolveShippingConfig(configOverride);
  if (location.zone === "pinheiros") {
    return {
      ...location,
      shippingFee: cfg.pinheirosFee,
      freeShippingThreshold: cfg.pinheirosFreeThreshold,
    };
  }
  if (location.zone === "es") {
    return {
      ...location,
      shippingFee: cfg.esFee,
      freeShippingThreshold: cfg.esFreeThreshold,
    };
  }
  return {
    ...location,
    shippingFee: cfg.brasilFee,
    freeShippingThreshold: cfg.brasilFreeThreshold,
  };
}

export function buildLocationFromZone(
  params: {
    cep: string;
    city: string;
    uf: string;
    neighborhood?: string;
    street?: string;
    zone: DeliveryZone;
  },
  configOverride?: ShippingConfig
): DeliveryLocation {
  const cfg = resolveShippingConfig(configOverride);
  if (params.zone === "pinheiros") {
    return {
      ...params,
      shippingFee: cfg.pinheirosFee,
      freeShippingThreshold: cfg.pinheirosFreeThreshold,
      methodLabel: "Entrega pessoal em Pinheiros - ES (sem Correios)",
      estimatedDays: "Entrega local rápida na cidade",
    };
  }

  if (params.zone === "es") {
    return {
      ...params,
      shippingFee: cfg.esFee,
      freeShippingThreshold: cfg.esFreeThreshold,
      methodLabel: "Envio via Correios (Espírito Santo)",
      estimatedDays: "1 a 3 dias úteis pelos Correios",
    };
  }

  return {
    ...params,
    shippingFee: cfg.brasilFee,
    freeShippingThreshold: cfg.brasilFreeThreshold,
    methodLabel: "Envio via Correios (outros estados)",
    estimatedDays: "3 a 7 dias úteis pelos Correios",
  };
}

export function createPinheirosPresetLocation(
  configOverride?: ShippingConfig
): DeliveryLocation {
  return buildLocationFromZone(
    {
      cep: "29980-000",
      city: "Pinheiros",
      uf: "ES",
      zone: "pinheiros",
    },
    configOverride
  );
}

export async function lookupCepLocation(
  rawCep: string,
  configOverride?: ShippingConfig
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
            "Não encontramos este CEP. Confira os números ou toque em “Moro em Pinheiros - ES”.",
        };
      }

      const city = data.localidade?.trim() || "Sua cidade";
      const uf = data.uf?.trim().toUpperCase() || "";
      const zone = detectDeliveryZone(digits, city, uf);

      return {
        location: buildLocationFromZone(
          {
            cep: formatted,
            city,
            uf,
            neighborhood: data.bairro?.trim() || undefined,
            street: data.logradouro?.trim() || undefined,
            zone,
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
        uf: zone === "brasil" ? "" : "ES",
        zone,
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
