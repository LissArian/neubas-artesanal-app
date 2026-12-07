import {
  ArrowRight,
  CheckCircle2,
  HelpCircle,
  MapPin,
  Package,
  Search,
  ShoppingBasket,
  Truck,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { formatBRL } from "../config/neubasConfig";
import type { DeliveryLocation, ShippingConfig } from "../types/neubas";
import {
  createPinheirosPresetLocation,
  formatCepInput,
  lookupCepLocation,
  resolveShippingConfig,
} from "../utils/shippingZones";

interface LocationOnboardingModalProps {
  isOpen: boolean;
  currentLocation: DeliveryLocation | null;
  shippingConfig?: ShippingConfig;
  onSelectLocation: (loc: DeliveryLocation) => void;
  onClose: () => void;
  onOpenTutorial: () => void;
}

export function LocationOnboardingModal({
  isOpen,
  currentLocation,
  shippingConfig,
  onSelectLocation,
  onClose,
  onOpenTutorial,
}: LocationOnboardingModalProps) {
  const [cepInput, setCepInput] = useState(currentLocation?.cep ?? "");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [previewLoc, setPreviewLoc] = useState<DeliveryLocation | null>(
    currentLocation
  );

  const resolvedShipping = resolveShippingConfig(shippingConfig);

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      setCepInput(currentLocation?.cep ?? "");
      setPreviewLoc(currentLocation);
      setErrorMsg("");
    }
  }, [isOpen, currentLocation]);

  if (!isOpen) return null;

  const handleChoosePinheiros = () => {
    const loc = createPinheirosPresetLocation(resolvedShipping);
    onSelectLocation(loc);
    onClose();
  };

  const handleLookupCep = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setLoading(true);
    const result = await lookupCepLocation(cepInput, resolvedShipping);
    setLoading(false);

    if (result.error || !result.location) {
      setErrorMsg(result.error || "Não foi possível consultar este CEP.");
      return;
    }

    setPreviewLoc(result.location);
  };

  const handleConfirmPreview = () => {
    if (!previewLoc) return;
    onSelectLocation(previewLoc);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#432724]/50 backdrop-blur-[2px] p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Onde vamos entregar seus doces"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[490px] max-h-[92dvh] bg-white border-t sm:border border-[#E7DCD6] rounded-t-3xl sm:rounded-3xl shadow-neubas-lg flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 bg-[#FDFBF8] border-b border-[#E7DCD6] flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-bold text-[#1E5631]">
              Bem-vindo(a) à Neubas
            </p>
            <h2 className="font-display font-extrabold text-2xl text-[#432724] leading-tight mt-0.5">
              Onde vamos entregar seus doces?
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar escolha de cidade"
            className="w-11 h-11 rounded-xl bg-white border border-[#E7DCD6] text-[#432724] active-press flex items-center justify-center shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] space-y-5">
          <p className="text-sm sm:text-base text-[#432724]/85 leading-relaxed">
            Informe sua cidade para calcularmos o frete certinho e mostrar quais doces estão disponíveis para você:
          </p>

          {/* 1-Tap Giant Button for Pinheiros-ES Residents */}
          <button
            type="button"
            onClick={handleChoosePinheiros}
            className="w-full p-4 rounded-2xl bg-[#B81D38] hover:bg-[#9E172F] text-white shadow-neubas active-press text-left flex items-start gap-3.5 transition-colors"
          >
            <div className="w-11 h-11 rounded-xl bg-white text-[#B81D38] flex items-center justify-center shrink-0 mt-0.5 shadow-xs">
              <MapPin className="w-6 h-6" />
            </div>
            <div className="space-y-1 flex-1">
              <div className="font-display font-extrabold text-lg leading-snug">
                Moro em Pinheiros - ES
              </div>
              <p className="text-xs sm:text-sm text-white/95 leading-snug">
                Entrega pessoal na cidade (
                {resolvedShipping.pinheirosFee === 0
                  ? "grátis"
                  : formatBRL(resolvedShipping.pinheirosFee)}
                {resolvedShipping.pinheirosFee > 0 &&
                resolvedShipping.pinheirosFreeThreshold > 0
                  ? ` · grátis acima de ${formatBRL(
                      resolvedShipping.pinheirosFreeThreshold
                    )}`
                  : ""}
                ), sem Correios e com{" "}
                <strong>
                  todos os doces, bolos, sobremesas, leite fresco e saladas de fruta
                </strong>{" "}
                liberados.
              </p>
            </div>
            <ArrowRight className="w-5 h-5 shrink-0 mt-1" />
          </button>

          {/* Divider */}
          <div className="flex items-center gap-3 text-xs font-bold text-[#432724]/55">
            <span className="h-px flex-1 bg-[#E7DCD6]" />
            <span>OU DIGITE SEU CEP (OUTRAS CIDADES DO ES E BRASIL)</span>
            <span className="h-px flex-1 bg-[#E7DCD6]" />
          </div>

          {/* CEP Lookup Form */}
          <form onSubmit={handleLookupCep} className="space-y-3">
            <label
              htmlFor="neubas-onboarding-cep"
              className="block text-sm font-bold text-[#432724]"
            >
              Digite os 8 números do seu CEP:
            </label>
            <div className="flex gap-2">
              <input
                id="neubas-onboarding-cep"
                type="text"
                inputMode="numeric"
                value={cepInput}
                onChange={(e) => {
                  setCepInput(formatCepInput(e.target.value));
                  setErrorMsg("");
                }}
                placeholder="Ex.: 29000-000"
                className="flex-1 min-h-[52px] rounded-xl border border-[#D8C9C1] bg-[#FDFBF8] px-4 text-lg font-bold tracking-wide text-[#432724] tabular-nums placeholder:font-normal placeholder:text-base"
              />
              <button
                type="submit"
                disabled={loading}
                className="min-h-[52px] px-5 rounded-xl bg-[#1E5631] hover:bg-[#174627] text-white shadow-neubas-sm active-press font-display font-extrabold text-sm inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Search className="w-4 h-4" />
                <span>{loading ? "Buscando..." : "Buscar"}</span>
              </button>
            </div>

            {errorMsg && (
              <p className="text-sm font-bold text-[#B81D38] bg-[#B81D38]/8 border border-[#B81D38]/40 rounded-xl px-3.5 py-2.5">
                {errorMsg}
              </p>
            )}
          </form>

          {/* Result Card after CEP Lookup */}
          {previewLoc && (
            <div className="rounded-2xl border border-[#1E5631]/30 bg-[#F2F8F4] p-4 space-y-3">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-[#1E5631] shrink-0 mt-0.5" />
                <div className="space-y-1 text-sm">
                  <p className="font-display font-extrabold text-base text-[#432724]">
                    {previewLoc.city}
                    {previewLoc.uf ? ` - ${previewLoc.uf}` : ""} ({previewLoc.cep})
                  </p>
                  <p className="text-[#432724]/85 font-medium">
                    <Truck className="w-4 h-4 inline mr-1.5 text-[#1E5631]" />
                    {previewLoc.methodLabel}
                  </p>
                  <p className="text-xs sm:text-sm text-[#432724]/80">
                    Frete estimado:{" "}
                    <strong className="text-[#432724] tabular-nums">
                      {previewLoc.shippingFee === 0
                        ? "Grátis"
                        : formatBRL(previewLoc.shippingFee)}
                    </strong>{" "}
                    (grátis acima de{" "}
                    <strong className="tabular-nums">
                      {formatBRL(previewLoc.freeShippingThreshold)}
                    </strong>
                    ) · {previewLoc.estimatedDays}
                  </p>
                  {previewLoc.zone !== "pinheiros" && (
                    <p className="text-xs text-[#1E5631] font-bold pt-1">
                      Biscoitos, cookies, bolos, geleias, doces de tacho e Linha Fitness vão pelos Correios com embalagem protetora. Itens gelados, leite fresco e saladas de fruta são exclusivos para entrega pessoal em Pinheiros - ES.
                    </p>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={handleConfirmPreview}
                className="w-full min-h-[50px] px-4 py-3 rounded-xl bg-[#1E5631] hover:bg-[#174627] text-white shadow-neubas-sm active-press font-display font-extrabold text-base flex items-center justify-center gap-2"
              >
                <span>Confirmar esta cidade e ver doces</span>
                <ArrowRight className="w-5 h-5" />
              </button>
            </div>
          )}

          {/* Bottom Helper Links */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 pt-2 border-t border-[#E7DCD6]">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenTutorial();
              }}
              className="min-h-[46px] px-4 rounded-xl bg-[#FDFBF8] border border-[#E7DCD6] text-sm font-bold text-[#432724] inline-flex items-center justify-center gap-2 active-press"
            >
              <HelpCircle className="w-4 h-4 text-[#B81D38]" />
              <span>Como comprar? (Passo a passo)</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="min-h-[46px] px-4 rounded-xl bg-white border border-[#E7DCD6] text-sm font-bold text-[#432724]/75 active-press"
            >
              Ver doces primeiro
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface HowToBuyModalProps {
  isOpen: boolean;
  onClose: () => void;
  onGoToMesa: () => void;
}

export function HowToBuyModal({
  isOpen,
  onClose,
  onGoToMesa,
}: HowToBuyModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#432724]/50 backdrop-blur-[2px] p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Como comprar na Neubas passo a passo"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[490px] max-h-[92dvh] bg-white border-t sm:border border-[#E7DCD6] rounded-t-3xl sm:rounded-3xl shadow-neubas-lg flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 bg-[#FDFBF8] border-b border-[#E7DCD6] flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-bold text-[#1E5631]">Ajuda rápida</p>
            <h2 className="font-display font-extrabold text-2xl text-[#432724] leading-tight mt-0.5">
              Como comprar em 3 passos simples
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar guia"
            className="w-11 h-11 rounded-xl bg-white border border-[#E7DCD6] text-[#432724] active-press flex items-center justify-center shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] space-y-4">
          <ol className="space-y-3.5">
            <li className="rounded-2xl border border-[#E7DCD6] bg-[#FDFBF8] p-4 flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-[#B81D38] text-white font-display font-extrabold text-lg flex items-center justify-center shrink-0">
                1
              </div>
              <div className="space-y-1">
                <h3 className="font-display font-extrabold text-base text-[#432724]">
                  Escolha os pacotes e potes que você quer
                </h3>
                <p className="text-sm text-[#432724]/85 leading-relaxed">
                  Toque no botão vermelho <strong>“+ Colocar na cesta”</strong> nos vídeos ou em{" "}
                  <strong>“+ Adicionar”</strong> na aba <strong>Montar Cesta</strong>. Nossos biscoitos e cookies vêm em pacotinhos ou potes recheados; apenas o leite e as saladas de fruta são unitários.
                </p>
              </div>
            </li>

            <li className="rounded-2xl border border-[#E7DCD6] bg-[#FDFBF8] p-4 flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-[#C89B3C] text-white font-display font-extrabold text-lg flex items-center justify-center shrink-0">
                2
              </div>
              <div className="space-y-1">
                <h3 className="font-display font-extrabold text-base text-[#432724]">
                  Toque em “Ver cesta e finalizar” lá embaixo
                </h3>
                <p className="text-sm text-[#432724]/85 leading-relaxed">
                  Sempre que houver doces na sua cesta, uma barra grande fica fixa na parte de baixo da tela mostrando quantos itens você escolheu e o valor. No celular, você também pode rolar a tela para baixo com o dedo para conferir tudo!
                </p>
              </div>
            </li>

            <li className="rounded-2xl border border-[#E7DCD6] bg-[#FDFBF8] p-4 flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-[#1E5631] text-white font-display font-extrabold text-lg flex items-center justify-center shrink-0">
                3
              </div>
              <div className="space-y-1">
                <h3 className="font-display font-extrabold text-base text-[#432724]">
                  Escolha embalagem, recado e pagamento
                </h3>
                <p className="text-sm text-[#432724]/85 leading-relaxed">
                  Toque na embalagem desejada (<strong>Caixa Kraft</strong>,{" "}
                  <strong>Caixa Presente</strong> ou <strong>Embalagem Especial de Natal</strong>), escreva um recado se quiser e clique em{" "}
                  <strong>“Finalizar pedido”</strong> para pagar online (InfinitePay Pix ou Cartão) ou combinar pelo WhatsApp.
                </p>
              </div>
            </li>
          </ol>

          <div className="rounded-xl bg-[#F2F8F4] border border-[#1E5631]/25 p-3.5 flex items-start gap-2.5 text-sm text-[#432724]/85">
            <Package className="w-5 h-5 text-[#1E5631] shrink-0 mt-0.5" />
            <p>
              <strong>Dica:</strong> Se tiver qualquer dúvida, você também pode chamar a gente direto no WhatsApp da Neubas a qualquer momento!
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              onClose();
              onGoToMesa();
            }}
            className="w-full min-h-[54px] px-4 py-3 rounded-2xl bg-[#B81D38] hover:bg-[#9E172F] text-white shadow-neubas active-press font-display font-extrabold text-base flex items-center justify-center gap-2"
          >
            <ShoppingBasket className="w-5 h-5" />
            <span>Entendi! Quero escolher meus doces</span>
          </button>
        </div>
      </div>
    </div>
  );
}
