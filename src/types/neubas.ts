export type ProductCategory =
  | "Cookies"
  | "Bolos & Bakes"
  | "Patisserie"
  | "Geleias & Doces de Tacho"
  | "Direto da Fazenda"
  | "Linha Fitness"
  | "Saladas de fruta";

export type CategoryFilter = "Todos" | ProductCategory;

export type ProductAvailability = "semanal" | "encomenda";

export type IllustrationKey =
  | "cookie-belga"
  | "cookie-red"
  | "cookie-caramel"
  | "cookie-pistache"
  | "cookie-limao"
  | "cake-pistache"
  | "bake-brownie"
  | "cake-laranja"
  | "bake-roll"
  | "patisserie-berry"
  | "patisserie-choux"
  | "patisserie-mille"
  | "patisserie-lemon"
  | "fruit-tropical"
  | "fruit-yogurt"
  | "fruit-citrus";

export interface Product {
  id: string;
  pid?: number;
  name: string;
  category: ProductCategory;
  price: number;
  description: string;
  weight?: string;
  unitLabel?: string; // Ex.: "Pacote c/ 6 un.", "Pote de vidro 240g", "Garrafa 1L (unitário)"
  availability?: ProductAvailability; // "semanal" (fornada da semana) | "encomenda" (sazonal / sob encomenda)
  tag?: string;
  dietaryInfo?: string;
  localOnlyPinheiros?: boolean;
  image?: string;
  videoUrl?: string;
  illustration: IllustrationKey;
  accentColor: string;
  featuredReel: boolean;
  visible: boolean;
}

export interface PackagingOption {
  id: string;
  name: string;
  description: string;
  fee: number;
}

export type ShippingServiceId =
  | "local"
  | "cajazeiras_entrega"
  | "cajazeiras_loja"
  | "cajazeiras_balneario"
  | "outra_cidade_envio"
  | "feira_evento"
  | "pac"
  | "sedex"
  | "sedex12";

export interface ShippingServiceOption {
  id: ShippingServiceId;
  name: string;
  shortName: string;
  fee: number;
  requiresAddress: boolean;
  quoteAfterOrder: boolean;
  estimatedDays: string;
  methodLabel: string;
  eligibleForFreeThreshold: boolean;
}

export interface ShippingConfig {
  pinheirosFee: number;
  pinheirosFreeThreshold: number;
  correiosEnabled?: boolean;
  esFee: number;
  esSedexFee?: number;
  vitoriaSedex12Fee?: number;
  esFreeThreshold: number;
  brasilFee: number;
  brasilSedexFee?: number;
  brasilFreeThreshold: number;
}

export interface InPersonEvent {
  id: string;
  title: string;
  city: string;
  dateLabel: string;
  timeLabel?: string;
  location?: string;
  address?: string;
  lat?: number;
  lng?: number;
  placeId?: string;
  giveawayNote?: string;
  note?: string;
  active: boolean;
}

export type BenefitIconKey =
  | "ingredientes"
  | "recheio"
  | "artesanal"
  | "entrega";

export interface HomeBenefitItem {
  id: string;
  icon: BenefitIconKey;
  title: string;
  text: string;
}

export interface HomeShowcaseSectionConfig {
  enabled: boolean;
  kicker: string;
  title: string;
  subtitle: string;
  productIds: string[];
  cardNotes?: Record<string, string>;
}

export interface HomeSeasonalSectionConfig extends HomeShowcaseSectionConfig {
  defaultCardLabel: string;
}

export interface HomeBenefitsConfig {
  enabled: boolean;
  heading: string;
  items: HomeBenefitItem[];
}

export interface HomeShowcaseConfig {
  favorites: HomeShowcaseSectionConfig;
  seasonal: HomeSeasonalSectionConfig;
  benefits: HomeBenefitsConfig;
}

export type ThemePresetId =
  | "ano_novo"
  | "natal"
  | "oficial"
  | "pascoa"
  | "personalizada";

export type SeasonalDecorMode = "ano_novo" | "natal" | "nenhum";

export interface ThemePaletteConfig {
  preset: ThemePresetId;
  primary: string;
  secondary: string;
  accent: string;
  ink: string;
  surface: string;
  softSurface: string;
}

export interface AnalyticsConfig {
  ga4MeasurementId?: string;
}

export interface CloudinaryConfig {
  cloudName?: string;
  uploadPreset?: string;
}

export interface PixConfig {
  pixKey: string;
  merchantName?: string;
  merchantCity?: string;
}

export interface BrandSettings {
  logoUrl?: string;
  appIconUrl?: string;
  brandName?: string;
  infinitePayHandle?: string;
  christmasTheme?: boolean;
  seasonalDecor?: SeasonalDecorMode;
  shippingConfig?: ShippingConfig;
  clubPlans?: ClubPlan[];
  basketTiers?: BasketTier[];
  packagingOptions?: PackagingOption[];
  inPersonEvents?: InPersonEvent[];
  homeShowcase?: HomeShowcaseConfig;
  themePalette?: ThemePaletteConfig;
  analytics?: AnalyticsConfig;
  cloudinary?: CloudinaryConfig;
  pixConfig?: PixConfig;
  googleReviewUrl?: string;
}

export type DeliveryZone = "pinheiros" | "es" | "brasil";

export interface DeliveryLocation {
  cep: string;
  city: string;
  uf: string;
  neighborhood?: string;
  street?: string;
  zone: DeliveryZone;
  shippingService?: ShippingServiceId;
  shippingFee: number;
  freeShippingThreshold: number;
  methodLabel: string;
  estimatedDays: string;
}

export type BasketTierId = string;

export interface BasketTier {
  id: BasketTierId;
  name: string;
  capacity: number;
  discountPercent: number;
  subtitle: string;
  accentColor: string;
}

export type PackagingId = string;

export interface ActiveBasketState {
  tierId: BasketTierId;
  items: Record<string, number>; // productId -> qty
  packaging: PackagingId;
  cardMessage: string;
}

export interface ClubPlan {
  id: string;
  name: string;
  price: number;
  frequencyLabel: string;
  highlight?: string;
  accentColor: string;
  summary: string;
  perks: string[];
}

export type BagItemType = "basket" | "club" | "single";

export interface BagBasketLine {
  productId: string;
  name: string;
  qty: number;
  unitPrice: number;
  unitLabel?: string;
}

export interface BagItem {
  id: string;
  type: BagItemType;
  title: string;
  subtitle: string;
  unitPrice: number;
  quantity: number;
  accentColor: string;
  image?: string;
  illustration?: IllustrationKey;
  freeShippingEligible?: boolean;
  basketDetails?: {
    tierName: string;
    discountPercent: number;
    subtotalBeforeDiscount: number;
    discountAmount: number;
    packagingLabel: string;
    packagingFee: number;
    cardMessage: string;
    lines: BagBasketLine[];
  };
}

export interface CustomerProfile {
  name: string;
  email: string;
  whatsapp: string;
  cep: string;
  number: string;
  address: string;
}

export type PaymentMethod =
  | "InfinitePay (Pix ou Cartão online)"
  | "Pix"
  | "Cartão de crédito"
  | "Dinheiro na entrega";

export interface CheckoutFormData extends CustomerProfile {
  payment: PaymentMethod;
  scheduledDate?: string;
  scheduledWindow?: string;
}

export type OrderStatus =
  | "novo"
  | "agendado"
  | "em_preparo"
  | "saiu_entrega"
  | "entregue"
  | "cancelado";

export interface ExternalPaymentRecord {
  source: string;
  amount: number;
  reference?: string;
  notes?: string;
  receiptUrl?: string;
  paidAt: string;
}

export interface OrderRecord {
  code: string;
  createdAt: string;
  customer: CustomerProfile;
  payment: PaymentMethod;
  items: BagItem[];
  subtotal: number;
  shipping: number;
  total: number;
  deliveryZone?: DeliveryZone;
  deliveryMethod?: string;
  scheduledDate?: string;
  scheduledWindow?: string;
  paymentUrl?: string;
  videoUrl?: string;
  paymentStatus?: string;
  externalPayment?: ExternalPaymentRecord;
  orderStatus?: OrderStatus;
  cancelReason?: string;
  statusUpdatedAt?: string;
  whatsappSummary: string;
  syncedToSheets: boolean;
}

export interface ContactMessagePayload {
  name: string;
  contact: string;
  subject: string;
  message: string;
  createdAt: string;
}

export type AppTab = "destaques" | "mesa" | "club" | "conta";
export type AccountSubPage = "main" | "entregas" | "trocas" | "contato";
