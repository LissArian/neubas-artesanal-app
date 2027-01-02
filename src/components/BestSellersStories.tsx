import { ArrowRight, MapPin, Minus, Plus, ShoppingBasket } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { formatBRL } from "../config/neubasConfig";
import { DEFAULT_HOME_SHOWCASE } from "../data/storeDefaults";
import { useResolvedMedia } from "../services/mediaStore";
import type {
  DeliveryLocation,
  HomeShowcaseSectionConfig,
  Product,
} from "../types/neubas";
import { isProductAvailableForLocation } from "../utils/shippingZones";
import { ProductArtwork } from "./ArtisanalArtwork";

interface BestSellersStoriesProps {
  products: Product[];
  basketQuantities: Record<string, number>;
  deliveryLocation: DeliveryLocation | null;
  config?: HomeShowcaseSectionConfig;
  onAddToBasket: (product: Product) => void;
  onRemoveFromBasket: (productId: string) => void;
  onOpenFullCatalog: () => void;
}

interface StoryProductCardProps {
  product: Product;
  qty: number;
  available: boolean;
  customNote?: string;
  onAdd: () => void;
  onRemove: () => void;
}

export function pickAutoBestSellers(
  products: Product[],
  deliveryLocation: DeliveryLocation | null,
  limit = 16
): Product[] {
  const visible = products.filter(
    (p) => p.visible && isProductAvailableForLocation(p, deliveryLocation)
  );
  if (visible.length === 0) return [];

  const scored = [...visible].sort((a, b) => {
    const score = (p: Product) => {
      let s = 0;
      if (p.featuredReel) s += 5;
      if (p.availability !== "encomenda") s += 4;
      if (p.videoUrl) s += 3;
      if (p.image) s += 3;
      return s;
    };
    return score(b) - score(a);
  });

  const picked: Product[] = [];
  const perCategory = new Map<string, number>();

  for (const prod of scored) {
    if (picked.length >= limit) break;
    const count = perCategory.get(prod.category) ?? 0;
    if (count < 4) {
      picked.push(prod);
      perCategory.set(prod.category, count + 1);
    }
  }

  if (picked.length < limit) {
    const ids = new Set(picked.map((p) => p.id));
    for (const prod of scored) {
      if (picked.length >= limit) break;
      if (!ids.has(prod.id)) {
        picked.push(prod);
        ids.add(prod.id);
      }
    }
  }

  return picked;
}

function StoryProductCard({
  product,
  qty,
  available,
  customNote,
  onAdd,
  onRemove,
}: StoryProductCardProps) {
  const resolvedVideo = useResolvedMedia(product.videoUrl);
  const resolvedImage = useResolvedMedia(product.image);
  const [videoFailed, setVideoFailed] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const [isVisible, setIsVisible] = useState(false);
  const cardRef = useRef<HTMLElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const el = cardRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        setIsVisible(Boolean(entries[0]?.isIntersecting));
      },
      { rootMargin: "120px 0px", threshold: 0.1 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    if (isVisible) {
      v.play().catch(() => {});
    } else {
      v.pause();
    }
  }, [isVisible]);

  const showVideo = Boolean(resolvedVideo && !videoFailed && isVisible);
  const showImage = Boolean(resolvedImage && !imgFailed);

  return (
    <article
      ref={cardRef}
      className="group relative aspect-[9/16] md:aspect-[4/5] w-full rounded-2xl overflow-hidden border border-[#E7DCD6] bg-[#2D1A18] shadow-neubas-sm hover:shadow-neubas transition-shadow duration-200 flex flex-col justify-end"
    >
      {/* Full-Bleed 9:16 Media Layer */}
      <div className="absolute inset-0">
        {showVideo ? (
          <video
            ref={videoRef}
            src={resolvedVideo}
            poster={resolvedImage || undefined}
            muted
            loop
            playsInline
            autoPlay
            preload="metadata"
            onError={() => setVideoFailed(true)}
            className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
          />
        ) : showImage ? (
          <img
            src={resolvedImage}
            alt={product.name}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
          />
        ) : (
          <div
            className="w-full h-full flex items-center justify-center p-6"
            style={{
              background: `linear-gradient(165deg, ${product.accentColor || "#C98A4B"}24 0%, #FDFBF8 48%, ${product.accentColor || "#B81D38"}30 100%)`,
            }}
          >
            <ProductArtwork
              illustration={product.illustration}
              accentColor={product.accentColor}
              className="w-40 h-40 drop-shadow-sm"
            />
          </div>
        )}

        {/* Bottom Scrim for High-Contrast Editorial Readability */}
        <div
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 h-[62%] bg-gradient-to-t from-[#241311]/95 via-[#241311]/65 to-transparent"
        />
      </div>

      {/* Top Subtle Quantity Indicator when in Basket */}
      {qty > 0 && (
        <div className="absolute top-3 right-3 z-10 min-w-[28px] h-7 px-2 rounded-lg bg-[#B81D38] text-white font-display font-extrabold text-xs tabular-nums flex items-center justify-center shadow-md">
          {qty}×
        </div>
      )}

      {/* Bottom Product Info & Direct Add-to-Basket Action */}
      <div className="relative z-10 p-3 sm:p-3.5 space-y-2 text-white">
        <div className="space-y-0.5">
          <p className="text-[11px] font-bold tracking-wide text-[#FAF6F0]/90 truncate">
            {(() => {
              const label = product.unitLabel?.trim();
              if (label) {
                if (
                  product.category === "Cookies" ||
                  label.toLowerCase().includes(product.category.toLowerCase())
                ) {
                  return label;
                }
                return `${product.category} · ${label}`;
              }
              return product.category;
            })()}
          </p>
          <h3 className="font-display font-extrabold text-[15px] lg:text-base leading-snug text-white line-clamp-2 drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)]">
            {product.name}
          </h3>
          {customNote && (
            <p className="text-[11px] text-white/90 leading-snug line-clamp-2 pt-0.5">
              {customNote}
            </p>
          )}
          <p className="font-display font-extrabold text-lg lg:text-xl text-white tabular-nums pt-0.5">
            {formatBRL(product.price)}
          </p>
        </div>

        {!available ? (
          <div className="w-full min-h-[40px] px-2.5 py-1.5 rounded-xl bg-white/95 text-[#5A2A45] text-[11px] font-bold flex items-center justify-center gap-1 text-center">
            <MapPin className="w-3.5 h-3.5 shrink-0" />
            <span>Exclusivo Pinheiros / Feiras</span>
          </div>
        ) : qty === 0 ? (
          <button
            type="button"
            onClick={onAdd}
            className="w-full min-h-[40px] lg:min-h-[42px] px-2.5 rounded-xl bg-[#B81D38] hover:bg-[#9E172F] text-white shadow-md active-press font-display font-extrabold text-xs lg:text-[13px] inline-flex items-center justify-center gap-1.5"
          >
            <Plus className="w-4 h-4 stroke-[2.75] shrink-0" />
            <span className="truncate">Colocar na cesta</span>
          </button>
        ) : (
          <div className="flex items-center gap-1.5 bg-white/95 rounded-xl p-1 text-[#432724]">
            <button
              type="button"
              onClick={onRemove}
              aria-label={`Remover ${product.name} da cesta`}
              className="w-9 h-9 rounded-lg bg-[#FDFBF8] border border-[#E7DCD6] hover:border-[#B81D38] flex items-center justify-center active-press"
            >
              <Minus className="w-4 h-4" />
            </button>
            <span className="flex-1 text-center font-display font-extrabold text-sm tabular-nums">
              {qty} na cesta
            </span>
            <button
              type="button"
              onClick={onAdd}
              aria-label={`Adicionar mais ${product.name}`}
              className="w-9 h-9 rounded-lg bg-[#B81D38] hover:bg-[#9E172F] text-white flex items-center justify-center active-press"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </article>
  );
}

/**
 * Curated Home Best-Sellers Showcase (6–8 top treats, NOT full catalog).
 * Renders as a thumb-friendly 9:16 horizontal story carousel on mobile/installed PWA
 * and as a structured 3–4 column editorial grid on desktop websites.
 */
export function BestSellersStories({
  products,
  basketQuantities,
  deliveryLocation,
  config = DEFAULT_HOME_SHOWCASE.favorites,
  onAddToBasket,
  onRemoveFromBasket,
  onOpenFullCatalog,
}: BestSellersStoriesProps) {
  const totalVisibleInLocation = useMemo(
    () =>
      products.filter(
        (p) => p.visible && isProductAvailableForLocation(p, deliveryLocation)
      ).length,
    [products, deliveryLocation]
  );

  const curated = useMemo(() => {
    if (!config.enabled) return [];

    if (config.productIds && config.productIds.length > 0) {
      const map = new Map(products.map((p) => [p.id, p]));
      const manual: Product[] = [];
      const seen = new Set<string>();
      for (const id of config.productIds) {
        if (seen.has(id)) continue;
        const prod = map.get(id);
        if (
          prod &&
          prod.visible &&
          isProductAvailableForLocation(prod, deliveryLocation)
        ) {
          manual.push(prod);
          seen.add(id);
        }
      }
      // Always keep the showcase full on desktop (at least 12 items when catalog allows),
      // keeping manually pinned favorites first in exact chosen order.
      const minShowcaseCount = 12;
      if (manual.length < minShowcaseCount) {
        const autoFill = pickAutoBestSellers(products, deliveryLocation, 20);
        for (const prod of autoFill) {
          if (manual.length >= minShowcaseCount) break;
          if (!seen.has(prod.id)) {
            manual.push(prod);
            seen.add(prod.id);
          }
        }
      }
      return manual;
    }

    return pickAutoBestSellers(products, deliveryLocation, 15);
  }, [products, deliveryLocation, config.enabled, config.productIds]);

  if (!config.enabled || curated.length === 0) return null;

  return (
    <section aria-label={config.title} className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          {config.kicker.trim() && (
            <p className="text-xs font-bold text-[#B81D38]">{config.kicker}</p>
          )}
          <h2 className="font-display font-extrabold text-2xl sm:text-[28px] leading-tight text-[#432724]">
            {config.title}
          </h2>
          {config.subtitle.trim() && (
            <p className="text-xs sm:text-sm text-[#432724]/75 mt-0.5">
              {config.subtitle}
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={onOpenFullCatalog}
          className="self-start sm:self-auto min-h-[46px] px-5 py-2.5 rounded-xl bg-[#B81D38] hover:bg-[#9E172F] text-white shadow-neubas-sm active-press font-display font-extrabold text-sm inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
        >
          <ShoppingBasket className="w-4 h-4 shrink-0" />
          <span>Ver catálogo completo</span>
          <ArrowRight className="w-4 h-4 shrink-0" />
        </button>
      </div>

      {/* Mobile & Installed App: 9:16 Horizontal Snap Story Carousel */}
      <div
        data-horizontal-scroll="true"
        className="md:hidden flex gap-3.5 overflow-x-auto snap-x snap-mandatory pb-2 -mx-4 px-4 no-scrollbar swipe-scroll-x"
      >
        {curated.map((product) => {
          const qty = basketQuantities[product.id] ?? 0;
          const available = isProductAvailableForLocation(
            product,
            deliveryLocation
          );
          return (
            <div
              key={product.id}
              className="shrink-0 snap-start w-[66vw] max-w-[244px]"
            >
              <StoryProductCard
                product={product}
                qty={qty}
                available={available}
                customNote={config.cardNotes?.[product.id]}
                onAdd={() => onAddToBasket(product)}
                onRemove={() => onRemoveFromBasket(product.id)}
              />
            </div>
          );
        })}

        {/* End-of-carousel "Ver cardápio completo" vertical story tile */}
        <button
          type="button"
          onClick={onOpenFullCatalog}
          className="shrink-0 snap-start w-[56vw] max-w-[210px] aspect-[9/16] rounded-2xl border-2 border-dashed border-[#B81D38]/40 bg-[#FDFBF8] hover:bg-[#FBF1DE]/60 p-5 flex flex-col items-center justify-center text-center gap-3 active-press"
        >
          <span className="w-12 h-12 rounded-2xl bg-[#B81D38] text-white flex items-center justify-center shadow-neubas-sm">
            <ShoppingBasket className="w-6 h-6" />
          </span>
          <div className="space-y-1">
            <p className="font-display font-extrabold text-base text-[#432724] leading-snug">
              Ver todos os sabores
            </p>
            <p className="text-xs text-[#432724]/75">
              Montar cesta completa com desconto
            </p>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-extrabold text-[#B81D38]">
            <span>Abrir cardápio</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </span>
        </button>
      </div>

      {/* Desktop Website: Structured 4–5 Column Editorial Grid */}
      <div className="hidden md:grid md:grid-cols-4 xl:grid-cols-5 gap-3.5 lg:gap-4">
        {curated.map((product) => {
          const qty = basketQuantities[product.id] ?? 0;
          const available = isProductAvailableForLocation(
            product,
            deliveryLocation
          );
          return (
            <StoryProductCard
              key={product.id}
              product={product}
              qty={qty}
              available={available}
              customNote={config.cardNotes?.[product.id]}
              onAdd={() => onAddToBasket(product)}
              onRemove={() => onRemoveFromBasket(product.id)}
            />
          );
        })}
      </div>

      {totalVisibleInLocation > curated.length && (
        <div className="hidden md:flex justify-center pt-1">
          <button
            type="button"
            onClick={onOpenFullCatalog}
            className="min-h-[46px] px-6 py-2.5 rounded-xl bg-white hover:bg-[#FDFBF8] border-2 border-[#B81D38]/30 hover:border-[#B81D38] text-[#432724] shadow-neubas-sm active-press font-display font-extrabold text-sm inline-flex items-center justify-center gap-2"
          >
            <ShoppingBasket className="w-4 h-4 text-[#B81D38] shrink-0" />
            <span>
              Ver todos os {totalVisibleInLocation} sabores do cardápio
            </span>
            <ArrowRight className="w-4 h-4 text-[#B81D38] shrink-0" />
          </button>
        </div>
      )}
    </section>
  );
}
