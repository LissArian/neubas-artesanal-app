import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  HelpCircle,
  MapPin,
  Package,
  Search,
  ShoppingBasket,
  Store,
  Truck,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import type { DeliveryLocation, ShippingConfig } from "../types/neubas";
import {
  createCajazeirasPresetLocation,
  createFeiraEventoPresetLocation,
  formatCepInput,
  getSelectedShippingOption,
  getShippingOptionsForLocation,
  lookupCepLocation,
  resolveShippingConfig,
  selectLocationShippingService,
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

  const handleChooseCajazeiras = () => {
    const loc = createCajazeirasPresetLocation(
      "cajazeiras_entrega",
      resolvedShipping
    );
    setPreviewLoc(loc);
    setErrorMsg("");
  };

  const handleChooseFeiraEvento = () => {
    const loc = createFeiraEventoPresetLocation(
      "Outras cidades",
      "",
      "",
      resolvedShipping
    );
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

  const previewOptions = previewLoc
    ? getShippingOptionsForLocation(previewLoc, resolvedShipping)
    : [];
  const selectedPreviewOption = previewLoc
    ? getSelectedShippingOption(previewLoc, resolvedShipping)
    : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#432724]/50 backdrop-blur-[2px] p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Como você prefere receber seus doces"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[500px] max-h-[92dvh] bg-white border-t sm:border border-[#E7DCD6] rounded-t-3xl sm:rounded-3xl shadow-neubas-lg flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 bg-[#FDFBF8] border-b border-[#E7DCD6] flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-bold text-[#1E5631]">
              Bem-vindo(a) à Neubas
            </p>
            <h2 className="font-display font-extrabold text-2xl text-[#432724] leading-tight mt-0.5">
              Como você quer receber?
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar escolha de entrega"
            className="w-11 h-11 rounded-xl bg-white border border-[#E7DCD6] text-[#432724] active-press flex items-center justify-center shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] space-y-4">
          <p className="text-sm sm:text-base text-[#432724]/85 leading-relaxed">
            Escolha sua região ou modalidade presencial. Se precisar de entrega, o frete é calculado e combinado com você <strong>depois do pedido</strong> (sem custo fixo agora):
          </p>

          {/* 1-Tap Giant Button for Pinheiros - ES Residents */}
          <button
            type="button"
            onClick={handleChooseCajazeiras}
            className="w-full p-4 rounded-2xl bg-[#B81D38] hover:bg-[#9E172F] text-white shadow-neubas active-press text-left flex items-start gap-3.5 transition-colors"
          >
            <div className="w-11 h-11 rounded-xl bg-white text-[#B81D38] flex items-center justify-center shrink-0 mt-0.5 shadow-xs">
              <Store className="w-6 h-6" />
            </div>
            <div className="space-y-1 flex-1">
              <div className="font-display font-extrabold text-lg leading-snug">
                Estou em Pinheiros - ES
              </div>
              <p className="text-xs sm:text-sm text-white/95 leading-snug">
                <strong>Entrega na cidade</strong> (frete a combinar),{" "}
                <strong>retirada na loja</strong> ou{" "}
                <strong>compra presencial no Balneário</strong>. Sem Correios e com todos os doces, bolos, leite fresco e saladas de fruta liberados!
              </p>
            </div>
            <ArrowRight className="w-5 h-5 shrink-0 mt-1" />
          </button>

          {/* Direct Preview & Modalities Card (Cajazeiras or CEP Lookup Result) */}
          {previewLoc && (
            <div className="rounded-2xl border-2 border-[#1E5631]/35 bg-[#F2F8F4] p-4 space-y-3.5">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-[#1E5631] shrink-0 mt-0.5" />
                <div className="space-y-1 text-sm flex-1 min-w-0">
                  <p className="font-display font-extrabold text-base text-[#432724]">
                    {previewLoc.city}
                    {previewLoc.uf ? ` - ${previewLoc.uf}` : ""}
                    {previewLoc.cep ? ` (${previewLoc.cep})` : ""}
                  </p>
                  {selectedPreviewOption && (
                    <p className="text-[#432724]/85 font-medium">
                      <Truck className="w-4 h-4 inline mr-1.5 text-[#1E5631]" />
                      {selectedPreviewOption.methodLabel}
                    </p>
                  )}
                </div>
              </div>

              {previewOptions.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-extrabold text-[#432724]">
                    Toque para escolher como prefere receber:
                  </p>
                  <div className="grid grid-cols-1 gap-2">
                    {previewOptions.map((opt) => {
                      const active = selectedPreviewOption?.id === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            setPreviewLoc(
                              selectLocationShippingService(
                                previewLoc,
                                opt.id,
                                resolvedShipping
                              )
                            )
                          }
                          aria-pressed={active}
                          className={`min-h-[54px] px-3.5 py-2.5 rounded-xl border-2 text-left flex items-center justify-between gap-3 transition-colors ${
                            active
                              ? "border-[#1E5631] bg-white shadow-neubas-sm"
                              : "border-[#D8C9C1]/80 bg-white/75 hover:bg-white"
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-extrabold text-[#432724] flex items-center gap-1.5">
                              <span>{opt.name}</span>
                              {active && (
                                <CheckCircle2 className="w-4 h-4 text-[#1E5631] shrink-0" />
                              )}
                            </div>
                            <p className="text-xs text-[#432724]/75">
                              {opt.estimatedDays}
                            </p>
                          </div>
                          <span className="font-display font-extrabold text-xs sm:text-sm text-[#1E5631] shrink-0 whitespace-nowrap">
                            {opt.quoteAfterOrder ? "A calcular" : "Sem frete"}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {previewLoc.zone !== "pinheiros" &&
                    selectedPreviewOption?.id !== "feira_evento" && (
                      <p className="text-xs text-[#1E5631] font-bold pt-1">
                        Para outras cidades com envio, combinamos o frete depois que você finalizar o pedido (assim buscamos a opção mais barata ou alguém que possa levar). Para comprar presencialmente quando estivermos na sua cidade, toque em “Compra presencial em feira ou evento”.
                      </p>
                    )}
                </div>
              )}

              <button
                type="button"
                onClick={handleConfirmPreview}
                className="w-full min-h-[50px] px-4 py-3 rounded-xl bg-[#1E5631] hover:bg-[#174627] text-white shadow-neubas-sm active-press font-display font-extrabold text-base flex items-center justify-center gap-2"
              >
                <span>Confirmar e ver doces</span>
                <ArrowRight className="w-5 h-5" />
              </button>
            </div>
          )}

          {/* 1-Tap Option for Fairs & Events in Other Cities */}
          <button
            type="button"
            onClick={handleChooseFeiraEvento}
            className="w-full p-3.5 rounded-2xl border-2 border-[#C89B3C]/50 bg-[#FDFBF8] hover:bg-[#FDF2DA]/45 text-left flex items-center gap-3 active-press transition-colors"
          >
            <div className="w-10 h-10 rounded-xl bg-[#FDF2DA] border border-[#C89B3C]/45 text-[#9A6B16] flex items-center justify-center shrink-0">
              <Calendar className="w-5 h-5" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="font-display font-extrabold text-sm sm:text-base text-[#432724]">
                Compra presencial em feira ou evento (outras cidades)
              </div>
              <p className="text-xs text-[#432724]/75">
                Sem frete · Reserve pelo app e retire pessoalmente quando estivermos na sua cidade.
              </p>
            </div>
            <ArrowRight className="w-4 h-4 text-[#9A6B16] shrink-0" />
          </button>

          {/* Divider */}
          <div className="flex items-center gap-3 text-xs font-bold text-[#432724]/55">
            <span className="h-px flex-1 bg-[#E7DCD6]" />
            <span>OU INFORME SEU CEP (OUTRAS CIDADES)</span>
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
                placeholder="Ex.: 29980-000"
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
