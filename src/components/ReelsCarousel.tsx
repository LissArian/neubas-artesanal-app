import {
  Check,
  ChevronLeft,
  ChevronRight,
  MapPin,
  Minus,
  Pause,
  Play,
  Plus,
  Volume2,
  VolumeX,
} from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { formatBRL } from "../config/neubasConfig";
import { CATEGORY_DISPLAY_LABELS } from "../data/storeDefaults";
import { useResolvedMedia } from "../services/mediaStore";
import type { DeliveryLocation, Product } from "../types/neubas";
import { isProductAvailableForLocation } from "../utils/shippingZones";
import { ProductArtwork } from "./ArtisanalArtwork";

interface ReelsCarouselProps {
  products: Product[];
  basketQuantities: Record<string, number>;
  deliveryLocation: DeliveryLocation | null;
  headerOrnament?: ReactNode;
  onAddToBasket: (product: Product) => void;
  onRemoveFromBasket: (productId: string) => void;
}

interface ReelCardProps {
  product: Product;
  isPrimary: boolean;
  isNearby: boolean;
  inBasketQty: number;
  availableInLocation: boolean;
  onAdd: () => void;
  onRemove: () => void;
}

function ReelCard({
  product,
  isPrimary,
  isNearby,
  inBasketQty,
  availableInLocation,
  onAdd,
  onRemove,
}: ReelCardProps) {
  const resolvedVideo = useResolvedMedia(product.videoUrl, "video");
  const resolvedImage = useResolvedMedia(product.image, "image");

  const [isPlaying, setIsPlaying] = useState(true);
  const [isMuted, setIsMuted] = useState(true);
  const [isInView, setIsInView] = useState(isPrimary);
  const [videoReady, setVideoReady] = useState(false);
  const [progress, setProgress] = useState(0);
  const [videoError, setVideoError] = useState(false);
  const [imageError, setImageError] = useState(false);
  const cardRef = useRef<HTMLElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const touchOriginRef = useRef<{ x: number; y: number } | null>(null);
  const draggedRef = useRef(false);

  useEffect(() => {
    setVideoError(false);
    setVideoReady(false);
  }, [resolvedVideo]);

  useEffect(() => {
    setImageError(false);
  }, [resolvedImage]);

  useEffect(() => {
    const el = cardRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        setIsInView(entries[0]?.isIntersecting ?? true);
      },
      { threshold: 0.35 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const hasVideo = Boolean(resolvedVideo) && !videoError;
  const shouldPlay = isPlaying && isInView;

  useEffect(() => {
    const v = videoRef.current;
    if (hasVideo && v) {
      v.muted = isMuted;
      if (shouldPlay) {
        const playPromise = v.play();
        if (playPromise && typeof playPromise.catch === "function") {
          playPromise.catch(() => {
            v.muted = true;
            setIsMuted(true);
            v.play().catch(() => {});
          });
        }
      } else {
        v.pause();
      }
      return;
    }

    if (!shouldPlay) return;
    const interval = window.setInterval(() => {
      setProgress((prev) => (prev >= 100 ? 0 : prev + 1.6));
    }, 100);
    return () => window.clearInterval(interval);
  }, [shouldPlay, isMuted, hasVideo, resolvedVideo]);

  const handleVideoTimeUpdate = () => {
    const v = videoRef.current;
    if (!v || !v.duration || !Number.isFinite(v.duration)) return;
    setProgress((v.currentTime / v.duration) * 100);
  };

  const togglePlay = () => {
    setIsPlaying((prev) => !prev);
  };

  const packLine = product.unitLabel || product.weight || "";

  return (
    <article
      ref={cardRef}
      className="relative shrink-0 snap-center sm:snap-start w-[272px] sm:w-[280px] md:w-[288px] aspect-[9/13] rounded-2xl border border-[#E7DCD6] bg-[#432724] shadow-neubas overflow-hidden select-none group"
      aria-label={`Destaque ${product.name}`}
    >
      {/* Tappable video/photo canvas */}
      <div
        onTouchStart={(e) => {
          const t = e.touches[0];
          touchOriginRef.current = { x: t.clientX, y: t.clientY };
          draggedRef.current = false;
        }}
        onTouchMove={(e) => {
          const origin = touchOriginRef.current;
          const t = e.touches[0];
          if (!origin || !t) return;
          if (
            Math.abs(t.clientX - origin.x) > 10 ||
            Math.abs(t.clientY - origin.y) > 10
          ) {
            draggedRef.current = true;
          }
        }}
        onClick={() => {
          if (draggedRef.current) {
            draggedRef.current = false;
            return;
          }
          togglePlay();
        }}
        className="absolute inset-0 overflow-hidden bg-white cursor-pointer"
      >
        {hasVideo && (isInView || isPrimary || isNearby) ? (
          <>
            {resolvedImage && !imageError && !videoReady && (
              <img
                src={resolvedImage}
                alt={product.name}
                referrerPolicy="no-referrer"
                onError={() => setImageError(true)}
                className="absolute inset-0 w-full h-full object-cover"
              />
            )}
            <video
              ref={videoRef}
              src={resolvedVideo}
              poster={resolvedImage}
              autoPlay={isPrimary || isInView}
              loop
              muted={isMuted}
              playsInline
              preload={isPrimary || isInView ? "auto" : "metadata"}
              onLoadedData={() => setVideoReady(true)}
              onCanPlay={() => setVideoReady(true)}
              onTimeUpdate={handleVideoTimeUpdate}
              onError={() => setVideoError(true)}
              className={`w-full h-full object-cover transition-opacity duration-300 ${
                videoReady || !resolvedImage ? "opacity-100" : "opacity-0"
              }`}
            />
          </>
        ) : resolvedImage && !imageError ? (
          <img
            src={resolvedImage}
            alt={product.name}
            referrerPolicy="no-referrer"
            onError={() => setImageError(true)}
            className={`w-full h-full object-cover reel-photo-zoom ${
              isPlaying ? "" : "reel-photo-paused"
            }`}
          />
        ) : (
          <div
            className={`w-full h-full reel-photo-zoom ${
              isPlaying ? "" : "reel-photo-paused"
            }`}
          >
            <ProductArtwork
              illustration={product.illustration}
              accentColor={product.accentColor}
              className="w-full h-full"
            />
          </div>
        )}

        {!isPlaying && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#432724]/25 pointer-events-none">
            <div className="w-14 h-14 rounded-full bg-white/95 shadow-neubas flex items-center justify-center text-[#B81D38]">
              <Play className="w-6 h-6 fill-current ml-0.5" />
            </div>
          </div>
        )}
      </div>

      {/* Top story progress bar & media controls */}
      <div className="absolute top-3 left-3 right-3 z-20 flex items-center gap-1.5">
        <div className="h-1.5 flex-1 rounded-full bg-white/35 overflow-hidden">
          <div
            className="h-full bg-white transition-[width] duration-100 ease-linear"
            style={{ width: `${Math.min(100, progress)}%` }}
          />
        </div>

        {hasVideo && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setIsMuted((m) => !m);
            }}
            aria-label={isMuted ? "Ativar som do vídeo" : "Silenciar vídeo"}
            className="w-9 h-9 rounded-full bg-white/95 text-[#432724] flex items-center justify-center shadow-neubas-sm active-press shrink-0"
          >
            {isMuted ? (
              <VolumeX className="w-4 h-4" />
            ) : (
              <Volume2 className="w-4 h-4" />
            )}
          </button>
        )}

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            togglePlay();
          }}
          aria-label={isPlaying ? "Pausar vídeo" : "Reproduzir vídeo"}
          className="w-9 h-9 rounded-full bg-white/95 text-[#432724] flex items-center justify-center shadow-neubas-sm active-press shrink-0"
        >
          {isPlaying ? (
            <Pause className="w-4 h-4 fill-current" />
          ) : (
            <Play className="w-4 h-4 fill-current ml-0.5" />
          )}
        </button>
      </div>

      {/* Soft dark gradient scrim for crisp WCAG AA legibility */}
      <div className="absolute inset-x-0 bottom-0 h-[62%] bg-gradient-to-t from-[#241311]/95 via-[#2c1816]/65 to-transparent pointer-events-none" />

      {/* Bottom editorial overlay */}
      <div className="absolute inset-x-0 bottom-0 z-20 p-3.5 text-white flex flex-col gap-2">
        <div>
          <p className="text-[11px] font-bold text-[#F6DA8B] tracking-wide">
            Fornada da semana · {CATEGORY_DISPLAY_LABELS[product.category] ?? product.category}
          </p>
          <h3 className="font-display font-extrabold text-[19px] leading-tight text-white mt-0.5">
            {product.name}
          </h3>
          {packLine && (
            <p className="text-xs font-medium text-white/90 mt-0.5">
              {packLine}
              {product.category !== "Cookies" &&
              product.weight &&
              product.unitLabel &&
              !product.unitLabel.includes(product.weight)
                ? ` · ${product.weight}`
                : ""}
            </p>
          )}
          {product.dietaryInfo && (
            <p className="text-xs font-bold text-[#C7F284] mt-0.5">
              {product.dietaryInfo}
            </p>
          )}
        </div>

        <div className="space-y-2 pt-0.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-display font-extrabold text-2xl tabular-nums text-white">
              {formatBRL(product.price)}
            </span>

            {inBasketQty > 0 && availableInLocation && (
              <span className="text-xs font-bold text-[#C7F284] inline-flex items-center gap-1">
                <Check className="w-3.5 h-3.5 stroke-[3]" />
                {inBasketQty} na sua cesta
              </span>
            )}
          </div>

          {!availableInLocation ? (
            <div className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#432724]/90 border border-white/35 text-white text-xs font-bold flex items-center justify-center gap-1.5 text-center">
              <MapPin className="w-4 h-4 text-[#F6DA8B] shrink-0" />
              <span>Exclusivo Pinheiros - ES / Feiras</span>
            </div>
          ) : inBasketQty === 0 ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onAdd();
              }}
              className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-[#B81D38] hover:bg-[#9E172F] text-white shadow-neubas-sm active-press text-sm font-extrabold flex items-center justify-center gap-2"
            >
              <Plus className="w-5 h-5 stroke-[2.75]" />
              <span>Colocar na cesta</span>
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onRemove();
                }}
                aria-label={`Tirar um item de ${product.name}`}
                className="min-w-[46px] h-[46px] rounded-xl bg-white text-[#432724] active-press flex items-center justify-center"
              >
                <Minus className="w-5 h-5 stroke-[2.75]" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onAdd();
                }}
                className="flex-1 min-h-[46px] px-3 rounded-xl bg-[#B81D38] hover:bg-[#9E172F] text-white active-press text-sm font-extrabold flex items-center justify-center gap-1.5"
              >
                <Plus className="w-4 h-4 stroke-[2.75]" />
                <span>Adicionar mais 1</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}

export function ReelsCarousel({
  products,
  basketQuantities,
  deliveryLocation,
  headerOrnament,
  onAddToBasket,
  onRemoveFromBasket,
}: ReelsCarouselProps) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);

  const locationProducts = products.filter(
    (p) => p.visible && isProductAvailableForLocation(p, deliveryLocation)
  );
  const weeklyFeatured = locationProducts.filter(
    (p) => p.featuredReel && p.availability !== "encomenda"
  );
  const weeklyFallback = locationProducts
    .filter((p) => p.availability !== "encomenda")
    .sort((a, b) => {
      const mediaScore = (p: Product) => (p.videoUrl ? 2 : 0) + (p.image ? 1 : 0);
      return mediaScore(b) - mediaScore(a);
    });

  const list: Product[] = [];
  const seenIds = new Set<string>();
  for (const p of weeklyFeatured) {
    list.push(p);
    seenIds.add(p.id);
  }
  const targetMin = 8;
  if (list.length < targetMin) {
    const pool = weeklyFallback.length > 0 ? weeklyFallback : locationProducts;
    for (const p of pool) {
      if (list.length >= targetMin) break;
      if (!seenIds.has(p.id)) {
        list.push(p);
        seenIds.add(p.id);
      }
    }
  }

  const scrollByCards = (direction: -1 | 1) => {
    scrollerRef.current?.scrollBy({
      left: direction * 292,
      behavior: "smooth",
    });
  };

  const scrollToCard = (index: number) => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const target = scroller.children[index] as HTMLElement | undefined;
    if (target) {
      target.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
        inline: "center",
      });
    }
  };

  const handleScroll = () => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const cardWidth = 288;
    const idx = Math.round(scroller.scrollLeft / cardWidth);
    const clamped = Math.max(0, Math.min(list.length - 1, idx));
    if (clamped !== activeIndex) {
      setActiveIndex(clamped);
    }
  };

  return (
    <section aria-label="Fornada da semana a pronta entrega">
      <div className="flex items-end justify-between mb-3 gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          {headerOrnament}
          <div className="min-w-0">
            <p className="text-xs sm:text-sm font-bold text-[#1E5631]">
              Fornada da semana · Pronta entrega
            </p>
            <h1 className="font-display font-extrabold text-2xl sm:text-3xl leading-tight text-[#432724]">
              Saídos do forno agora
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => scrollByCards(-1)}
            aria-label="Ver vídeos anteriores"
            className="hidden sm:flex w-10 h-10 rounded-xl bg-white border border-[#E7DCD6] shadow-neubas-sm active-press items-center justify-center text-[#432724]"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => scrollByCards(1)}
            aria-label="Ver próximos vídeos"
            className="hidden sm:flex w-10 h-10 rounded-xl bg-white border border-[#E7DCD6] shadow-neubas-sm active-press items-center justify-center text-[#432724]"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
          <span className="sm:hidden text-xs text-[#1E5631] font-bold whitespace-nowrap">
            Deslize →
          </span>
        </div>
      </div>

      <div
        ref={scrollerRef}
        data-horizontal-scroll="true"
        onScroll={handleScroll}
        className="flex gap-4 overflow-x-auto snap-x snap-mandatory pb-3 -mx-4 px-4 sm:mx-0 sm:px-0 no-scrollbar swipe-scroll-x"
      >
        {list.map((product, idx) => (
          <ReelCard
            key={product.id}
            product={product}
            isPrimary={idx === activeIndex}
            isNearby={Math.abs(idx - activeIndex) <= 1}
            inBasketQty={basketQuantities[product.id] ?? 0}
            availableInLocation={isProductAvailableForLocation(
              product,
              deliveryLocation
            )}
            onAdd={() => onAddToBasket(product)}
            onRemove={() => onRemoveFromBasket(product.id)}
          />
        ))}
      </div>

      {list.length > 1 && (
        <div
          className="flex items-center justify-center gap-1.5 pt-1 sm:hidden"
          aria-label="Indicador de vídeos"
        >
          {list.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              onClick={() => scrollToCard(idx)}
              aria-label={`Ir para vídeo ${idx + 1}`}
              className={`h-2.5 rounded-full transition-all ${
                idx === activeIndex
                  ? "w-7 bg-[#B81D38]"
                  : "w-2.5 bg-[#E7DCD6]"
              }`}
            />
          ))}
        </div>
      )}
    </section>
  );
}
