import type { BenefitIconKey, HomeBenefitsConfig } from "../types/neubas";

interface NeubasBenefitsSectionProps {
  config: HomeBenefitsConfig;
}

/**
 * Handcrafted Neubas line-art SVG emblems using dynamic CSS theme variables
 * so the section adapts automatically to Neubas's Official or Seasonal palettes.
 */
export function NeubasBenefitIcon({
  icon,
  className = "w-12 h-12",
}: {
  icon: BenefitIconKey;
  className?: string;
}) {
  switch (icon) {
    case "ingredientes":
      return (
        <svg
          viewBox="0 0 64 64"
          fill="none"
          aria-hidden="true"
          className={className}
        >
          <path
            d="M40 16C45 11.5 51.5 12.5 52.5 17C48 19.8 42.5 19.8 40 16Z"
            fill="var(--neubas-secondary, #1E5631)"
          />
          <path
            d="M32 17.5C30.5 11.5 35 8 38.5 9.8C38.5 14 36 16.5 32 17.5Z"
            fill="var(--neubas-accent, #C89B3C)"
          />
          <path
            d="M14 29H50C49 41.5 42 48.5 32 48.5C22 48.5 15 41.5 14 29Z"
            fill="#FFFFFF"
            stroke="var(--neubas-ink, #432724)"
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
          <path
            d="M11 29H53"
            stroke="var(--neubas-ink, #432724)"
            strokeWidth="2.6"
            strokeLinecap="round"
          />
          <path
            d="M23.5 28C23 22 28.5 19 32 22.5C35.5 19 41 22 40.5 28"
            fill="var(--neubas-primary, #B81D38)"
            stroke="var(--neubas-ink, #432724)"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <path
            d="M21 37H43"
            stroke="var(--neubas-accent, #C89B3C)"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <path
            d="M24 49H40"
            stroke="var(--neubas-ink, #432724)"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        </svg>
      );

    case "recheio":
      return (
        <svg
          viewBox="0 0 64 64"
          fill="none"
          aria-hidden="true"
          className={className}
        >
          <path
            d="M13 34C12 22.5 21 15 32 15C43 15 52 22.5 51 34C50.4 40 45.2 44 38.5 44H25.5C18.8 44 13.6 40 13 34Z"
            fill="#FFFFFF"
            stroke="var(--neubas-ink, #432724)"
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
          <path
            d="M19 34C21 28 26.5 25.5 32 25.5C37.5 25.5 43 28 45 34C43.5 40 39 47.5 35.2 47.5C33 47.5 32.5 42.5 30.8 42.5C29 42.5 28.5 50 25.8 50C22.4 50 20 40 19 34Z"
            fill="var(--neubas-primary, #B81D38)"
            stroke="var(--neubas-ink, #432724)"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <circle cx="22.5" cy="23" r="2.4" fill="var(--neubas-ink, #432724)" />
          <circle cx="33" cy="20.5" r="2.2" fill="var(--neubas-accent, #C89B3C)" />
          <circle cx="42.5" cy="23.5" r="2.3" fill="var(--neubas-ink, #432724)" />
          <path
            d="M27.5 30.5C29.8 29.5 34.2 29.5 36.5 30.5"
            stroke="#FFFFFF"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      );

    case "artesanal":
      return (
        <svg
          viewBox="0 0 64 64"
          fill="none"
          aria-hidden="true"
          className={className}
        >
          <path
            d="M39 24L49 14"
            stroke="var(--neubas-ink, #432724)"
            strokeWidth="4.2"
            strokeLinecap="round"
          />
          <path
            d="M39 24L49 14"
            stroke="var(--neubas-accent, #C89B3C)"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <path
            d="M38 25C30.5 24 20 31 17 39.5C15.6 43.8 19.4 47.5 23.8 46.2C32.5 43.4 39 32.5 38 25Z"
            fill="#FFFFFF"
            stroke="var(--neubas-ink, #432724)"
            strokeWidth="2.3"
            strokeLinejoin="round"
          />
          <path
            d="M38 25C31.5 29 24 36.5 20 43.5"
            stroke="var(--neubas-ink, #432724)"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <path
            d="M37.5 25.5C33.8 32.2 26.8 39.8 20 44"
            stroke="var(--neubas-primary, #B81D38)"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <path
            d="M19 20.5C19 18 21.2 16.5 23 18.3C24.8 16.5 27 18 27 20.5C27 23.5 23 26 23 26C23 26 19 23.5 19 20.5Z"
            fill="var(--neubas-primary, #B81D38)"
          />
        </svg>
      );

    case "entrega":
      return (
        <svg
          viewBox="0 0 64 64"
          fill="none"
          aria-hidden="true"
          className={className}
        >
          <rect
            x="15"
            y="27"
            width="34"
            height="22"
            rx="4"
            fill="#FFFFFF"
            stroke="var(--neubas-ink, #432724)"
            strokeWidth="2.4"
          />
          <rect
            x="12.5"
            y="21"
            width="39"
            height="7.5"
            rx="3"
            fill="#FFFFFF"
            stroke="var(--neubas-ink, #432724)"
            strokeWidth="2.4"
          />
          <path
            d="M32 21V49"
            stroke="var(--neubas-primary, #B81D38)"
            strokeWidth="3.2"
          />
          <path
            d="M32 21C28 14 21 14.5 21.5 18.5C22 21 28 21 32 21Z"
            fill="var(--neubas-primary, #B81D38)"
            stroke="var(--neubas-ink, #432724)"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <path
            d="M32 21C36 14 43 14.5 42.5 18.5C42 21 36 21 32 21Z"
            fill="var(--neubas-primary, #B81D38)"
            stroke="var(--neubas-ink, #432724)"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <circle
            cx="32"
            cy="37.5"
            r="4.2"
            fill="var(--neubas-accent, #C89B3C)"
            stroke="var(--neubas-ink, #432724)"
            strokeWidth="1.8"
          />
        </svg>
      );
  }
}

/**
 * Unmistakable Neubas Signature Patisserie Manifesto:
 * Crisp white editorial canvas anchored by a bold solid brand-primary header strip,
 * bespoke "N" Neubas wax-seal monogram, and clean architectural hairline columns.
 * Zero generic cream/beige AI clichés — dynamically follows Neubas's active palette.
 */
export function NeubasBenefitsSection({ config }: NeubasBenefitsSectionProps) {
  if (!config.enabled || !config.items || config.items.length === 0) {
    return null;
  }

  return (
    <section
      aria-label={config.heading}
      className="rounded-3xl border border-[#432724]/15 bg-white shadow-neubas overflow-hidden"
    >
      {/* Signature Coffee-Brown Editorial Band (30% Marrom Café · blocos e títulos) */}
      <div
        className="px-5 py-6 sm:px-8 sm:py-7 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b-2"
        style={{
          backgroundColor: "var(--neubas-secondary, #4B2E22)",
          borderBottomColor: "var(--neubas-primary, #B3122F)",
        }}
      >
        <div className="space-y-1 max-w-2xl">
          <p className="text-[11px] font-bold tracking-[0.16em] uppercase text-[#FAF6F0]/80">
            Assinatura Neubas · Pinheiros - ES
          </p>
          <h2 className="font-display font-extrabold text-2xl sm:text-[30px] leading-tight text-white text-balance">
            {config.heading}
          </h2>
        </div>

        {/* Crisp Neubas Monogram Seal with 10% Cherry Red accent */}
        <div
          aria-hidden="true"
          className="hidden sm:flex items-center justify-center w-14 h-14 rounded-2xl border border-white/20 shrink-0 shadow-neubas-sm"
          style={{ backgroundColor: "var(--neubas-primary, #B3122F)" }}
        >
          <span className="font-display font-extrabold text-2xl tracking-tight text-white">
            N
          </span>
        </div>
      </div>

      {/* Crisp White Editorial Pillars with Architectural Hairline Dividers */}
      <ul
        role="list"
        className={`grid grid-cols-1 sm:grid-cols-2 ${
          config.items.length === 3 ? "lg:grid-cols-3" : "lg:grid-cols-4"
        } divide-y sm:divide-y-0 sm:divide-x divide-[#4B2E22]/10 bg-white`}
      >
        {config.items.map((item, idx) => (
          <li
            key={item.id}
            className="p-5 sm:p-6 flex flex-col justify-between gap-4 bg-white"
          >
            <div className="flex items-start justify-between gap-3">
              <NeubasBenefitIcon icon={item.icon} className="w-12 h-12 shrink-0" />
              <span
                className="font-display font-extrabold text-sm tabular-nums opacity-55"
                style={{ color: "var(--neubas-primary, #B81D38)" }}
              >
                {String(idx + 1).padStart(2, "0")}
              </span>
            </div>

            <div className="space-y-1.5">
              <strong
                className="block font-display font-extrabold text-base sm:text-[17px] leading-snug"
                style={{ color: "var(--neubas-ink, #432724)" }}
              >
                {item.title}
              </strong>
              {item.text && (
                <p
                  className="text-xs sm:text-sm leading-relaxed opacity-80"
                  style={{ color: "var(--neubas-ink, #432724)" }}
                >
                  {item.text}
                </p>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
