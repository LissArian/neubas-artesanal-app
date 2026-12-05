import { Gift, Minus, Package, Plus, Shuffle, ShoppingBag, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import {
  formatBRL,
  GIFT_PACKAGING_FEE,
  MAX_CARD_MESSAGE_LENGTH,
} from "../config/neubasConfig";
import { BASKET_TIERS } from "../data/initialProducts";
import type {
  ActiveBasketState,
  BasketTierId,
  CategoryFilter,
  PackagingId,
  Product,
} from "../types/neubas";
import { ProductMedia, WickerBasketIllustration } from "./ArtisanalArtwork";

const CATEGORIES: CategoryFilter[] = [
  "Todos",
  "Cookies",
  "Bolos & Bakes",
  "Patisserie",
  "Saladas de fruta",
];

interface MesaBuilderProps {
  products: Product[];
  basket: ActiveBasketState;
  onSelectTier: (tierId: BasketTierId) => void;
  onAddProduct: (product: Product) => void;
  onRemoveProduct: (productId: string) => void;
  onSurpriseMe: () => void;
  onClearBasket: () => void;
  onChangePackaging: (packaging: PackagingId) => void;
  onChangeCardMessage: (msg: string) => void;
  onCommitBasketToBag: () => void;
}

export function MesaBuilder({
  products,
  basket,
  onSelectTier,
  onAddProduct,
  onRemoveProduct,
  onSurpriseMe,
  onClearBasket,
  onChangePackaging,
  onChangeCardMessage,
  onCommitBasketToBag,
}: MesaBuilderProps) {
  const [activeCategory, setActiveCategory] = useState<CategoryFilter>("Todos");
  const [dragOverTier, setDragOverTier] = useState<BasketTierId | null>(null);
  const [isDraggingProduct, setIsDraggingProduct] = useState(false);
  const canDesktopDrag =
    typeof window !== "undefined" &&
    window.matchMedia("(pointer: fine)").matches;

  const visibleProducts = useMemo(
    () => products.filter((p) => p.visible),
    [products]
  );

  const filteredProducts = useMemo(() => {
    if (activeCategory === "Todos") return visibleProducts;
    return visibleProducts.filter((p) => p.category === activeCategory);
  }, [visibleProducts, activeCategory]);

  const activeTier =
    BASKET_TIERS.find((t) => t.id === basket.tierId) ?? BASKET_TIERS[0];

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
  const progressPct = Math.min(100, Math.round((itemCount / activeTier.capacity) * 100));
  const isFull = itemCount >= activeTier.capacity;

  const subtotalBeforeDiscount = flatBasketItems.reduce(
    (sum, item) => sum + item.price,
    0
  );
  const discountAmount = Number(
    ((subtotalBeforeDiscount * activeTier.discountPercent) / 100).toFixed(2)
  );
  const packagingFee = basket.packaging === "presente" ? GIFT_PACKAGING_FEE : 0;
  const totalBasket = Math.max(0, subtotalBeforeDiscount - discountAmount + packagingFee);

  const groupedLines = useMemo(() => {
    return Object.entries(basket.items)
      .filter(([, qty]) => qty > 0)
      .map(([id, qty]) => ({
        product: productMap.get(id),
        qty,
      }))
      .filter((entry): entry is { product: Product; qty: number } => Boolean(entry.product));
  }, [basket.items, productMap]);

  const handleDropOnTier = (tierId: BasketTierId, e: React.DragEvent) => {
    e.preventDefault();
    setDragOverTier(null);
    setIsDraggingProduct(false);
    const prodId = e.dataTransfer.getData("text/neubas-product-id");
    const prod = productMap.get(prodId);
    if (!prod) return;
    if (tierId !== basket.tierId) {
      onSelectTier(tierId);
    }
    onAddProduct(prod);
  };

  return (
    <div className="pb-6 space-y-5">
      {/* Header */}
      <header>
        <p className="text-xs font-medium text-[#5A2A45]">Montador artesanal</p>
        <h2 className="font-display font-extrabold text-[26px] sm:text-3xl leading-tight text-[#3b1f1c]">
          A Mesa da Neubas
        </h2>
        <p className="text-sm text-[#3b1f1c]/80 mt-1 leading-relaxed max-w-2xl">
          Escolha o tamanho da cesta e toque nos doces para montar. No computador, você também pode arrastar cada doce direto para a cesta.
        </p>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_390px] gap-6 lg:items-start">
        {/* Left Column: Basket Tiers + Filters + Sweets Grid */}
        <div className="space-y-5 min-w-0">
          {/* 3 Selectable Wicker Baskets */}
          <section aria-label="Escolha o tamanho da cesta">
            <div className="grid grid-cols-3 gap-2.5 sm:gap-3.5">
              {BASKET_TIERS.map((tier) => {
                const isSelected = tier.id === basket.tierId;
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
                    className={`relative flex flex-col items-center justify-between p-2.5 sm:p-3.5 rounded-2xl text-center transition-all active-press ${
                      isSelected
                        ? "border-[1.5px] border-[#B3243F] bg-[#FBF1DE] shadow-[0_3px_0_#B3243F]"
                        : "border border-[#3b1f1c]/25 bg-white/85 hover:bg-[#FBF1DE]/80 shadow-xs opacity-90"
                    } ${isOver ? "scale-[1.03] bg-[#E98A7B]/25 border-[#B3243F]" : ""}`}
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
                          isSelected ? "text-[#B3243F]" : "text-[#3b1f1c]"
                        }`}
                      >
                        {tier.name}
                      </div>
                      <div className="text-[11px] sm:text-xs font-medium text-[#3b1f1c]/75 mt-0.5 tabular-nums">
                        {tier.capacity} itens
                      </div>
                      <div
                        className={`mt-1 text-[11px] sm:text-xs font-bold ${
                          tier.discountPercent > 0 ? "text-[#B3243F]" : "text-[#5A2A45]/80"
                        }`}
                      >
                        {tier.discountPercent > 0 ? `${tier.discountPercent}% off` : "Sem mínimo"}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {isDraggingProduct && (
              <p className="text-center text-xs font-bold text-[#B3243F] mt-2">
                Solte o doce sobre uma das cestas ou no painel ao lado para adicionar
              </p>
            )}
          </section>

          {/* Compact Mobile Quick Status Strip (hidden on lg where full panel sits side-by-side) */}
          <section
            aria-label="Resumo rápido da cesta ativa"
            onDragOver={(e) => {
              e.preventDefault();
              setDragOverTier(activeTier.id);
            }}
            onDragLeave={() => setDragOverTier(null)}
            onDrop={(e) => handleDropOnTier(activeTier.id, e)}
            className={`lg:hidden rounded-2xl border-[2.5px] border-[#3b1f1c] bg-[#FBF1DE] p-3.5 shadow-neubas transition-colors ${
              dragOverTier === activeTier.id ? "bg-[#E98A7B]/20" : ""
            }`}
          >
            <div className="flex items-center justify-between gap-2 mb-2">
              <div>
                <span className="font-display font-extrabold text-base text-[#3b1f1c]">
                  Cesta {activeTier.name}
                </span>
                <span className="text-xs text-[#3b1f1c]/70 ml-2 tabular-nums">
                  {itemCount} de {activeTier.capacity} itens
                </span>
              </div>
              <span className="font-display font-extrabold text-base text-[#B3243F] tabular-nums">
                {formatBRL(totalBasket)}
              </span>
            </div>

            <div className="h-3 w-full rounded-full bg-white border-2 border-[#3b1f1c] overflow-hidden">
              <div
                className="h-full transition-[width] duration-200"
                style={{
                  width: `${progressPct}%`,
                  backgroundColor: isFull ? "#A9C93A" : "#B3243F",
                }}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 mt-2.5">
              <button
                type="button"
                onClick={onSurpriseMe}
                disabled={isFull}
                className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#F28C28] text-[#3b1f1c] border-2 border-[#3b1f1c] shadow-neubas-sm active-press text-xs font-bold flex items-center gap-1.5 disabled:opacity-45 whitespace-nowrap"
              >
                <Shuffle className="w-3.5 h-3.5" />
                <span>Surpreenda-me: preencher por mim</span>
              </button>

              {itemCount > 0 && (
                <button
                  type="button"
                  onClick={onClearBasket}
                  className="min-h-[40px] px-2.5 py-1.5 rounded-xl bg-white text-[#3b1f1c] border-2 border-[#3b1f1c] active-press text-xs font-bold flex items-center gap-1 whitespace-nowrap"
                  aria-label="Esvaziar cesta"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Esvaziar</span>
                </button>
              )}
            </div>
          </section>

          {/* Category Filter Buttons */}
          <section aria-label="Filtrar doces por categoria">
            <div
              data-horizontal-scroll="true"
              className="flex gap-2 overflow-x-auto pb-1 -mx-4 px-4 sm:mx-0 sm:px-0 sm:flex-wrap no-scrollbar swipe-scroll-x"
            >
              {CATEGORIES.map((cat) => {
                const active = activeCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setActiveCategory(cat)}
                    className={`min-h-[42px] px-3.5 py-2 rounded-xl border-2 border-[#3b1f1c] text-xs font-bold whitespace-nowrap shrink-0 transition-colors active-press ${
                      active
                        ? "bg-[#B3243F] text-[#FBF1DE] shadow-neubas-sm"
                        : "bg-[#FBF1DE] text-[#3b1f1c] hover:bg-white"
                    }`}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>
          </section>

          {/* Sweets Selection Grid */}
          <section aria-label="Doces disponíveis na mesa">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-3.5">
          {filteredProducts.map((product) => {
            const qty = basket.items[product.id] ?? 0;
            return (
              <article
                key={product.id}
                draggable={canDesktopDrag}
                onDragStart={(e) => {
                  if (!canDesktopDrag) return;
                  e.dataTransfer.setData("text/neubas-product-id", product.id);
                  setIsDraggingProduct(true);
                }}
                onDragEnd={() => {
                  setIsDraggingProduct(false);
                  setDragOverTier(null);
                }}
                className="flex flex-col rounded-2xl border-[2.5px] border-[#3b1f1c] bg-[#FBF1DE] shadow-neubas overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => onAddProduct(product)}
                  className="relative aspect-[4/3] w-full overflow-hidden border-b-2 border-[#3b1f1c] bg-[#FBF1DE] text-left group cursor-pointer"
                  aria-label={`Adicionar ${product.name} à cesta`}
                >
                  <ProductMedia
                    product={product}
                    imgClassName="w-full h-full object-cover transition-transform duration-200 group-hover:scale-105"
                  />
                  {qty > 0 && (
                    <span className="absolute top-2 right-2 min-w-[26px] h-[26px] px-1.5 rounded-lg bg-[#B3243F] text-[#FBF1DE] border-2 border-[#3b1f1c] font-display font-extrabold text-xs tabular-nums flex items-center justify-center shadow-neubas-sm">
                      {qty}
                    </span>
                  )}
                </button>

                <div className="p-2.5 flex-1 flex flex-col justify-between gap-2">
                  <div>
                    <p className="text-[11px] text-[#5A2A45] font-medium truncate">
                      {product.category}
                      {product.weight ? ` · ${product.weight}` : ""}
                    </p>
                    <h3 className="font-display font-extrabold text-sm leading-snug text-[#3b1f1c] mt-0.5 line-clamp-2">
                      {product.name}
                    </h3>
                    <p className="text-[11px] text-[#3b1f1c]/75 mt-1 line-clamp-2 leading-snug">
                      {product.description}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-1 pt-1">
                    <span className="font-display font-extrabold text-base text-[#3b1f1c] tabular-nums">
                      {formatBRL(product.price)}
                    </span>

                    {qty === 0 ? (
                      <button
                        type="button"
                        onClick={() => onAddProduct(product)}
                        className="min-h-[40px] px-3 rounded-xl bg-[#B3243F] text-[#FBF1DE] border-2 border-[#3b1f1c] shadow-neubas-sm active-press text-xs font-bold flex items-center gap-1 whitespace-nowrap"
                      >
                        <Plus className="w-3.5 h-3.5 stroke-[2.75]" />
                        <span>Por</span>
                      </button>
                    ) : (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onRemoveProduct(product.id)}
                          aria-label={`Remover uma unidade de ${product.name}`}
                          className="w-9 h-9 rounded-lg bg-white text-[#3b1f1c] border-2 border-[#3b1f1c] active-press flex items-center justify-center"
                        >
                          <Minus className="w-3.5 h-3.5 stroke-[2.75]" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onAddProduct(product)}
                          aria-label={`Adicionar mais uma unidade de ${product.name}`}
                          className="w-9 h-9 rounded-lg bg-[#B3243F] text-[#FBF1DE] border-2 border-[#3b1f1c] active-press flex items-center justify-center"
                        >
                          <Plus className="w-3.5 h-3.5 stroke-[2.75]" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
            </div>
          </section>
        </div>

        {/* Right Column: Sticky Active Basket Panel */}
        <section
          aria-label="Painel da cesta ativa"
          onDragOver={(e) => {
            e.preventDefault();
            setDragOverTier(activeTier.id);
          }}
          onDragLeave={() => setDragOverTier(null)}
          onDrop={(e) => handleDropOnTier(activeTier.id, e)}
          className={`lg:sticky lg:top-[76px] rounded-2xl border-[3px] border-[#3b1f1c] bg-white p-4 shadow-neubas-lg space-y-4 transition-colors ${
            dragOverTier === activeTier.id ? "ring-4 ring-[#B3243F]/40" : ""
          }`}
        >
          <div className="flex items-center justify-between border-b-2 border-[#3b1f1c]/15 pb-3">
            <div>
              <p className="text-xs font-medium text-[#5A2A45]">Sua cesta personalizada</p>
              <h3 className="font-display font-extrabold text-xl text-[#3b1f1c]">
                Cesta {activeTier.name} · {itemCount}/{activeTier.capacity}
              </h3>
            </div>
            {activeTier.discountPercent > 0 && (
              <span className="font-display font-extrabold text-sm text-[#B3243F] tabular-nums">
                {activeTier.discountPercent}% off
              </span>
            )}
          </div>

          {/* Progress & Quick Actions inside Panel */}
          <div className="space-y-2.5">
            <div className="h-3 w-full rounded-full bg-[#FBF1DE] border-2 border-[#3b1f1c] overflow-hidden">
              <div
                className="h-full transition-[width] duration-200"
                style={{
                  width: `${progressPct}%`,
                  backgroundColor: isFull ? "#A9C93A" : "#B3243F",
                }}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={onSurpriseMe}
                disabled={isFull}
                className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#F28C28] text-[#3b1f1c] border-2 border-[#3b1f1c] shadow-neubas-sm active-press text-xs font-bold flex items-center gap-1.5 disabled:opacity-45 whitespace-nowrap"
              >
                <Shuffle className="w-3.5 h-3.5" />
                <span>Surpreenda-me: preencher por mim</span>
              </button>

              {itemCount > 0 && (
                <button
                  type="button"
                  onClick={onClearBasket}
                  className="min-h-[40px] px-2.5 py-1.5 rounded-xl bg-[#FBF1DE] text-[#3b1f1c] border-2 border-[#3b1f1c] active-press text-xs font-bold flex items-center gap-1 whitespace-nowrap"
                  aria-label="Esvaziar cesta"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Esvaziar</span>
                </button>
              )}
            </div>
          </div>

          {/* Basket Visual Showcase */}
          <div className="flex justify-center py-1 bg-gingham-fine rounded-xl border-2 border-[#3b1f1c]/25">
            <WickerBasketIllustration
              capacity={activeTier.capacity}
              items={flatBasketItems}
              isDropActive={dragOverTier === activeTier.id}
            />
          </div>

          {/* Itemized list inside basket */}
          {groupedLines.length === 0 ? (
            <div className="text-center py-4 px-3 rounded-xl bg-[#FBF1DE] border-2 border-dashed border-[#3b1f1c]/40">
              <p className="text-sm font-medium text-[#3b1f1c]">
                Sua cesta ainda está vazia.
              </p>
              <p className="text-xs text-[#3b1f1c]/70 mt-1">
                Toque ou arraste doces para cá, ou use “Surpreenda-me” para preencher automaticamente.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-[#3b1f1c]/15 max-h-[240px] overflow-y-auto pr-0.5">
              {groupedLines.map(({ product, qty }) => (
                <li
                  key={product.id}
                  className="py-2.5 flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-11 h-11 rounded-xl border-2 border-[#3b1f1c] overflow-hidden shrink-0 bg-[#FBF1DE]">
                      <ProductMedia product={product} />
                    </div>
                    <div className="min-w-0">
                      <p className="font-bold text-sm text-[#3b1f1c] truncate">
                        {product.name}
                      </p>
                      <p className="text-xs text-[#3b1f1c]/70 tabular-nums">
                        {formatBRL(product.price)} cada
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onRemoveProduct(product.id)}
                      aria-label={`Diminuir ${product.name}`}
                      className="w-10 h-10 rounded-xl bg-[#FBF1DE] border-2 border-[#3b1f1c] active-press flex items-center justify-center"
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
                      className="w-10 h-10 rounded-xl bg-[#B3243F] text-[#FBF1DE] border-2 border-[#3b1f1c] active-press flex items-center justify-center"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}

          {/* Packaging Selection */}
          <div className="space-y-2 pt-1">
            <p className="font-display font-extrabold text-sm text-[#3b1f1c]">
              Embalagem da cesta
            </p>
            <div className="grid grid-cols-1 gap-2">
              <button
                type="button"
                onClick={() => onChangePackaging("kraft")}
                className={`min-h-[52px] p-3 rounded-xl border-2 border-[#3b1f1c] flex items-center justify-between gap-2 text-left transition-colors ${
                  basket.packaging === "kraft"
                    ? "bg-[#FBF1DE] shadow-neubas-sm"
                    : "bg-white hover:bg-[#FBF1DE]/50"
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Package className="w-5 h-5 text-[#C98A4B] shrink-0" />
                  <div>
                    <div className="font-bold text-sm text-[#3b1f1c]">Caixa kraft</div>
                    <div className="text-xs text-[#3b1f1c]/70">
                      Papel seda creme e selo artesanal Neubas
                    </div>
                  </div>
                </div>
                <span className="font-display font-extrabold text-sm tabular-nums shrink-0">
                  R$ 0
                </span>
              </button>

              <button
                type="button"
                onClick={() => onChangePackaging("presente")}
                className={`min-h-[52px] p-3 rounded-xl border-2 border-[#3b1f1c] flex items-center justify-between gap-2 text-left transition-colors ${
                  basket.packaging === "presente"
                    ? "bg-[#FBF1DE] shadow-neubas-sm"
                    : "bg-white hover:bg-[#FBF1DE]/50"
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Gift className="w-5 h-5 text-[#B3243F] shrink-0" />
                  <div>
                    <div className="font-bold text-sm text-[#3b1f1c]">
                      Caixa presente com laço e cartão
                    </div>
                    <div className="text-xs text-[#3b1f1c]/70">
                      Fita morango de gorgurão e cartão impresso
                    </div>
                  </div>
                </div>
                <span className="font-display font-extrabold text-sm text-[#B3243F] tabular-nums shrink-0">
                  + {formatBRL(GIFT_PACKAGING_FEE)}
                </span>
              </button>
            </div>
          </div>

          {/* Gift Card Note */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="neubas-card-note"
                className="font-display font-extrabold text-sm text-[#3b1f1c]"
              >
                Recado para o cartão (opcional)
              </label>
              <span className="text-xs text-[#3b1f1c]/65 tabular-nums">
                {basket.cardMessage.length}/{MAX_CARD_MESSAGE_LENGTH}
              </span>
            </div>
            <textarea
              id="neubas-card-note"
              rows={2}
              maxLength={MAX_CARD_MESSAGE_LENGTH}
              value={basket.cardMessage}
              onChange={(e) => onChangeCardMessage(e.target.value)}
              placeholder="Escreva uma dedicatória carinhosa para acompanhar sua cesta..."
              className="w-full rounded-xl border-2 border-[#3b1f1c] bg-[#FBF1DE]/60 px-3 py-2.5 text-sm text-[#3b1f1c] placeholder:text-[#3b1f1c]/45 resize-none"
            />
          </div>

          {/* Pricing Breakdown */}
          <div className="rounded-xl bg-[#FBF1DE] border-2 border-[#3b1f1c] p-3.5 space-y-1.5 text-sm">
            <div className="flex justify-between text-[#3b1f1c]/80">
              <span>Doces ({itemCount})</span>
              <span className="tabular-nums font-medium">
                {formatBRL(subtotalBeforeDiscount)}
              </span>
            </div>
            {activeTier.discountPercent > 0 && (
              <div className="flex justify-between text-[#B3243F] font-medium">
                <span>Desconto Cesta {activeTier.name} ({activeTier.discountPercent}%)</span>
                <span className="tabular-nums">− {formatBRL(discountAmount)}</span>
              </div>
            )}
            <div className="flex justify-between text-[#3b1f1c]/80">
              <span>Embalagem</span>
              <span className="tabular-nums font-medium">
                {packagingFee === 0 ? "Grátis" : formatBRL(packagingFee)}
              </span>
            </div>
            <div className="flex justify-between items-baseline border-t-2 border-[#3b1f1c]/15 pt-2 mt-1">
              <span className="font-display font-extrabold text-base text-[#3b1f1c]">
                Total da cesta
              </span>
              <span className="font-display font-extrabold text-xl text-[#B3243F] tabular-nums">
                {formatBRL(totalBasket)}
              </span>
            </div>
          </div>

          {/* Commit Basket CTA */}
          <button
            type="button"
            onClick={onCommitBasketToBag}
            disabled={itemCount === 0}
            className="w-full min-h-[50px] px-4 py-3 rounded-2xl bg-[#B3243F] hover:bg-[#9c1d35] disabled:opacity-45 text-[#FBF1DE] border-[2.5px] border-[#3b1f1c] shadow-neubas active-press font-display font-extrabold text-base flex items-center justify-center gap-2"
          >
            <ShoppingBag className="w-5 h-5" />
            <span>Colocar cesta na sacola · {formatBRL(totalBasket)}</span>
          </button>
        </section>
      </div>
    </div>
  );
}
