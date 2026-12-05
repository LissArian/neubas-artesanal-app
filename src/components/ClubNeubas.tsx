import { Check, Crown, Truck } from "lucide-react";
import { formatBRL } from "../config/neubasConfig";
import { CLUB_PLANS } from "../data/initialProducts";
import type { ClubPlan } from "../types/neubas";

interface ClubNeubasProps {
  bagPlanIds: string[];
  onSubscribePlan: (plan: ClubPlan) => void;
}

export function ClubNeubas({ bagPlanIds, onSubscribePlan }: ClubNeubasProps) {
  return (
    <div className="pb-6 space-y-5">
      <header>
        <p className="text-xs font-medium text-[#5A2A45]">Assinatura mensal</p>
        <h2 className="font-display font-extrabold text-[26px] sm:text-3xl leading-tight text-[#3b1f1c]">
          Club Neubas
        </h2>
        <p className="text-sm text-[#3b1f1c]/80 mt-1 leading-relaxed max-w-2xl">
          Receba todo mês nossa fornada artesanal em casa com curadoria da confeiteira e frete grátis em qualquer plano.
        </p>
      </header>

      {/* Free Shipping Guarantee Banner */}
      <div className="rounded-2xl border-[2.5px] border-[#3b1f1c] bg-[#A9C93A]/35 px-4 py-3 flex items-center gap-3 shadow-neubas-sm">
        <div className="w-10 h-10 rounded-xl bg-[#FBF1DE] border-2 border-[#3b1f1c] flex items-center justify-center shrink-0">
          <Truck className="w-5 h-5 text-[#3b1f1c]" />
        </div>
        <div className="text-xs sm:text-sm leading-snug text-[#3b1f1c]">
          <strong className="font-bold block text-sm">Frete grátis em todos os planos</strong>
          Ao adicionar um plano do Club na sacola, o frete do pedido inteiro zera automaticamente.
        </div>
      </div>

      {/* 3 Subscription Plan Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch">
        {CLUB_PLANS.map((plan) => {
          const isFeatured = Boolean(plan.highlight);
          const alreadyInBag = bagPlanIds.includes(plan.id);

          return (
            <article
              key={plan.id}
              className={`relative rounded-2xl border-[3px] border-[#3b1f1c] overflow-hidden shadow-neubas flex flex-col ${
                isFeatured ? "bg-[#FBF1DE]" : "bg-white"
              }`}
            >
              {isFeatured && (
                <div className="bg-[#B3243F] text-[#FBF1DE] px-4 py-1.5 border-b-[2.5px] border-[#3b1f1c] flex items-center justify-between text-xs font-bold">
                  <span className="flex items-center gap-1.5">
                    <Crown className="w-3.5 h-3.5" />
                    {plan.highlight}
                  </span>
                  <span>Frete grátis</span>
                </div>
              )}

              <div className="p-4 flex-1 flex flex-col justify-between gap-4">
                <div className="space-y-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="font-display font-extrabold text-xl text-[#3b1f1c] leading-tight">
                        {plan.name}
                      </h3>
                      <p className="text-xs text-[#3b1f1c]/75 mt-1 leading-relaxed">
                        {plan.summary}
                      </p>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="font-display font-extrabold text-2xl text-[#B3243F] tabular-nums leading-none">
                        {formatBRL(plan.price)}
                      </div>
                      <div className="text-[11px] font-medium text-[#3b1f1c]/70 mt-1">
                        por {plan.frequencyLabel}
                      </div>
                    </div>
                  </div>

                  <ul className="space-y-2 border-t-2 border-[#3b1f1c]/10 pt-3">
                    {plan.perks.map((perk) => (
                      <li
                        key={perk}
                        className="flex items-start gap-2 text-xs text-[#3b1f1c]/90 leading-snug"
                      >
                        <span
                          className="w-5 h-5 rounded-md border-[1.5px] border-[#3b1f1c] flex items-center justify-center shrink-0 mt-0.5"
                          style={{ backgroundColor: `${plan.accentColor}30` }}
                        >
                          <Check className="w-3 h-3 stroke-[3] text-[#3b1f1c]" />
                        </span>
                        <span>{perk}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => onSubscribePlan(plan)}
                  className={`w-full min-h-[48px] px-4 py-2.5 rounded-xl border-[2.5px] border-[#3b1f1c] shadow-neubas-sm active-press font-display font-extrabold text-sm flex items-center justify-center gap-2 transition-colors ${
                    isFeatured
                      ? "bg-[#B3243F] hover:bg-[#9c1d35] text-[#FBF1DE]"
                      : "bg-[#5A2A45] hover:bg-[#492138] text-[#FBF1DE]"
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
      <section className="rounded-2xl border-2 border-[#3b1f1c] bg-[#FBF1DE] p-4 text-xs text-[#3b1f1c]/80 space-y-1.5">
        <p className="font-display font-extrabold text-sm text-[#3b1f1c]">
          Como funciona a assinatura?
        </p>
        <p className="leading-relaxed">
          Sem fidelidade ou multa. Você combina o melhor dia de entrega mensal direto pelo WhatsApp com nossa equipe, podendo pausar ou trocar de plano quando quiser.
        </p>
      </section>
    </div>
  );
}
