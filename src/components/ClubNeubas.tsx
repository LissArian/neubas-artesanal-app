import { Check, Crown, Truck } from "lucide-react";
import { formatBRL } from "../config/neubasConfig";
import { CLUB_PLANS } from "../data/storeDefaults";
import type { ClubPlan, SeasonalDecorMode } from "../types/neubas";
import { ChristmasHollyAccent } from "./ChristmasDecor";
import { NewYearBurstAccent } from "./NewYearDecor";

interface ClubNeubasProps {
  plans?: ClubPlan[];
  christmasTheme?: boolean;
  seasonalDecor?: SeasonalDecorMode;
  bagPlanIds: string[];
  onSubscribePlan: (plan: ClubPlan) => void;
}

export function ClubNeubas({
  plans,
  christmasTheme = false,
  seasonalDecor,
  bagPlanIds,
  onSubscribePlan,
}: ClubNeubasProps) {
  const activePlans = plans && plans.length > 0 ? plans : CLUB_PLANS;
  const activeDecor = seasonalDecor ?? (christmasTheme ? "natal" : "nenhum");

  return (
    <div className="pb-6 space-y-5">
      <header className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold text-[#B3122F]">Assinatura mensal</p>
          <h2 className="font-display font-extrabold text-[26px] sm:text-3xl leading-tight text-[#4B2E22]">
            Club Neubas
          </h2>
          <p className="text-sm text-[#1F1916]/80 mt-1 leading-relaxed max-w-2xl">
            Receba todo mês nossa fornada artesanal em casa com curadoria da confeiteira e frete grátis em qualquer plano.
          </p>
        </div>
        {activeDecor === "ano_novo" ? (
          <NewYearBurstAccent className="w-16 h-10 shrink-0 hidden sm:block" />
        ) : activeDecor === "natal" ? (
          <ChristmasHollyAccent className="w-16 h-10 shrink-0 hidden sm:block" />
        ) : null}
      </header>

      {/* Free Shipping Guarantee Banner */}
      <div className="rounded-2xl border border-[#4B2E22]/15 bg-[#FAF6F0] px-4 py-3.5 flex items-center gap-3 shadow-neubas-sm">
        <div className="w-10 h-10 rounded-xl bg-white border border-[#4B2E22]/15 flex items-center justify-center shrink-0">
          <Truck className="w-5 h-5 text-[#4B2E22]" />
        </div>
        <div className="text-xs sm:text-sm leading-snug text-[#1F1916]">
          <strong className="font-bold block text-sm text-[#4B2E22]">
            Frete grátis em todos os planos
          </strong>
          Ao adicionar um plano do Club na sacola, o frete do pedido inteiro zera automaticamente.
        </div>
      </div>

      {/* Dynamic Subscription Plan Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch">
        {activePlans.map((plan) => {
          const isFeatured = Boolean(plan.highlight);
          const alreadyInBag = bagPlanIds.includes(plan.id);

          return (
            <article
              key={plan.id}
              className={`relative rounded-2xl overflow-hidden shadow-neubas flex flex-col bg-white ${
                isFeatured
                  ? "border-2 border-[#B3122F]"
                  : "border border-[#4B2E22]/15"
              }`}
            >
              {isFeatured && (
                <div className="bg-[#B3122F] text-white px-4 py-2 flex items-center justify-between text-xs font-bold">
                  <span className="flex items-center gap-1.5">
                    <Crown className="w-3.5 h-3.5 text-[#FAF6F0]" />
                    {plan.highlight}
                  </span>
                  <span className="text-[#FAF6F0]">Frete grátis</span>
                </div>
              )}

              <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                <div className="space-y-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="font-display font-extrabold text-xl text-[#4B2E22] leading-tight">
                        {plan.name}
                      </h3>
                      <p className="text-xs text-[#1F1916]/80 mt-1 leading-relaxed">
                        {plan.summary}
                      </p>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="font-display font-extrabold text-2xl text-[#B3122F] tabular-nums leading-none">
                        {formatBRL(plan.price)}
                      </div>
                      <div className="text-[11px] font-medium text-[#4B2E22]/70 mt-1">
                        por {plan.frequencyLabel}
                      </div>
                    </div>
                  </div>

                  <ul className="space-y-2 border-t border-[#4B2E22]/12 pt-3">
                    {plan.perks.map((perk, idx) => (
                      <li
                        key={`${plan.id}-perk-${idx}`}
                        className="flex items-start gap-2 text-xs sm:text-sm text-[#1F1916]/90 leading-snug"
                      >
                        <span className="w-5 h-5 rounded-md bg-[#FAF6F0] border border-[#4B2E22]/20 flex items-center justify-center shrink-0 mt-0.5">
                          <Check className="w-3 h-3 stroke-[3] text-[#4B2E22]" />
                        </span>
                        <span>{perk}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => onSubscribePlan(plan)}
                  className={`w-full min-h-[48px] px-4 py-2.5 rounded-xl shadow-neubas-sm active-press font-display font-extrabold text-sm flex items-center justify-center gap-2 transition-colors ${
                    isFeatured
                      ? "bg-[#B3122F] hover:bg-[#960F27] text-white"
                      : "bg-[#4B2E22] hover:bg-[#3A231A] text-white"
                  }`}
                >
                  <span>
                    {alreadyInBag
                      ? `Adicionar outro ${plan.name}`
                      : `Assinar ${plan.name}`}
                  </span>
                </button>
              </div>
            </article>
          );
        })}
      </div>

      {/* Editorial Reassurance */}
      <section className="rounded-2xl border border-[#E7DCD6] bg-[#FDFBF8] p-4 text-xs sm:text-sm text-[#432724]/85 space-y-1.5">
        <p className="font-display font-extrabold text-sm text-[#432724]">
          Como funciona a assinatura?
        </p>
        <p className="leading-relaxed">
          Sem fidelidade ou multa. Você combina o melhor dia de entrega mensal direto pelo WhatsApp com nossa equipe, podendo pausar ou trocar de plano quando quiser.
        </p>
      </section>
    </div>
  );
}
