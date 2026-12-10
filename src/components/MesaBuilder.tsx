import {
  ArrowDown,
  CalendarClock,
  CheckCircle2,
  Flame,
  Gift,
  HeartHandshake,
  MapPin,
  Minus,
  Package,
  Plus,
  Shuffle,
  ShoppingBag,
  Trash2,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { formatBRL, MAX_CARD_MESSAGE_LENGTH } from "../config/neubasConfig";
import {
  BASKET_TIERS,
  CATEGORY_DISPLAY_LABELS,
  DEFAULT_PACKAGING_OPTIONS,
} from "../data/storeDefaults";
import type {
  ActiveBasketState,
  BasketTier,
  BasketTierId,
  CategoryFilter,
  DeliveryLocation,
  PackagingId,
  PackagingOption,
  Product,
} from "../types/neubas";
import { isProductAvailableForLocation } from "../utils/shippingZones";
import { ProductMedia, WickerBasketIllustration } from "./ArtisanalArtwork";
import { ChristmasHollyAccent } from "./ChristmasDecor";

const CATEGORIES: CategoryFilter[] = [
  "Todos",
  "Cookies",
  "Bolos & Bakes",
  "Patisserie",
  "Geleias & Doces de Tacho",
  "Direto da Fazenda",
  "Linha Fitness",
  "Saladas de fruta",
];

interface MesaBuilderProps {
  products: Product[];
  basket: ActiveBasketState;
  basketTiers?: BasketTier[];
  packagingOptions?: PackagingOption[];
  christmasTheme?: boolean;
  deliveryLocation: DeliveryLocation | null;
  initialCategory?: CategoryFilter;
  onSelectTier: (tierId: BasketTierId) => void;
  onAddProduct: (product: Product) => void;
  onRemoveProduct: (productId: string) => void;
  onSurpriseMe: () => void;
  onClearBasket: () => void;
  onChangePackaging: (packaging: PackagingId) => void;
  onChangeCardMessage: (msg: string) => void;
  onCommitBasketToBag: () => void;
  onOpenLocationModal: () => void;
}

export function MesaBuilder({
  products,
  basket,
  basketTiers,
  packagingOptions,
  christmasTheme = true,
  deliveryLocation,
  initialCategory = "Todos",
  onSelectTier,
  onAddProduct,
  onRemoveProduct,
  onSurpriseMe,
  onClearBasket,
  onChangePackaging,
  onChangeCardMessage,
  onCommitBasketToBag,
  onOpenLocationModal,
}: MesaBuilderProps) {
  const [activeCategory, setActiveCategory] =
    useState<CategoryFilter>(initialCategory);
  const [availabilityFilter, setAvailabilityFilter] = useState<
    "todos" | "semanal" | "encomenda"
  >("todos");
  const [dragOverTier, setDragOverTier] = useState<BasketTierId | null>(null);
  const [isDraggingProduct, setIsDraggingProduct] = useState(false);

  const activeTiers =
    basketTiers && basketTiers.length > 0 ? basketTiers : BASKET_TIERS;
  const activePackagingOptions =
    packagingOptions && packagingOptions.length > 0
      ? packagingOptions
      : DEFAULT_PACKAGING_OPTIONS;

  useEffect(() => {
    setActiveCategory(initialCategory);
  }, [initialCategory]);

  const canDesktopDrag =
    typeof window !== "undefined" &&
    window.matchMedia("(pointer: fine)").matches;

  const visibleProducts = useMemo(
    () => products.filter((p) => p.visible),
    [products]
  );

  const filteredProducts = useMemo(() => {
    return visibleProducts.filter((p) => {
      const catMatch =
        activeCategory === "Todos" || p.category === activeCategory;
      const avail = p.availability ?? "semanal";
      const availMatch =
        availabilityFilter === "todos" || avail === availabilityFilter;
      return catMatch && availMatch;
    });
  }, [visibleProducts, activeCategory, availabilityFilter]);

  const activeTier =
    activeTiers.find((t) => t.id === basket.tierId) ?? activeTiers[0];

  const selectedPackaging =
    activePackagingOptions.find((p) => p.id === basket.packaging) ??
    activePackagingOptions[0];

  const productMap = useMemo(() => {
    const map = new Map<string, Product>();
    products.forEach((p) => map.set(p.id, p));
    return map;
  }, [products]);

  const flatBasketItems = useMemo(() => {
    const arr: Product[] = [];
    Object.entries(basket.items).forEach(([id, qty]) => {
      const prod = productMap.get(id);
      if (!prod) return;
      for (let i = 0; i < qty; i++) {
        arr.push(prod);
      }
    });
    return arr;
  }, [basket.items, productMap]);

  const itemCount = flatBasketItems.length;
  const progressPct = Math.min(
    100,
    Math.round((itemCount / Math.max(1, activeTier.capacity)) * 100)
  );
  const isFull = itemCount >= activeTier.capacity;

  const subtotalBeforeDiscount = flatBasketItems.reduce(
    (sum, item) => sum + item.price,
    0
  );
  const discountAmount = Number(
    ((subtotalBeforeDiscount * activeTier.discountPercent) / 100).toFixed(2)
  );
  const packagingFee = selectedPackaging?.fee ?? 0;
  const totalBasket = Math.max(
    0,
    subtotalBeforeDiscount - discountAmount + packagingFee
  );

  const groupedLines = useMemo(() => {
    return Object.entries(basket.items)
      .filter(([, qty]) => qty > 0)
      .map(([id, qty]) => ({
        product: productMap.get(id),
        qty,
      }))
      .filter((entry): entry is { product: Product; qty: number } =>
        Boolean(entry.product)
      );
  }, [basket.items, productMap]);

  const handleDropOnTier = (tierId: BasketTierId, e: React.DragEvent) => {
    e.preventDefault();
    setDragOverTier(null);
    setIsDraggingProduct(false);
    const prodId = e.dataTransfer.getData("text/neubas-product-id");
    const prod = productMap.get(prodId);
    if (!prod || !isProductAvailableForLocation(prod, deliveryLocation)) return;
    if (tierId !== basket.tierId) {
      onSelectTier(tierId);
    }
    onAddProduct(prod);
  };

  const scrollToSummary = () => {
    document
      .getElementById("resumo-cesta")
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const showPinheirosLocalBanner =
    deliveryLocation &&
    deliveryLocation.zone !== "pinheiros" &&
    (activeCategory === "Saladas de fruta" ||
      activeCategory === "Direto da Fazenda" ||
      activeCategory === "Patisserie");

  return (
    <div className="pb-6 space-y-5">
      {/* Header */}
      <header className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold text-[#1E5631]">
            Passo a passo fácil · Pacotes, potes e bolos artesanais
          </p>
          <h2 className="font-display font-extrabold text-[26px] sm:text-3xl leading-tight text-[#432724]">
            Monte sua Cesta
          </h2>
          <p className="text-sm sm:text-base text-[#432724]/80 mt-1 leading-relaxed max-w-2xl">
            Escolha o tamanho da cesta abaixo, toque em{" "}
            <strong className="text-[#B81D38]">“+ Adicionar”</strong> nos pacotes e potes que quiser e role a tela para baixo para finalizar.
          </p>
        </div>
        {christmasTheme && (
          <ChristmasHollyAccent className="w-16 h-10 shrink-0 hidden sm:block" />
        )}
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_400px] gap-6 lg:items-start">
        {/* Left Column: Basket Tiers + Filters + Sweets Grid */}
        <div className="space-y-5 min-w-0">
          {/* Dynamic Selectable Wicker Baskets */}
          <section aria-label="Escolha o tamanho da cesta" className="space-y-2">
            <p className="text-sm font-bold text-[#432724]">
              1. Escolha o tamanho da sua cesta:
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3.5">
              {activeTiers.map((tier) => {
                const isSelected = tier.id === activeTier.id;
                const isOver = dragOverTier === tier.id;
                return (
                  <button
                    key={tier.id}
                    type="button"
                    onClick={() => onSelectTier(tier.id)}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragOverTier(tier.id);
                    }}
                    onDragLeave={() => setDragOverTier(null)}
                    onDrop={(e) => handleDropOnTier(tier.id, e)}
                    className={`relative flex flex-col items-center justify-between p-3 sm:p-3.5 rounded-2xl text-center transition-all active-press ${
                      isSelected
                        ? "border-2 border-[#B81D38] bg-[#FFF9F9] shadow-neubas"
                        : "border border-[#E7DCD6] bg-white hover:bg-[#FDFBF8] shadow-neubas-sm"
                    } ${
                      isOver
                        ? "scale-[1.03] bg-[#F2F8F4] border-[#1E5631]"
                        : ""
                    }`}
                  >
                    <WickerBasketIllustration
                      capacity={tier.capacity}
                      items={isSelected ? flatBasketItems : []}
                      compact
                      isDropActive={isOver}
                    />

                    <div className="mt-1.5 w-full">
                      <div
                        className={`font-display font-extrabold text-base sm:text-lg leading-tight ${
                          isSelected ? "text-[#B81D38]" : "text-[#432724]"
                        }`}
                      >
                        {tier.name}
                      </div>
                      <div className="text-xs font-medium text-[#432724]/70 mt-0.5 tabular-nums">
                        até {tier.capacity} itens
                      </div>
                      <div
                        className={`mt-1 text-xs font-bold ${
                          tier.discountPercent > 0
                            ? "text-[#1E5631]"
                            : "text-[#432724]/65"
                        }`}
                      >
                        {tier.discountPercent > 0
                          ? `${tier.discountPercent}% off`
                          : "Sem mínimo"}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {isDraggingProduct && (
              <p className="text-center text-xs font-bold text-[#B81D38] mt-2">
                Solte o item sobre uma das cestas ou no painel ao lado para adicionar
              </p>
            )}
          </section>

          {/* Compact Mobile Quick Status Strip with Intuitive Scroll Cue */}
          <section
            aria-label="Resumo rápido da cesta ativa"
            onDragOver={(e) => {
              e.preventDefault();
              setDragOverTier(activeTier.id);
            }}
            onDragLeave={() => setDragOverTier(null)}
            onDrop={(e) => handleDropOnTier(activeTier.id, e)}
            className={`lg:hidden rounded-2xl border border-[#E7DCD6] bg-[#FDFBF8] p-3.5 shadow-neubas-sm transition-colors ${
              dragOverTier === activeTier.id ? "ring-2 ring-[#B81D38]/40" : ""
            }`}
          >
            <div className="flex items-center justify-between gap-2 mb-2">
              <div>
                <span className="font-display font-extrabold text-base text-[#432724]">
                  Cesta {activeTier.name}
                </span>
                <span className="text-xs font-bold text-[#432724]/70 ml-2 tabular-nums">
                  {itemCount} de {activeTier.capacity} itens
                </span>
              </div>
              <span className="font-display font-extrabold text-lg text-[#B81D38] tabular-nums">
                {formatBRL(totalBasket)}
              </span>
            </div>

            <div className="h-2.5 w-full rounded-full bg-white border border-[#E7DCD6] overflow-hidden">
              <div
                className="h-full transition-[width] duration-200"
                style={{
                  width: `${progressPct}%`,
                  backgroundColor: isFull ? "#1E5631" : "#B81D38",
                }}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 mt-3">
              <button
                type="button"
                onClick={onSurpriseMe}
                disabled={isFull}
                className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#FDF2DA] text-[#432724] border border-[#C89B3C]/50 active-press text-xs font-bold flex items-center gap-1.5 disabled:opacity-45 whitespace-nowrap"
              >
                <Shuffle className="w-4 h-4 text-[#9A6B16]" />
                <span>Preencher por mim</span>
              </button>

              <button
                type="button"
                onClick={scrollToSummary}
                className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#1E5631] text-white active-press text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
              >
                <span>Ir ao resumo</span>
                <ArrowDown className="w-3.5 h-3.5" />
              </button>

              {itemCount > 0 && (
                <button
                  type="button"
                  onClick={onClearBasket}
                  className="min-h-[42px] px-3 py-2 rounded-xl bg-white text-[#432724] border border-[#E7DCD6] active-press text-xs font-bold flex items-center gap-1 whitespace-nowrap"
                  aria-label="Esvaziar cesta"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Limpar</span>
                </button>
              )}
            </div>
          </section>

          {/* Category Filter Buttons + Weekly vs Seasonal Toggle */}
          <section aria-label="Filtrar doces por categoria" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-bold text-[#432724]">
                2. Escolha os sabores por categoria:
              </p>

              <div className="inline-flex rounded-xl border border-[#E7DCD6] bg-[#FDFBF8] p-1 gap-1">
                {(
                  [
                    { id: "todos", label: "Todos" },
                    { id: "semanal", label: "Pronta entrega" },
                    { id: "encomenda", label: "Sob encomenda" },
                  ] as const
                ).map((opt) => {
                  const active = availabilityFilter === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setAvailabilityFilter(opt.id)}
                      className={`min-h-[34px] px-2.5 rounded-lg text-xs font-bold transition-colors ${
                        active
                          ? opt.id === "encomenda"
                            ? "bg-[#C89B3C] text-white"
                            : "bg-[#1E5631] text-white"
                          : "text-[#432724]/75 hover:text-[#432724]"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div
              data-horizontal-scroll="true"
              className="flex gap-2 overflow-x-auto pb-1 -mx-4 px-4 sm:mx-0 sm:px-0 sm:flex-wrap no-scrollbar swipe-scroll-x"
            >
              {CATEGORIES.map((cat) => {
                const active = activeCategory === cat;
                const displayLabel =
                  cat === "Todos"
                    ? "Todos"
                    : CATEGORY_DISPLAY_LABELS[cat] ?? cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setActiveCategory(cat)}
                    className={`min-h-[44px] px-4 py-2 rounded-xl border text-sm font-bold whitespace-nowrap shrink-0 transition-colors active-press ${
                      active
                        ? "bg-[#B81D38] text-white border-[#B81D38] shadow-neubas-sm"
                        : "bg-white text-[#432724] border-[#E7DCD6] hover:bg-[#FDFBF8]"
                    }`}
                  >
                    {displayLabel}
                  </button>
                );
              })}
            </div>

            {/* Pack vs Single-Unit Clarity Strip */}
            <div className="rounded-xl bg-[#FDFBF8] border border-[#E7DCD6] px-3.5 py-2.5 text-xs text-[#432724]/80 leading-relaxed">
              <strong className="text-[#432724]">Como são vendidos:</strong>{" "}
              Cookies, biscoitos, brownies e doces vêm em{" "}
              <strong>pacotinhos, potes ou bolos inteiros</strong> (sempre mais de uma porção por embalagem). Apenas o{" "}
              <strong>leite de vaca fresco</strong> e as{" "}
              <strong>saladas de fruta</strong> são unitários.
            </div>
          </section>

          {/* Linha Fitness & Restrições Alimentares Callout */}
          {(activeCategory === "Todos" || activeCategory === "Linha Fitness") && (
            <section
              aria-label="Linha Fitness e Restrições Alimentares"
              className="rounded-2xl border border-[#1E5631]/25 bg-[#F2F8F4] p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3"
            >
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#1E5631] flex items-center justify-center shrink-0 text-white">
                  <HeartHandshake className="w-5 h-5" />
                </div>
                <div className="space-y-0.5">
                  <h3 className="font-display font-extrabold text-base text-[#432724]">
                    Linha Fitness &amp; Restrições Alimentares
                  </h3>
                  <p className="text-xs sm:text-sm text-[#432724]/80 leading-snug">
                    Opções <strong>zero açúcar (aptas para diabéticos)</strong>,{" "}
                    <strong>sem glúten</strong> e receitas leves para quem faz dieta sem abrir mão do sabor.
                  </p>
                </div>
              </div>

              {activeCategory !== "Linha Fitness" && (
                <button
                  type="button"
                  onClick={() => setActiveCategory("Linha Fitness")}
                  className="min-h-[44px] px-4 rounded-xl bg-white border border-[#1E5631]/35 shadow-neubas-sm active-press text-xs font-extrabold text-[#1E5631] whitespace-nowrap shrink-0"
                >
                  Ver Linha Fitness
                </button>
              )}
            </section>
          )}

          {/* Local/Fair-only info banner when viewing fresh/cold items for out-of-town shipping */}
          {showPinheirosLocalBanner &&
            deliveryLocation &&
            deliveryLocation.shippingService !== "feira_evento" && (
              <div className="rounded-2xl border border-[#B81D38]/35 bg-[#FFF9F9] p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-sm text-[#432724]">
                <div className="flex items-start gap-2.5">
                  <MapPin className="w-5 h-5 text-[#B81D38] shrink-0 mt-0.5" />
                  <p>
                    Itens frescos e gelados (saladas de fruta, sobremesas de colher e leite da fazenda) ficam disponíveis para{" "}
                    <strong>Pinheiros - ES</strong> (entrega, loja ou Balneário) ou{" "}
                    <strong>compra presencial em feiras e eventos</strong>. Para envio em{" "}
                    <strong>{deliveryLocation.city}</strong>, você pode pedir todos os nossos Biscoitos, Cookies, Bolos, Geleias, Doces de Tacho e Linha Fitness com frete a calcular após o pedido!
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onOpenLocationModal}
                  className="min-h-[42px] px-3.5 rounded-xl bg-white border border-[#E7DCD6] text-xs font-bold whitespace-nowrap shrink-0"
                >
                  Trocar local / feira
                </button>
              </div>
            )}

          {/* Sweets Selection Grid */}
          <section aria-label="Sabores disponíveis no cardápio">
            {filteredProducts.length === 0 ? (
              <div className="rounded-2xl border border-[#E7DCD6] bg-[#FDFBF8] p-6 text-center space-y-2">
                <p className="font-display font-extrabold text-base text-[#432724]">
                  Nenhum sabor encontrado neste filtro.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setActiveCategory("Todos");
                    setAvailabilityFilter("todos");
                  }}
                  className="min-h-[42px] px-4 rounded-xl bg-[#B81D38] text-white text-xs font-bold"
                >
                  Mostrar todo o cardápio
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3.5">
                {filteredProducts.map((product) => {
                  const qty = basket.items[product.id] ?? 0;
                  const available = isProductAvailableForLocation(
                    product,
                    deliveryLocation
                  );
                  const isEncomenda = product.availability === "encomenda";

                  return (
                    <article
                      key={product.id}
                      draggable={canDesktopDrag && available}
                      onDragStart={(e) => {
                        if (!canDesktopDrag || !available) return;
                        e.dataTransfer.setData(
                          "text/neubas-product-id",
                          product.id
                        );
                        setIsDraggingProduct(true);
                      }}
                      onDragEnd={() => {
                        setIsDraggingProduct(false);
                        setDragOverTier(null);
                      }}
                      className={`flex flex-col rounded-2xl border border-[#E7DCD6] bg-white shadow-neubas-sm overflow-hidden transition-shadow hover:shadow-neubas ${
                        available ? "" : "opacity-80"
                      }`}
                    >
                      <button
                        type="button"
                        disabled={!available}
                        onClick={() => onAddProduct(product)}
                        className="relative aspect-[4/3] w-full overflow-hidden border-b border-[#E7DCD6] bg-[#FDFBF8] text-left group cursor-pointer disabled:cursor-not-allowed"
                        aria-label={
                          available
                            ? `Adicionar ${product.name} à cesta`
                            : `${product.name} disponível em Pinheiros - ES ou feiras e eventos`
                        }
                      >
                        <ProductMedia
                          product={product}
                          imgClassName="w-full h-full object-cover transition-transform duration-200 group-hover:scale-105"
                        />
                        {qty > 0 && (
                          <span className="absolute top-2.5 right-2.5 min-w-[30px] h-[30px] px-2 rounded-lg bg-[#B81D38] text-white font-display font-extrabold text-sm tabular-nums flex items-center justify-center shadow-neubas-sm">
                            {qty}
                          </span>
                        )}
                      </button>

                      <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-1.5 text-[11px] font-bold">
                            <span
                              className={
                                isEncomenda
                                  ? "text-[#9A6B16] inline-flex items-center gap-1"
                                  : "text-[#1E5631] inline-flex items-center gap-1"
                              }
                            >
                              {isEncomenda ? (
                                <>
                                  <CalendarClock className="w-3.5 h-3.5 shrink-0" />
                                  <span>Sazonal · Sob encomenda</span>
                                </>
                              ) : (
                                <>
                                  <Flame className="w-3.5 h-3.5 shrink-0" />
                                  <span>Fornada da semana</span>
                                </>
                              )}
                            </span>
                          </div>

                          <h3 className="font-display font-extrabold text-base leading-snug text-[#432724]">
                            {product.name}
                          </h3>

                          {(product.unitLabel || product.weight) && (
                            <p className="text-xs font-semibold text-[#5A2A45]">
                              {product.unitLabel || product.weight}
                              {product.unitLabel &&
                              product.weight &&
                              !product.unitLabel.includes(product.weight)
                                ? ` · ${product.weight}`
                                : ""}
                            </p>
                          )}

                          {product.dietaryInfo && (
                            <p className="text-xs font-extrabold text-[#1E5631]">
                              {product.dietaryInfo}
                            </p>
                          )}

                          <p className="text-xs text-[#432724]/75 line-clamp-2 leading-relaxed">
                            {product.description}
                          </p>
                        </div>

                        <div className="space-y-2 pt-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-display font-extrabold text-lg text-[#432724] tabular-nums">
                              {formatBRL(product.price)}
                            </span>
                            {qty > 0 && (
                              <span className="text-xs font-bold text-[#B81D38] tabular-nums">
                                {qty} na cesta
                              </span>
                            )}
                          </div>

                          {!available ? (
                            <div className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#FDFBF8] border border-[#E7DCD6] text-xs font-bold text-[#5A2A45] flex items-center justify-center gap-1.5 text-center">
                              <MapPin className="w-3.5 h-3.5 shrink-0" />
                              <span>Exclusivo Pinheiros - ES / Feiras</span>
                            </div>
                          ) : qty === 0 ? (
                            <button
                              type="button"
                              onClick={() => onAddProduct(product)}
                              className="w-full min-h-[44px] px-3 rounded-xl bg-[#B81D38] hover:bg-[#9E172F] text-white shadow-neubas-sm active-press text-sm font-extrabold flex items-center justify-center gap-1.5"
                            >
                              <Plus className="w-4 h-4 stroke-[2.75]" />
                              <span>Adicionar</span>
                            </button>
                          ) : (
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => onRemoveProduct(product.id)}
                                aria-label={`Remover item ${product.name}`}
                                className="w-11 h-11 rounded-xl bg-white text-[#432724] border border-[#D8C9C1] active-press flex items-center justify-center shrink-0"
                              >
                                <Minus className="w-4 h-4 stroke-[2.75]" />
                              </button>
                              <span className="flex-1 text-center font-display font-extrabold text-base tabular-nums text-[#432724]">
                                {qty}
                              </span>
                              <button
                                type="button"
                                onClick={() => onAddProduct(product)}
                                aria-label={`Adicionar mais ${product.name}`}
                                className="w-11 h-11 rounded-xl bg-[#B81D38] text-white active-press flex items-center justify-center shrink-0"
                              >
                                <Plus className="w-4 h-4 stroke-[2.75]" />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}

            {/* Mobile scroll cue to summary panel right below */}
            <div className="lg:hidden mt-4 flex justify-center">
              <button
                type="button"
                onClick={scrollToSummary}
                className="min-h-[44px] px-4 rounded-xl bg-[#F2F8F4] border border-[#1E5631]/25 text-xs font-bold text-[#1E5631] inline-flex items-center gap-1.5 active-press"
              >
                <span>Role para baixo ou toque aqui para ver o resumo da cesta</span>
                <ArrowDown className="w-4 h-4" />
              </button>
            </div>
          </section>
        </div>

        {/* Right Column: Sticky Active Basket Panel with Crystal-Clear Numbered Steps */}
        <section
          id="resumo-cesta"
          aria-label="Resumo e finalização da cesta"
          onDragOver={(e) => {
            e.preventDefault();
            setDragOverTier(activeTier.id);
          }}
          onDragLeave={() => setDragOverTier(null)}
          onDrop={(e) => handleDropOnTier(activeTier.id, e)}
          className={`lg:sticky lg:top-[84px] rounded-2xl border-2 border-[#B81D38]/25 bg-white p-4 sm:p-5 shadow-neubas-lg space-y-4 transition-colors scroll-mt-24 ${
            dragOverTier === activeTier.id ? "ring-4 ring-[#B81D38]/30" : ""
          }`}
        >
          <div className="flex items-center justify-between border-b border-[#E7DCD6] pb-3">
            <div>
              <p className="text-xs font-bold text-[#1E5631]">
                Sua cesta personalizada
              </p>
              <h3 className="font-display font-extrabold text-xl text-[#432724]">
                Cesta {activeTier.name} · {itemCount}/{activeTier.capacity}
              </h3>
            </div>
            {activeTier.discountPercent > 0 && (
              <span className="font-display font-extrabold text-sm text-[#1E5631] tabular-nums">
                {activeTier.discountPercent}% off
              </span>
            )}
          </div>

          {/* Progress & Quick Actions inside Panel */}
          <div className="space-y-2.5">
            <div className="h-2.5 w-full rounded-full bg-[#FDFBF8] border border-[#E7DCD6] overflow-hidden">
              <div
                className="h-full transition-[width] duration-200"
                style={{
                  width: `${progressPct}%`,
                  backgroundColor: isFull ? "#1E5631" : "#B81D38",
                }}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={onSurpriseMe}
                disabled={isFull}
                className="min-h-[42px] px-3 py-1.5 rounded-xl bg-[#FDF2DA] text-[#432724] border border-[#C89B3C]/50 active-press text-xs font-bold flex items-center gap-1.5 disabled:opacity-45 whitespace-nowrap"
              >
                <Shuffle className="w-3.5 h-3.5 text-[#9A6B16]" />
                <span>Preencher por mim</span>
              </button>

              {itemCount > 0 && (
                <button
                  type="button"
                  onClick={onClearBasket}
                  className="min-h-[42px] px-3 py-1.5 rounded-xl bg-white text-[#432724] border border-[#E7DCD6] active-press text-xs font-bold flex items-center gap-1 whitespace-nowrap"
                  aria-label="Esvaziar cesta"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Esvaziar</span>
                </button>
              )}
            </div>
          </div>

          {/* Basket Visual Showcase */}
          <div className="flex justify-center py-1 bg-[#FDFBF8] rounded-xl border border-[#E7DCD6]">
            <WickerBasketIllustration
              capacity={activeTier.capacity}
              items={flatBasketItems}
              isDropActive={dragOverTier === activeTier.id}
            />
          </div>

          {/* Itemized list inside basket */}
          {groupedLines.length === 0 ? (
            <div className="text-center py-4 px-3 rounded-xl bg-[#FDFBF8] border border-dashed border-[#D8C9C1]">
              <p className="text-sm font-bold text-[#432724]">
                Sua cesta ainda está vazia.
              </p>
              <p className="text-xs text-[#432724]/75 mt-1 leading-relaxed">
                Toque no botão vermelho <strong>“+ Adicionar”</strong> nos sabores acima, ou toque em “Preencher por mim”.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-[#E7DCD6] max-h-[240px] overflow-y-auto pr-0.5">
              {groupedLines.map(({ product, qty }) => (
                <li
                  key={product.id}
                  className="py-2.5 flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-11 h-11 rounded-xl border border-[#E7DCD6] overflow-hidden shrink-0 bg-[#FDFBF8]">
                      <ProductMedia product={product} />
                    </div>
                    <div className="min-w-0">
                      <p className="font-bold text-sm text-[#432724] truncate">
                        {product.name}
                      </p>
                      <p className="text-xs text-[#432724]/70 tabular-nums truncate">
                        {formatBRL(product.price)}
                        {product.unitLabel ? ` · ${product.unitLabel}` : ""}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onRemoveProduct(product.id)}
                      aria-label={`Diminuir ${product.name}`}
                      className="w-10 h-10 rounded-xl bg-white border border-[#D8C9C1] active-press flex items-center justify-center"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <span className="w-6 text-center font-display font-extrabold text-sm tabular-nums">
                      {qty}
                    </span>
                    <button
                      type="button"
                      onClick={() => onAddProduct(product)}
                      aria-label={`Aumentar ${product.name}`}
                      className="w-10 h-10 rounded-xl bg-[#B81D38] text-white active-press flex items-center justify-center"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}

          {/* Step 1: Dynamic Packaging Selection */}
          <div className="space-y-2 pt-1">
            <p className="font-display font-extrabold text-sm text-[#432724]">
              Passo 1: Escolha a embalagem (toque para marcar)
            </p>
            <div className="grid grid-cols-1 gap-2">
              {activePackagingOptions.map((pack) => {
                const isSelected = selectedPackaging?.id === pack.id;
                return (
                  <button
                    key={pack.id}
                    type="button"
                    onClick={() => onChangePackaging(pack.id)}
                    aria-pressed={isSelected}
                    className={`min-h-[58px] p-3.5 rounded-xl border-2 flex items-center justify-between gap-2.5 text-left transition-colors ${
                      isSelected
                        ? "border-[#B81D38] bg-[#B81D38]/6 shadow-neubas-sm"
                        : "border-[#E7DCD6] bg-white hover:bg-[#FDFBF8]"
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      {pack.fee > 0 ? (
                        <Gift className="w-5 h-5 text-[#B81D38] shrink-0 mt-0.5" />
                      ) : (
                        <Package className="w-5 h-5 text-[#C89B3C] shrink-0 mt-0.5" />
                      )}
                      <div>
                        <div className="font-bold text-sm text-[#432724] flex items-center gap-1.5 flex-wrap">
                          <span>{pack.name}</span>
                          {isSelected && (
                            <span className="text-xs font-extrabold text-[#B81D38] inline-flex items-center gap-0.5">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Selecionada
                            </span>
                          )}
                        </div>
                        {pack.description && (
                          <div className="text-xs text-[#432724]/70">
                            {pack.description}
                          </div>
                        )}
                      </div>
                    </div>
                    <span
                      className={`font-display font-extrabold text-sm tabular-nums shrink-0 ${
                        pack.fee > 0 ? "text-[#B81D38]" : "text-[#1E5631]"
                      }`}
                    >
                      {pack.fee === 0 ? "Grátis" : `+ ${formatBRL(pack.fee)}`}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 2: Gift Card Note */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="neubas-card-note"
                className="font-display font-extrabold text-sm text-[#432724]"
              >
                Passo 2: Quer mandar um recado no cartão?
              </label>
              <span className="text-xs text-[#432724]/60 tabular-nums">
                {basket.cardMessage.length}/{MAX_CARD_MESSAGE_LENGTH}
              </span>
            </div>
            <p className="text-xs text-[#432724]/75">
              Opcional: escreva sua mensagem abaixo. Se não quiser cartão, é só deixar em branco.
            </p>
            <textarea
              id="neubas-card-note"
              rows={2}
              maxLength={MAX_CARD_MESSAGE_LENGTH}
              value={basket.cardMessage}
              onChange={(e) => onChangeCardMessage(e.target.value)}
              placeholder="Ex.: Feliz Natal! Com muito carinho para você!"
              className="w-full rounded-xl border border-[#D8C9C1] bg-[#FDFBF8] px-3 py-2.5 text-sm text-[#432724] placeholder:text-[#432724]/45 resize-none"
            />
          </div>

          {/* Pricing Breakdown */}
          <div className="rounded-xl bg-[#FDFBF8] border border-[#E7DCD6] p-3.5 space-y-1.5 text-sm">
            <div className="flex justify-between text-[#432724]/80">
              <span>Itens ({itemCount})</span>
              <span className="tabular-nums font-medium">
                {formatBRL(subtotalBeforeDiscount)}
              </span>
            </div>
            {activeTier.discountPercent > 0 && (
              <div className="flex justify-between text-[#1E5631] font-semibold">
                <span>
                  Desconto Cesta {activeTier.name} ({activeTier.discountPercent}%)
                </span>
                <span className="tabular-nums">− {formatBRL(discountAmount)}</span>
              </div>
            )}
            <div className="flex justify-between text-[#432724]/80">
              <span>Embalagem ({selectedPackaging?.name ?? "Padrão"})</span>
              <span className="tabular-nums font-medium">
                {packagingFee === 0 ? "Grátis" : formatBRL(packagingFee)}
              </span>
            </div>
            <div className="flex justify-between items-baseline border-t border-[#E7DCD6] pt-2 mt-1">
              <span className="font-display font-extrabold text-base text-[#432724]">
                Total da cesta
              </span>
              <span className="font-display font-extrabold text-xl text-[#B81D38] tabular-nums">
                {formatBRL(totalBasket)}
              </span>
            </div>
          </div>

          {/* Step 3: Commit Basket CTA */}
          <button
            type="button"
            onClick={onCommitBasketToBag}
            disabled={itemCount === 0}
            className="w-full min-h-[54px] px-4 py-3 rounded-2xl bg-[#B81D38] hover:bg-[#9E172F] disabled:opacity-45 text-white shadow-neubas active-press font-display font-extrabold text-base flex items-center justify-center gap-2"
          >
            <ShoppingBag className="w-5 h-5" />
            <span>Finalizar esta cesta · {formatBRL(totalBasket)}</span>
          </button>
        </section>
      </div>
    </div>
  );
}
