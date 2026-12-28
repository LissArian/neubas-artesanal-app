/**
 * Celebratory artisanal New Year (Réveillon) SVG decorations for Neubas Confeitaria:
 * - Slim midnight-navy & champagne-gold garland strip with sparkling starbursts & effervescence
 * - Champagne starburst badge next to editorial headings
 * - Clinking champagne & golden firework flourish for feature cards
 */

export function NewYearGarlandStrip() {
  return (
    <div
      aria-hidden="true"
      className="w-full h-7 sm:h-8 bg-gradient-to-r from-[#142038] via-[#1E3156] to-[#142038] relative overflow-hidden flex items-center justify-center border-b border-[#D4AF37]/75"
    >
      {/* Delicate repeating champagne-gold light strings, firework starbursts & floating bubbles */}
      <svg
        viewBox="0 0 960 32"
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 w-full h-full opacity-95 pointer-events-none"
      >
        <defs>
          <g id="neubas-newyear-unit">
            {/* Golden draped celebration string */}
            <path
              d="M0 5 Q40 20 80 5 Q120 20 160 5"
              fill="none"
              stroke="#C8A24A"
              strokeWidth="1.2"
              opacity="0.7"
            />
            {/* Hanging champagne droplets */}
            <circle cx="20" cy="12" r="1.4" fill="#F8E7B0" opacity="0.85" />
            <circle cx="40" cy="16" r="2.2" fill="#E6C365" />
            <circle cx="60" cy="12" r="1.4" fill="#FFF8DC" opacity="0.8" />

            {/* Starburst firework center */}
            <g transform="translate(80, 17)" className="animate-ny-twinkle">
              <line x1="0" y1="-8" x2="0" y2="8" stroke="#F6DC8C" strokeWidth="1.1" strokeLinecap="round" />
              <line x1="-8" y1="0" x2="8" y2="0" stroke="#F6DC8C" strokeWidth="1.1" strokeLinecap="round" />
              <line x1="-5.5" y1="-5.5" x2="5.5" y2="5.5" stroke="#D4AF37" strokeWidth="0.95" strokeLinecap="round" />
              <line x1="5.5" y1="-5.5" x2="-5.5" y2="5.5" stroke="#D4AF37" strokeWidth="0.95" strokeLinecap="round" />
              <circle cx="0" cy="0" r="2.1" fill="#FFF8DC" />
            </g>

            {/* Effervescent champagne bubbles */}
            <circle cx="102" cy="21" r="1.5" fill="#F4D77B" opacity="0.7" />
            <circle cx="107" cy="14" r="1.1" fill="#FFF8DC" opacity="0.9" />
            <circle cx="120" cy="17" r="2.1" fill="#D4AF37" />
            <circle cx="120" cy="17" r="0.8" fill="#FFF9E6" />
            <circle cx="136" cy="22" r="1.2" fill="#F6DC8C" opacity="0.75" />

            {/* Four-point champagne sparkle */}
            <path
              d="M158 10 L159.5 14.5 L164 16 L159.5 17.5 L158 22 L156.5 17.5 L152 16 L156.5 14.5 Z"
              fill="#F8E5A3"
            />
          </g>
        </defs>
        <use href="#neubas-newyear-unit" x="0" y="0" />
        <use href="#neubas-newyear-unit" x="160" y="0" />
        <use href="#neubas-newyear-unit" x="320" y="0" />
        <use href="#neubas-newyear-unit" x="480" y="0" />
        <use href="#neubas-newyear-unit" x="640" y="0" />
        <use href="#neubas-newyear-unit" x="800" y="0" />
      </svg>

      {/* Subtle editorial festive greeting centered on desktop */}
      <span className="relative z-10 px-3 py-0.5 rounded-full bg-[#142038]/85 border border-[#D4AF37]/50 text-[10px] sm:text-[11px] font-display font-bold tracking-[0.14em] uppercase text-[#F9E7B2]">
        ✦ Feliz Ano Novo · Fornada de Réveillon ✦
      </span>
    </div>
  );
}

export function NewYearBurstAccent({ className = "w-14 h-9" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 40"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      {/* Left champagne flute silhouette tilted */}
      <g transform="rotate(-14 24 24)">
        <path
          d="M19 10 H29 L27.5 22 C27.2 24.4 25.7 26 24 26 C22.3 26 20.8 24.4 20.5 22 Z"
          fill="#FAF2D6"
          stroke="#8F6514"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
        <path
          d="M20.2 15.5 H27.8 L27.2 21.5 C26.9 23.4 25.6 24.7 24 24.7 C22.4 24.7 21.1 23.4 20.8 21.5 Z"
          fill="#E5BE5C"
          opacity="0.85"
        />
        <line x1="24" y1="26" x2="24" y2="34" stroke="#8F6514" strokeWidth="1.4" strokeLinecap="round" />
        <line x1="20" y1="34" x2="28" y2="34" stroke="#8F6514" strokeWidth="1.5" strokeLinecap="round" />
      </g>

      {/* Right champagne flute silhouette tilted */}
      <g transform="rotate(14 40 24)">
        <path
          d="M35 10 H45 L43.5 22 C43.2 24.4 41.7 26 40 26 C38.3 26 36.8 24.4 36.5 22 Z"
          fill="#FAF2D6"
          stroke="#1B2A4A"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
        <path
          d="M36.2 15.5 H43.8 L43.2 21.5 C42.9 23.4 41.6 24.7 40 24.7 C38.4 24.7 37.1 23.4 36.8 21.5 Z"
          fill="#D4AF37"
          opacity="0.9"
        />
        <line x1="40" y1="26" x2="40" y2="34" stroke="#1B2A4A" strokeWidth="1.4" strokeLinecap="round" />
        <line x1="36" y1="34" x2="44" y2="34" stroke="#1B2A4A" strokeWidth="1.5" strokeLinecap="round" />
      </g>

      {/* Golden celebration sparkles above the toast */}
      <path
        d="M32 2 L33.4 6.1 L37.5 7.5 L33.4 8.9 L32 13 L30.6 8.9 L26.5 7.5 L30.6 6.1 Z"
        fill="#D4AF37"
      />
      <circle cx="14" cy="9" r="1.8" fill="#D4AF37" />
      <circle cx="50" cy="8" r="1.8" fill="#8F6514" />
      <circle cx="24" cy="5" r="1.2" fill="#1B2A4A" opacity="0.7" />
      <circle cx="42" cy="5" r="1.2" fill="#D4AF37" />
    </svg>
  );
}

export function NewYearSparkleBadge({ className = "w-11 h-11" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      {/* Midnight & champagne celebratory medallion */}
      <circle cx="24" cy="24" r="19" fill="#1B2A4A" stroke="#D4AF37" strokeWidth="2.4" />
      <circle
        cx="24"
        cy="24"
        r="15"
        stroke="#F6DC8C"
        strokeWidth="1"
        strokeDasharray="2.5 3.5"
        opacity="0.8"
      />
      {/* Radial firework rays */}
      <line x1="24" y1="10" x2="24" y2="38" stroke="#D4AF37" strokeWidth="1.4" strokeLinecap="round" />
      <line x1="10" y1="24" x2="38" y2="24" stroke="#D4AF37" strokeWidth="1.4" strokeLinecap="round" />
      <line x1="14.5" y1="14.5" x2="33.5" y2="33.5" stroke="#F6DC8C" strokeWidth="1.2" strokeLinecap="round" />
      <line x1="33.5" y1="14.5" x2="14.5" y2="33.5" stroke="#F6DC8C" strokeWidth="1.2" strokeLinecap="round" />
      {/* Bright 4-point central champagne star */}
      <path
        d="M24 12 L26.5 21.5 L36 24 L26.5 26.5 L24 36 L21.5 26.5 L12 24 L21.5 21.5 Z"
        fill="#F8E4A0"
        stroke="#8F6514"
        strokeWidth="0.9"
      />
      <circle cx="24" cy="24" r="2.6" fill="#FFFFFF" />
      {/* Tiny corner stars */}
      <circle cx="15" cy="18" r="1.3" fill="#F8E4A0" />
      <circle cx="33" cy="30" r="1.3" fill="#F8E4A0" />
    </svg>
  );
}
