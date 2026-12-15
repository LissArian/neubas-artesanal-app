import type { BenefitIconKey, HomeBenefitsConfig } from "../types/neubas";

interface NeubasBenefitsSectionProps {
  config: HomeBenefitsConfig;
}

/**
 * Handcrafted Neubas Artisan Cookie Emblem for the ornamental header divider.
 * Uses Neubas's warm cocoa (#432724), golden dough (#C98A4B), and burgundy (#B81D38) palette.
 */
function NeubasCookieCrest() {
  return (
    <svg
      viewBox="0 0 36 26"
      width="34"
      height="24"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <path
        d="M5.5 14.2C4.9 8.6 10.6 4.4 18.2 4.4C25.8 4.4 31.1 8.4 30.5 14.2C29.9 19.6 24.8 22.4 18 22.4C11.2 22.4 6.1 19.8 5.5 14.2Z"
        fill="#E5B97B"
        stroke="#432724"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <circle cx="13" cy="11.5" r="2" fill="#432724" />
      <circle cx="21.5" cy="10.8" r="1.9" fill="#B81D38" />
      <circle cx="17.8" cy="16.2" r="2.1" fill="#432724" />
      <circle cx="24.5" cy="15.4" r="1.4" fill="#432724" />
      <circle cx="11" cy="16.4" r="1.4" fill="#B81D38" />
    </svg>
  );
}

/**
 * Delicate 4-point editorial flourish star pair flanking the heading.
 */
function EditorialFlourish({ mirror = false }: { mirror?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-flex items-center gap-1 text-[#C89B3C] shrink-0 ${
        mirror ? "flex-row-reverse" : ""
      }`}
    >
      <svg
        viewBox="0 0 24 24"
        width="16"
        height="16"
        fill="currentColor"
        className="text-[#B81D38]"
      >
        <path d="M12 2c.65 6.3 3.25 8.9 9.55 9.55-6.3.65-8.9 3.25-9.55 9.55-.65-6.3-3.25-8.9-9.55-9.55C8.75 10.9 11.35 8.3 12 2Z" />
      </svg>
      <svg
        viewBox="0 0 24 24"
        width="10"
        height="10"
        fill="currentColor"
        className="-mt-3 text-[#C89B3C]"
      >
        <path d="M12 2c.65 6.3 3.25 8.9 9.55 9.55-6.3.65-8.9 3.25-9.55 9.55-.65-6.3-3.25-8.9-9.55-9.55C8.75 10.9 11.35 8.3 12 2Z" />
      </svg>
    </span>
  );
}

/**
 * Custom Neubas handcrafted dual-tone SVG emblems (cocoa, burgundy, gold, pine, cream).
 */
export function NeubasBenefitIcon({
  icon,
  className = "w-16 h-16",
}: {
  icon: BenefitIconKey;
  className?: string;
}) {
  switch (icon) {
    case "ingredientes":
      return (
        <svg
          viewBox="0 0 72 72"
          fill="none"
          aria-hidden="true"
          className={className}
        >
          {/* Soft warm parchment halo */}
          <circle cx="36" cy="36" r="30" fill="#FBF1DE" />
          {/* Botanical sprig */}
          <path
            d="M44 21C49 16 56 17 57 22C52 25 46 25 44 21Z"
            fill="#1E5631"
            opacity="0.9"
          />
          <path
            d="M36 22C34 15 39 11 43 13C43 18 40 21 36 22Z"
            fill="#C89B3C"
          />
          {/* Mixing bowl */}
          <path
            d="M17 34H55C54 46.5 46.5 54 36 54C25.5 54 18 46.5 17 34Z"
            fill="#FFFFFF"
            stroke="#432724"
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
          <path
            d="M14 34H58"
            stroke="#432724"
            strokeWidth="2.6"
            strokeLinecap="round"
          />
          {/* Cocoa bean / real strawberry inside bowl */}
          <path
            d="M27 33C26.5 26.5 32 23 36 26.5C40 23 45.5 26.5 45 33"
            fill="#B81D38"
            stroke="#432724"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          {/* Bowl decorative stripe */}
          <path
            d="M23 42H49"
            stroke="#C89B3C"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <path
            d="M28 54H44"
            stroke="#432724"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        </svg>
      );

    case "recheio":
      return (
        <svg
          viewBox="0 0 72 72"
          fill="none"
          aria-hidden="true"
          className={className}
        >
          <circle cx="36" cy="36" r="30" fill="#FBF1DE" />
          {/* Back half of split stuffed cookie */}
          <path
            d="M16 39C15 27 24.5 19 36 19C47.5 19 57 27 56 39C55.4 45 50 49 43 49H29C22 49 16.6 45 16 39Z"
            fill="#D99B5E"
            stroke="#432724"
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
          {/* Generous melted chocolate / berry filling core */}
          <path
            d="M22 39C24 32.5 30 30 36 30C42 30 48 32.5 50 39C48.5 45 43.5 52 39.5 52C37 52 36.5 47 34.5 47C32.5 47 32 54 29 54C25.5 54 23 45 22 39Z"
            fill="#B81D38"
            stroke="#432724"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          {/* Chocolate chunks on crust */}
          <circle cx="26" cy="27" r="2.6" fill="#432724" />
          <circle cx="37" cy="24.5" r="2.4" fill="#432724" />
          <circle cx="47" cy="28" r="2.5" fill="#432724" />
          {/* Gloss highlight on filling */}
          <path
            d="M31 35C33.5 33.8 38.5 33.8 41 35"
            stroke="#FBF1DE"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      );

    case "artesanal":
      return (
        <svg
          viewBox="0 0 72 72"
          fill="none"
          aria-hidden="true"
          className={className}
        >
          <circle cx="36" cy="36" r="30" fill="#FBF1DE" />
          {/* Handcrafted pastry whisk */}
          <path
            d="M44 28L53 19"
            stroke="#432724"
            strokeWidth="4.2"
            strokeLinecap="round"
          />
          <path
            d="M44 28L53 19"
            stroke="#C89B3C"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <path
            d="M43 29C35 28 24 35 21 44C19.5 48.5 23.5 52.5 28 51C37 48 44 37 43 29Z"
            fill="#FFFFFF"
            stroke="#432724"
            strokeWidth="2.3"
            strokeLinejoin="round"
          />
          <path
            d="M43 29C36 33 28 41 24 48"
            stroke="#432724"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <path
            d="M42.5 29.5C38.5 36.5 31 44.5 24 48.5"
            stroke="#B81D38"
            strokeWidth="1.9"
            strokeLinecap="round"
          />
          {/* Small warm steam / oven heart */}
          <path
            d="M25 25C25 22.5 27.2 21 29 22.8C30.8 21 33 22.5 33 25C33 28 29 30.5 29 30.5C29 30.5 25 28 25 25Z"
            fill="#B81D38"
          />
        </svg>
      );

    case "entrega":
      return (
        <svg
          viewBox="0 0 72 72"
          fill="none"
          aria-hidden="true"
          className={className}
        >
          <circle cx="36" cy="36" r="30" fill="#FBF1DE" />
          {/* Artisan gift box */}
          <rect
            x="19"
            y="31"
            width="34"
            height="22"
            rx="4"
            fill="#FFFFFF"
            stroke="#432724"
            strokeWidth="2.4"
          />
          {/* Box lid */}
          <rect
            x="16.5"
            y="25"
            width="39"
            height="7.5"
            rx="3"
            fill="#FDFBF8"
            stroke="#432724"
            strokeWidth="2.4"
          />
          {/* Burgundy ribbon */}
          <path
            d="M36 25V53"
            stroke="#B81D38"
            strokeWidth="3.2"
          />
          {/* Ribbon bow loops */}
          <path
            d="M36 25C32 18 25 18.5 25.5 22.5C26 25 32 25 36 25Z"
            fill="#B81D38"
            stroke="#432724"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <path
            d="M36 25C40 18 47 18.5 46.5 22.5C46 25 40 25 36 25Z"
            fill="#B81D38"
            stroke="#432724"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          {/* Gold seal */}
          <circle
            cx="36"
            cy="41.5"
            r="4.2"
            fill="#C89B3C"
            stroke="#432724"
            strokeWidth="1.8"
          />
        </svg>
      );
  }
}

/**
 * Editorial artisanal benefits showcase crafted in Neubas's visual language.
 * Inspired by boutique patisserie storytelling: warm cream framed panel,
 * ornamental cookie-and-star Fraunces heading, and 4 balanced value pillars.
 */
export function NeubasBenefitsSection({ config }: NeubasBenefitsSectionProps) {
  if (!config.enabled || !config.items || config.items.length === 0) {
    return null;
  }

  return (
    <section
      aria-label={config.heading}
      className="rounded-[28px] bg-[#FBF4E7] p-2.5 sm:p-4 border border-[#E7D8C5]"
    >
      <div
        className="relative rounded-[22px] border border-[#DFCBB2] bg-[#FDFBF6] px-5 py-8 sm:px-8 sm:py-11 overflow-hidden"
        style={{
          backgroundImage:
            "radial-gradient(circle at 12% 14%, rgba(200, 155, 60, 0.08) 0%, transparent 45%), radial-gradient(circle at 88% 86%, rgba(184, 29, 56, 0.06) 0%, transparent 45%)",
        }}
      >
        {/* Subtle inner artisanal double-frame border */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-2.5 rounded-[16px] border border-[#E8DAC6]/70"
        />

        <div className="relative z-10 max-w-5xl mx-auto space-y-8 sm:space-y-10">
          {/* Ornamental Editorial Header */}
          <header className="text-center space-y-3">
            <div className="flex items-center justify-center gap-3 max-w-xs mx-auto">
              <span
                aria-hidden="true"
                className="h-px flex-1 bg-gradient-to-r from-transparent via-[#C89B3C]/65 to-[#C89B3C]"
              />
              <NeubasCookieCrest />
              <span
                aria-hidden="true"
                className="h-px flex-1 bg-gradient-to-l from-transparent via-[#C89B3C]/65 to-[#C89B3C]"
              />
            </div>

            <h2 className="font-display font-extrabold text-2xl sm:text-[32px] leading-tight text-[#432724] inline-flex items-center justify-center gap-2.5 sm:gap-3.5 max-w-2xl mx-auto">
              <EditorialFlourish />
              <span className="text-balance">{config.heading}</span>
              <EditorialFlourish mirror />
            </h2>
          </header>

          {/* 4 Artisanal Pillars */}
          <ul
            role="list"
            className={`grid grid-cols-2 ${
              config.items.length === 3
                ? "lg:grid-cols-3"
                : "lg:grid-cols-4"
            } gap-x-5 gap-y-7 sm:gap-x-8 sm:gap-y-8`}
          >
            {config.items.map((item) => (
              <li
                key={item.id}
                className="flex flex-col items-center text-center space-y-2.5 px-1"
              >
                <span className="inline-flex items-center justify-center mb-1">
                  <NeubasBenefitIcon
                    icon={item.icon}
                    className="w-16 h-16 sm:w-[70px] sm:h-[70px]"
                  />
                </span>
                <strong className="font-display font-extrabold text-base sm:text-lg leading-snug text-[#432724]">
                  {item.title}
                </strong>
                {item.text && (
                  <span className="text-xs sm:text-sm text-[#432724]/78 leading-relaxed max-w-[22ch]">
                    {item.text}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
