import type {
  BasketTier,
  ClubPlan,
  InPersonEvent,
  PackagingOption,
  ProductCategory,
  ShippingConfig,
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
    name: "Club Docinho",
    price: 59,
    frequencyLabel: "mês",
    accentColor: "#C89B3C",
    summary: "Para adoçar a semana com a fornada fresquinha da Neubas.",
    perks: [
      "4 pacotes de cookies ou biscoitos artesanais todo mês",
      "Acesso antecipado aos sabores sazonais",
      "Frete grátis em todas as entregas do Club",
    ],
  },
  {
    id: "club-confeiteira",
    name: "Club Confeiteira",
    price: 119,
    frequencyLabel: "mês",
    highlight: "Mais escolhido",
    accentColor: "#B81D38",
    summary: "Nossa curadoria completa de biscoitos, bolos, geleias e sobremesas.",
    perks: [
      "8 pacotes ou potes selecionados pela confeiteira",
      "Cartão ilustrado com dica de harmonização",
      "5% extra em cestas avulsas",
      "Frete grátis garantido em toda a assinatura",
    ],
  },
  {
    id: "club-vovo",
    name: "Club Vovó",
    price: 189,
    frequencyLabel: "mês",
    accentColor: "#1E5631",
    summary: "Mesa farta para compartilhar em família, no café ou no escritório.",
    perks: [
      "12 itens artesanais entre biscoitos, bolos, geleias e sobremesas",
      "1 salada de fruta fresca da estação incluída (Pinheiros - ES)",
      "Embalagem presente com laço sem custo",
      "Frete grátis prioritário na entrega",
    ],
  },
];
