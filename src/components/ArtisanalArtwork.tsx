import { useEffect, useState } from "react";
import { useResolvedMedia } from "../services/mediaStore";
import type { IllustrationKey, Product } from "../types/neubas";

interface ProductArtworkProps {
  illustration: IllustrationKey;
  accentColor?: string;
  className?: string;
}

export function ProductArtwork({
  illustration,
  accentColor = "#C98A4B",
  className = "w-full h-full",
}: ProductArtworkProps) {
  const renderDrawing = () => {
    switch (illustration) {
      case "cookie-belga":
      case "cookie-caramel":
      case "cookie-pistache":
      case "cookie-limao":
      case "cookie-red": {
        const dough =
          illustration === "cookie-red"
            ? "#B3243F"
            : illustration === "cookie-pistache"
            ? "#A9C93A"
            : illustration === "cookie-limao"
            ? "#F2C97D"
            : "#D99B5E";
        const chip =
          illustration === "cookie-red"
            ? "#FBF1DE"
            : illustration === "cookie-pistache"
            ? "#B3243F"
            : illustration === "cookie-limao"
            ? "#E98A7B"
            : "#3b1f1c";
        const drizzle =
          illustration === "cookie-caramel"
            ? "#C98A4B"
            : illustration === "cookie-limao"
            ? "#A9C93A"
            : "#FBF1DE";
        return (
          <g>
            <ellipse cx="100" cy="146" rx="64" ry="12" fill="#3b1f1c" opacity="0.14" />
            <path
              d="M42 104 C38 66, 68 42, 102 44 C138 46, 162 70, 158 106 C155 138, 128 152, 96 150 C62 148, 44 132, 42 104 Z"
              fill={dough}
              stroke="#3b1f1c"
              strokeWidth="4"
              strokeLinejoin="round"
            />
            <circle cx="76" cy="82" r="9" fill={chip} stroke="#3b1f1c" strokeWidth="2.5" />
            <circle cx="122" cy="78" r="8" fill={chip} stroke="#3b1f1c" strokeWidth="2.5" />
            <circle cx="104" cy="108" r="10" fill={chip} stroke="#3b1f1c" strokeWidth="2.5" />
            <circle cx="72" cy="118" r="7" fill={chip} stroke="#3b1f1c" strokeWidth="2.5" />
            <circle cx="132" cy="116" r="7" fill={chip} stroke="#3b1f1c" strokeWidth="2.5" />
            {(illustration === "cookie-caramel" || illustration === "cookie-limao") && (
              <path
                d="M54 96 Q78 80 100 96 T146 94"
                fill="none"
                stroke={drizzle}
                strokeWidth="6"
                strokeLinecap="round"
              />
            )}
            {illustration === "cookie-red" && (
              <ellipse
                cx="100"
                cy="98"
                rx="22"
                ry="13"
                fill="#FBF1DE"
                stroke="#3b1f1c"
                strokeWidth="3"
              />
            )}
          </g>
        );
      }

      case "cake-pistache":
      case "cake-laranja": {
        const sponge = illustration === "cake-pistache" ? "#A9C93A" : "#F28C28";
        const icing = illustration === "cake-pistache" ? "#FBF1DE" : "#FBF1DE";
        const topFruit = illustration === "cake-pistache" ? "#B3243F" : "#E98A7B";
        return (
          <g>
            <ellipse cx="100" cy="152" rx="68" ry="11" fill="#3b1f1c" opacity="0.14" />
            <path
              d="M42 142 L156 142 L156 88 L42 100 Z"
              fill={sponge}
              stroke="#3b1f1c"
              strokeWidth="4"
              strokeLinejoin="round"
            />
            <path
              d="M42 114 L156 106 L156 118 L42 126 Z"
              fill={icing}
              stroke="#3b1f1c"
              strokeWidth="3"
            />
            <path
              d="M42 100 L156 88 L124 62 L42 100 Z"
              fill={icing}
              stroke="#3b1f1c"
              strokeWidth="4"
              strokeLinejoin="round"
            />
            <circle cx="96" cy="74" r="14" fill={topFruit} stroke="#3b1f1c" strokeWidth="3.5" />
            <path
              d="M96 60 Q108 46 118 56 Q106 66 96 60 Z"
              fill="#A9C93A"
              stroke="#3b1f1c"
              strokeWidth="2.5"
            />
          </g>
        );
      }

      case "bake-brownie": {
        return (
          <g>
            <ellipse cx="100" cy="150" rx="64" ry="11" fill="#3b1f1c" opacity="0.14" />
            <rect
              x="44"
              y="84"
              width="112"
              height="58"
              rx="10"
              fill="#5A2A45"
              stroke="#3b1f1c"
              strokeWidth="4"
            />
            <path
              d="M44 96 Q68 118 88 94 T132 104 T156 92 L156 84 L44 84 Z"
              fill="#C98A4B"
              stroke="#3b1f1c"
              strokeWidth="3.5"
              strokeLinejoin="round"
            />
            <ellipse
              cx="100"
              cy="76"
              rx="22"
              ry="12"
              fill="#E98A7B"
              stroke="#3b1f1c"
              strokeWidth="3.5"
            />
            <path d="M88 76 Q100 66 112 76" fill="none" stroke="#3b1f1c" strokeWidth="2.5" />
          </g>
        );
      }

      case "bake-roll": {
        return (
          <g>
            <ellipse cx="100" cy="150" rx="62" ry="11" fill="#3b1f1c" opacity="0.14" />
            <ellipse
              cx="100"
              cy="104"
              rx="56"
              ry="42"
              fill="#C98A4B"
              stroke="#3b1f1c"
              strokeWidth="4"
            />
            <path
              d="M100 104 m -8 0 a 8 8 0 1 0 16 0 a 16 16 0 1 0 -32 0 a 26 26 0 1 0 52 0 a 36 30 0 1 0 -72 0"
              fill="none"
              stroke="#3b1f1c"
              strokeWidth="4"
              strokeLinecap="round"
            />
            <path
              d="M64 82 Q82 64 108 72 Q132 76 138 96 Q124 88 106 94 Q88 102 74 92 Z"
              fill="#FBF1DE"
              stroke="#3b1f1c"
              strokeWidth="3"
              strokeLinejoin="round"
            />
          </g>
        );
      }

      case "patisserie-berry":
      case "patisserie-lemon": {
        const isLemon = illustration === "patisserie-lemon";
        return (
          <g>
            <ellipse cx="100" cy="150" rx="64" ry="11" fill="#3b1f1c" opacity="0.14" />
            <path
              d="M44 106 L156 106 L142 142 L58 142 Z"
              fill="#C98A4B"
              stroke="#3b1f1c"
              strokeWidth="4"
              strokeLinejoin="round"
            />
            <ellipse
              cx="100"
              cy="104"
              rx="56"
              ry="14"
              fill={isLemon ? "#A9C93A" : "#FBF1DE"}
              stroke="#3b1f1c"
              strokeWidth="3.5"
            />
            {isLemon ? (
              <path
                d="M62 100 Q80 56 100 62 Q120 56 138 100 Z"
                fill="#FBF1DE"
                stroke="#3b1f1c"
                strokeWidth="3.5"
                strokeLinejoin="round"
              />
            ) : (
              <>
                <circle cx="78" cy="88" r="14" fill="#B3243F" stroke="#3b1f1c" strokeWidth="3" />
                <circle cx="102" cy="82" r="15" fill="#5A2A45" stroke="#3b1f1c" strokeWidth="3" />
                <circle cx="124" cy="90" r="13" fill="#B3243F" stroke="#3b1f1c" strokeWidth="3" />
              </>
            )}
          </g>
        );
      }

      case "patisserie-choux": {
        return (
          <g>
            <ellipse cx="100" cy="150" rx="58" ry="11" fill="#3b1f1c" opacity="0.14" />
            <ellipse
              cx="100"
              cy="122"
              rx="52"
              ry="24"
              fill="#C98A4B"
              stroke="#3b1f1c"
              strokeWidth="4"
            />
            <path
              d="M52 110 Q74 96 100 108 T148 110 Q144 126 100 126 Q56 126 52 110 Z"
              fill="#FBF1DE"
              stroke="#3b1f1c"
              strokeWidth="3.5"
            />
            <path
              d="M52 104 C56 66, 144 66, 148 104 Z"
              fill="#5A2A45"
              stroke="#3b1f1c"
              strokeWidth="4"
              strokeLinejoin="round"
            />
            <circle cx="100" cy="64" r="10" fill="#B3243F" stroke="#3b1f1c" strokeWidth="3" />
          </g>
        );
      }

      case "patisserie-mille": {
        return (
          <g>
            <ellipse cx="100" cy="152" rx="66" ry="10" fill="#3b1f1c" opacity="0.14" />
            <rect
              x="44"
              y="122"
              width="112"
              height="18"
              rx="4"
              fill="#C98A4B"
              stroke="#3b1f1c"
              strokeWidth="3.5"
            />
            <rect
              x="48"
              y="102"
              width="104"
              height="20"
              rx="6"
              fill="#FBF1DE"
              stroke="#3b1f1c"
              strokeWidth="3.5"
            />
            <rect
              x="44"
              y="86"
              width="112"
              height="16"
              rx="4"
              fill="#C98A4B"
              stroke="#3b1f1c"
              strokeWidth="3.5"
            />
            <rect
              x="48"
              y="66"
              width="104"
              height="20"
              rx="6"
              fill="#FBF1DE"
              stroke="#3b1f1c"
              strokeWidth="3.5"
            />
            <rect
              x="44"
              y="52"
              width="112"
              height="15"
              rx="4"
              fill="#F28C28"
              stroke="#3b1f1c"
              strokeWidth="3.5"
            />
          </g>
        );
      }

      case "fruit-tropical":
      case "fruit-yogurt":
      case "fruit-citrus": {
        const fruitA = illustration === "fruit-citrus" ? "#F28C28" : "#B3243F";
        const fruitB = illustration === "fruit-yogurt" ? "#E98A7B" : "#A9C93A";
        const baseFill = illustration === "fruit-yogurt" ? "#FBF1DE" : "#F28C28";
        return (
          <g>
            <ellipse cx="100" cy="154" rx="54" ry="10" fill="#3b1f1c" opacity="0.14" />
            <path
              d="M54 80 L146 80 L132 146 L68 146 Z"
              fill="#FBF1DE"
              stroke="#3b1f1c"
              strokeWidth="4"
              strokeLinejoin="round"
            />
            <path
              d="M62 114 L138 114 L132 144 L68 144 Z"
              fill={baseFill}
              stroke="#3b1f1c"
              strokeWidth="3"
            />
            <circle cx="80" cy="84" r="16" fill={fruitA} stroke="#3b1f1c" strokeWidth="3.5" />
            <circle cx="118" cy="86" r="15" fill={fruitB} stroke="#3b1f1c" strokeWidth="3.5" />
            <circle cx="100" cy="70" r="14" fill="#F28C28" stroke="#3b1f1c" strokeWidth="3.5" />
            <path
              d="M100 56 Q116 40 128 52 Q112 64 100 56 Z"
              fill="#A9C93A"
              stroke="#3b1f1c"
              strokeWidth="3"
            />
          </g>
        );
      }
    }
  };

  return (
    <div
      className={`relative flex items-center justify-center overflow-hidden ${className}`}
      style={{
        backgroundColor: "#FBF1DE",
        backgroundImage: `radial-gradient(circle at 50% 42%, ${accentColor}30 0%, #FBF1DE 72%)`,
      }}
    >
      <svg
        viewBox="0 0 200 185"
        className="w-[82%] h-[82%] drop-shadow-[2px_3px_0px_rgba(59,31,28,0.16)]"
        aria-hidden="true"
      >
        {renderDrawing()}
      </svg>
    </div>
  );
}

interface ProductMediaProps {
  product: Product;
  className?: string;
  imgClassName?: string;
}

export function ProductMedia({
  product,
  className = "w-full h-full",
  imgClassName = "w-full h-full object-cover",
}: ProductMediaProps) {
  const resolvedSrc = useResolvedMedia(product.image);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [resolvedSrc]);

  if (resolvedSrc && !imgFailed) {
    return (
      <img
        src={resolvedSrc}
        alt={product.name}
        referrerPolicy="no-referrer"
        loading="lazy"
        onError={() => setImgFailed(true)}
        className={imgClassName}
      />
    );
  }

  return (
    <ProductArtwork
      illustration={product.illustration}
      accentColor={product.accentColor}
      className={className}
    />
  );
}

interface WickerBasketIllustrationProps {
  capacity: number;
  items: Product[];
  compact?: boolean;
  isDropActive?: boolean;
}

export function WickerBasketIllustration({
  capacity,
  items,
  compact = false,
  isDropActive = false,
}: WickerBasketIllustrationProps) {
  const displaySlots = Math.min(items.length, compact ? 5 : 8);
  const visibleItems = items.slice(0, displaySlots);

  return (
    <div
      className={`relative flex flex-col items-center justify-end select-none transition-transform duration-150 ${
        isDropActive ? "scale-[1.04]" : ""
      }`}
    >
      {/* Miniature treats nestled inside the basket rim */}
      <div
        className={`relative z-10 flex items-end justify-center ${
          compact ? "-mb-4 h-10 px-2" : "-mb-5 h-14 px-3"
        }`}
      >
        {visibleItems.length === 0 ? (
          <div className="flex items-center gap-1.5 opacity-60 pb-2">
            {Array.from({ length: Math.min(capacity, compact ? 3 : 4) }).map((_, i) => (
              <span
                key={i}
                className="w-5 h-5 rounded-full border-2 border-dashed border-[#3b1f1c]/45 bg-[#FBF1DE]/80"
              />
            ))}
          </div>
        ) : (
          <div className="flex items-end justify-center -space-x-2">
            {visibleItems.map((prod, idx) => (
              <div
                key={`${prod.id}-${idx}`}
                className={`${
                  compact ? "w-8 h-8" : "w-11 h-11"
                } rounded-full border-2 border-[#3b1f1c] bg-[#FBF1DE] overflow-hidden shadow-[1px_2px_0px_#3b1f1c] transition-transform`}
                style={{
                  transform: `translateY(${idx % 2 === 0 ? "0px" : "-4px"}) rotate(${
                    (idx - Math.floor(visibleItems.length / 2)) * 5
                  }deg)`,
                }}
                title={prod.name}
              >
                <ProductMedia product={prod} imgClassName="w-full h-full object-cover" />
              </div>
            ))}
            {items.length > displaySlots && (
              <div
                className={`${
                  compact ? "w-7 h-7 text-[10px]" : "w-9 h-9 text-xs"
                } rounded-full border-2 border-[#3b1f1c] bg-[#B3243F] text-[#FBF1DE] font-display font-extrabold flex items-center justify-center shadow-[1px_2px_0px_#3b1f1c]`}
              >
                +{items.length - displaySlots}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Hand-drawn woven wicker basket + Morango ribbon bow */}
      <svg
        viewBox="0 0 220 124"
        className={compact ? "w-28 h-16" : "w-44 h-24"}
        aria-hidden="true"
      >
        {/* Wicker handle */}
        <path
          d="M42 54 C46 8, 174 8, 178 54"
          fill="none"
          stroke="#3b1f1c"
          strokeWidth="12"
          strokeLinecap="round"
        />
        <path
          d="M42 54 C46 10, 174 10, 178 54"
          fill="none"
          stroke="#C98A4B"
          strokeWidth="6.5"
          strokeLinecap="round"
        />

        {/* Basket body */}
        <path
          d="M28 54 L192 54 L170 112 C167 117, 161 120, 154 120 L66 120 C59 120, 53 117, 50 112 Z"
          fill="#D9A36A"
          stroke="#3b1f1c"
          strokeWidth="4"
          strokeLinejoin="round"
        />

        {/* Woven wicker horizontal & diagonal lines */}
        <line x1="36" y1="74" x2="184" y2="74" stroke="#3b1f1c" strokeWidth="2.5" opacity="0.6" />
        <line x1="43" y1="94" x2="177" y2="94" stroke="#3b1f1c" strokeWidth="2.5" opacity="0.6" />
        <line x1="66" y1="54" x2="78" y2="119" stroke="#3b1f1c" strokeWidth="2.5" opacity="0.55" />
        <line x1="94" y1="54" x2="98" y2="119" stroke="#3b1f1c" strokeWidth="2.5" opacity="0.55" />
        <line x1="126" y1="54" x2="122" y2="119" stroke="#3b1f1c" strokeWidth="2.5" opacity="0.55" />
        <line x1="154" y1="54" x2="142" y2="119" stroke="#3b1f1c" strokeWidth="2.5" opacity="0.55" />

        {/* Rim braid */}
        <rect
          x="20"
          y="46"
          width="180"
          height="15"
          rx="7.5"
          fill="#C98A4B"
          stroke="#3b1f1c"
          strokeWidth="4"
        />

        {/* Morango ribbon bow centered on basket */}
        <path
          d="M110 60 L92 92 L104 88 L110 66 L116 88 L128 92 Z"
          fill="#B3243F"
          stroke="#3b1f1c"
          strokeWidth="3"
          strokeLinejoin="round"
        />
        <path
          d="M110 58 C94 40, 72 48, 76 62 C80 74, 98 68, 110 60 Z"
          fill="#B3243F"
          stroke="#3b1f1c"
          strokeWidth="3"
          strokeLinejoin="round"
        />
        <path
          d="M110 58 C126 40, 148 48, 144 62 C140 74, 122 68, 110 60 Z"
          fill="#B3243F"
          stroke="#3b1f1c"
          strokeWidth="3"
          strokeLinejoin="round"
        />
        <circle cx="110" cy="59" r="7" fill="#E98A7B" stroke="#3b1f1c" strokeWidth="3" />
      </svg>
    </div>
  );
}
