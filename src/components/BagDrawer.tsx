import {
  ArrowRight,
  CheckCircle2,
  Gift,
  MapPin,
  Minus,
  Package,
  Plus,
  ShoppingBag,
  Trash2,
  Truck,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { formatBRL, MAX_CARD_MESSAGE_LENGTH } from "../config/neubasConfig";
import { DEFAULT_PACKAGING_OPTIONS } from "../data/storeDefaults";
import type {
  ActiveBasketState,
  BagItem,
  BasketTier,
  DeliveryLocation,
  PackagingId,
  PackagingOption,
  Product,
  ShippingConfig,
} from "../types/neubas";
import {
  getSelectedShippingOption,
  getShippingOptionsForLocation,
  MIN_ORDER_FOR_DELIVERY,
  selectLocationShippingService,
} from "../utils/shippingZones";

export interface LiveBasketPreview {
  tier: BasketTier;
  basket: ActiveBasketState;
  lines: { product: Product; qty: number }[];
  itemCount: number;
  subtotalBeforeDiscount: number;
  discountAmount: number;
  packagingFee: number;
  packagingLabel: string;
  total: number;
}

interface BagDrawerProps {
  isOpen: boolean;
  items: BagItem[];
  liveBasket: LiveBasketPreview | null;
  deliveryLocation: DeliveryLocation | null;
  packagingOptions?: PackagingOption[];
  shippingConfig?: ShippingConfig;
  onSelectLocation?: (loc: DeliveryLocation) => void;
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
  onOpenLocationModal: () => void;
}

export function calculateBagTotals(
  items: BagItem[],
  extraBasketTotal = 0,
  deliveryLocation?: DeliveryLocation | null,
  shippingConfig?: ShippingConfig
) {
  const savedSubtotal = items.reduce(
    (sum, item) => sum + item.unitPrice * item.quantity,
    0
  );
  const subtotal = Number((savedSubtotal + extraBasketTotal).toFixed(2));
  const hasClub = items.some((i) => i.type === "club" || i.freeShippingEligible);

  const rawSelectedOption = getSelectedShippingOption(
    deliveryLocation,
    shippingConfig
  );
  const deliveryLockedByMinOrder =
    !hasClub &&
    rawSelectedOption.id === "cajazeiras_entrega" &&
    subtotal < MIN_ORDER_FOR_DELIVERY;
  const missingForDelivery = Math.max(
    0,
    Number((MIN_ORDER_FOR_DELIVERY - subtotal).toFixed(2))
  );

  // If local delivery is locked by the R$ 50 minimum, fall back cleanly to free store pickup
  const selectedOption =
    deliveryLockedByMinOrder && deliveryLocation
      ? getShippingOptionsForLocation(deliveryLocation, shippingConfig).find(
          (o) => o.id === "cajazeiras_loja"
        ) ?? rawSelectedOption
      : rawSelectedOption;

  const shippingQuotePending = !hasClub && selectedOption.quoteAfterOrder;
  const shipping =
    hasClub || shippingQuotePending ? 0 : Number(selectedOption.fee.toFixed(2));
  const total = Number((subtotal + shipping).toFixed(2));

  return {
    subtotal,
    shipping,
    total,
    hasClub,
    shippingQuotePending,
    deliveryLockedByMinOrder,
    missingForDelivery,
    requiresAddress: selectedOption.requiresAddress,
    shippingDisplayLabel: hasClub
      ? "Grátis (Club Neubas)"
      : shippingQuotePending
        ? "Frete a combinar"
        : shipping === 0
          ? "Grátis (retirada na loja)"
          : formatBRL(shipping),
    shippingMethodLabel: selectedOption.methodLabel,
  };
}

export function BagDrawer({
  isOpen,
  items,
  liveBasket,
  deliveryLocation,
  packagingOptions,
  shippingConfig,
  onSelectLocation,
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
  onOpenLocationModal,
}: BagDrawerProps) {
  const [dragOffsetX, setDragOffsetX] = useState(0);
  const [isDraggingDrawer, setIsDraggingDrawer] = useState(false);
  const touchStartRef = useRef<{ x: number; y: number; time: number } | null>(
    null
  );
  const swipeAxisRef = useRef<"x" | "y" | null>(null);

  const activePackagingOptions =
    packagingOptions && packagingOptions.length > 0
      ? packagingOptions
      : DEFAULT_PACKAGING_OPTIONS;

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
    shippingQuotePending,
    missingForDelivery,
    shippingDisplayLabel,
    shippingMethodLabel,
  } = calculateBagTotals(items, liveBasketTotal, deliveryLocation, shippingConfig);

  const deliveryOptions = deliveryLocation
    ? getShippingOptionsForLocation(deliveryLocation, shippingConfig)
    : [];
  const rawSelectedOption = getSelectedShippingOption(deliveryLocation, shippingConfig);
  const deliveryAllowed = hasClub || subtotal >= MIN_ORDER_FOR_DELIVERY;
  const selectedOption =
    !deliveryAllowed && rawSelectedOption.id === "cajazeiras_entrega"
      ? deliveryOptions.find((o) => o.id === "cajazeiras_loja") ?? rawSelectedOption
      : rawSelectedOption;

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
    const shouldClose =
      dragOffsetX > 85 || (dragOffsetX > 36 && velocity > 0.35);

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
      className="fixed inset-0 z-50 flex justify-end bg-[#432724]/45 backdrop-blur-[2px]"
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
        className="w-full max-w-[460px] h-full bg-white border-l border-[#E7DCD6] flex flex-col shadow-2xl overscroll-contain"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drawer Header */}
        <div className="px-4 py-3.5 safe-top bg-[#FDFBF8] border-b border-[#E7DCD6] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShoppingBag className="w-5 h-5 text-[#B81D38]" />
            <h2 className="font-display font-extrabold text-xl text-[#432724]">
              Sua Cesta &amp; Sacola
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar sacola"
            className="w-11 h-11 rounded-xl bg-white border border-[#E7DCD6] active-press flex items-center justify-center text-[#432724]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Regional Delivery & Mode Switcher */}
        <div className="px-4 py-3 bg-[#F2F8F4] border-b border-[#1E5631]/15 space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-bold text-[#432724] truncate">
              <MapPin className="w-4 h-4 text-[#B81D38] shrink-0" />
              <span className="truncate">
                {deliveryLocation
                  ? `${deliveryLocation.city}${
                      deliveryLocation.uf ? ` - ${deliveryLocation.uf}` : ""
                    }${deliveryLocation.cep ? ` (${deliveryLocation.cep})` : ""}`
                  : "Informe sua cidade ou CEP"}
              </span>
            </span>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenLocationModal();
              }}
              className="text-xs font-extrabold text-[#B81D38] underline whitespace-nowrap shrink-0"
            >
              {deliveryLocation ? "Trocar local" : "Escolher local"}
            </button>
          </div>

          <div className="flex items-start gap-2 text-xs font-bold text-[#432724]">
            <Truck className="w-4 h-4 text-[#1E5631] shrink-0 mt-0.5" />
            {hasClub ? (
              <span className="text-[#1E5631]">
                Frete grátis garantido pelo seu Club Neubas!
              </span>
            ) : shippingQuotePending ? (
              <span className="text-[#432724]/90 leading-snug">
                Frete a combinar após finalizar o pedido.
              </span>
            ) : shipping === 0 ? (
              <span className="text-[#1E5631]">
                Retirada grátis na loja (com agendamento).
              </span>
            ) : (
              <span className="text-[#432724]">
                {selectedOption.name} ·{" "}
                <strong className="text-[#1E5631] tabular-nums">
                  {formatBRL(shipping)}
                </strong>
              </span>
            )}
          </div>

          {/* Quick Delivery / Pickup Mode Switcher */}
          {deliveryLocation &&
            deliveryOptions.length > 1 &&
            onSelectLocation && (
              <div className="pt-1 space-y-1.5">
                <div className="flex flex-wrap gap-1.5">
                  {deliveryOptions.map((opt) => {
                    const isMinLocked =
                      opt.id === "cajazeiras_entrega" && !deliveryAllowed;
                    const active = !isMinLocked && selectedOption.id === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={isMinLocked}
                        onClick={() => {
                          if (isMinLocked) return;
                          onSelectLocation(
                            selectLocationShippingService(
                              deliveryLocation,
                              opt.id,
                              shippingConfig
                            )
                          );
                        }}
                        aria-pressed={active}
                        className={`min-h-[38px] px-2.5 py-1 rounded-lg border text-xs font-extrabold transition-colors inline-flex items-center gap-1.5 ${
                          isMinLocked
                            ? "bg-[#F5F2F0] border-[#E0D6D0] text-[#432724]/45 cursor-not-allowed"
                            : active
                              ? "bg-[#1E5631] border-[#1E5631] text-white"
                              : "bg-white border-[#D8C9C1] text-[#432724] hover:border-[#1E5631]"
                        }`}
                      >
                        <span>
                          {opt.shortName}
                          {isMinLocked
                            ? ` · mín. ${formatBRL(MIN_ORDER_FOR_DELIVERY)}`
                            : ""}
                        </span>
                      </button>
                    );
                  })}
                </div>
                {deliveryLocation.zone === "pinheiros" && !deliveryAllowed && (
                  <p className="text-[11px] font-bold text-[#9A6B16]">
                    Entrega liberada a partir de {formatBRL(MIN_ORDER_FOR_DELIVERY)} (faltam{" "}
                    <span className="tabular-nums">{formatBRL(missingForDelivery)}</span>). Retirada na loja é sempre grátis!
                  </p>
                )}
              </div>
            )}
        </div>

        {/* Scrollable Items */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {!hasAnyContent ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-4 py-10 space-y-3">
              <div className="w-16 h-16 rounded-2xl bg-[#FDFBF8] border border-[#E7DCD6] shadow-neubas-sm flex items-center justify-center">
                <ShoppingBag className="w-8 h-8 text-[#B81D38]" />
              </div>
              <h3 className="font-display font-extrabold text-xl text-[#432724]">
                Sua sacola está vazia
              </h3>
              <p className="text-sm text-[#432724]/80 max-w-[270px] leading-relaxed">
                Toque no botão abaixo para ver todos os sabores e montar sua cesta artesanal.
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onGoToMesa();
                }}
                className="min-h-[50px] px-5 py-2.5 rounded-xl bg-[#B81D38] hover:bg-[#9E172F] text-white shadow-neubas-sm active-press font-display font-extrabold text-base"
              >
                Escolher meus doces
              </button>
            </div>
          ) : (
            <>
              {/* Live Active Basket directly inside Sacola */}
              {hasLiveBasket && liveBasket && (
                <article className="rounded-2xl border-2 border-[#B81D38]/75 bg-white p-4 shadow-neubas-sm space-y-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold text-[#B81D38]">
                        Cesta atual · {liveBasket.itemCount}/
                        {liveBasket.tier.capacity} itens
                        {liveBasket.tier.discountPercent > 0
                          ? ` · ${liveBasket.tier.discountPercent}% off`
                          : ""}
                      </p>
                      <h3 className="font-display font-extrabold text-lg text-[#432724] leading-snug">
                        Cesta {liveBasket.tier.name}
                      </h3>
                    </div>

                    <button
                      type="button"
                      onClick={onClearActiveBasket}
                      aria-label="Esvaziar cesta atual"
                      className="w-10 h-10 rounded-lg hover:bg-[#FDFBF8] text-[#432724]/70 hover:text-[#B81D38] flex items-center justify-center shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Sweets inside active basket */}
                  <ul className="divide-y divide-[#E7DCD6] rounded-xl bg-[#FDFBF8] border border-[#E7DCD6] px-3">
                    {liveBasket.lines.map(({ product, qty }) => (
                      <li
                        key={product.id}
                        className="py-2.5 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-[#432724] truncate">
                            {product.name}
                          </p>
                          <p className="text-xs text-[#432724]/70 tabular-nums">
                            {formatBRL(product.price)}
                            {product.unitLabel ? ` · ${product.unitLabel}` : " cada"}
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => onRemoveBasketProduct(product.id)}
                            aria-label={`Diminuir ${product.name}`}
                            className="w-9 h-9 rounded-lg bg-white border border-[#D8C9C1] active-press flex items-center justify-center"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="w-6 text-center font-display font-extrabold text-sm tabular-nums">
                            {qty}
                          </span>
                          <button
                            type="button"
                            onClick={() => onAddBasketProduct(product)}
                            aria-label={`Aumentar ${product.name}`}
                            className="w-9 h-9 rounded-lg bg-[#B81D38] text-white active-press flex items-center justify-center"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>

                  {/* Step 1: Dynamic Packaging Selector */}
                  <div className="space-y-2">
                    <p className="font-display font-extrabold text-sm text-[#432724]">
                      Passo 1: Escolha a embalagem (toque para marcar)
                    </p>
                    <div className="grid grid-cols-1 gap-2">
                      {activePackagingOptions.map((pack) => {
                        const isSelected = liveBasket.basket.packaging === pack.id;
                        return (
                          <button
                            key={pack.id}
                            type="button"
                            onClick={() => onChangeBasketPackaging(pack.id)}
                            aria-pressed={isSelected}
                            className={`min-h-[54px] px-3 py-2.5 rounded-xl border-2 text-left flex items-center justify-between gap-2 transition-colors ${
                              isSelected
                                ? "border-[#B81D38] bg-[#B81D38]/6 font-bold text-[#432724]"
                                : "border-[#E7DCD6] bg-white text-[#432724]/85"
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              {pack.fee > 0 ? (
                                <Gift className="w-5 h-5 text-[#B81D38] shrink-0" />
                              ) : (
                                <Package className="w-5 h-5 text-[#C89B3C] shrink-0" />
                              )}
                              <div className="min-w-0">
                                <div className="text-sm font-bold text-[#432724] flex items-center gap-1.5 flex-wrap">
                                  <span>{pack.name}</span>
                                  {isSelected && (
                                    <span className="text-xs font-extrabold text-[#B81D38] inline-flex items-center gap-0.5">
                                      <CheckCircle2 className="w-3.5 h-3.5" />
                                      Selecionada
                                    </span>
                                  )}
                                </div>
                                {pack.description && (
                                  <p className="text-xs text-[#432724]/70 font-normal">
                                    {pack.description}
                                  </p>
                                )}
                              </div>
                            </div>
                            <span
                              className={`text-sm font-extrabold tabular-nums shrink-0 ${
                                pack.fee > 0 ? "text-[#B81D38]" : "text-[#1E5631]"
                              }`}
                            >
                              {pack.fee === 0 ? "Grátis" : `+${formatBRL(pack.fee)}`}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Step 2: Explicit Card Message Input */}
                  <div className="space-y-1.5">
                    <label
                      htmlFor="neubas-bag-card-msg"
                      className="block font-display font-extrabold text-sm text-[#432724]"
                    >
                      Passo 2: Recado no cartão (opcional)
                    </label>
                    <p className="text-xs text-[#432724]/75">
                      Quer escrever um bilhete? Digite abaixo. Se não quiser, deixe em branco.
                    </p>
                    <input
                      id="neubas-bag-card-msg"
                      type="text"
                      maxLength={MAX_CARD_MESSAGE_LENGTH}
                      value={liveBasket.basket.cardMessage}
                      onChange={(e) => onChangeBasketCardMessage(e.target.value)}
                      placeholder="Ex.: Feliz Ano Novo! Que o novo ano seja doce e abençoado!"
                      className="w-full min-h-[44px] rounded-xl border border-[#D8C9C1] bg-[#FDFBF8] px-3 text-sm text-[#432724] placeholder:text-[#432724]/45"
                    />
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-[#E7DCD6]">
                    <button
                      type="button"
                      onClick={onCommitAndStartAnotherBasket}
                      className="text-xs font-bold text-[#1E5631] underline"
                    >
                      + Montar outra cesta
                    </button>
                    <div className="text-right">
                      {liveBasket.discountAmount > 0 && (
                        <span className="text-xs text-[#1E5631] font-bold mr-2 tabular-nums">
                          −{formatBRL(liveBasket.discountAmount)}
                        </span>
                      )}
                      <span className="font-display font-extrabold text-lg text-[#B81D38] tabular-nums">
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
                  className="rounded-2xl border border-[#E7DCD6] bg-white p-3.5 shadow-neubas-sm space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#1E5631]">
                        {item.type === "club"
                          ? "Assinatura mensal · Frete grátis"
                          : item.type === "basket"
                          ? "Cesta fechada"
                          : "Doce avulso"}
                      </p>
                      <h3 className="font-display font-extrabold text-base text-[#432724] leading-snug">
                        {item.title}
                      </h3>
                      <p className="text-xs text-[#432724]/75 mt-0.5">
                        {item.subtitle}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => onRemoveItem(item.id)}
                      aria-label={`Remover ${item.title}`}
                      className="w-10 h-10 rounded-lg hover:bg-[#FDFBF8] text-[#432724]/70 hover:text-[#B81D38] flex items-center justify-center shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  {item.basketDetails && (
                    <div className="rounded-xl bg-[#FDFBF8] border border-[#E7DCD6] p-2.5 text-xs text-[#432724]/85 space-y-1">
                      <p className="leading-snug">
                        {item.basketDetails.lines
                          .map((l) => `${l.qty}x ${l.name}`)
                          .join(" · ")}
                      </p>
                      <p className="text-xs text-[#1E5631] font-medium">
                        Embalagem: {item.basketDetails.packagingLabel}
                        {item.basketDetails.discountPercent > 0
                          ? ` · ${item.basketDetails.discountPercent}% off aplicado`
                          : ""}
                      </p>
                      {item.basketDetails.cardMessage && (
                        <p className="text-xs italic text-[#432724]">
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
                        className="w-10 h-10 rounded-lg bg-white border border-[#D8C9C1] active-press flex items-center justify-center"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <span className="w-7 text-center font-display font-extrabold text-sm tabular-nums">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => onUpdateQty(item.id, 1)}
                        aria-label={`Aumentar quantidade de ${item.title}`}
                        className="w-10 h-10 rounded-lg bg-white border border-[#D8C9C1] active-press flex items-center justify-center"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>

                    <span className="font-display font-extrabold text-base text-[#B81D38] tabular-nums">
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
          <div className="p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] bg-[#FDFBF8] border-t border-[#E7DCD6] space-y-3">
            <div className="space-y-1 text-sm">
              <div className="flex justify-between text-[#432724]/80">
                <span>Subtotal</span>
                <span className="tabular-nums font-medium">
                  {formatBRL(subtotal)}
                </span>
              </div>
              <div className="flex justify-between items-start gap-2 text-[#432724]/80">
                <span className="text-xs leading-snug">{shippingMethodLabel}</span>
                <span className="tabular-nums font-bold text-[#1E5631] shrink-0 text-xs">
                  {shippingDisplayLabel}
                </span>
              </div>
              <div className="flex justify-between items-baseline pt-1.5 border-t border-[#E7DCD6]">
                <span className="font-display font-extrabold text-base text-[#432724]">
                  {shippingQuotePending ? "Total dos produtos" : "Total"}
                </span>
                <span className="font-display font-extrabold text-2xl text-[#B81D38] tabular-nums">
                  {formatBRL(total)}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={onProceedToCheckout}
              className="w-full min-h-[54px] px-4 py-3 rounded-2xl bg-[#B81D38] hover:bg-[#9E172F] text-white shadow-neubas active-press font-display font-extrabold text-base flex items-center justify-center gap-2"
            >
              <span>Passo 3: Finalizar pedido</span>
              <ArrowRight className="w-5 h-5" />
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}
