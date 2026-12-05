export type ProductCategory =
  | "Cookies"
  | "Bolos & Bakes"
  | "Patisserie"
  | "Saladas de fruta";

export type CategoryFilter = "Todos" | ProductCategory;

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
  tag?: string;
  image?: string;
  videoUrl?: string;
  illustration: IllustrationKey;
  accentColor: string;
  featuredReel: boolean;
  visible: boolean;
}

export interface BrandSettings {
  logoUrl?: string;
  appIconUrl?: string;
  brandName?: string;
}

export type BasketTierId = "mini" | "classica" | "festa";

export interface BasketTier {
  id: BasketTierId;
  name: string;
  capacity: number;
  discountPercent: number;
  subtitle: string;
  accentColor: string;
}

export type PackagingId = "kraft" | "presente";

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

export type PaymentMethod = "Pix" | "Cartão de crédito" | "Dinheiro na entrega";

export interface CheckoutFormData extends CustomerProfile {
  payment: PaymentMethod;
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
