import type {
  BasketTier,
  BrandSettings,
  ClubPlan,
  HomeShowcaseConfig,
  InPersonEvent,
  PackagingOption,
  ProductCategory,
  SeasonalDecorMode,
  ShippingConfig,
  ThemePaletteConfig,
  ThemePresetId,
} from "../types/neubas";

export const CATEGORY_DISPLAY_LABELS: Record<"Todos" | ProductCategory, string> = {
  Todos: "Todos",
  Cookies: "Biscoitos & Cookies",
  "Bolos & Bakes": "Bolos & Bakes",
  Patisserie: "Sobremesas & Patisserie",
  "Geleias & Doces de Tacho": "Geleias & Doces de Tacho",
  "Direto da Fazenda": "Direto da Fazenda",
  "Linha Fitness": "Linha Fitness",
  "Saladas de fruta": "Saladas de fruta",
};

export const DEFAULT_SHIPPING_CONFIG: ShippingConfig = {
  pinheirosFee: 5,
  pinheirosFreeThreshold: 120,
  correiosEnabled: false,
  esFee: 29.8,
  esSedexFee: 34,
  vitoriaSedex12Fee: 48.1,
  esFreeThreshold: 150,
  brasilFee: 36,
  brasilSedexFee: 71.4,
  brasilFreeThreshold: 180,
};

export const DEFAULT_IN_PERSON_EVENTS: InPersonEvent[] = [
  {
    id: "evento-balneario",
    title: "Venda presencial no Balneário",
    city: "Pinheiros - ES",
    dateLabel: "Finais de semana",
    timeLabel: "Acompanhe nossas datas",
    location: "Balneário de Pinheiros",
    note: "Cookies fresquinhos, doces artesanais, geleias e saladas de fruta no local.",
    active: true,
  },
];

export const DEFAULT_PACKAGING_OPTIONS: PackagingOption[] = [
  {
    id: "kraft",
    name: "Caixa Kraft",
    description: "Embalagem tradicional com papel seda e selo Neubas",
    fee: 0,
  },
  {
    id: "presente",
    name: "Caixa Presente com laço e cartão",
    description: "Fita vermelha de gorgurão e cartão impresso especial",
    fee: 9,
  },
  {
    id: "natal",
    name: "Embalagem Especial de Natal",
    description: "Caixa festiva com laço dourado, raminho natalino e cartão",
    fee: 14,
  },
];

export const BASKET_TIERS: BasketTier[] = [
  {
    id: "mini",
    name: "Mini",
    capacity: 4,
    discountPercent: 0,
    subtitle: "4 pacotes ou potes",
    accentColor: "#C89B3C",
  },
  {
    id: "classica",
    name: "Clássica",
    capacity: 8,
    discountPercent: 5,
    subtitle: "8 pacotes ou potes · 5% off",
    accentColor: "#B81D38",
  },
  {
    id: "festa",
    name: "Festa",
    capacity: 12,
    discountPercent: 10,
    subtitle: "12 pacotes ou potes · 10% off",
    accentColor: "#1E5631",
  },
];

export const CLUB_PLANS: ClubPlan[] = [
  {
    id: "club-docinho",
    name: "Doce Todo Mês",
    price: 59,
    frequencyLabel: "mês",
    accentColor: "#4B2E22",
    summary:
      "4 cookies + 2 brownies ou potes da semana, todo mês, com frete grátis. Cancele quando quiser.",
    perks: [
      "4 cookies + 2 brownies ou potes da semana, todo mês",
      "Frete grátis em todas as entregas do Club",
      "Cancele quando quiser, sem fidelidade",
    ],
  },
  {
    id: "club-confeiteira",
    name: "Fornada Família",
    price: 119,
    frequencyLabel: "mês",
    highlight: "Mais escolhido",
    accentColor: "#B3122F",
    summary:
      "10 cookies + 4 doces da semana, todo mês, com frete grátis. Cancele quando quiser.",
    perks: [
      "10 cookies + 4 doces da semana, todo mês",
      "Curadoria da confeiteira com sabores artesanais",
      "Frete grátis garantido em toda a assinatura",
      "Cancele quando quiser, sem fidelidade",
    ],
  },
  {
    id: "club-vovo",
    name: "Clube Premium",
    price: 189,
    frequencyLabel: "mês",
    accentColor: "#4B2E22",
    summary:
      "20 cookies + 8 doces premium, todo mês, com frete grátis. Cancele quando quiser.",
    perks: [
      "20 cookies + 8 doces premium, todo mês",
      "Seleção completa para compartilhar em família ou no café",
      "Frete grátis prioritário em toda a assinatura",
      "Cancele quando quiser, sem fidelidade",
    ],
  },
];

export const DEFAULT_HOME_SHOWCASE: HomeShowcaseConfig = {
  favorites: {
    enabled: true,
    kicker: "Mais pedidos em Pinheiros",
    title: "Os favoritos da fornada",
    subtitle:
      "Toque para colocar direto na sua cesta — retirada grátis na loja ou entrega em Pinheiros a partir de R$ 50.",
    productIds: [],
    cardNotes: {},
  },
  seasonal: {
    enabled: true,
    kicker: "Preparados especialmente para o seu pedido",
    title: "Sazonais e sob encomenda",
    subtitle:
      "Receitas tradicionais da roça, geleias de tacho e sobremesas feitas por encomenda (não ficam a pronta entrega todos os dias).",
    defaultCardLabel: "Feito sob encomenda",
    productIds: [],
    cardNotes: {},
  },
  benefits: {
    enabled: true,
    heading: "O que faz um doce Neubas ser diferente?",
    items: [
      {
        id: "ben-ingredientes",
        icon: "ingredientes",
        title: "Ingredientes reais",
        text: "Manteiga de verdade, chocolate nobre e frutas frescas — nada de misturas prontas.",
      },
      {
        id: "ben-recheio",
        icon: "recheio",
        title: "Muito recheio",
        text: "Generosidade artesanal em cada cookie, bolo e pote.",
      },
      {
        id: "ben-artesanal",
        icon: "artesanal",
        title: "Produção artesanal",
        text: "Feitos à mão em pequenos lotes na nossa cozinha em Pinheiros.",
      },
      {
        id: "ben-entrega",
        icon: "entrega",
        title: "Cuidado até a sua mesa",
        text: "Embalados fresquinhos e protegidos na retirada ou entrega.",
      },
    ],
  },
};

export function resolveHomeShowcase(
  override?: HomeShowcaseConfig
): HomeShowcaseConfig {
  const fav = override?.favorites;
  const sea = override?.seasonal;
  const ben = override?.benefits;

  return {
    favorites: {
      enabled: fav?.enabled !== false,
      kicker:
        typeof fav?.kicker === "string"
          ? fav.kicker
          : DEFAULT_HOME_SHOWCASE.favorites.kicker,
      title:
        typeof fav?.title === "string" && fav.title.trim()
          ? fav.title
          : DEFAULT_HOME_SHOWCASE.favorites.title,
      subtitle:
        typeof fav?.subtitle === "string"
          ? fav.subtitle
          : DEFAULT_HOME_SHOWCASE.favorites.subtitle,
      productIds: Array.isArray(fav?.productIds) ? fav.productIds : [],
      cardNotes:
        fav?.cardNotes && typeof fav.cardNotes === "object"
          ? fav.cardNotes
          : {},
    },
    seasonal: {
      enabled: sea?.enabled !== false,
      kicker:
        typeof sea?.kicker === "string"
          ? sea.kicker
          : DEFAULT_HOME_SHOWCASE.seasonal.kicker,
      title:
        typeof sea?.title === "string" && sea.title.trim()
          ? sea.title
          : DEFAULT_HOME_SHOWCASE.seasonal.title,
      subtitle:
        typeof sea?.subtitle === "string"
          ? sea.subtitle
          : DEFAULT_HOME_SHOWCASE.seasonal.subtitle,
      defaultCardLabel:
        typeof sea?.defaultCardLabel === "string"
          ? sea.defaultCardLabel
          : DEFAULT_HOME_SHOWCASE.seasonal.defaultCardLabel,
      productIds: Array.isArray(sea?.productIds) ? sea.productIds : [],
      cardNotes:
        sea?.cardNotes && typeof sea.cardNotes === "object"
          ? sea.cardNotes
          : {},
    },
    benefits: {
      enabled: ben?.enabled !== false,
      heading:
        typeof ben?.heading === "string" && ben.heading.trim()
          ? ben.heading
          : DEFAULT_HOME_SHOWCASE.benefits.heading,
      items:
        Array.isArray(ben?.items) && ben.items.length > 0
          ? ben.items
          : DEFAULT_HOME_SHOWCASE.benefits.items,
    },
  };
}

export const THEME_PALETTE_PRESETS: Record<
  Exclude<ThemePresetId, "personalizada">,
  { label: string; description: string; palette: ThemePaletteConfig }
> = {
  ano_novo: {
    label: "Sazonal · Ano Novo",
    description:
      "Ouro champanhe, azul meia-noite e branco luminoso de Réveillon com estrelas e fogos.",
    palette: {
      preset: "ano_novo",
      primary: "#8F6514",
      secondary: "#1B2A4A",
      accent: "#D4AF37",
      ink: "#2B2118",
      surface: "#FFFFFF",
      softSurface: "#FAF8F3",
    },
  },
  natal: {
    label: "Sazonal · Natal",
    description: "Vermelho natalino, verde pinheiro e dourado festivo sobre branco limpo.",
    palette: {
      preset: "natal",
      primary: "#B81D38",
      secondary: "#1E5631",
      accent: "#C89B3C",
      ink: "#432724",
      surface: "#FFFFFF",
      softSurface: "#FAF7F5",
    },
  },
  oficial: {
    label: "Paleta Oficial Neubas (60·30·10)",
    description:
      "60% branco (#FFFFFF) nos fundos e respiro, 30% marrom café (#4B2E22) em blocos e títulos e 10% vermelho cereja (#B3122F) nos destaques.",
    palette: {
      preset: "oficial",
      primary: "#B3122F",
      secondary: "#4B2E22",
      accent: "#4B2E22",
      ink: "#4B2E22",
      surface: "#FFFFFF",
      softSurface: "#FAF6F0",
    },
  },
  pascoa: {
    label: "Sazonal · Páscoa & Cacau",
    description: "Chocolate amargo, caramelo tostado e verde folha para campanhas de Páscoa.",
    palette: {
      preset: "pascoa",
      primary: "#6E2C1B",
      secondary: "#2F5233",
      accent: "#C98A4B",
      ink: "#311B16",
      surface: "#FFFFFF",
      softSurface: "#FAF6F3",
    },
  },
};

export const DEFAULT_THEME_PALETTE: ThemePaletteConfig =
  THEME_PALETTE_PRESETS.oficial.palette;

export function resolveThemePalette(
  override?: ThemePaletteConfig
): ThemePaletteConfig {
  if (!override) return DEFAULT_THEME_PALETTE;
  const hex = (v: unknown, fallback: string) =>
    typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v.trim())
      ? v.trim().toUpperCase()
      : fallback;
  const preset: ThemePresetId =
    override.preset === "ano_novo" ||
    override.preset === "natal" ||
    override.preset === "oficial" ||
    override.preset === "pascoa" ||
    override.preset === "personalizada"
      ? override.preset
      : "oficial";
  return {
    preset,
    primary: hex(override.primary, DEFAULT_THEME_PALETTE.primary),
    secondary: hex(override.secondary, DEFAULT_THEME_PALETTE.secondary),
    accent: hex(override.accent, DEFAULT_THEME_PALETTE.accent),
    ink: hex(override.ink, DEFAULT_THEME_PALETTE.ink),
    surface: hex(override.surface, DEFAULT_THEME_PALETTE.surface),
    softSurface: hex(override.softSurface, DEFAULT_THEME_PALETTE.softSurface),
  };
}

export function resolveSeasonalDecor(
  brand?: Pick<BrandSettings, "seasonalDecor" | "christmasTheme" | "themePalette">
): SeasonalDecorMode {
  if (
    brand?.seasonalDecor === "ano_novo" ||
    brand?.seasonalDecor === "natal" ||
    brand?.seasonalDecor === "nenhum"
  ) {
    return brand.seasonalDecor;
  }
  if (brand?.themePalette?.preset === "ano_novo") return "ano_novo";
  if (brand?.themePalette?.preset === "natal") return "natal";
  if (brand?.themePalette?.preset === "oficial" || brand?.themePalette?.preset === "pascoa") {
    return "nenhum";
  }
  if (brand?.christmasTheme === true) return "natal";
  return "nenhum";
}
