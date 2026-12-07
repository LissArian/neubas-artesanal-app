/**
 * Elegant, lively artisanal Christmas SVG decorations:
 * - Slim festive pine & holly garland strip for the top header
 * - Subtle holly/mistletoe + golden bauble corner flourishes
 * - Minimalist holiday ornament divider
 * Designed in Neubas's 60-30-10 luminous palette (White 60% · Evergreen Pine #1E5631 & Champagne Gold #C89B3C 30% · Berry Red #B81D38 10%).
 */

export function ChristmasGarlandStrip() {
  return (
    <div
      aria-hidden="true"
      className="w-full h-7 sm:h-8 bg-gradient-to-r from-[#1E5631] via-[#25693C] to-[#1E5631] relative overflow-hidden flex items-center justify-center border-b border-[#C89B3C]/60"
    >
      {/* Delicate repeating pine branches, golden stars, and red berries */}
      <svg
        viewBox="0 0 960 32"
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 w-full h-full opacity-95 pointer-events-none"
      >
        <defs>
          <g id="neubas-garland-unit">
            {/* Curved pine swag */}
            <path
              d="M0 6 Q40 24 80 6 Q120 24 160 6"
              fill="none"
              stroke="#143D22"
              strokeWidth="3.5"
              strokeLinecap="round"
            />
            <path
              d="M0 5 Q40 21 80 5 Q120 21 160 5"
              fill="none"
              stroke="#358650"
              strokeWidth="1.8"
              strokeDasharray="4 3"
            />
            {/* Holly leaves left */}
            <path d="M36 16 C30 11 24 12 22 17 C28 19 32 19 36 16 Z" fill="#2E7D47" />
            <path d="M44 16 C50 11 56 12 58 17 C52 19 48 19 44 16 Z" fill="#2E7D47" />
            {/* Three red holly berries */}
            <circle cx="40" cy="17" r="2.6" fill="#E02447" />
            <circle cx="36.5" cy="19.5" r="2.2" fill="#B81D38" />
            <circle cx="43.5" cy="19.5" r="2.2" fill="#B81D38" />
            {/* Hanging champagne gold bauble */}
            <line x1="80" y1="6" x2="80" y2="12" stroke="#E5C068" strokeWidth="1" />
            <circle cx="80" cy="18" r="5" fill="#D9AE4E" stroke="#F8E4A8" strokeWidth="0.8" />
            <circle cx="78.3" cy="16.3" r="1.4" fill="#FFF7DC" opacity="0.85" />
            {/* Crimson ornament right */}
            <line x1="120" y1="15" x2="120" y2="19" stroke="#E5C068" strokeWidth="1" />
            <circle cx="120" cy="23.5" r="4.3" fill="#D92140" stroke="#F8E4A8" strokeWidth="0.7" />
            <circle cx="118.6" cy="22" r="1.2" fill="#FFD9E0" opacity="0.85" />
            {/* Tiny golden sparkle */}
            <path
              d="M158 14 L159.4 17.6 L163 19 L159.4 20.4 L158 24 L156.6 20.4 L153 19 L156.6 17.6 Z"
              fill="#F3D47E"
            />
          </g>
        </defs>
        <use href="#neubas-garland-unit" x="0" y="0" />
        <use href="#neubas-garland-unit" x="160" y="0" />
        <use href="#neubas-garland-unit" x="320" y="0" />
        <use href="#neubas-garland-unit" x="480" y="0" />
        <use href="#neubas-garland-unit" x="640" y="0" />
        <use href="#neubas-garland-unit" x="800" y="0" />
      </svg>

      {/* Crisp centered festive ribbon label */}
      <span className="relative z-10 px-3 py-0.5 rounded-full bg-[#1E5631]/90 border border-[#E5C068]/65 text-[11px] sm:text-xs font-bold tracking-wide text-[#FFF9EB] shadow-xs">
        Natal Neubas · Fornadas &amp; Cestas Especiais
      </span>
    </div>
  );
}

export function ChristmasHollyAccent({ className = "w-14 h-9" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 40"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      {/* Left holly/mistletoe leaf */}
      <path
        d="M31 20 C22 10 10 11 5 18 C11 22 13 28 19 30 C24 27 28 24 31 20 Z"
        fill="#1E5631"
        stroke="#154024"
        strokeWidth="1.4"
      />
      <path d="M28 20 Q18 19 9 19" stroke="#5EA974" strokeWidth="1" strokeLinecap="round" />

      {/* Right holly/mistletoe leaf */}
      <path
        d="M33 20 C42 10 54 11 59 18 C53 22 51 28 45 30 C40 27 36 24 33 20 Z"
        fill="#276B3E"
        stroke="#154024"
        strokeWidth="1.4"
      />
      <path d="M36 20 Q46 19 55 19" stroke="#5EA974" strokeWidth="1" strokeLinecap="round" />

      {/* Hanging golden bauble */}
      <circle cx="32" cy="30" r="6.5" fill="#D9AE4E" stroke="#A67C23" strokeWidth="1.2" />
      <circle cx="29.8" cy="27.8" r="1.9" fill="#FFF7DC" opacity="0.85" />

      {/* Three festive red berries at center */}
      <circle cx="32" cy="18" r="3.6" fill="#C81E3B" stroke="#8E1228" strokeWidth="1" />
      <circle cx="27.5" cy="21.5" r="3" fill="#B81D38" stroke="#8E1228" strokeWidth="0.9" />
      <circle cx="36.5" cy="21.5" r="3" fill="#E02447" stroke="#8E1228" strokeWidth="0.9" />
      <circle cx="31" cy="17" r="1" fill="#FFD5DD" />
    </svg>
  );
}

export function ChristmasWreathBadge({ className = "w-11 h-11" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      {/* Pine wreath ring */}
      <circle
        cx="24"
        cy="24"
        r="16"
        stroke="#1E5631"
        strokeWidth="6.5"
        strokeDasharray="6 2"
      />
      <circle cx="24" cy="24" r="16" stroke="#2F7D49" strokeWidth="3" />
      {/* Tiny gold & red baubles around wreath */}
      <circle cx="11" cy="17" r="2.5" fill="#D9AE4E" />
      <circle cx="37" cy="17" r="2.5" fill="#D9AE4E" />
      <circle cx="12" cy="32" r="2.5" fill="#C81E3B" />
      <circle cx="36" cy="32" r="2.5" fill="#C81E3B" />
      <circle cx="24" cy="40" r="2.5" fill="#D9AE4E" />
      {/* Festive red bow at top */}
      <path d="M24 9 L16 5 L18 12 Z" fill="#B81D38" />
      <path d="M24 9 L32 5 L30 12 Z" fill="#C81E3B" />
      <circle cx="24" cy="9" r="2.4" fill="#D9AE4E" />
    </svg>
  );
}
