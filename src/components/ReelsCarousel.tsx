import {
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  Plus,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { formatBRL } from "../config/neubasConfig";
import { useResolvedMedia } from "../services/mediaStore";
import type { Product } from "../types/neubas";
import { ProductArtwork } from "./ArtisanalArtwork";

interface ReelsCarouselProps {
  products: Product[];
  basketQuantities: Record<string, number>;
  onAddToBasket: (product: Product) => void;
}

interface ReelCardProps {
  product: Product;
  inBasketQty: number;
  onAdd: () => void;
}

function ReelCard({ product, inBasketQty, onAdd }: ReelCardProps) {
  const resolvedVideo = useResolvedMedia(product.videoUrl);
  const resolvedImage = useResolvedMedia(product.image);

  const [isPlaying, setIsPlaying] = useState(true);
  const [isMuted, setIsMuted] = useState(true);
  const [isInView, setIsInView] = useState(true);
  const [progress, setProgress] = useState(0);
  const [videoError, setVideoError] = useState(false);
  const [imageError, setImageError] = useState(false);
  const cardRef = useRef<HTMLElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const touchOriginRef = useRef<{ x: number; y: number } | null>(null);
  const draggedRef = useRef(false);

  useEffect(() => {
    setVideoError(false);
  }, [resolvedVideo]);

  useEffect(() => {
    setImageError(false);
  }, [resolvedImage]);

  // Pause offscreen videos on mobile so Android scrolling stays 60fps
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

  return (
    <article
      ref={cardRef}
      className="relative shrink-0 snap-center sm:snap-start w-[256px] sm:w-[264px] md:w-[272px] aspect-[9/13] rounded-2xl border-[3px] border-[#3b1f1c] bg-[#3b1f1c] shadow-neubas overflow-hidden select-none group"
      aria-label={`Destaque ${product.name}`}
    >
      {/* Tappable video/photo canvas (ignores horizontal swipes so scrolling never pauses video) */}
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
        className="absolute inset-0 overflow-hidden bg-[#FBF1DE] cursor-pointer"
      >
        {hasVideo ? (
          <video
            ref={videoRef}
            src={resolvedVideo}
            poster={resolvedImage}
            autoPlay
            loop
            muted={isMuted}
            playsInline
            preload="auto"
            onTimeUpdate={handleVideoTimeUpdate}
            onError={() => setVideoError(true)}
            className="w-full h-full object-cover"
          />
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

        {/* Center pause indicator when paused */}
        {!isPlaying && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#3b1f1c]/25 pointer-events-none">
            <div className="w-14 h-14 rounded-full bg-[#FBF1DE]/95 border-[2.5px] border-[#3b1f1c] shadow-neubas flex items-center justify-center text-[#3b1f1c]">
              <Play className="w-6 h-6 fill-current ml-0.5" />
            </div>
          </div>
        )}
      </div>

      {/* Top story progress bar & media controls */}
      <div className="absolute top-3 left-3 right-3 z-20 flex items-center gap-1.5">
        <div className="h-1.5 flex-1 rounded-full bg-[#FBF1DE]/35 overflow-hidden border border-[#3b1f1c]/40">
          <div
            className="h-full bg-[#FBF1DE] transition-[width] duration-100 ease-linear"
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
            className="w-9 h-9 rounded-full bg-[#FBF1DE]/95 border-2 border-[#3b1f1c] text-[#3b1f1c] flex items-center justify-center shadow-neubas-sm active-press shrink-0"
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
          className="w-9 h-9 rounded-full bg-[#FBF1DE]/95 border-2 border-[#3b1f1c] text-[#3b1f1c] flex items-center justify-center shadow-neubas-sm active-press shrink-0"
        >
          {isPlaying ? (
            <Pause className="w-4 h-4 fill-current" />
          ) : (
            <Play className="w-4 h-4 fill-current ml-0.5" />
          )}
        </button>
      </div>

      {/* Measured contrast scrim for crisp WCAG AA legibility */}
      <div className="absolute inset-x-0 bottom-0 h-[54%] bg-gradient-to-t from-[#2a1210]/95 via-[#2a1210]/55 to-transparent pointer-events-none" />

      {/* Bottom editorial overlay */}
      <div className="absolute inset-x-0 bottom-0 z-20 p-3.5 text-[#FBF1DE] flex flex-col gap-2.5">
        <div>
          <p className="text-xs font-medium text-[#FBF1DE]/80 tracking-wide">
            {product.category}
            {product.weight ? ` · ${product.weight}` : ""}
          </p>
          <h3 className="font-display font-extrabold text-[19px] leading-tight text-[#FBF1DE] mt-0.5">
            {product.name}
          </h3>
        </div>

        <div className="flex items-center justify-between gap-2 pt-0.5">
          <span className="font-display font-extrabold text-xl tabular-nums text-[#FBF1DE]">
            {formatBRL(product.price)}
          </span>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onAdd();
            }}
            className="relative min-h-[42px] px-3.5 py-2 rounded-xl bg-[#B3243F] hover:bg-[#9c1d35] text-[#FBF1DE] border-2 border-[#3b1f1c] shadow-neubas-sm active-press text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4 stroke-[2.75]" />
            <span>Na cesta</span>
            {inBasketQty > 0 && (
              <span
                aria-label={`${inBasketQty} na cesta`}
                className="ml-0.5 min-w-[20px] h-5 px-1 rounded-md bg-[#FBF1DE] text-[#3b1f1c] font-display font-extrabold text-[11px] tabular-nums flex items-center justify-center border border-[#3b1f1c]"
              >
                {inBasketQty}
              </span>
            )}
          </button>
        </div>
      </div>
    </article>
  );
}

export function ReelsCarousel({
  products,
  basketQuantities,
  onAddToBasket,
}: ReelsCarouselProps) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const reelItems = products.filter((p) => p.visible && p.featuredReel);
  const list =
    reelItems.length > 0
      ? reelItems
      : products.filter((p) => p.visible).slice(0, 6);

  const scrollByCards = (direction: -1 | 1) => {
    scrollerRef.current?.scrollBy({
      left: direction * 276,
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
    const cardWidth = 272;
    const idx = Math.round(scroller.scrollLeft / cardWidth);
    const clamped = Math.max(0, Math.min(list.length - 1, idx));
    if (clamped !== activeIndex) {
      setActiveIndex(clamped);
    }
  };

  return (
    <section aria-label="Vídeos em destaque da fornada">
      <div className="flex items-end justify-between mb-3 gap-3">
        <div>
          <p className="text-xs font-medium text-[#5A2A45]">Vídeos da fornada</p>
          <h2 className="font-display font-extrabold text-2xl sm:text-3xl leading-tight text-[#3b1f1c]">
            Saídos do forno agora
          </h2>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => scrollByCards(-1)}
            aria-label="Ver vídeos anteriores"
            className="hidden sm:flex w-10 h-10 rounded-xl bg-[#FBF1DE] border-2 border-[#3b1f1c] shadow-neubas-sm active-press items-center justify-center text-[#3b1f1c]"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => scrollByCards(1)}
            aria-label="Ver próximos vídeos"
            className="hidden sm:flex w-10 h-10 rounded-xl bg-[#FBF1DE] border-2 border-[#3b1f1c] shadow-neubas-sm active-press items-center justify-center text-[#3b1f1c]"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
          <span className="sm:hidden text-xs text-[#3b1f1c]/70 font-medium whitespace-nowrap">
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
        {list.map((product) => (
          <ReelCard
            key={product.id}
            product={product}
            inBasketQty={basketQuantities[product.id] ?? 0}
            onAdd={() => onAddToBasket(product)}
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
              className={`h-2 rounded-full border border-[#3b1f1c] transition-all ${
                idx === activeIndex
                  ? "w-6 bg-[#B3243F]"
                  : "w-2 bg-[#FBF1DE]"
              }`}
            />
          ))}
        </div>
      )}
    </section>
  );
}
