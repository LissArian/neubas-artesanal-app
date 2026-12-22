import type {
  FinanceState,
  IngredientItem,
  RecipeItem,
  TripDestination,
  TripPlannerConfig,
} from "../types/finance";

export const UM_SUPERATACADO_FLYER_ID = "um-superatacado-2026-12-14";
export const NEUBAS_BASE_2026_12_21_ID = "neubas-base-2026-12-21";
export const NEUBAS_PACKAGING_STICKER_MIGRATION_ID =
  "neubas-packaging-sticker-2026-12-21";

export const UM_SUPERATACADO_OFFERS: IngredientItem[] = [
  {
    id: "ing-um-margarina-qualy",
    name: "Margarina Cremosa Qualy c/ Sal Pote 500g",
    category: "Fazenda & Base",
    packageSize: 500,
    unit: "g",
    packagePrice: 8.99,
    regularPrice: 10.99,
    promoValidUntil: "26/12/2026",
    stockQty: 0,
    minStockQty: 500,
    status: "cotacao",
    supplier: "Um Superatacado (14/12 a 26/12/2026)",
    notes: "Oferta encarte: DE R$ 10,99 POR R$ 8,99.",
  },
  {
    id: "ing-um-leite-cond-395",
    name: "Leite Condensado Italac ou Piracanjuba TP 395g",
    category: "Fazenda & Base",
    packageSize: 395,
    unit: "g",
    packagePrice: 5.99,
    regularPrice: 6.99,
    promoValidUntil: "26/12/2026",
    stockQty: 0,
    minStockQty: 395,
    status: "cotacao",
    supplier: "Um Superatacado (14/12 a 26/12/2026)",
    notes: "Oferta encarte: DE R$ 6,99 POR R$ 5,99.",
  },
  {
    id: "ing-um-leite-po-piracanjuba",
    name: "Leite em Pó Piracanjuba Sachê 400g (Integral ou Instantâneo)",
    category: "Confeitaria & Atacadão",
    packageSize: 400,
    unit: "g",
    packagePrice: 15.99,
    regularPrice: 18.99,
    promoValidUntil: "26/12/2026",
    stockQty: 0,
    minStockQty: 400,
    status: "cotacao",
    supplier: "Um Superatacado (14/12 a 26/12/2026)",
    notes: "Oferta encarte: DE R$ 18,99 POR R$ 15,99.",
  },
  {
    id: "ing-um-doce-leite-triangulo",
    name: "Doce de Leite Triângulo Mineiro Pote 300g",
    category: "Confeitaria & Atacadão",
    packageSize: 300,
    unit: "g",
    packagePrice: 6.99,
    regularPrice: 7.99,
    promoValidUntil: "26/12/2026",
    stockQty: 0,
    minStockQty: 300,
    status: "cotacao",
    supplier: "Um Superatacado (14/12 a 26/12/2026)",
    notes: "Oferta encarte: DE R$ 7,99 POR R$ 6,99.",
  },
  {
    id: "ing-um-brigadeiro-triangulo",
    name: "Brigadeiro Triângulo Mineiro Pote 400g",
    category: "Confeitaria & Atacadão",
    packageSize: 400,
    unit: "g",
    packagePrice: 9.99,
    regularPrice: 11.99,
    promoValidUntil: "26/12/2026",
    stockQty: 0,
    minStockQty: 400,
    status: "cotacao",
    supplier: "Um Superatacado (14/12 a 26/12/2026)",
    notes: "Oferta encarte: DE R$ 11,99 POR R$ 9,99.",
  },
  {
    id: "ing-um-creme-avela-triangulo",
    name: "Creme de Avelã c/ Cacau Triângulo Mineiro Pote 170g",
    category: "Confeitaria & Atacadão",
    packageSize: 170,
    unit: "g",
    packagePrice: 9.99,
    regularPrice: 11.99,
    promoValidUntil: "26/12/2026",
    stockQty: 0,
    minStockQty: 170,
    status: "cotacao",
    supplier: "Um Superatacado (14/12 a 26/12/2026)",
    notes: "Oferta encarte: DE R$ 11,99 POR R$ 9,99.",
  },
  {
    id: "ing-um-cream-cheese-porto",
    name: "Cream Cheese Porto Alegre Pote 150g",
    category: "Confeitaria & Atacadão",
    packageSize: 150,
    unit: "g",
    packagePrice: 8.99,
    promoValidUntil: "26/12/2026",
    stockQty: 0,
    minStockQty: 150,
    status: "cotacao",
    supplier: "Um Superatacado (14/12 a 26/12/2026)",
    notes: "Oferta encarte: R$ 8,99.",
  },
  {
    id: "ing-um-goiabada-predilecta",
    name: "Goiabada Predilecta Lisa Flow Pack 300g",
    category: "Confeitaria & Atacadão",
    packageSize: 300,
    unit: "g",
    packagePrice: 4.99,
    regularPrice: 5.49,
    promoValidUntil: "26/12/2026",
    stockQty: 0,
    minStockQty: 300,
    status: "cotacao",
    supplier: "Um Superatacado (14/12 a 26/12/2026)",
    notes: "Oferta encarte: DE R$ 5,49 POR R$ 4,99.",
  },
  {
    id: "ing-um-toddy-370",
    name: "Achocolatado em Pó Toddy Pote 370g Tradicional",
    category: "Confeitaria & Atacadão",
    packageSize: 370,
    unit: "g",
    packagePrice: 10.99,
    regularPrice: 12.99,
    promoValidUntil: "26/12/2026",
    stockQty: 0,
    minStockQty: 200,
    status: "cotacao",
    supplier: "Um Superatacado (14/12 a 26/12/2026)",
    notes: "Oferta encarte: DE R$ 12,99 POR R$ 10,99.",
  },
  {
    id: "ing-um-pessego-calda",
    name: "Pêssego em Calda Bella Dica Lata 450g Metade",
    category: "Confeitaria & Atacadão",
    packageSize: 450,
    unit: "g",
    packagePrice: 11.99,
    regularPrice: 17.99,
    promoValidUntil: "26/12/2026",
    stockQty: 0,
    minStockQty: 450,
    status: "cotacao",
    supplier: "Um Superatacado (14/12 a 26/12/2026)",
    notes: "Oferta encarte: DE R$ 17,99 POR R$ 11,99.",
  },
  {
    id: "ing-um-figo-calda",
    name: "Figo em Calda Bella Dica Lata 400g Inteiro",
    category: "Confeitaria & Atacadão",
    packageSize: 400,
    unit: "g",
    packagePrice: 19.99,
    regularPrice: 23.99,
    promoValidUntil: "26/12/2026",
    stockQty: 0,
    minStockQty: 400,
    status: "cotacao",
    supplier: "Um Superatacado (14/12 a 26/12/2026)",
    notes: "Oferta encarte: DE R$ 23,99 POR R$ 19,99.",
  },
  {
    id: "ing-um-abacaxi-calda",
    name: "Abacaxi em Calda Bella Dica Lata 450g Rodelas",
    category: "Confeitaria & Atacadão",
    packageSize: 450,
    unit: "g",
    packagePrice: 22.99,
    regularPrice: 26.99,
    promoValidUntil: "26/12/2026",
    stockQty: 0,
    minStockQty: 450,
    status: "cotacao",
    supplier: "Um Superatacado (14/12 a 26/12/2026)",
    notes: "Oferta encarte: DE R$ 26,99 POR R$ 22,99.",
  },
  {
    id: "ing-um-sucrilhos-240",
    name: "Cereal Matinal Sucrilhos Kellogg's Caixa Leve 240g Pague 200g",
    category: "Confeitaria & Atacadão",
    packageSize: 240,
    unit: "g",
    packagePrice: 9.99,
    regularPrice: 14.99,
    promoValidUntil: "26/12/2026",
    stockQty: 0,
    minStockQty: 240,
    status: "cotacao",
    supplier: "Um Superatacado (14/12 a 26/12/2026)",
    notes: "Oferta encarte: DE R$ 14,99 POR R$ 9,99.",
  },
  {
    id: "ing-um-rosquinha-rancheiro",
    name: "Rosquinha Rancheiro Pacote 500g",
    category: "Confeitaria & Atacadão",
    packageSize: 500,
    unit: "g",
    packagePrice: 5.99,
    regularPrice: 6.99,
    promoValidUntil: "26/12/2026",
    stockQty: 0,
    minStockQty: 500,
    status: "cotacao",
    supplier: "Um Superatacado (14/12 a 26/12/2026)",
    notes: "Oferta encarte: DE R$ 6,99 POR R$ 5,99.",
  },
  {
    id: "ing-um-trento-sortido",
    name: "Wafer Trento Sortido Cx 168g Mini Momentos",
    category: "Confeitaria & Atacadão",
    packageSize: 168,
    unit: "g",
    packagePrice: 12.99,
    regularPrice: 14.99,
    promoValidUntil: "26/12/2026",
    stockQty: 0,
    minStockQty: 168,
    status: "cotacao",
    supplier: "Um Superatacado (14/12 a 26/12/2026)",
    notes: "Oferta encarte: DE R$ 14,99 POR R$ 12,99.",
  },
  {
    id: "ing-um-kitkat-41",
    name: "Wafer Nestlé Kit Kat 41,5g Ao Leite",
    category: "Confeitaria & Atacadão",
    packageSize: 41.5,
    unit: "g",
    packagePrice: 3.99,
    regularPrice: 4.99,
    promoValidUntil: "26/12/2026",
    stockQty: 0,
    minStockQty: 41.5,
    status: "cotacao",
    supplier: "Um Superatacado (14/12 a 26/12/2026)",
    notes: "Oferta encarte: DE R$ 4,99 POR R$ 3,99.",
  },
  {
    id: "ing-um-bombom-garoto",
    name: "Bombom Garoto Crocribe Caixa 215,5g",
    category: "Confeitaria & Atacadão",
    packageSize: 215.5,
    unit: "g",
    packagePrice: 19.99,
    regularPrice: 23.99,
    promoValidUntil: "26/12/2026",
    stockQty: 0,
    minStockQty: 215.5,
    status: "cotacao",
    supplier: "Um Superatacado (14/12 a 26/12/2026)",
    notes: "Oferta encarte: DE R$ 23,99 POR R$ 19,99.",
  },
  {
    id: "ing-um-bombom-lacta",
    name: "Bombom Lacta Favoritos Caixa 250,6g",
    category: "Confeitaria & Atacadão",
    packageSize: 250.6,
    unit: "g",
    packagePrice: 14.99,
    regularPrice: 16.99,
    promoValidUntil: "26/12/2026",
    stockQty: 0,
    minStockQty: 250.6,
    status: "cotacao",
    supplier: "Um Superatacado (14/12 a 26/12/2026)",
    notes: "Oferta encarte: DE R$ 16,99 POR R$ 14,99.",
  },
  {
    id: "ing-um-guardanapo-maxim",
    name: "Guardanapo Maxim FD 23x22cm Pequeno (c/ 50 unid.)",
    category: "Embalagens & Festa",
    packageSize: 50,
    unit: "unid",
    packagePrice: 1.69,
    regularPrice: 1.99,
    promoValidUntil: "26/12/2026",
    stockQty: 0,
    minStockQty: 50,
    status: "cotacao",
    supplier: "Um Superatacado (14/12 a 26/12/2026)",
    notes: "Oferta encarte: DE R$ 1,99 POR R$ 1,69.",
  },
  {
    id: "ing-um-saco-assarapido-wyda",
    name: "Saco Plástico Assarápido Wyda Cozinha 41x33cm (c/ 10 unid.)",
    category: "Embalagens & Festa",
    packageSize: 10,
    unit: "unid",
    packagePrice: 10.99,
    regularPrice: 12.99,
    promoValidUntil: "26/12/2026",
    stockQty: 0,
    minStockQty: 10,
    status: "cotacao",
    supplier: "Um Superatacado (14/12 a 26/12/2026)",
    notes: "Oferta encarte: DE R$ 12,99 POR R$ 10,99.",
  },
  {
    id: "ing-um-papel-aluminio-wyda",
    name: "Folha de Alumínio Wyda Rolo Natural 30cm x 4m",
    category: "Embalagens & Festa",
    packageSize: 4,
    unit: "m",
    packagePrice: 3.99,
    regularPrice: 4.99,
    promoValidUntil: "26/12/2026",
    stockQty: 0,
    minStockQty: 4,
    status: "cotacao",
    supplier: "Um Superatacado (14/12 a 26/12/2026)",
    notes: "Oferta encarte: DE R$ 4,99 POR R$ 3,99.",
  },
  {
    id: "ing-um-copo-copoflex-200",
    name: "Copo Descartável Copoflex 200ml Transparente (pct 100 unid.)",
    category: "Embalagens & Festa",
    packageSize: 100,
    unit: "unid",
    packagePrice: 4.99,
    regularPrice: 5.49,
    promoValidUntil: "26/12/2026",
    stockQty: 0,
    minStockQty: 50,
    status: "cotacao",
    supplier: "Um Superatacado (14/12 a 26/12/2026)",
    notes: "Oferta encarte: DE R$ 5,49 POR R$ 4,99.",
  },
  {
    id: "ing-um-batata-palha",
    name: "Batata Palha Anchieta 100g",
    category: "Fazenda & Base",
    packageSize: 100,
    unit: "g",
    packagePrice: 5.0,
    regularPrice: 6.99,
    promoValidUntil: "26/12/2026",
    stockQty: 0,
    minStockQty: 100,
    status: "cotacao",
    supplier: "Um Superatacado (14/12 a 26/12/2026)",
    notes: "Oferta encarte: DE R$ 6,99 POR R$ 5,00 (conferir centavos na loja).",
  },
  {
    id: "ing-um-extrato-elefante",
    name: "Extrato de Tomate Elefante Pote 300g",
    category: "Fazenda & Base",
    packageSize: 300,
    unit: "g",
    packagePrice: 7.99,
    regularPrice: 9.99,
    promoValidUntil: "26/12/2026",
    stockQty: 0,
    minStockQty: 300,
    status: "cotacao",
    supplier: "Um Superatacado (14/12 a 26/12/2026)",
    notes: "Oferta encarte: DE R$ 9,99 POR R$ 7,99.",
  },
  {
    id: "ing-um-molho-predilecta",
    name: "Molho de Tomate Predilecta Sachê 300g Tradicional",
    category: "Fazenda & Base",
    packageSize: 300,
    unit: "g",
    packagePrice: 1.79,
    regularPrice: 1.99,
    promoValidUntil: "26/12/2026",
    stockQty: 0,
    minStockQty: 300,
    status: "cotacao",
    supplier: "Um Superatacado (14/12 a 26/12/2026)",
    notes: "Oferta encarte: DE R$ 1,99 POR R$ 1,79.",
  },
  {
    id: "ing-um-peito-frango-uniaves",
    name: "Filé / Filezinho Peito de Frango Uniaves Sassami 1 kg",
    category: "Fazenda & Base",
    packageSize: 1000,
    unit: "g",
    packagePrice: 19.99,
    promoValidUntil: "26/12/2026",
    stockQty: 0,
    minStockQty: 1000,
    status: "cotacao",
    supplier: "Um Superatacado (14/12 a 26/12/2026)",
    notes: "Oferta encarte: R$ 19,99 a bandeja de 1 kg.",
  },
];

export const DEFAULT_ORIGIN_ADDRESS =
  "Rua Bia Forte, 184, Bairro Domiciano, Pinheiros - ES, 29980-000";

export const DEFAULT_TRIP_DESTINATIONS: TripDestination[] = [
  {
    id: "dest-pinheiros-feira",
    name: "Feira Livre de Pinheiros",
    city: "Pinheiros - ES",
    kind: "feira",
    daySchedule: "Sábados",
    hours: "Manhã",
    address: "Rua Duque de Caxias, Pinheiros - ES",
    notes: "Feira livre tradicional de Pinheiros aos sábados.",
  },
  {
    id: "dest-nova-venecia-cidade-alta",
    name: "Feira de Nova Venécia (Cidade Alta)",
    city: "Nova Venécia - ES",
    kind: "feira",
    daySchedule: "Sextas-feiras",
    hours: "05h às 12h",
    address:
      "Av. Alameda do Parque, Bairro Ascensão (ao lado da Vila Olímpica), Nova Venécia - ES",
    notes: "Feira de sexta-feira na Cidade Alta, ao lado da Vila Olímpica.",
  },
  {
    id: "dest-nova-venecia-centro",
    name: "Feira de Nova Venécia (Centro)",
    city: "Nova Venécia - ES",
    kind: "feira",
    daySchedule: "Sábados",
    hours: "05h às 12h",
    address:
      "Rua Conceição da Barra, Centro (ao lado do Hortomercado Municipal), Nova Venécia - ES",
    notes: "Feira de sábado no Centro, ao lado do Hortomercado Municipal.",
  },
  {
    id: "dest-montanha-feira",
    name: "Feira Agroecológica & Mercado Municipal de Montanha",
    city: "Montanha - ES",
    kind: "feira",
    daySchedule: "Quartas (feira) · Seg a Dom (Mercado)",
    hours: "07h às 16h (Mercado Municipal)",
    address: "Rua Angelo de Pollo, Centro, Montanha - ES",
    notes:
      "Feira agroecológica no Centro às quartas-feiras; Mercado Municipal abre de segunda a domingo das 7h às 16h.",
  },
  {
    id: "dest-sao-mateus-sede",
    name: "Feira Livre de São Mateus (Sede)",
    city: "São Mateus - ES",
    kind: "feira",
    daySchedule: "Domingos",
    hours: "A partir das 06h",
    address: "Avenida Brasil, Bairro Vila Nova (próximo à BR-101), São Mateus - ES",
    notes: "Feira tradicional aos domingos no bairro Vila Nova.",
  },
  {
    id: "dest-guriri-feira",
    name: "Feira Livre de Guriri",
    city: "Guriri, São Mateus - ES",
    kind: "feira",
    daySchedule: "Sábados",
    hours: "A partir das 06h",
    address: "Av. Mar Negro (próximo ao Posto 10 Sul), Guriri, São Mateus - ES",
    notes:
      "Originalmente na Av. Oceano Índico — mudança temporária em 2026 para a Av. Mar Negro (próximo ao Posto 10 Sul) devido a obras.",
  },
  {
    id: "dest-conceicao-da-barra",
    name: "Feira Livre de Conceição da Barra (Sede)",
    city: "Conceição da Barra - ES",
    kind: "feira",
    daySchedule: "Sextas-feiras",
    hours: "06h às 14h",
    address:
      "Rua Capitão Antero Faria / Av. Cricaré / Praça São Pedro, Conceição da Barra - ES",
    notes: "Feira livre tradicional de sexta-feira na região central.",
  },
];

export const DEFAULT_TRIP_PLANNER: TripPlannerConfig = {
  originAddress: DEFAULT_ORIGIN_ADDRESS,
  gasPricePerLiter: 6.29,
  vehicleKmPerLiter: 11,
  roundTrip: true,
  extraTripCost: 0,
  selectedDestinationId: DEFAULT_TRIP_DESTINATIONS[0].id,
  destinations: DEFAULT_TRIP_DESTINATIONS,
};

export const DEFAULT_NEUBAS_INGREDIENTS: IngredientItem[] = [
  // [A] INSUMOS DA FAZENDA & MERCADO BASE
  {
    id: "ing-farinha",
    name: "Farinha de trigo sem fermento",
    category: "Fazenda & Base",
    packageSize: 1000,
    unit: "g",
    packagePrice: 4.99,
    stockQty: 2000,
    minStockQty: 500,
    status: "comprado",
    supplier: "Mercado local",
  },
  {
    id: "ing-acucar",
    name: "Açúcar cristal",
    category: "Fazenda & Base",
    packageSize: 5000,
    unit: "g",
    packagePrice: 17.99,
    stockQty: 3000,
    minStockQty: 800,
    status: "comprado",
    supplier: "Mercado local",
  },
  {
    id: "ing-amido",
    name: "Amido de milho",
    category: "Fazenda & Base",
    packageSize: 500,
    unit: "g",
    packagePrice: 4.99,
    stockQty: 500,
    minStockQty: 200,
    status: "comprado",
    supplier: "Mercado local",
  },
  {
    id: "ing-fuba",
    name: "Fubá de milho",
    category: "Fazenda & Base",
    packageSize: 1000,
    unit: "g",
    packagePrice: 5.25,
    stockQty: 1000,
    minStockQty: 300,
    status: "comprado",
    supplier: "Mercado local",
  },
  {
    id: "ing-acucar-mascavo",
    name: "Açúcar mascavo União (1 kg)",
    category: "Fazenda & Base",
    packageSize: 1000,
    unit: "g",
    packagePrice: 8.99,
    stockQty: 1000,
    minStockQty: 300,
    status: "comprado",
    supplier: "Compra confirmada 21/12/2026",
    notes: "Comprado em 21/12/2026 (R$ 0,90 / 100g). Base para cookies artesanais.",
  },
  {
    id: "ing-gelatina",
    name: "Gelatina em pó saborizada (pacote)",
    category: "Fazenda & Base",
    packageSize: 1,
    unit: "unid",
    packagePrice: 1.5,
    stockQty: 0,
    minStockQty: 2,
    status: "cotacao",
    supplier: "Mercado local (média R$ 1,50 a R$ 2,50)",
  },

  // [B] MARGARINAS, MANTEIGAS & LATICÍNIOS
  {
    id: "ing-margarina",
    name: "Margarina Qualy Tradicional c/ sal (1 kg, 80% gordura)",
    category: "Laticínios & Gorduras",
    packageSize: 1000,
    unit: "g",
    packagePrice: 22.99,
    stockQty: 1000,
    minStockQty: 300,
    status: "comprado",
    supplier: "Compra confirmada 21/12/2026",
    notes: "Comprada em 21/12/2026 (R$ 2,30 / 100g · 80% lipídios).",
  },
  {
    id: "ing-manteiga",
    name: "Manteiga (pote 500 g)",
    category: "Laticínios & Gorduras",
    packageSize: 500,
    unit: "g",
    packagePrice: 25.0,
    stockQty: 0,
    minStockQty: 250,
    status: "cotacao",
    supplier: "Mercado local (promo R$ 20–24)",
  },
  {
    id: "ing-leite-cond",
    name: "Leite condensado Piracanjuba (395 g)",
    category: "Laticínios & Gorduras",
    packageSize: 395,
    unit: "g",
    packagePrice: 6.99,
    stockQty: 790,
    minStockQty: 395,
    status: "comprado",
    supplier: "Mercado local (promo R$ 5,50–6,00)",
  },
  {
    id: "ing-creme-leite",
    name: "Creme de leite (caixinha 200 g)",
    category: "Laticínios & Gorduras",
    packageSize: 200,
    unit: "g",
    packagePrice: 3.99,
    stockQty: 0,
    minStockQty: 200,
    status: "cotacao",
    supplier: "Mercado local",
  },
  {
    id: "ing-fermento",
    name: "Fermento químico Dr. Oetker",
    category: "Fazenda & Base",
    packageSize: 250,
    unit: "g",
    packagePrice: 9.99,
    stockQty: 250,
    minStockQty: 40,
    status: "comprado",
    supplier: "Mercado local",
  },
  {
    id: "ing-ovos",
    name: "Ovos caipiras (fazenda)",
    category: "Fazenda & Base",
    packageSize: 12,
    unit: "unid",
    packagePrice: 10.0,
    stockQty: 24,
    minStockQty: 6,
    status: "fazenda",
    supplier: "Produção própria (ref. mercado)",
  },
  {
    id: "ing-leite-vaca",
    name: "Leite de vaca fresco (fazenda)",
    category: "Fazenda & Base",
    packageSize: 2000,
    unit: "ml",
    packagePrice: 8.0,
    stockQty: 4000,
    minStockQty: 1000,
    status: "fazenda",
    supplier: "Produção própria (ref. R$ 8/2L)",
  },
  {
    id: "ing-mel",
    name: "Mel puro (fazenda)",
    category: "Fazenda & Base",
    packageSize: 1000,
    unit: "g",
    packagePrice: 45.0,
    stockQty: 1000,
    minStockQty: 200,
    status: "fazenda",
    supplier: "Produção própria (ref. R$ 45/kg)",
  },
  {
    id: "ing-frutas-roca",
    name: "Frutas frescas da roça / estação",
    category: "Fazenda & Base",
    packageSize: 1000,
    unit: "g",
    packagePrice: 6.0,
    stockQty: 3000,
    minStockQty: 500,
    status: "fazenda",
    supplier: "Roça / feira local",
  },

  // [D] EMBALAGENS, CESTOS, CAIXAS & DESCARTÁVEIS
  {
    id: "ing-corante",
    name: "Corante líquido 10 ml (verde/vermelho)",
    category: "Embalagens & Festa",
    packageSize: 20,
    unit: "ml",
    packagePrice: 7.98,
    stockQty: 20,
    minStockQty: 4,
    status: "comprado",
    supplier: "Loja 1 (Artigos de Festa)",
  },
  {
    id: "ing-corante-softgel",
    name: "Corante soft gel (unid. 25 g)",
    category: "Confeitaria & Atacadão",
    packageSize: 25,
    unit: "g",
    packagePrice: 4.99,
    stockQty: 0,
    minStockQty: 10,
    status: "cotacao",
    supplier: "Loja 1 (Artigos de Festa)",
  },
  {
    id: "ing-saco-p3",
    name: "Saco presente P3 10x14cm Natal (pct 50)",
    category: "Embalagens & Festa",
    packageSize: 50,
    unit: "unid",
    packagePrice: 6.49,
    stockQty: 50,
    minStockQty: 15,
    status: "comprado",
    supplier: "Loja 1 (Artigos de Festa)",
  },
  {
    id: "ing-ecoplastic-e50",
    name: "Embalagem boleira Ecoplastic E50 (bolo inteiro)",
    category: "Embalagens & Festa",
    packageSize: 1,
    unit: "unid",
    packagePrice: 3.49,
    stockQty: 0,
    minStockQty: 5,
    status: "cotacao",
    supplier: "Lojinha da Rua da Feira (21/12/2026)",
    notes: "Boleira com tampa transparente para bolos caseiros inteiros.",
  },
  {
    id: "ing-caixa-brieg-9",
    name: "Caixa Brieg nº 9 (p/ 4 cookies grandes)",
    category: "Embalagens & Festa",
    packageSize: 1,
    unit: "unid",
    packagePrice: 3.99,
    stockQty: 0,
    minStockQty: 5,
    status: "cotacao",
    supplier: "Lojinha da Rua da Feira (21/12/2026)",
    notes: "Caixa presenteável ideal para combo de 4 cookies grandes.",
  },
  {
    id: "ing-marmita-220",
    name: "Marmita alumínio / pote 220 ml c/ tampa",
    category: "Embalagens & Festa",
    packageSize: 1,
    unit: "unid",
    packagePrice: 0.6,
    stockQty: 0,
    minStockQty: 20,
    status: "cotacao",
    supplier: "Lojinha da Rua da Feira (21/12/2026)",
    notes: "Ideal para pudim, curau, ambrosia, manjar e sobremesas de colher.",
  },
  {
    id: "ing-colher-desc",
    name: "Colher descartável sobremesa (pct 50 unid.)",
    category: "Embalagens & Festa",
    packageSize: 50,
    unit: "unid",
    packagePrice: 4.0,
    stockQty: 0,
    minStockQty: 20,
    status: "cotacao",
    supplier: "Lojinha da Rua da Feira (21/12/2026)",
    notes: "R$ 0,08 por colher para acompanhar marmitinhas 220 ml.",
  },
  {
    id: "ing-guardanapo-loja",
    name: "Guardanapo descartável sobremesa (pct 50 unid.)",
    category: "Embalagens & Festa",
    packageSize: 50,
    unit: "unid",
    packagePrice: 5.0,
    stockQty: 0,
    minStockQty: 20,
    status: "cotacao",
    supplier: "Lojinha da Rua da Feira (21/12/2026)",
    notes: "R$ 0,10 por guardanapo (no Um Superatacado está R$ 1,69 o pct c/ 50).",
  },
  {
    id: "ing-juta",
    name: "Barbante / fio de juta (rolo 5m)",
    category: "Embalagens & Festa",
    packageSize: 5,
    unit: "m",
    packagePrice: 2.75,
    stockQty: 5,
    minStockQty: 1,
    status: "comprado",
    supplier: "Loja 1",
  },
  {
    id: "ing-touquinha",
    name: "Touquinhas de culinária (pct 9 unid.)",
    category: "Embalagens & Festa",
    packageSize: 9,
    unit: "unid",
    packagePrice: 2.7,
    stockQty: 0,
    minStockQty: 3,
    status: "cotacao",
    supplier: "Loja 1 (R$ 0,30 / unid.)",
  },
  {
    id: "ing-lacre",
    name: "Lacre de segurança (pct 10)",
    category: "Embalagens & Festa",
    packageSize: 10,
    unit: "unid",
    packagePrice: 5.39,
    stockQty: 0,
    minStockQty: 10,
    status: "cotacao",
    supplier: "Loja 1",
  },
  {
    id: "ing-tag-natal",
    name: 'Tag para presente "Feliz Natal" (pct 2 unid.)',
    category: "Embalagens & Festa",
    packageSize: 2,
    unit: "unid",
    packagePrice: 6.5,
    stockQty: 0,
    minStockQty: 2,
    status: "cotacao",
    supplier: "Loja 1",
    notes: "EVITAR — R$ 3,25/unid., custo alto para lembrancinha.",
  },
  {
    id: "ing-cestinha-natal",
    name: "Cestinha aberta de Natal",
    category: "Embalagens & Festa",
    packageSize: 1,
    unit: "unid",
    packagePrice: 4.49,
    stockQty: 0,
    minStockQty: 2,
    status: "cotacao",
    supplier: "Loja 1",
  },
  {
    id: "ing-maleta-natal",
    name: "Caixa maleta Natal pequena c/ alça verde",
    category: "Embalagens & Festa",
    packageSize: 1,
    unit: "unid",
    packagePrice: 2.5,
    stockQty: 0,
    minStockQty: 4,
    status: "cotacao",
    supplier: "Loja 1",
  },
  {
    id: "ing-maleta-cromus",
    name: "Caixa maleta Natal Cromus c/ alça vermelha/verde",
    category: "Embalagens & Festa",
    packageSize: 1,
    unit: "unid",
    packagePrice: 4.49,
    stockQty: 0,
    minStockQty: 4,
    status: "cotacao",
    supplier: "Loja 1",
  },
  {
    id: "ing-sacola-kraft",
    name: "Sacola papel kraft verde Cromus",
    category: "Embalagens & Festa",
    packageSize: 1,
    unit: "unid",
    packagePrice: 3.99,
    stockQty: 0,
    minStockQty: 4,
    status: "cotacao",
    supplier: "Loja 1",
  },
  {
    id: "ing-sacola-cromus-m",
    name: "Sacola Natal Cromus xadrez Papai Noel (21,5x15x8 cm)",
    category: "Embalagens & Festa",
    packageSize: 1,
    unit: "unid",
    packagePrice: 5.29,
    stockQty: 0,
    minStockQty: 2,
    status: "cotacao",
    supplier: "Loja 1",
  },
  {
    id: "ing-sacola-cromus-g",
    name: 'Sacola Natal Cromus xadrez "Magia Nunca Acabe" (23x19x10 cm)',
    category: "Embalagens & Festa",
    packageSize: 1,
    unit: "unid",
    packagePrice: 7.99,
    stockQty: 0,
    minStockQty: 2,
    status: "cotacao",
    supplier: "Loja 1",
  },
  {
    id: "ing-sacola-preta-scrity",
    name: "Sacola papel preto Scrity 14,5x8x16 cm (pct 10 unid.)",
    category: "Embalagens & Festa",
    packageSize: 10,
    unit: "unid",
    packagePrice: 24.9,
    stockQty: 0,
    minStockQty: 5,
    status: "cotacao",
    supplier: "Loja 1 (R$ 2,49 / unid.)",
  },
  {
    id: "ing-caixa-grande",
    name: "Caixa grande de presente (unid.)",
    category: "Embalagens & Festa",
    packageSize: 1,
    unit: "unid",
    packagePrice: 10.99,
    stockQty: 0,
    minStockQty: 2,
    status: "cotacao",
    supplier: "Loja 1",
  },
  {
    id: "ing-palitos-natal",
    name: "Palitos decorativos Papai Noel (pct 12 unid.)",
    category: "Embalagens & Festa",
    packageSize: 12,
    unit: "unid",
    packagePrice: 7.99,
    stockQty: 0,
    minStockQty: 4,
    status: "cotacao",
    supplier: "Loja 1 (R$ 0,67 / unid.)",
  },
  {
    id: "ing-papel-manteiga",
    name: "Papel manteiga (rolo)",
    category: "Embalagens & Festa",
    packageSize: 24,
    unit: "unid",
    packagePrice: 6.0,
    stockQty: 24,
    minStockQty: 5,
    status: "comprado",
    supplier: "Loja 1 (~R$ 0,25/assadeira)",
  },
  {
    id: "ing-plastico-filme",
    name: "Plástico filme (rolo ~30 porções)",
    category: "Embalagens & Festa",
    packageSize: 30,
    unit: "unid",
    packagePrice: 5.0,
    stockQty: 0,
    minStockQty: 10,
    status: "cotacao",
    supplier: "Mercado local (~R$ 0,15 / porção)",
  },
  {
    id: "ing-pote-vidro",
    name: "Pote vidro 240g c/ tampa e rótulo",
    category: "Embalagens & Festa",
    packageSize: 1,
    unit: "unid",
    packagePrice: 2.6,
    stockQty: 6,
    minStockQty: 4,
    status: "cotacao",
    supplier: "Atacadão embalagens",
  },
  {
    id: "ing-pote-plastico-250",
    name: "Pote plástico transparente c/ tampa (p/ 12 mini cookies)",
    category: "Embalagens & Festa",
    packageSize: 1,
    unit: "unid",
    packagePrice: 1.35,
    stockQty: 0,
    minStockQty: 10,
    status: "cotacao",
    supplier: "Possível compra (cotação embalagens)",
    notes: "Embalagem para simular pote presente de 12 mini cookies.",
  },
  {
    id: "ing-copo-500-tampa",
    name: "Copo 500 ml c/ tampa (bolha ou lisa · salada / trifle)",
    category: "Embalagens & Festa",
    packageSize: 1,
    unit: "unid",
    packagePrice: 0.9,
    stockQty: 0,
    minStockQty: 15,
    status: "cotacao",
    supplier: "Possível compra (cotação embalagens)",
    notes: "Ideal para salada de frutas, manga temperada e copo da felicidade.",
  },
  {
    id: "ing-caixa-box-club",
    name: "Caixa papelão kraft p/ envio Club Neubas",
    category: "Embalagens & Festa",
    packageSize: 1,
    unit: "unid",
    packagePrice: 4.5,
    stockQty: 0,
    minStockQty: 5,
    status: "cotacao",
    supplier: "Possível compra (cotação embalagens)",
    notes: "Caixa estruturada para assinatura mensal ou envio pelos Correios.",
  },

  // [C] LOJINHA DA RUA DA FEIRA & CONFEITARIA
  {
    id: "ing-gotas-kikakau",
    name: "Gotas Confeiteiro Ki-Kakau (1,01 kg)",
    category: "Confeitaria & Atacadão",
    packageSize: 1010,
    unit: "g",
    packagePrice: 29.9,
    stockQty: 1010,
    minStockQty: 250,
    status: "comprado",
    supplier: "Rua da Feira / Atacadão (promo)",
  },
  {
    id: "ing-cobertura-chocomais",
    name: "Cobertura fracionada Chocomais meio amargo (1,01 kg)",
    category: "Confeitaria & Atacadão",
    packageSize: 1010,
    unit: "g",
    packagePrice: 32.9,
    stockQty: 0,
    minStockQty: 250,
    status: "cotacao",
    supplier: "Lojinha da Rua da Feira / Atacadão",
  },
  {
    id: "ing-cobertura-chocomais-leite",
    name: "Cobertura fracionada Chocomais ao leite (1,01 kg)",
    category: "Confeitaria & Atacadão",
    packageSize: 1010,
    unit: "g",
    packagePrice: 33.9,
    stockQty: 0,
    minStockQty: 250,
    status: "cotacao",
    supplier: "Lojinha da Rua da Feira / Atacadão",
  },
  {
    id: "ing-cobertura-harald-500",
    name: "Cobertura fracionada Harald Confeiteiro ao leite (500 g)",
    category: "Confeitaria & Atacadão",
    packageSize: 500,
    unit: "g",
    packagePrice: 21.49,
    stockQty: 0,
    minStockQty: 200,
    status: "cotacao",
    supplier: "Lojinha da Rua da Feira / Atacadão",
  },
  {
    id: "ing-granule-melken",
    name: "Granulé Melken Harald meio amargo (1,01 kg)",
    category: "Confeitaria & Atacadão",
    packageSize: 1010,
    unit: "g",
    packagePrice: 48.49,
    stockQty: 0,
    minStockQty: 200,
    status: "cotacao",
    supplier: "Lojinha da Rua da Feira / Atacadão",
    notes: "Chocolate nobre para linha premium.",
  },
  {
    id: "ing-granulado",
    name: "Granulado macio Jazamp Sprinkles (500 g)",
    category: "Confeitaria & Atacadão",
    packageSize: 500,
    unit: "g",
    packagePrice: 11.99,
    stockQty: 0,
    minStockQty: 100,
    status: "cotacao",
    supplier: "Atacadão de Confeitaria",
  },
  {
    id: "ing-granulado-dori",
    name: "Granulado tradicional Dori zero lactose (400 g)",
    category: "Confeitaria & Atacadão",
    packageSize: 400,
    unit: "g",
    packagePrice: 12.2,
    stockQty: 0,
    minStockQty: 100,
    status: "cotacao",
    supplier: "Atacadão de Confeitaria",
  },
  {
    id: "ing-chantilly",
    name: "Chantilly Norcau Chanty (1 L)",
    category: "Confeitaria & Atacadão",
    packageSize: 1000,
    unit: "ml",
    packagePrice: 24.9,
    stockQty: 0,
    minStockQty: 250,
    status: "cotacao",
    supplier: "Atacadão de Confeitaria",
  },
  {
    id: "ing-leite-coco",
    name: "Leite de coco Ingá (200 ml)",
    category: "Confeitaria & Atacadão",
    packageSize: 200,
    unit: "ml",
    packagePrice: 3.0,
    stockQty: 200,
    minStockQty: 100,
    status: "cotacao",
    supplier: "Atacadão de Confeitaria",
  },
  {
    id: "ing-doce-leite",
    name: "Doce cremoso com leite Souvenir (1,2 kg)",
    category: "Confeitaria & Atacadão",
    packageSize: 1200,
    unit: "g",
    packagePrice: 26.0,
    stockQty: 0,
    minStockQty: 300,
    status: "cotacao",
    supplier: "Atacadão de Confeitaria",
  },
  {
    id: "ing-glace-real",
    name: "Mistura p/ Glacê Real Mix baunilha (500 g)",
    category: "Confeitaria & Atacadão",
    packageSize: 500,
    unit: "g",
    packagePrice: 11.49,
    stockQty: 0,
    minStockQty: 100,
    status: "cotacao",
    supplier: "Atacadão de Confeitaria",
  },
  {
    id: "ing-aroma-selecta",
    name: "Pó / aroma Selecta sabor e cor (morango ou coco, 100 g)",
    category: "Confeitaria & Atacadão",
    packageSize: 100,
    unit: "g",
    packagePrice: 8.99,
    stockQty: 0,
    minStockQty: 30,
    status: "cotacao",
    supplier: "Loja 1",
  },
  {
    id: "ing-amendoim",
    name: "Amendoim granulado torrado Mindy (500 g)",
    category: "Confeitaria & Atacadão",
    packageSize: 500,
    unit: "g",
    packagePrice: 11.99,
    stockQty: 0,
    minStockQty: 100,
    status: "cotacao",
    supplier: "Atacadão de Confeitaria",
  },
  {
    id: "ing-farofa-amendoim",
    name: "Farofa de amendoim c/ açúcar Mindy (500 g)",
    category: "Confeitaria & Atacadão",
    packageSize: 500,
    unit: "g",
    packagePrice: 11.99,
    stockQty: 0,
    minStockQty: 100,
    status: "cotacao",
    supplier: "Atacadão de Confeitaria",
  },
  // [E] ENCARTE UM SUPERATACADO (14/12/2026 até 26/12/2026)
  ...UM_SUPERATACADO_OFFERS,
];

export const DEFAULT_NEUBAS_RECIPES: RecipeItem[] = [
  {
    id: "rec-cookie-mini-pct",
    name: "Cookie Tradicional Gotas (Pacote 6 mini · ~90g)",
    line: "Cookies Artesanais",
    yieldUnits: 8,
    yieldLabel: "pacotinhos c/ 6 unid.",
    ingredients: [
      { ingredientId: "ing-farinha", qty: 300 },
      { ingredientId: "ing-acucar-mascavo", qty: 90 },
      { ingredientId: "ing-acucar", qty: 90 },
      { ingredientId: "ing-margarina", qty: 150 },
      { ingredientId: "ing-ovos", qty: 2 },
      { ingredientId: "ing-gotas-kikakau", qty: 150 },
      { ingredientId: "ing-fermento", qty: 5 },
      { ingredientId: "ing-juta", qty: 2 },
    ],
    packagingIngredientId: "ing-saco-p3",
    packagingQtyPerUnit: 1,
    stickerUnitCost: 0.3,
    stickerQtyPerUnit: 1,
    extraPackagingCost: 0,
    indirectPercent: 12,
    currentPrice: 4.99,
    recommendedTier: "entrada",
    notes: "Massa atualizada com Qualy 1kg + Açúcar Mascavo União. Produto isca de giro rápido.",
  },
  {
    id: "rec-cookie-pote-12",
    name: "Pote Presente 12 Mini Cookies (~180g)",
    line: "Cookies Artesanais",
    yieldUnits: 4,
    yieldLabel: "potes c/ 12 unid.",
    ingredients: [
      { ingredientId: "ing-farinha", qty: 300 },
      { ingredientId: "ing-acucar-mascavo", qty: 90 },
      { ingredientId: "ing-acucar", qty: 90 },
      { ingredientId: "ing-margarina", qty: 150 },
      { ingredientId: "ing-ovos", qty: 2 },
      { ingredientId: "ing-gotas-kikakau", qty: 150 },
      { ingredientId: "ing-juta", qty: 1.2 },
    ],
    packagingIngredientId: "ing-pote-plastico-250",
    packagingQtyPerUnit: 1,
    stickerUnitCost: 0.3,
    stickerQtyPerUnit: 1,
    extraPackagingCost: 0,
    indirectPercent: 12,
    currentPrice: 18.0,
    recommendedTier: "padrao",
    notes: "Inclui pote c/ tampa + laço de juta + adesivo.",
  },
  {
    id: "rec-cookie-grande",
    name: "Cookie Grande Tradicional (55g avulso)",
    line: "Cookies Artesanais",
    yieldUnits: 12,
    yieldLabel: "cookies grandes (55g)",
    ingredients: [
      { ingredientId: "ing-farinha", qty: 300 },
      { ingredientId: "ing-acucar-mascavo", qty: 90 },
      { ingredientId: "ing-acucar", qty: 90 },
      { ingredientId: "ing-margarina", qty: 150 },
      { ingredientId: "ing-ovos", qty: 2 },
      { ingredientId: "ing-gotas-kikakau", qty: 180 },
    ],
    packagingIngredientId: "ing-saco-p3",
    packagingQtyPerUnit: 1,
    stickerUnitCost: 0.3,
    stickerQtyPerUnit: 1,
    extraPackagingCost: 0,
    indirectPercent: 12,
    currentPrice: 6.5,
    recommendedTier: "padrao",
    notes: "Cookie de 55g embalado individualmente com adesivo.",
  },
  {
    id: "rec-cookie-caixa-4",
    name: "Caixa 4 Cookies Grandes (Caixa Brieg nº 9)",
    line: "Cookies Artesanais",
    yieldUnits: 3,
    yieldLabel: "caixas c/ 4 cookies",
    ingredients: [
      { ingredientId: "ing-farinha", qty: 300 },
      { ingredientId: "ing-acucar-mascavo", qty: 90 },
      { ingredientId: "ing-acucar", qty: 90 },
      { ingredientId: "ing-margarina", qty: 150 },
      { ingredientId: "ing-ovos", qty: 2 },
      { ingredientId: "ing-gotas-kikakau", qty: 180 },
      { ingredientId: "ing-juta", qty: 1.5 },
    ],
    packagingIngredientId: "ing-caixa-brieg-9",
    packagingQtyPerUnit: 1,
    stickerUnitCost: 0.3,
    stickerQtyPerUnit: 1,
    extraPackagingCost: 0,
    indirectPercent: 12,
    currentPrice: 25.0,
    recommendedTier: "premium",
    notes: "Combo presenteável na Caixa Brieg nº 9 (R$ 3,99/unid.).",
  },
  {
    id: "rec-cookie-limao",
    name: "Cookie de Limão / Maracujá da Roça (Pacote 6 mini)",
    line: "Cookies Artesanais",
    yieldUnits: 8,
    yieldLabel: "pacotinhos c/ 6 unid.",
    ingredients: [
      { ingredientId: "ing-farinha", qty: 300 },
      { ingredientId: "ing-acucar", qty: 180 },
      { ingredientId: "ing-margarina", qty: 150 },
      { ingredientId: "ing-ovos", qty: 2 },
      { ingredientId: "ing-frutas-roca", qty: 150 },
      { ingredientId: "ing-fermento", qty: 5 },
      { ingredientId: "ing-juta", qty: 2 },
    ],
    packagingIngredientId: "ing-saco-p3",
    packagingQtyPerUnit: 1,
    stickerUnitCost: 0.3,
    stickerQtyPerUnit: 1,
    extraPackagingCost: 0,
    indirectPercent: 12,
    currentPrice: 5.5,
    recommendedTier: "entrada",
    notes: "Massa base cítrica com raspas e suco de fruta fresca da roça.",
  },
  {
    id: "rec-cookie-red-velvet",
    name: "Cookie Red Velvet Gotas Brancas (Pacote 6 mini)",
    line: "Cookies Artesanais",
    yieldUnits: 8,
    yieldLabel: "pacotinhos c/ 6 unid.",
    ingredients: [
      { ingredientId: "ing-farinha", qty: 300 },
      { ingredientId: "ing-acucar", qty: 180 },
      { ingredientId: "ing-margarina", qty: 150 },
      { ingredientId: "ing-ovos", qty: 2 },
      { ingredientId: "ing-gotas-kikakau", qty: 170 },
      { ingredientId: "ing-corante", qty: 2 },
      { ingredientId: "ing-juta", qty: 2 },
    ],
    packagingIngredientId: "ing-saco-p3",
    packagingQtyPerUnit: 1,
    stickerUnitCost: 0.3,
    stickerQtyPerUnit: 1,
    extraPackagingCost: 0.15,
    indirectPercent: 12,
    currentPrice: 5.5,
    recommendedTier: "entrada",
    notes: "Pote com 12 unidades sugerido: R$ 19,00.",
  },
  {
    id: "rec-amanteigado-geleia",
    name: "Amanteigado Estrelado c/ Geleia (Saquinho 6 unid.)",
    line: "Biscoiteria Retrô",
    yieldUnits: 10,
    yieldLabel: "saquinhos P3 (~60g)",
    ingredients: [
      { ingredientId: "ing-farinha", qty: 350 },
      { ingredientId: "ing-acucar", qty: 120 },
      { ingredientId: "ing-margarina", qty: 200 },
      { ingredientId: "ing-ovos", qty: 1 },
      { ingredientId: "ing-juta", qty: 2.5 },
    ],
    packagingIngredientId: "ing-saco-p3",
    packagingQtyPerUnit: 1,
    stickerUnitCost: 0.3,
    stickerQtyPerUnit: 1,
    extraPackagingCost: 0.35,
    indirectPercent: 12,
    currentPrice: 5.5,
    recommendedTier: "padrao",
    notes: "Pote 150g sugerido: R$ 16,00.",
  },
  {
    id: "rec-biscoito-cafe",
    name: "Biscoito Grão de Café c/ Chocolate (Saquinho ~60g)",
    line: "Biscoiteria Retrô",
    yieldUnits: 9,
    yieldLabel: "saquinhos P3 (~60g)",
    ingredients: [
      { ingredientId: "ing-farinha", qty: 300 },
      { ingredientId: "ing-acucar", qty: 120 },
      { ingredientId: "ing-margarina", qty: 180 },
      { ingredientId: "ing-ovos", qty: 1 },
      { ingredientId: "ing-cobertura-chocomais", qty: 80 },
      { ingredientId: "ing-juta", qty: 2.2 },
    ],
    packagingIngredientId: "ing-saco-p3",
    packagingQtyPerUnit: 1,
    stickerUnitCost: 0.3,
    stickerQtyPerUnit: 1,
    extraPackagingCost: 0.25,
    indirectPercent: 12,
    currentPrice: 6.0,
    recommendedTier: "padrao",
    notes: "Rende ~50 biscoitos (8 a 9 saquinhos).",
  },
  {
    id: "rec-broinha-fitness",
    name: "Broinha Fitness Fubá c/ Mel (Pacote 6 unid.)",
    line: "Linha Fitness",
    yieldUnits: 6,
    yieldLabel: "pacotinhos c/ 6 unid.",
    ingredients: [
      { ingredientId: "ing-fuba", qty: 250 },
      { ingredientId: "ing-ovos", qty: 2 },
      { ingredientId: "ing-mel", qty: 100 },
      { ingredientId: "ing-fermento", qty: 10 },
      { ingredientId: "ing-juta", qty: 1.5 },
    ],
    packagingIngredientId: "ing-saco-p3",
    packagingQtyPerUnit: 1,
    stickerUnitCost: 0.3,
    stickerQtyPerUnit: 1,
    extraPackagingCost: 0,
    indirectPercent: 12,
    currentPrice: 6.5,
    recommendedTier: "padrao",
    notes: "Sem açúcar refinado, com mel puro e ovos da roça.",
  },
  {
    id: "rec-sequilho",
    name: "Sequilhos de Leite Condensado / Coco (Saquinho ~60g)",
    line: "Biscoiteria Retrô",
    yieldUnits: 11,
    yieldLabel: "saquinhos (~60g)",
    ingredients: [
      { ingredientId: "ing-amido", qty: 500 },
      { ingredientId: "ing-leite-cond", qty: 395 },
      { ingredientId: "ing-margarina", qty: 120 },
    ],
    packagingIngredientId: "ing-saco-p3",
    packagingQtyPerUnit: 1,
    stickerUnitCost: 0.3,
    stickerQtyPerUnit: 1,
    extraPackagingCost: 0,
    indirectPercent: 12,
    currentPrice: 5.0,
    recommendedTier: "entrada",
    notes: "Rende 70 a 80 sequilhos por receita de 500g de amido.",
  },
  {
    id: "rec-casadinho",
    name: "Casadinhos Goiabada / Doce de Leite (Saquinho 5 pares)",
    line: "Biscoiteria Retrô",
    yieldUnits: 6,
    yieldLabel: "saquinhos c/ 5 pares",
    ingredients: [
      { ingredientId: "ing-farinha", qty: 300 },
      { ingredientId: "ing-amido", qty: 100 },
      { ingredientId: "ing-acucar", qty: 100 },
      { ingredientId: "ing-margarina", qty: 180 },
      { ingredientId: "ing-um-goiabada-predilecta", qty: 200 },
      { ingredientId: "ing-juta", qty: 1.5 },
    ],
    packagingIngredientId: "ing-saco-p3",
    packagingQtyPerUnit: 1,
    stickerUnitCost: 0.3,
    stickerQtyPerUnit: 1,
    extraPackagingCost: 0,
    indirectPercent: 12,
    currentPrice: 7.0,
    recommendedTier: "padrao",
    notes: "Rende ~30 pares unidos (6 saquinhos de 5 pares).",
  },
  {
    id: "rec-bolo-fuba",
    name: "Bolo Caseiro Fubá c/ Coco e Doce de Leite (Inteiro)",
    line: "Bolos Caseiros",
    yieldUnits: 1,
    yieldLabel: "bolo inteiro (8–10 fatias)",
    ingredients: [
      { ingredientId: "ing-fuba", qty: 250 },
      { ingredientId: "ing-farinha", qty: 150 },
      { ingredientId: "ing-acucar", qty: 250 },
      { ingredientId: "ing-ovos", qty: 3 },
      { ingredientId: "ing-leite-vaca", qty: 250 },
      { ingredientId: "ing-margarina", qty: 100 },
      { ingredientId: "ing-fermento", qty: 15 },
    ],
    packagingIngredientId: "ing-ecoplastic-e50",
    packagingQtyPerUnit: 1,
    stickerUnitCost: 0.35,
    stickerQtyPerUnit: 1,
    extraPackagingCost: 0,
    indirectPercent: 12,
    currentPrice: 35.0,
    recommendedTier: "padrao",
    notes: "Inclui boleira Ecoplastic E50 (R$ 3,49) + adesivo. Fatia/pote sugerido: R$ 7 a R$ 8,50.",
  },
  {
    id: "rec-bolo-abacaxi",
    name: "Bolo de Abacaxi c/ Coco ou Morango c/ Creme (Inteiro)",
    line: "Bolos Caseiros",
    yieldUnits: 1,
    yieldLabel: "bolo inteiro (8–10 fatias)",
    ingredients: [
      { ingredientId: "ing-farinha", qty: 300 },
      { ingredientId: "ing-acucar", qty: 250 },
      { ingredientId: "ing-ovos", qty: 3 },
      { ingredientId: "ing-leite-vaca", qty: 250 },
      { ingredientId: "ing-margarina", qty: 100 },
      { ingredientId: "ing-frutas-roca", qty: 400 },
      { ingredientId: "ing-leite-cond", qty: 200 },
      { ingredientId: "ing-fermento", qty: 15 },
    ],
    packagingIngredientId: "ing-ecoplastic-e50",
    packagingQtyPerUnit: 1,
    stickerUnitCost: 0.35,
    stickerQtyPerUnit: 1,
    extraPackagingCost: 0,
    indirectPercent: 12,
    currentPrice: 42.0,
    recommendedTier: "padrao",
    notes: "Com frutas frescas + recheio + boleira Ecoplastic E50 + adesivo. Fatia: R$ 8,50–10.",
  },
  {
    id: "rec-trifle-pote",
    name: "Trifle Exclusivo Neubas (Pote 220 ml)",
    line: "Sobremesas de Colher",
    yieldUnits: 6,
    yieldLabel: "potes de 220 ml",
    ingredients: [
      { ingredientId: "ing-leite-cond", qty: 395 },
      { ingredientId: "ing-leite-vaca", qty: 500 },
      { ingredientId: "ing-frutas-roca", qty: 500 },
      { ingredientId: "ing-farinha", qty: 150 },
      { ingredientId: "ing-ovos", qty: 2 },
      { ingredientId: "ing-colher-desc", qty: 6 },
      { ingredientId: "ing-guardanapo-loja", qty: 6 },
    ],
    packagingIngredientId: "ing-marmita-220",
    packagingQtyPerUnit: 1,
    stickerUnitCost: 0.3,
    stickerQtyPerUnit: 1,
    extraPackagingCost: 0,
    indirectPercent: 12,
    currentPrice: 12.0,
    recommendedTier: "padrao",
    notes: "Inclui marmita 220 ml (R$ 0,60) + colher (R$ 0,08) + guardanapo (R$ 0,10) + adesivo.",
  },
  {
    id: "rec-pudim-curau",
    name: "Pudim / Curau / Ambrosia / Manjar (Marmita 220 ml)",
    line: "Sobremesas de Colher",
    yieldUnits: 7,
    yieldLabel: "marmitas 220 ml c/ talher",
    ingredients: [
      { ingredientId: "ing-leite-cond", qty: 395 },
      { ingredientId: "ing-leite-vaca", qty: 600 },
      { ingredientId: "ing-ovos", qty: 3 },
      { ingredientId: "ing-acucar", qty: 150 },
      { ingredientId: "ing-colher-desc", qty: 7 },
      { ingredientId: "ing-guardanapo-loja", qty: 7 },
    ],
    packagingIngredientId: "ing-marmita-220",
    packagingQtyPerUnit: 1,
    stickerUnitCost: 0.3,
    stickerQtyPerUnit: 1,
    extraPackagingCost: 0,
    indirectPercent: 12,
    currentPrice: 10.0,
    recommendedTier: "padrao",
    notes: "Leite fresco da roça + marmita 220ml + colher + guardanapo + adesivo.",
  },
  {
    id: "rec-torta-limao",
    name: "Torta de Limão / Tartelete de Morango (Individual)",
    line: "Sobremesas de Colher",
    yieldUnits: 9,
    yieldLabel: "tarteletes individuais",
    ingredients: [
      { ingredientId: "ing-farinha", qty: 250 },
      { ingredientId: "ing-margarina", qty: 125 },
      { ingredientId: "ing-leite-cond", qty: 395 },
      { ingredientId: "ing-creme-leite", qty: 200 },
      { ingredientId: "ing-frutas-roca", qty: 300 },
      { ingredientId: "ing-colher-desc", qty: 9 },
    ],
    packagingIngredientId: "ing-marmita-220",
    packagingQtyPerUnit: 1,
    stickerUnitCost: 0.3,
    stickerQtyPerUnit: 1,
    extraPackagingCost: 0,
    indirectPercent: 12,
    currentPrice: 11.0,
    recommendedTier: "padrao",
    notes: "Rende 8 a 10 tarteletes individuais.",
  },
  {
    id: "rec-salada-frutas",
    name: "Salada de Frutas / Manga Temperada (Copo 500 ml)",
    line: "Saladas de Fruta",
    yieldUnits: 4,
    yieldLabel: "copos 500 ml",
    ingredients: [
      { ingredientId: "ing-frutas-roca", qty: 1200 },
      { ingredientId: "ing-mel", qty: 40 },
      { ingredientId: "ing-colher-desc", qty: 4 },
      { ingredientId: "ing-guardanapo-loja", qty: 4 },
    ],
    packagingIngredientId: "ing-copo-500-tampa",
    packagingQtyPerUnit: 1,
    stickerUnitCost: 0.3,
    stickerQtyPerUnit: 1,
    extraPackagingCost: 0,
    indirectPercent: 10,
    currentPrice: 9.0,
    recommendedTier: "entrada",
    notes: "Ideal pós-corrida no Balneário de Pinheiros.",
  },
  {
    id: "rec-geleia-240",
    name: "Geleia Artesanal de Tacho (Pote vidro 240g)",
    line: "Geleias & Fazenda",
    yieldUnits: 2.5,
    yieldLabel: "potes de vidro 240g",
    ingredients: [
      { ingredientId: "ing-frutas-roca", qty: 1000 },
      { ingredientId: "ing-acucar", qty: 500 },
    ],
    packagingIngredientId: "ing-pote-vidro",
    packagingQtyPerUnit: 1,
    stickerUnitCost: 0.35,
    stickerQtyPerUnit: 2,
    extraPackagingCost: 0.2,
    indirectPercent: 12,
    currentPrice: 19.0,
    recommendedTier: "premium",
    notes: "1 kg de fruta rende ~2 a 3 potes de 240g (2 adesivos: rótulo + lacre tampa).",
  },
  {
    id: "rec-doce-abobora",
    name: "Doce de Abóbora / Doce de Mamão (Pote 300g)",
    line: "Geleias & Fazenda",
    yieldUnits: 3,
    yieldLabel: "potes de 300g",
    ingredients: [
      { ingredientId: "ing-frutas-roca", qty: 1000 },
      { ingredientId: "ing-acucar", qty: 500 },
    ],
    packagingIngredientId: "ing-pote-vidro",
    packagingQtyPerUnit: 1,
    stickerUnitCost: 0.35,
    stickerQtyPerUnit: 1,
    extraPackagingCost: 0.2,
    indirectPercent: 12,
    currentPrice: 16.0,
    recommendedTier: "padrao",
    notes: "1 kg de fruta da roça rende ~3 potes de 300g.",
  },
  {
    id: "rec-kit-trio-cookies",
    name: "Kit Trio Mini Cookies (3 pacotinhos P3 + juta)",
    line: "Kits & Cestas",
    yieldUnits: 1,
    yieldLabel: "kit trio",
    ingredients: [{ ingredientId: "ing-juta", qty: 1 }],
    packagingIngredientId: "ing-saco-p3",
    packagingQtyPerUnit: 3,
    stickerUnitCost: 0.3,
    stickerQtyPerUnit: 3,
    extraPackagingCost: 4.5,
    indirectPercent: 12,
    currentPrice: 15.0,
    recommendedTier: "padrao",
    notes: "3 pacotinhos sortidos de mini cookies + amarração rústica em juta + 3 adesivos.",
  },
  {
    id: "rec-cesta-natal",
    name: "Cesta Presente Neubas (Natal / Presentes)",
    line: "Kits & Cestas",
    yieldUnits: 1,
    yieldLabel: "cesta montada",
    ingredients: [
      { ingredientId: "ing-juta", qty: 1 },
      { ingredientId: "ing-pote-vidro", qty: 1 },
      { ingredientId: "ing-saco-p3", qty: 3 },
    ],
    packagingIngredientId: "ing-cestinha-natal",
    packagingQtyPerUnit: 1,
    stickerUnitCost: 0.3,
    stickerQtyPerUnit: 3,
    extraPackagingCost: 5.0,
    indirectPercent: 12,
    currentPrice: 62.0,
    recommendedTier: "premium",
    notes: "2 pac. mini cookies + 1 amanteigado + 1 geleia 240g + cestinha + adesivos.",
  },
  {
    id: "rec-club-neubas",
    name: "Club Neubas (Box Mensal por Assinatura)",
    line: "Ateliê Crochê & Club",
    yieldUnits: 1,
    yieldLabel: "box mensal",
    ingredients: [
      { ingredientId: "ing-pote-vidro", qty: 1 },
      { ingredientId: "ing-saco-p3", qty: 2 },
      { ingredientId: "ing-juta", qty: 1 },
    ],
    packagingIngredientId: "ing-caixa-box-club",
    packagingQtyPerUnit: 1,
    stickerUnitCost: 0.35,
    stickerQtyPerUnit: 3,
    extraPackagingCost: 11.5,
    indirectPercent: 10,
    currentPrice: 64.9,
    recommendedTier: "premium",
    notes: "2 pacotes biscoitos/cookies + 1 geleia 240g + 1 mimo crochê + cartão à mão.",
  },
  {
    id: "rec-croche-atelier",
    name: "Peça Ateliê Crochê (Cálculo por Hora + Fio)",
    line: "Ateliê Crochê & Club",
    yieldUnits: 1,
    yieldLabel: "peça artesanal",
    ingredients: [],
    packagingIngredientId: "ing-sacola-kraft",
    packagingQtyPerUnit: 1,
    stickerUnitCost: 0.3,
    stickerQtyPerUnit: 1,
    extraPackagingCost: 18.0,
    indirectPercent: 5,
    isCraftHourly: true,
    laborHours: 5,
    hourlyRate: 20,
    currentPrice: 130.0,
    recommendedTier: "premium",
    notes: "Regra exclusiva: (Barbante + embalagem + adesivo) + (Horas trabalhadas × valor/hora).",
  },
];

export const DEFAULT_FINANCE_STATE: FinanceState = {
  ingredients: DEFAULT_NEUBAS_INGREDIENTS,
  recipes: DEFAULT_NEUBAS_RECIPES,
  transactions: [
    {
      id: "tx-ferramentas-inicial",
      date: "2026-12-15",
      type: "ferramenta",
      description:
        "Investimento inicial: cortadores ejetores (R$ 20) + rolo (R$ 20) + cortadores extra (R$ 20)",
      amount: 60,
      category: "Ferramentas",
    },
    {
      id: "tx-compra-corantes",
      date: "2026-12-16",
      type: "compra",
      description: "Corante líquido 10ml verde e vermelho (Loja 1)",
      amount: 7.98,
      category: "Insumos",
    },
    {
      id: "tx-compra-gotas",
      date: "2026-12-18",
      type: "compra",
      description: "Gotas Confeiteiro Ki-Kakau 1,01kg (promo)",
      amount: 29.9,
      category: "Insumos",
    },
    {
      id: "tx-compra-qualy-1kg",
      date: "2026-12-21",
      type: "compra",
      description: "Margarina Qualy Tradicional c/ sal 1kg (80% gordura)",
      amount: 22.99,
      category: "Insumos",
    },
    {
      id: "tx-compra-mascavo-1kg",
      date: "2026-12-21",
      type: "compra",
      description: "Açúcar mascavo União 1kg",
      amount: 8.99,
      category: "Insumos",
    },
  ],
  tripFuelCost: 50,
  tripBreakEvenSales: 125,
  tripTargetSales: 300,
  initialToolsInvestment: 60,
  tripPlanner: DEFAULT_TRIP_PLANNER,
  importedFlyerIds: [
    UM_SUPERATACADO_FLYER_ID,
    NEUBAS_BASE_2026_12_21_ID,
    NEUBAS_PACKAGING_STICKER_MIGRATION_ID,
  ],
};

/**
 * Ensures any saved FinanceState receives the latest default Um Superatacado flyer offers,
 * the 21/12/2026 purchases/quotes/recipes update, and the packaging+sticker calculator fields
 * (once per ID) without overwriting user edits.
 */
export function ensureFinanceStateUpToDate(raw: FinanceState): {
  state: FinanceState;
  changed: boolean;
} {
  let changed = false;
  let ingredients = Array.isArray(raw.ingredients)
    ? [...raw.ingredients]
    : [...DEFAULT_NEUBAS_INGREDIENTS];
  let recipes = Array.isArray(raw.recipes)
    ? [...raw.recipes]
    : [...DEFAULT_NEUBAS_RECIPES];
  let transactions = Array.isArray(raw.transactions)
    ? [...raw.transactions]
    : [...DEFAULT_FINANCE_STATE.transactions];
  const importedFlyerIds = Array.isArray(raw.importedFlyerIds)
    ? [...raw.importedFlyerIds]
    : [];

  if (!importedFlyerIds.includes(UM_SUPERATACADO_FLYER_ID)) {
    const existingIds = new Set(ingredients.map((i) => i.id));
    const missing = UM_SUPERATACADO_OFFERS.filter((o) => !existingIds.has(o.id));
    if (missing.length > 0) {
      ingredients = [...ingredients, ...missing];
    }
    importedFlyerIds.push(UM_SUPERATACADO_FLYER_ID);
    changed = true;
  }

  if (!importedFlyerIds.includes(NEUBAS_BASE_2026_12_21_ID)) {
    ingredients = ingredients.map((ing) => {
      if (ing.id === "ing-margarina" && ing.packagePrice === 13.5) {
        return {
          ...ing,
          name: "Margarina Qualy Tradicional c/ sal (1 kg, 80% gordura)",
          category: "Laticínios & Gorduras",
          packagePrice: 22.99,
          stockQty: Math.max(1000, ing.stockQty),
          status: "comprado",
          supplier: "Compra confirmada 21/12/2026",
          notes: "Comprada em 21/12/2026 (R$ 2,30 / 100g · 80% lipídios).",
        };
      }
      if (
        (ing.id === "ing-manteiga" || ing.id === "ing-leite-cond") &&
        ing.category === "Fazenda & Base"
      ) {
        return { ...ing, category: "Laticínios & Gorduras" };
      }
      return ing;
    });

    const existingIngIds = new Set(ingredients.map((i) => i.id));
    const missingIngredients = DEFAULT_NEUBAS_INGREDIENTS.filter(
      (item) => !existingIngIds.has(item.id)
    );
    if (missingIngredients.length > 0) {
      ingredients = [...ingredients, ...missingIngredients];
    }

    const existingRecIds = new Set(recipes.map((r) => r.id));
    const missingRecipes = DEFAULT_NEUBAS_RECIPES.filter(
      (rec) => !existingRecIds.has(rec.id)
    );
    if (missingRecipes.length > 0) {
      recipes = [...recipes, ...missingRecipes];
    }

    const existingTxIds = new Set(transactions.map((t) => t.id));
    const newConfirmedTxs = DEFAULT_FINANCE_STATE.transactions.filter(
      (t) =>
        (t.id === "tx-compra-qualy-1kg" || t.id === "tx-compra-mascavo-1kg") &&
        !existingTxIds.has(t.id)
    );
    if (newConfirmedTxs.length > 0) {
      transactions = [...newConfirmedTxs, ...transactions];
    }

    importedFlyerIds.push(NEUBAS_BASE_2026_12_21_ID);
    changed = true;
  }

  if (!importedFlyerIds.includes(NEUBAS_PACKAGING_STICKER_MIGRATION_ID)) {
    // 1) Add any new candidate packaging options without touching existing items
    const existingIngIds = new Set(ingredients.map((i) => i.id));
    const missingPackagings = DEFAULT_NEUBAS_INGREDIENTS.filter(
      (item) => !existingIngIds.has(item.id)
    );
    if (missingPackagings.length > 0) {
      ingredients = [...ingredients, ...missingPackagings];
    }

    // 2) Populate packagingIngredientId & sticker fields on existing recipes without double-counting
    const defaultRecipeById = new Map(
      DEFAULT_NEUBAS_RECIPES.map((r) => [r.id, r])
    );
    recipes = recipes.map((rec) => {
      if (rec.packagingIngredientId !== undefined && rec.stickerUnitCost !== undefined) {
        return rec;
      }
      const def = defaultRecipeById.get(rec.id);
      const chosenPkgId =
        rec.packagingIngredientId ?? def?.packagingIngredientId;
      const chosenPkgQty =
        rec.packagingQtyPerUnit ?? def?.packagingQtyPerUnit ?? 1;
      const cleanedIngredients = chosenPkgId
        ? rec.ingredients.filter((u) => u.ingredientId !== chosenPkgId)
        : rec.ingredients;
      const nextExtraPkg =
        def && rec.packagingIngredientId === undefined
          ? Math.min(rec.extraPackagingCost, def.extraPackagingCost)
          : rec.extraPackagingCost;

      return {
        ...rec,
        ingredients: cleanedIngredients,
        packagingIngredientId: chosenPkgId,
        packagingQtyPerUnit: chosenPkgId ? chosenPkgQty : rec.packagingQtyPerUnit,
        stickerUnitCost: rec.stickerUnitCost ?? def?.stickerUnitCost ?? 0.3,
        stickerQtyPerUnit: rec.stickerQtyPerUnit ?? def?.stickerQtyPerUnit ?? 1,
        extraPackagingCost: nextExtraPkg,
      };
    });

    importedFlyerIds.push(NEUBAS_PACKAGING_STICKER_MIGRATION_ID);
    changed = true;
  }

  let tripPlanner = raw.tripPlanner;
  if (
    !tripPlanner ||
    !Array.isArray(tripPlanner.destinations) ||
    tripPlanner.destinations.length === 0
  ) {
    tripPlanner = DEFAULT_TRIP_PLANNER;
    changed = true;
  }

  return {
    state: {
      ...DEFAULT_FINANCE_STATE,
      ...raw,
      ingredients,
      recipes,
      transactions,
      importedFlyerIds,
      tripPlanner,
    },
    changed,
  };
}

export function getIngredientUnitCost(item: IngredientItem): number {
  if (!item.packageSize || item.packageSize <= 0) return 0;
  return item.packagePrice / item.packageSize;
}

export interface RecipeCalculation {
  batchIngredientsCost: number;
  unitIngredientsCost: number;
  unitPackagingItemCost: number;
  unitExtraPackagingCost: number;
  unitTotalPackagingCost: number;
  unitStickerCost: number;
  unitIndirectCost: number;
  unitBaseCost: number;
  unitTotalCost: number; // CTU
  marginPercent: number;
  unitProfit: number;
  tierEntrada: { min: number; max: number };
  tierPadrao: { min: number; max: number };
  tierPremium: { min: number; max: number };
  safetyStatus: "verde" | "amarelo" | "vermelho";
  safetyMessage: string;
  possibleBatches: number | null; // null if no ingredients tracked
  possibleUnits: number | null;
  limitingIngredient: {
    name: string;
    stockQty: number;
    neededPerBatch: number;
    unit: string;
  } | null;
  selectedPackaging: {
    id: string;
    name: string;
    unitCost: number;
    qtyPerUnit: number;
    status: IngredientItem["status"];
    stockQty: number;
    unit: IngredientItem["unit"];
  } | null;
}

export function calculateRecipeMetrics(
  recipe: RecipeItem,
  ingredientMap: Map<string, IngredientItem>
): RecipeCalculation {
  const safeYield = Math.max(0.1, recipe.yieldUnits || 1);
  let batchIngredientsCost = 0;

  let minBatches: number | null = null;
  let limitingIngredient: RecipeCalculation["limitingIngredient"] = null;

  const pkgIng = recipe.packagingIngredientId
    ? ingredientMap.get(recipe.packagingIngredientId)
    : undefined;
  const pkgQtyPerUnit = Math.max(0, recipe.packagingQtyPerUnit ?? 1);

  for (const use of recipe.ingredients) {
    // Prevent double-counting if user selected the same item as dedicated packaging
    if (pkgIng && use.ingredientId === pkgIng.id) continue;
    const ing = ingredientMap.get(use.ingredientId);
    if (!ing || use.qty <= 0) continue;

    batchIngredientsCost += getIngredientUnitCost(ing) * use.qty;

    // Only count purchased / farm items for stock bottleneck; quote-only items don't block simulation
    const batchesFromThis = Math.floor(Math.max(0, ing.stockQty) / use.qty);
    if (minBatches === null || batchesFromThis < minBatches) {
      minBatches = batchesFromThis;
      limitingIngredient = {
        name: ing.name,
        stockQty: ing.stockQty,
        neededPerBatch: use.qty,
        unit: ing.unit,
      };
    }
  }

  const unitPackagingItemCost = pkgIng
    ? getIngredientUnitCost(pkgIng) * pkgQtyPerUnit
    : 0;
  const unitExtraPackagingCost = Math.max(0, recipe.extraPackagingCost || 0);
  const unitTotalPackagingCost = unitPackagingItemCost + unitExtraPackagingCost;

  const stickerUnitCost = Math.max(0, recipe.stickerUnitCost ?? 0);
  const stickerQtyPerUnit = Math.max(0, recipe.stickerQtyPerUnit ?? 0);
  const unitStickerCost = stickerUnitCost * stickerQtyPerUnit;

  // If the chosen packaging is already purchased (in stock tracking), check packaging stock bottleneck too
  if (pkgIng && pkgIng.status === "comprado" && pkgQtyPerUnit > 0) {
    const neededPerBatch = pkgQtyPerUnit * safeYield;
    if (neededPerBatch > 0) {
      const batchesFromPkg = Math.floor(
        Math.max(0, pkgIng.stockQty) / neededPerBatch
      );
      if (minBatches === null || batchesFromPkg < minBatches) {
        minBatches = batchesFromPkg;
        limitingIngredient = {
          name: pkgIng.name,
          stockQty: pkgIng.stockQty,
          neededPerBatch: Number(neededPerBatch.toFixed(2)),
          unit: pkgIng.unit,
        };
      }
    }
  }

  const unitIngredientsCost = batchIngredientsCost / safeYield;
  const indirectRate = (recipe.indirectPercent ?? (recipe.isCraftHourly ? 5 : 12)) / 100;

  let unitBaseCost: number;
  if (recipe.isCraftHourly) {
    const laborCost = (recipe.laborHours ?? 0) * (recipe.hourlyRate ?? 20);
    unitBaseCost =
      unitIngredientsCost +
      unitTotalPackagingCost +
      unitStickerCost +
      laborCost / safeYield;
  } else {
    unitBaseCost =
      unitIngredientsCost + unitTotalPackagingCost + unitStickerCost;
  }

  const unitIndirectCost = unitBaseCost * Math.max(0, indirectRate);
  const unitTotalCost = unitBaseCost + unitIndirectCost;

  const price = Math.max(0, recipe.currentPrice || 0);
  const unitProfit = price - unitTotalCost;
  const marginPercent = price > 0 ? (unitProfit / price) * 100 : 0;

  const tierEntrada = {
    min: Number((unitTotalCost * 2.5).toFixed(2)),
    max: Number((unitTotalCost * 3.0).toFixed(2)),
  };
  const tierPadrao = {
    min: Number((unitTotalCost * 3.2).toFixed(2)),
    max: Number((unitTotalCost * 3.8).toFixed(2)),
  };
  const tierPremium = {
    min: Number((unitTotalCost * 4.0).toFixed(2)),
    max: Number((unitTotalCost * 5.0).toFixed(2)),
  };

  let safetyStatus: RecipeCalculation["safetyStatus"] = "verde";
  let safetyMessage =
    "Margem saudável (≥ 68%): cobre viagem e remunera a cozinha.";

  if (marginPercent < 55) {
    safetyStatus = "vermelho";
    safetyMessage =
      "Alerta vermelho (< 55%): preço abaixo do ideal — risco de não cobrir embalagem, adesivo e os R$ 50 da viagem.";
  } else if (marginPercent < 68) {
    safetyStatus = "amarelo";
    safetyMessage =
      price <= 7
        ? "Alerta amarelo (55–67%): permitido para produto isca até R$ 7,00."
        : "Alerta amarelo (55–67%): avalie reajustar para a faixa Padrão (≥ 68%).";
  }

  return {
    batchIngredientsCost,
    unitIngredientsCost,
    unitPackagingItemCost,
    unitExtraPackagingCost,
    unitTotalPackagingCost,
    unitStickerCost,
    unitIndirectCost,
    unitBaseCost,
    unitTotalCost,
    marginPercent,
    unitProfit,
    tierEntrada,
    tierPadrao,
    tierPremium,
    safetyStatus,
    safetyMessage,
    possibleBatches: minBatches,
    possibleUnits:
      minBatches !== null ? Math.floor(minBatches * safeYield) : null,
    limitingIngredient,
    selectedPackaging: pkgIng
      ? {
          id: pkgIng.id,
          name: pkgIng.name,
          unitCost: getIngredientUnitCost(pkgIng),
          qtyPerUnit: pkgQtyPerUnit,
          status: pkgIng.status,
          stockQty: pkgIng.stockQty,
          unit: pkgIng.unit,
        }
      : null,
  };
}
