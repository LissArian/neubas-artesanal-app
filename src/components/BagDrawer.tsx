import {
  ArrowRight,
  Gift,
  Minus,
  Package,
  Plus,
  ShoppingBag,
  Trash2,
  Truck,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  formatBRL,
  FREE_SHIPPING_THRESHOLD,
  GIFT_PACKAGING_FEE,
  MAX_CARD_MESSAGE_LENGTH,
  STANDARD_SHIPPING_FEE,
} from "../config/neubasConfig";
import type {
  ActiveBasketState,
  BagItem,
  BasketTier,
  PackagingId,
  Product,
} from "../types/neubas";

export interface LiveBasketPreview {
  tier: BasketTier;
  basket: ActiveBasketState;
  lines: { product: Product; qty: number }[];
  itemCount: number;
  subtotalBeforeDiscount: number;
  discountAmount: number;
  packagingFee: number;
  total: number;
}

interface BagDrawerProps {
  isOpen: boolean;
  items: BagItem[];
  liveBasket: LiveBasketPreview | null;
  onClose: () => void;
  onUpdateQty: (itemId: string, delta: number) => void;
  onRemoveItem: (itemId: string) => void;
  onAddBasketProduct: (product: Product) => void;
  onRemoveBasketProduct: (productId: string) => void;
  onClearActiveBasket: () => void;
  onChangeBasketPackaging: (packaging: PackagingId) => void;
  onChangeBasketCardMessage: (msg: string) => void;
  onCommitAndStartAnotherBasket: () => void;
  onProceedToCheckout: () => void;
  onGoToMesa: () => void;
}

export function calculateBagTotals(items: BagItem[], extraBasketTotal = 0) {
  const savedSubtotal = items.reduce(
    (sum, item) => sum + item.unitPrice * item.quantity,
    0
  );
  const subtotal = Number((savedSubtotal + extraBasketTotal).toFixed(2));
  const hasClub = items.some((i) => i.type === "club" || i.freeShippingEligible);
  const isEmpty = items.length === 0 && extraBasketTotal <= 0;
  const freeShippingUnlocked =
    !isEmpty && (hasClub || subtotal >= FREE_SHIPPING_THRESHOLD);
  const shipping = isEmpty ? 0 : freeShippingUnlocked ? 0 : STANDARD_SHIPPING_FEE;
  const remainingForFreeShipping = hasClub
    ? 0
    : Math.max(0, FREE_SHIPPING_THRESHOLD - subtotal);
  const total = Number((subtotal + shipping).toFixed(2));
  const progressPct = hasClub
    ? 100
    : Math.min(100, Math.round((subtotal / FREE_SHIPPING_THRESHOLD) * 100));

  return {
    subtotal,
    shipping,
    total,
    hasClub,
    freeShippingUnlocked,
    remainingForFreeShipping,
    progressPct,
  };
}

export function BagDrawer({
  isOpen,
  items,
  liveBasket,
  onClose,
  onUpdateQty,
  onRemoveItem,
  onAddBasketProduct,
  onRemoveBasketProduct,
  onClearActiveBasket,
  onChangeBasketPackaging,
  onChangeBasketCardMessage,
  onCommitAndStartAnotherBasket,
  onProceedToCheckout,
  onGoToMesa,
}: BagDrawerProps) {
  const [dragOffsetX, setDragOffsetX] = useState(0);
  const [isDraggingDrawer, setIsDraggingDrawer] = useState(false);
  const touchStartRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const swipeAxisRef = useRef<"x" | "y" | null>(null);

  // Lock background page scroll while the drawer is open on Android/iOS
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
      setDragOffsetX(0);
      setIsDraggingDrawer(false);
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const hasLiveBasket = Boolean(liveBasket && liveBasket.itemCount > 0);
  const liveBasketTotal = hasLiveBasket && liveBasket ? liveBasket.total : 0;
  const hasAnyContent = items.length > 0 || hasLiveBasket;

  const {
    subtotal,
    shipping,
    total,
    hasClub,
    freeShippingUnlocked,
    remainingForFreeShipping,
    progressPct,
  } = calculateBagTotals(items, liveBasketTotal);

  const handleTouchStart = (e: React.TouchEvent<HTMLElement>) => {
    const t = e.touches[0];
    if (!t) return;
    touchStartRef.current = { x: t.clientX, y: t.clientY, time: Date.now() };
    swipeAxisRef.current = null;
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLElement>) => {
    const origin = touchStartRef.current;
    const t = e.touches[0];
    if (!origin || !t) return;

    const dx = t.clientX - origin.x;
    const dy = t.clientY - origin.y;

    if (!swipeAxisRef.current) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      swipeAxisRef.current = Math.abs(dx) > Math.abs(dy) * 1.2 ? "x" : "y";
    }

    if (swipeAxisRef.current === "x" && dx > 0) {
      setIsDraggingDrawer(true);
      setDragOffsetX(dx);
    }
  };

  const handleTouchEnd = () => {
    const origin = touchStartRef.current;
    const elapsed = origin ? Math.max(1, Date.now() - origin.time) : 1000;
    const velocity = dragOffsetX / elapsed;
    const shouldClose = dragOffsetX > 85 || (dragOffsetX > 36 && velocity > 0.35);

    touchStartRef.current = null;
    swipeAxisRef.current = null;
    setIsDraggingDrawer(false);
    setDragOffsetX(0);

    if (shouldClose) {
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#3b1f1c]/55 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Sua sacola Neubas"
      onClick={onClose}
    >
      <aside
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        style={{
          transform: dragOffsetX > 0 ? `translateX(${dragOffsetX}px)` : undefined,
          transition: isDraggingDrawer
            ? "none"
            : "transform 220ms cubic-bezier(0.16, 1, 0.3, 1)",
        }}
        className="w-full max-w-[450px] h-full bg-[#FBF1DE] border-l-[3px] border-[#3b1f1c] flex flex-col shadow-2xl overscroll-contain"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drawer Header */}
        <div className="px-4 py-3.5 safe-top bg-[#FBF1DE] border-b-[2.5px] border-[#3b1f1c] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShoppingBag className="w-5 h-5 text-[#B3243F]" />
            <h2 className="font-display font-extrabold text-xl text-[#3b1f1c]">
              Sua Sacola
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar sacola"
            className="w-10 h-10 rounded-xl bg-white border-2 border-[#3b1f1c] active-press flex items-center justify-center text-[#3b1f1c]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Free Shipping Progress Bar */}
        <div className="px-4 py-3 bg-white border-b-2 border-[#3b1f1c]/15 space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold text-[#3b1f1c]">
            <Truck className="w-4 h-4 text-[#B3243F] shrink-0" />
            {hasClub ? (
              <span className="text-[#5A2A45]">
                Frete grátis garantido pelo seu Club Neubas!
              </span>
            ) : freeShippingUnlocked ? (
              <span className="text-[#3b1f1c]">
                Você ganhou frete grátis neste pedido!
              </span>
            ) : (
              <span>
                Faltam{" "}
                <strong className="text-[#B3243F] tabular-nums">
                  {formatBRL(remainingForFreeShipping)}
                </strong>{" "}
                para frete grátis (acima de {formatBRL(FREE_SHIPPING_THRESHOLD)})
              </span>
            )}
          </div>
          <div className="h-2.5 w-full rounded-full bg-[#FBF1DE] border-2 border-[#3b1f1c] overflow-hidden">
            <div
              className="h-full transition-[width] duration-200"
              style={{
                width: `${progressPct}%`,
                backgroundColor: freeShippingUnlocked ? "#A9C93A" : "#B3243F",
              }}
            />
          </div>
        </div>

        {/* Scrollable Items */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
          {!hasAnyContent ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-4 py-10 space-y-3">
              <div className="w-16 h-16 rounded-2xl bg-white border-[2.5px] border-[#3b1f1c] shadow-neubas flex items-center justify-center">
                <ShoppingBag className="w-8 h-8 text-[#B3243F]" />
              </div>
              <h3 className="font-display font-extrabold text-lg text-[#3b1f1c]">
                Sua sacola está vazia
              </h3>
              <p className="text-sm text-[#3b1f1c]/75 max-w-[260px]">
                Monte uma cesta fresquinha na Mesa da Neubas ou escolha um plano do Club com frete grátis.
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onGoToMesa();
                }}
                className="min-h-[46px] px-5 py-2.5 rounded-xl bg-[#B3243F] text-[#FBF1DE] border-2 border-[#3b1f1c] shadow-neubas-sm active-press font-display font-extrabold text-sm"
              >
                Montar minha cesta
              </button>
            </div>
          ) : (
            <>
              {/* Live Active Basket directly inside Sacola */}
              {hasLiveBasket && liveBasket && (
                <article className="rounded-2xl border-[2.5px] border-[#B3243F] bg-white p-3.5 shadow-neubas-sm space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-[11px] font-bold text-[#B3243F]">
                        Cesta atual · {liveBasket.itemCount}/{liveBasket.tier.capacity} doces
                        {liveBasket.tier.discountPercent > 0
                          ? ` · ${liveBasket.tier.discountPercent}% off`
                          : ""}
                      </p>
                      <h3 className="font-display font-extrabold text-base text-[#3b1f1c] leading-snug">
                        Cesta {liveBasket.tier.name}
                      </h3>
                    </div>

                    <button
                      type="button"
                      onClick={onClearActiveBasket}
                      aria-label="Esvaziar cesta atual"
                      className="w-9 h-9 rounded-lg hover:bg-[#FBF1DE] text-[#3b1f1c]/70 hover:text-[#B3243F] flex items-center justify-center shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Sweets inside active basket */}
                  <ul className="divide-y divide-[#3b1f1c]/12 rounded-xl bg-[#FBF1DE]/65 border border-[#3b1f1c]/20 px-2.5">
                    {liveBasket.lines.map(({ product, qty }) => (
                      <li
                        key={product.id}
                        className="py-2 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-[#3b1f1c] truncate">
                            {product.name}
                          </p>
                          <p className="text-[11px] text-[#3b1f1c]/70 tabular-nums">
                            {formatBRL(product.price)} cada
                          </p>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => onRemoveBasketProduct(product.id)}
                            aria-label={`Diminuir ${product.name}`}
                            className="w-8 h-8 rounded-lg bg-white border border-[#3b1f1c] active-press flex items-center justify-center"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="w-5 text-center font-display font-extrabold text-xs tabular-nums">
                            {qty}
                          </span>
                          <button
                            type="button"
                            onClick={() => onAddBasketProduct(product)}
                            aria-label={`Aumentar ${product.name}`}
                            className="w-8 h-8 rounded-lg bg-[#B3243F] text-[#FBF1DE] border border-[#3b1f1c] active-press flex items-center justify-center"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>

                  {/* Compact Packaging Toggle right in Sacola */}
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => onChangeBasketPackaging("kraft")}
                      className={`min-h-[42px] px-2.5 py-1.5 rounded-xl border text-left text-[11px] flex items-center gap-1.5 transition-colors ${
                        liveBasket.basket.packaging === "kraft"
                          ? "border-[#B3243F] bg-[#FBF1DE] font-bold text-[#3b1f1c]"
                          : "border-[#3b1f1c]/25 bg-white text-[#3b1f1c]/75"
                      }`}
                    >
                      <Package className="w-3.5 h-3.5 text-[#C98A4B] shrink-0" />
                      <span className="truncate">Kraft (R$ 0)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangeBasketPackaging("presente")}
                      className={`min-h-[42px] px-2.5 py-1.5 rounded-xl border text-left text-[11px] flex items-center gap-1.5 transition-colors ${
                        liveBasket.basket.packaging === "presente"
                          ? "border-[#B3243F] bg-[#FBF1DE] font-bold text-[#3b1f1c]"
                          : "border-[#3b1f1c]/25 bg-white text-[#3b1f1c]/75"
                      }`}
                    >
                      <Gift className="w-3.5 h-3.5 text-[#B3243F] shrink-0" />
                      <span className="truncate">
                        Presente (+{formatBRL(GIFT_PACKAGING_FEE)})
                      </span>
                    </button>
                  </div>

                  {/* Quick Card Message Input */}
                  <div>
                    <input
                      type="text"
                      maxLength={MAX_CARD_MESSAGE_LENGTH}
                      value={liveBasket.basket.cardMessage}
                      onChange={(e) => onChangeBasketCardMessage(e.target.value)}
                      placeholder="Recado para o cartão (opcional, até 140 car.)"
                      className="w-full min-h-[38px] rounded-xl border border-[#3b1f1c]/35 bg-[#FBF1DE]/50 px-2.5 text-xs text-[#3b1f1c] placeholder:text-[#3b1f1c]/45"
                    />
                  </div>

                  <div className="flex items-center justify-between pt-1 border-t border-[#3b1f1c]/15">
                    <button
                      type="button"
                      onClick={onCommitAndStartAnotherBasket}
                      className="text-[11px] font-bold text-[#5A2A45] hover:underline"
                    >
                      + Montar outra cesta
                    </button>
                    <div className="text-right">
                      {liveBasket.discountAmount > 0 && (
                        <span className="text-[11px] text-[#B3243F] mr-2 tabular-nums">
                          −{formatBRL(liveBasket.discountAmount)}
                        </span>
                      )}
                      <span className="font-display font-extrabold text-base text-[#B3243F] tabular-nums">
                        {formatBRL(liveBasket.total)}
                      </span>
                    </div>
                  </div>
                </article>
              )}

              {/* Saved Baskets & Club Plans */}
              {items.map((item) => (
                <article
                  key={item.id}
                  className="rounded-2xl border-[2px] border-[#3b1f1c] bg-white p-3.5 shadow-neubas-sm space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold text-[#5A2A45]">
                        {item.type === "club"
                          ? "Assinatura mensal · Frete grátis"
                          : item.type === "basket"
                          ? "Cesta fechada"
                          : "Doce avulso"}
                      </p>
                      <h3 className="font-display font-extrabold text-base text-[#3b1f1c] leading-snug">
                        {item.title}
                      </h3>
                      <p className="text-xs text-[#3b1f1c]/75 mt-0.5">{item.subtitle}</p>
                    </div>

                    <button
                      type="button"
                      onClick={() => onRemoveItem(item.id)}
                      aria-label={`Remover ${item.title}`}
                      className="w-9 h-9 rounded-lg hover:bg-[#FBF1DE] text-[#3b1f1c]/70 hover:text-[#B3243F] flex items-center justify-center shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  {item.basketDetails && (
                    <div className="rounded-xl bg-[#FBF1DE] border border-[#3b1f1c]/20 p-2.5 text-xs text-[#3b1f1c]/85 space-y-1">
                      <p className="leading-snug">
                        {item.basketDetails.lines
                          .map((l) => `${l.qty}x ${l.name}`)
                          .join(" · ")}
                      </p>
                      <p className="text-[11px] text-[#5A2A45] font-medium">
                        Embalagem: {item.basketDetails.packagingLabel}
                        {item.basketDetails.discountPercent > 0
                          ? ` · ${item.basketDetails.discountPercent}% off aplicado`
                          : ""}
                      </p>
                      {item.basketDetails.cardMessage && (
                        <p className="text-[11px] italic text-[#3b1f1c]">
                          Cartão: “{item.basketDetails.cardMessage}”
                        </p>
                      )}
                    </div>
                  )}

                  <div className="flex items-center justify-between pt-1">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onUpdateQty(item.id, -1)}
                        aria-label={`Diminuir quantidade de ${item.title}`}
                        className="w-9 h-9 rounded-lg bg-[#FBF1DE] border-2 border-[#3b1f1c] active-press flex items-center justify-center"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="w-7 text-center font-display font-extrabold text-sm tabular-nums">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => onUpdateQty(item.id, 1)}
                        aria-label={`Aumentar quantidade de ${item.title}`}
                        className="w-9 h-9 rounded-lg bg-[#FBF1DE] border-2 border-[#3b1f1c] active-press flex items-center justify-center"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <span className="font-display font-extrabold text-base text-[#B3243F] tabular-nums">
                      {formatBRL(item.unitPrice * item.quantity)}
                    </span>
                  </div>
                </article>
              ))}
            </>
          )}
        </div>

        {/* Sticky Drawer Footer */}
        {hasAnyContent && (
          <div className="p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] bg-white border-t-[2.5px] border-[#3b1f1c] space-y-3">
            <div className="space-y-1 text-sm">
              <div className="flex justify-between text-[#3b1f1c]/80">
                <span>Subtotal</span>
                <span className="tabular-nums font-medium">{formatBRL(subtotal)}</span>
              </div>
              <div className="flex justify-between text-[#3b1f1c]/80">
                <span>Frete</span>
                <span className="tabular-nums font-bold text-[#3b1f1c]">
                  {shipping === 0 ? "Grátis" : formatBRL(shipping)}
                </span>
              </div>
              <div className="flex justify-between items-baseline pt-1.5 border-t border-[#3b1f1c]/15">
                <span className="font-display font-extrabold text-base text-[#3b1f1c]">
                  Total
                </span>
                <span className="font-display font-extrabold text-2xl text-[#B3243F] tabular-nums">
                  {formatBRL(total)}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={onProceedToCheckout}
              className="w-full min-h-[50px] px-4 py-3 rounded-2xl bg-[#B3243F] hover:bg-[#9c1d35] text-[#FBF1DE] border-[2.5px] border-[#3b1f1c] shadow-neubas active-press font-display font-extrabold text-base flex items-center justify-center gap-2"
            >
              <span>Finalizar pedido</span>
              <ArrowRight className="w-5 h-5" />
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}
