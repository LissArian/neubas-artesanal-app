export type IngredientUnit = "g" | "ml" | "unid" | "m";

export type IngredientCategory =
  | "Fazenda & Base"
  | "Laticínios & Gorduras"
  | "Confeitaria & Atacadão"
  | "Embalagens & Festa";

export type IngredientStockStatus = "comprado" | "cotacao" | "fazenda";

export interface IngredientItem {
  id: string;
  name: string;
  category: IngredientCategory;
  packageSize: number;
  unit: IngredientUnit;
  packagePrice: number;
  stockQty: number;
  minStockQty: number;
  status: IngredientStockStatus;
  supplier?: string;
  notes?: string;
  imageUrl?: string;
  regularPrice?: number;
  promoValidUntil?: string;
}

export type TripDestinationKind =
  | "feira"
  | "evento"
  | "balneario"
  | "cidade"
  | "outro";

export interface TripDestination {
  id: string;
  name: string;
  city: string;
  kind: TripDestinationKind;
  daySchedule: string;
  hours?: string;
  address: string;
  notes?: string;
  distanceOneWayKm?: number;
  durationMinutes?: number;
  lat?: number;
  lng?: number;
  placeId?: string;
}

export interface TripPlannerConfig {
  originAddress: string;
  gasPricePerLiter: number;
  vehicleKmPerLiter: number;
  roundTrip: boolean;
  extraTripCost: number;
  selectedDestinationId: string;
  destinations: TripDestination[];
}

export interface RecipeIngredientUse {
  ingredientId: string;
  qty: number;
}

export type PricingTierKey = "entrada" | "padrao" | "premium";

export interface RecipeItem {
  id: string;
  name: string;
  line: string;
  linkedProductId?: string;
  yieldUnits: number;
  yieldLabel: string;
  ingredients: RecipeIngredientUse[];
  packagingIngredientId?: string;
  packagingQtyPerUnit?: number;
  stickerUnitCost?: number;
  stickerQtyPerUnit?: number;
  extraPackagingCost: number;
  indirectPercent: number;
  isCraftHourly?: boolean;
  laborHours?: number;
  hourlyRate?: number;
  currentPrice: number;
  recommendedTier: PricingTierKey;
  notes?: string;
}

export type FinanceTxType =
  | "compra"
  | "venda_presencial"
  | "viagem"
  | "ferramenta"
  | "outro";

export interface FinanceTransaction {
  id: string;
  date: string; // YYYY-MM-DD
  type: FinanceTxType;
  description: string;
  amount: number;
  category?: string;
}

export interface FinanceState {
  ingredients: IngredientItem[];
  recipes: RecipeItem[];
  transactions: FinanceTransaction[];
  tripFuelCost: number;
  tripBreakEvenSales: number;
  tripTargetSales: number;
  initialToolsInvestment: number;
  tripPlanner?: TripPlannerConfig;
  importedFlyerIds?: string[];
  updatedAt?: string;
}

export interface AbandonedCartItemSummary {
  title: string;
  qty: number;
  unitPrice: number;
}

export interface AbandonedCartRecord {
  sessionId: string;
  customerName: string;
  customerWhatsapp: string;
  customerEmail: string;
  city: string;
  items: AbandonedCartItemSummary[];
  subtotal: number;
  status: "ativo" | "contatado" | "convertido";
  createdAt: string;
  updatedAt: string;
}

export interface OwnerAlertConfig {
  enabled: boolean;
  ownerWhatsapp: string;
  ownerInstagram: string;
  callMeBotApiKey: string;
  ntfyTopic: string;
  customWebhookUrl: string;
  notifyOnNewOrder: boolean;
  notifyOnCheckoutLead: boolean;
}

export interface PageViewStats {
  today: number;
  last7Days: number;
  last30Days: number;
  total: number;
  dailySeries: { day: string; views: number }[];
}
