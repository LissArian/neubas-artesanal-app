import React, { useState } from "react";
import { ChevronDown, ChevronUp, ShieldCheck, X } from "lucide-react";
import type { CookieConsentChoice } from "../utils/cookieConsent";

interface CookieConsentBannerProps {
  visible: boolean;
  currentChoice: CookieConsentChoice | null;
  hasFloatingBasketBar?: boolean;
  onAccept: () => void;
  onReject: () => void;
  onClose?: () => void;
}

function ArtisanalCookieMark() {
  return (
    <svg
      viewBox="0 0 64 64"
      className="w-11 h-11 shrink-0"
      aria-hidden="true"
    >
      {/* Warm baked cookie silhouette */}
      <path
        d="M32 6 C41 6 47 9.5 51.5 15 C55.5 19.8 58 25.5 57.5 33 C57 41.5 52.5 49.5 45 54 C37.5 58.2 27.5 58.5 19.5 54 C11.5 49.5 6.5 41.5 6.5 32.5 C6.5 23.5 11.2 15.2 18.8 10.5 C23 7.8 27.2 6 32 6 Z"
        fill="#E5B272"
        stroke="#432724"
        strokeWidth="2.8"
        strokeLinejoin="round"
      />
      {/* Subtle toasted edge highlight */}
      <path
        d="M15 24 C17.5 16.5 24 11.5 32 11.5 C39.5 11.5 45.5 15 49 20.5"
        fill="none"
        stroke="#F6D7A8"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      {/* Hand-placed dark chocolate chunks */}
      <circle cx="23" cy="23" r="4.1" fill="#432724" />
      <ellipse cx="40.5" cy="21.5" rx="4.4" ry="3.4" transform="rotate(-14 40.5 21.5)" fill="#432724" />
      <circle cx="32.5" cy="34.5" r="4.6" fill="#432724" />
      <ellipse cx="20.5" cy="40.5" rx="3.9" ry="3.2" transform="rotate(18 20.5 40.5)" fill="#432724" />
      <circle cx="44.5" cy="38.5" r="3.8" fill="#432724" />
      <circle cx="32" cy="48" r="2.7" fill="#5A2A45" />
      {/* Tiny crimson Neubas crumb accent */}
      <circle cx="53.5" cy="11.5" r="2.6" fill="#B81D38" />
    </svg>
  );
}

export function CookieConsentBanner({
  visible,
  currentChoice,
  hasFloatingBasketBar = false,
  onAccept,
  onReject,
  onClose,
}: CookieConsentBannerProps) {
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [closing, setClosing] = useState(false);

  if (!visible) return null;

  const triggerChoice = (action: () => void) => {
    setClosing(true);
    window.setTimeout(() => {
      action();
      setClosing(false);
      setDetailsOpen(false);
    }, 170);
  };

  return (
    <aside
      role="dialog"
      aria-label="Preferências de cookies da Neubas"
      aria-live="polite"
      className={`fixed z-50 left-3 right-3 sm:left-auto sm:right-5 sm:w-[392px] transition-all duration-200 ${
        hasFloatingBasketBar
          ? "bottom-[142px] md:bottom-6"
          : "bottom-[72px] md:bottom-5"
      } ${
        closing
          ? "opacity-0 translate-y-3 scale-[0.98] pointer-events-none"
          : "animate-cookie-card"
      }`}
    >
      <div className="rounded-2xl border-[2.5px] border-[#432724] bg-white shadow-neubas-lg p-4 sm:p-5 text-[#432724]">
        <div className="flex items-start gap-3.5">
          <ArtisanalCookieMark />

          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-bold text-[#1E5631] tracking-tight">
                Privacidade · LGPD
              </p>
              {currentChoice !== null && onClose && (
                <button
                  type="button"
                  onClick={() => triggerChoice(onClose)}
                  aria-label="Fechar preferências de cookies"
                  className="w-7 h-7 -mt-1 -mr-1 rounded-lg flex items-center justify-center text-[#432724]/60 hover:text-[#432724] hover:bg-[#FAF7F5] transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <h2 className="font-display font-extrabold text-[17px] leading-snug text-[#432724] mt-0.5">
              Nossos cookies são artesanais — e os do site também.
            </h2>
          </div>
        </div>

        <p className="text-xs text-[#432724]/80 leading-relaxed mt-2.5">
          Usamos o Google Analytics para entender quais doces você mais ama. Se
          recusar, não gravamos cookies de análise e o site segue funcionando
          normalmente.
        </p>

        <button
          type="button"
          onClick={() => setDetailsOpen((prev) => !prev)}
          aria-expanded={detailsOpen}
          className="mt-2 inline-flex items-center gap-1 text-[11px] font-bold text-[#5A2A45] hover:underline"
        >
          <span>{detailsOpen ? "Ocultar detalhes" : "Ver o que cada cookie faz"}</span>
          {detailsOpen ? (
            <ChevronUp className="w-3.5 h-3.5" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5" />
          )}
        </button>

        {detailsOpen && (
          <div className="mt-2.5 pt-2.5 border-t border-[#E7DCD6] space-y-2 text-[11px] text-[#432724]/80 leading-relaxed">
            <div className="flex items-start gap-2">
              <ShieldCheck className="w-3.5 h-3.5 text-[#1E5631] shrink-0 mt-0.5" />
              <p>
                <strong className="text-[#432724]">Essenciais (sempre ativos):</strong>{" "}
                guardam sua sacola, cesta montada e CEP de entrega.
              </p>
            </div>
            <div className="flex items-start gap-2">
              <ShieldCheck className="w-3.5 h-3.5 text-[#B81D38] shrink-0 mt-0.5" />
              <p>
                <strong className="text-[#432724]">Análise (Google Analytics):</strong>{" "}
                opcionais; só são ativados se você clicar em aceitar.
              </p>
            </div>
          </div>
        )}

        <div className="mt-3.5 flex items-center gap-2">
          <button
            type="button"
            onClick={() => triggerChoice(onReject)}
            className="flex-1 min-h-[44px] px-3 rounded-xl border-2 border-[#432724] bg-[#FAF7F5] hover:bg-[#F3ECE8] text-[#432724] text-xs font-bold active-press whitespace-nowrap"
          >
            Recusar
          </button>
          <button
            type="button"
            onClick={() => triggerChoice(onAccept)}
            className="flex-[1.35] min-h-[44px] px-4 rounded-xl border-2 border-[#432724] bg-[#B81D38] hover:bg-[#9E162E] text-white text-xs font-bold shadow-neubas-sm active-press whitespace-nowrap"
          >
            Aceitar cookies
          </button>
        </div>
      </div>
    </aside>
  );
}
