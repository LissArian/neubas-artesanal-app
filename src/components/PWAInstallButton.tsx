import { Download, Share, Smartphone, WifiOff, X } from "lucide-react";
import { useState } from "react";
import { useOnlineStatus, usePWAInstall } from "../hooks/usePWAInstall";

interface PWAInstallButtonProps {
  compact?: boolean;
}

export function PWAInstallButton({ compact = false }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  // Automatically hide when already running as an installed standalone app
  if (isInstalled) {
    return null;
  }

  // Android / Chrome / Edge one-tap native install prompt
  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        aria-label="Instalar aplicativo Neubas"
        className={
          compact
            ? "min-h-[40px] px-3 rounded-xl bg-[#F28C28] hover:bg-[#df7d1e] text-[#3b1f1c] border-2 border-[#3b1f1c] shadow-neubas-sm active-press text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            : "w-full min-h-[48px] px-4 rounded-xl bg-[#F28C28] hover:bg-[#df7d1e] text-[#3b1f1c] border-2 border-[#3b1f1c] shadow-neubas-sm active-press font-display font-extrabold text-sm inline-flex items-center justify-center gap-2"
        }
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>{compact ? "Instalar" : "Instalar app no celular"}</span>
      </button>
    );
  }

  // iOS Safari guided installation modal
  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          aria-label="Instalar aplicativo Neubas no iPhone"
          className={
            compact
              ? "min-h-[40px] px-2.5 rounded-xl bg-white text-[#3b1f1c] border-2 border-[#3b1f1c] shadow-neubas-sm active-press text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              : "w-full min-h-[48px] px-4 rounded-xl bg-[#FBF1DE] text-[#3b1f1c] border-2 border-[#3b1f1c] shadow-neubas-sm active-press font-display font-extrabold text-sm inline-flex items-center justify-center gap-2"
          }
        >
          <Smartphone className="w-4 h-4 shrink-0 text-[#B3243F]" />
          <span>{compact ? "App" : "Instalar no iPhone"}</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#3b1f1c]/60 p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Como instalar no iPhone"
            onClick={() => setShowIOSGuide(false)}
          >
            <div
              className="w-full max-w-sm rounded-2xl bg-[#FBF1DE] border-[3px] border-[#3b1f1c] shadow-neubas-lg p-5 space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display font-extrabold text-lg text-[#3b1f1c]">
                  Instalar Neubas no iPhone
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Fechar instruções"
                  className="w-9 h-9 rounded-xl bg-white border-2 border-[#3b1f1c] flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <ol className="text-sm text-[#3b1f1c]/85 space-y-2.5 leading-relaxed">
                <li className="flex items-start gap-2">
                  <span className="font-display font-extrabold text-[#B3243F]">1.</span>
                  <span>
                    Toque no botão <strong>Compartilhar</strong>{" "}
                    <Share className="inline w-4 h-4 -mt-0.5 text-[#5A2A45]" />{" "}
                    na barra do Safari.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-display font-extrabold text-[#B3243F]">2.</span>
                  <span>
                    Role para baixo e toque em <strong>Adicionar à Tela de Início</strong>.
                  </span>
                </li>
              </ol>

              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full min-h-[44px] rounded-xl bg-[#B3243F] text-[#FBF1DE] border-2 border-[#3b1f1c] shadow-neubas-sm active-press font-display font-extrabold text-sm"
              >
                Entendi
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-[78px] md:bottom-5 left-4 z-40 inline-flex items-center gap-2 rounded-xl bg-[#5A2A45] text-[#FBF1DE] border-2 border-[#3b1f1c] shadow-neubas-sm px-3 py-1.5 text-xs font-bold"
    >
      <WifiOff className="w-3.5 h-3.5 text-[#F28C28] shrink-0" />
      <span>Modo offline · Cardápio salvo disponível</span>
    </div>
  );
}
