import {
  Calendar,
  CheckCircle2,
  Crown,
  Gift,
  Plus,
  ShoppingBasket,
  Sparkles,
  Trash2,
  Truck,
} from "lucide-react";
import { useEffect, useState } from "react";
import { formatBRL } from "../config/neubasConfig";
import {
  BASKET_TIERS,
  CLUB_PLANS,
  DEFAULT_IN_PERSON_EVENTS,
  DEFAULT_PACKAGING_OPTIONS,
  resolveSeasonalDecor,
  THEME_PALETTE_PRESETS,
} from "../data/storeDefaults";
import type {
  BasketTier,
  BrandSettings,
  ClubPlan,
  InPersonEvent,
  PackagingOption,
  SeasonalDecorMode,
} from "../types/neubas";
import {
  CORREIOS_BOX_SPEC_LABEL,
  resolveShippingConfig,
} from "../utils/shippingZones";
import { AdminEventLocationPicker } from "./NeubasEventMap";

interface AdminConfigProps {
  brand: BrandSettings;
  onUpdateBrand: (next: BrandSettings) => Promise<void>;
}

function parseMoney(raw: string, fallback = 0): number {
  const n = Number(String(raw).replace(",", "."));
  if (!Number.isFinite(n) || n < 0) return fallback;
  return Number(n.toFixed(2));
}

export function ClubsAndBasketsManager({
  brand,
  onUpdateBrand,
}: AdminConfigProps) {
  const [plans, setPlans] = useState<ClubPlan[]>(
    brand.clubPlans && brand.clubPlans.length > 0 ? brand.clubPlans : CLUB_PLANS
  );
  const [tiers, setTiers] = useState<BasketTier[]>(
    brand.basketTiers && brand.basketTiers.length > 0
      ? brand.basketTiers
      : BASKET_TIERS
  );
  const [packs, setPacks] = useState<PackagingOption[]>(
    brand.packagingOptions && brand.packagingOptions.length > 0
      ? brand.packagingOptions
      : DEFAULT_PACKAGING_OPTIONS
  );

  const [savingSection, setSavingSection] = useState<
    "clubs" | "tiers" | "packs" | null
  >(null);
  const [savedFeedback, setSavedFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (brand.clubPlans && brand.clubPlans.length > 0) {
      setPlans(brand.clubPlans);
    }
  }, [brand.clubPlans]);

  useEffect(() => {
    if (brand.basketTiers && brand.basketTiers.length > 0) {
      setTiers(brand.basketTiers);
    }
  }, [brand.basketTiers]);

  useEffect(() => {
    if (brand.packagingOptions && brand.packagingOptions.length > 0) {
      setPacks(brand.packagingOptions);
    }
  }, [brand.packagingOptions]);

  const notifySaved = (msg: string) => {
    setSavedFeedback(msg);
    window.setTimeout(() => setSavedFeedback(null), 3500);
  };

  // --- CLUB PLANS ---
  const handleAddClubPlan = () => {
    const id = `club-${Date.now().toString(36)}`;
    setPlans((prev) => [
      ...prev,
      {
        id,
        name: "Novo Club Neubas",
        price: 99,
        frequencyLabel: "mês",
        summary: "Seleção especial mensal preparada à mão.",
        perks: [
          "Frete grátis garantido",
          "Seleção artesanal do mês",
          "Prioridade em sabores sazonais",
        ],
        accentColor: "#1E5631",
      },
    ]);
  };

  const handleSaveClubs = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = plans
      .map((p) => ({
        ...p,
        name: p.name.trim(),
        price: Math.max(1, Number(p.price) || 1),
        frequencyLabel: p.frequencyLabel.trim() || "mês",
        summary: p.summary.trim(),
        highlight: p.highlight?.trim() || undefined,
        perks: p.perks.map((x) => x.trim()).filter(Boolean),
      }))
      .filter((p) => p.name.length > 0);
    if (cleaned.length === 0) return;

    setSavingSection("clubs");
    await onUpdateBrand({ ...brand, clubPlans: cleaned });
    setSavingSection(null);
    notifySaved("Planos do Club Neubas salvos!");
  };

  // --- BASKET TIERS ---
  const handleAddBasketTier = () => {
    const id = `cesta-${Date.now().toString(36)}`;
    setTiers((prev) => [
      ...prev,
      {
        id,
        name: "Especial",
        capacity: 6,
        discountPercent: 5,
        subtitle: "6 pacotes ou potes · 5% off",
        accentColor: "#1E5631",
      },
    ]);
  };

  const handleSaveTiers = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = tiers
      .map((t) => {
        const cap = Math.max(1, Math.min(50, Math.round(Number(t.capacity) || 4)));
        const disc = Math.max(0, Math.min(60, Number(t.discountPercent) || 0));
        return {
          ...t,
          name: t.name.trim(),
          capacity: cap,
          discountPercent: Number(disc.toFixed(1)),
          subtitle:
            t.subtitle.trim() ||
            `${cap} itens${disc > 0 ? ` · ${disc}% off` : ""}`,
        };
      })
      .filter((t) => t.name.length > 0);
    if (cleaned.length === 0) return;

    setSavingSection("tiers");
    await onUpdateBrand({ ...brand, basketTiers: cleaned });
    setSavingSection(null);
    notifySaved("Tamanhos de cestas salvos!");
  };

  // --- PACKAGING OPTIONS ---
  const handleAddPackaging = () => {
    const id = `emb-${Date.now().toString(36)}`;
    setPacks((prev) => [
      ...prev,
      {
        id,
        name: "Nova Embalagem Especial",
        description: "Acabamento artesanal com fita e cartão.",
        fee: 12,
      },
    ]);
  };

  const handleSavePacks = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = packs
      .map((pk) => ({
        ...pk,
        name: pk.name.trim(),
        description: pk.description.trim(),
        fee: Math.max(0, Number(pk.fee) || 0),
      }))
      .filter((pk) => pk.name.length > 0);
    if (cleaned.length === 0) return;

    setSavingSection("packs");
    await onUpdateBrand({ ...brand, packagingOptions: cleaned });
    setSavingSection(null);
    notifySaved("Opções de embalagem salvas!");
  };

  return (
    <div className="space-y-6">
      {savedFeedback && (
        <div className="rounded-xl border border-[#1E5631]/30 bg-[#F2F8F4] px-4 py-3 text-xs sm:text-sm font-bold text-[#1E5631] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{savedFeedback}</span>
        </div>
      )}

      {/* 1. Planos do Club Neubas */}
      <form
        onSubmit={handleSaveClubs}
        className="rounded-2xl border border-[#E7DCD6] bg-white p-4 sm:p-5 shadow-neubas-sm space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold text-[#1E5631] inline-flex items-center gap-1">
              <Crown className="w-3.5 h-3.5" />
              <span>Assinaturas mensais</span>
            </p>
            <h3 className="font-display font-extrabold text-lg text-[#432724]">
              Planos do Club Neubas
            </h3>
            <p className="text-xs text-[#432724]/75 mt-0.5">
              Edite preços, benefícios ou crie um novo clube. As alterações atualizam na hora no site e no celular.
            </p>
          </div>
          <button
            type="button"
            onClick={handleAddClubPlan}
            className="min-h-[40px] px-3.5 rounded-xl bg-[#F2F8F4] border border-[#1E5631]/30 text-[#1E5631] text-xs font-extrabold inline-flex items-center gap-1.5 active-press"
          >
            <Plus className="w-4 h-4" />
            <span>Novo plano do Club</span>
          </button>
        </div>

        <div className="space-y-3">
          {plans.map((plan, idx) => (
            <div
              key={plan.id}
              className="rounded-xl border border-[#E7DCD6] bg-[#FDFBF8] p-3.5 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-[#B81D38]">
                  Plano #{idx + 1} · {formatBRL(plan.price)}/{plan.frequencyLabel}
                </span>
                {plans.length > 1 && (
                  <button
                    type="button"
                    onClick={() =>
                      setPlans((prev) => prev.filter((x) => x.id !== plan.id))
                    }
                    className="text-xs font-bold text-[#B81D38] hover:underline inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Remover</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold mb-1">
                    Nome do plano
                  </label>
                  <input
                    type="text"
                    required
                    value={plan.name}
                    onChange={(e) =>
                      setPlans((prev) =>
                        prev.map((x) =>
                          x.id === plan.id ? { ...x, name: e.target.value } : x
                        )
                      )
                    }
                    className="w-full min-h-[42px] rounded-xl border border-[#D8C9C1] bg-white px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold mb-1">
                    Valor mensal (R$)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="1"
                    required
                    value={plan.price}
                    onChange={(e) =>
                      setPlans((prev) =>
                        prev.map((x) =>
                          x.id === plan.id
                            ? { ...x, price: parseMoney(e.target.value, 0) }
                            : x
                        )
                      )
                    }
                    className="w-full min-h-[42px] rounded-xl border border-[#D8C9C1] bg-white px-3 text-sm tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold mb-1">
                    Resumo curto
                  </label>
                  <input
                    type="text"
                    value={plan.summary}
                    onChange={(e) =>
                      setPlans((prev) =>
                        prev.map((x) =>
                          x.id === plan.id
                            ? { ...x, summary: e.target.value }
                            : x
                        )
                      )
                    }
                    className="w-full min-h-[42px] rounded-xl border border-[#D8C9C1] bg-white px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold mb-1">
                    Selo de destaque (opcional — ex.: Mais escolhido)
                  </label>
                  <input
                    type="text"
                    value={plan.highlight ?? ""}
                    onChange={(e) =>
                      setPlans((prev) =>
                        prev.map((x) =>
                          x.id === plan.id
                            ? { ...x, highlight: e.target.value }
                            : x
                        )
                      )
                    }
                    placeholder="Deixe vazio para não destacar"
                    className="w-full min-h-[42px] rounded-xl border border-[#D8C9C1] bg-white px-3 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold mb-1">
                  Benefícios inclusos (um por linha)
                </label>
                <textarea
                  rows={3}
                  value={plan.perks.join("\n")}
                  onChange={(e) =>
                    setPlans((prev) =>
                      prev.map((x) =>
                        x.id === plan.id
                          ? { ...x, perks: e.target.value.split("\n") }
                          : x
                      )
                    )
                  }
                  className="w-full rounded-xl border border-[#D8C9C1] bg-white px-3 py-2 text-xs sm:text-sm"
                />
              </div>
            </div>
          ))}
        </div>

        <button
          type="submit"
          disabled={savingSection === "clubs"}
          className="w-full min-h-[46px] rounded-xl bg-[#B81D38] hover:bg-[#9E172F] disabled:opacity-55 text-white shadow-neubas-sm active-press font-display font-extrabold text-sm"
        >
          {savingSection === "clubs"
            ? "Salvando planos..."
            : "Salvar planos do Club Neubas"}
        </button>
      </form>

      {/* 2. Tamanhos de Cestas */}
      <form
        onSubmit={handleSaveTiers}
        className="rounded-2xl border border-[#E7DCD6] bg-white p-4 sm:p-5 shadow-neubas-sm space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold text-[#1E5631] inline-flex items-center gap-1">
              <ShoppingBasket className="w-3.5 h-3.5" />
              <span>Montador de cestas</span>
            </p>
            <h3 className="font-display font-extrabold text-lg text-[#432724]">
              Tamanhos de Cestas (Mini, Clássica, Festa ou novas)
            </h3>
            <p className="text-xs text-[#432724]/75 mt-0.5">
              Ajuste a quantidade de itens, o desconto (%) ou crie novos tamanhos de cesta (como Cesta de Natal ou Cesta Família).
            </p>
          </div>
          <button
            type="button"
            onClick={handleAddBasketTier}
            className="min-h-[40px] px-3.5 rounded-xl bg-[#F2F8F4] border border-[#1E5631]/30 text-[#1E5631] text-xs font-extrabold inline-flex items-center gap-1.5 active-press"
          >
            <Plus className="w-4 h-4" />
            <span>Nova cesta</span>
          </button>
        </div>

        <div className="space-y-3">
          {tiers.map((tier, idx) => (
            <div
              key={tier.id}
              className="rounded-xl border border-[#E7DCD6] bg-[#FDFBF8] p-3.5 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-[#432724]">
                  Cesta #{idx + 1} · {tier.name}
                </span>
                {tiers.length > 1 && (
                  <button
                    type="button"
                    onClick={() =>
                      setTiers((prev) => prev.filter((x) => x.id !== tier.id))
                    }
                    className="text-xs font-bold text-[#B81D38] hover:underline inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Remover</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold mb-1">
                    Nome da cesta
                  </label>
                  <input
                    type="text"
                    required
                    value={tier.name}
                    onChange={(e) =>
                      setTiers((prev) =>
                        prev.map((x) =>
                          x.id === tier.id ? { ...x, name: e.target.value } : x
                        )
                      )
                    }
                    className="w-full min-h-[42px] rounded-xl border border-[#D8C9C1] bg-white px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold mb-1">
                    Capacidade (itens)
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="50"
                    required
                    value={tier.capacity}
                    onChange={(e) =>
                      setTiers((prev) =>
                        prev.map((x) =>
                          x.id === tier.id
                            ? {
                                ...x,
                                capacity: Math.max(1, Number(e.target.value) || 1),
                              }
                            : x
                        )
                      )
                    }
                    className="w-full min-h-[42px] rounded-xl border border-[#D8C9C1] bg-white px-3 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold mb-1">
                    Desconto (%)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="60"
                    step="0.5"
                    value={tier.discountPercent}
                    onChange={(e) =>
                      setTiers((prev) =>
                        prev.map((x) =>
                          x.id === tier.id
                            ? {
                                ...x,
                                discountPercent: Math.max(
                                  0,
                                  Number(e.target.value) || 0
                                ),
                              }
                            : x
                        )
                      )
                    }
                    className="w-full min-h-[42px] rounded-xl border border-[#D8C9C1] bg-white px-3 text-sm tabular-nums"
                  />
                </div>
              </div>
            </div>
          ))}
        </div>

        <button
          type="submit"
          disabled={savingSection === "tiers"}
          className="w-full min-h-[46px] rounded-xl bg-[#1E5631] hover:bg-[#174627] disabled:opacity-55 text-white shadow-neubas-sm active-press font-display font-extrabold text-sm"
        >
          {savingSection === "tiers"
            ? "Salvando cestas..."
            : "Salvar tamanhos de cestas"}
        </button>
      </form>

      {/* 3. Embalagens e Pacotes Especiais */}
      <form
        onSubmit={handleSavePacks}
        className="rounded-2xl border border-[#E7DCD6] bg-white p-4 sm:p-5 shadow-neubas-sm space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold text-[#9A6B16] inline-flex items-center gap-1">
              <Gift className="w-3.5 h-3.5" />
              <span>Embalagens e presentes</span>
            </p>
            <h3 className="font-display font-extrabold text-lg text-[#432724]">
              Embalagens da Cesta (Kraft, Presente, Natal ou novas)
            </h3>
            <p className="text-xs text-[#432724]/75 mt-0.5">
              Adicione novas embalagens especiais ou ajuste o valor adicional (coloque 0 para grátis).
            </p>
          </div>
          <button
            type="button"
            onClick={handleAddPackaging}
            className="min-h-[40px] px-3.5 rounded-xl bg-[#FDF2DA] border border-[#C89B3C]/45 text-[#432724] text-xs font-extrabold inline-flex items-center gap-1.5 active-press"
          >
            <Plus className="w-4 h-4 text-[#9A6B16]" />
            <span>Nova embalagem</span>
          </button>
        </div>

        <div className="space-y-3">
          {packs.map((pack, idx) => (
            <div
              key={pack.id}
              className="rounded-xl border border-[#E7DCD6] bg-[#FDFBF8] p-3.5 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-[#432724]">
                  Embalagem #{idx + 1} ·{" "}
                  {pack.fee === 0 ? "Grátis" : `+ ${formatBRL(pack.fee)}`}
                </span>
                {packs.length > 1 && (
                  <button
                    type="button"
                    onClick={() =>
                      setPacks((prev) => prev.filter((x) => x.id !== pack.id))
                    }
                    className="text-xs font-bold text-[#B81D38] hover:underline inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Remover</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold mb-1">
                    Nome da embalagem
                  </label>
                  <input
                    type="text"
                    required
                    value={pack.name}
                    onChange={(e) =>
                      setPacks((prev) =>
                        prev.map((x) =>
                          x.id === pack.id ? { ...x, name: e.target.value } : x
                        )
                      )
                    }
                    className="w-full min-h-[42px] rounded-xl border border-[#D8C9C1] bg-white px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold mb-1">
                    Taxa extra (R$)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={pack.fee}
                    onChange={(e) =>
                      setPacks((prev) =>
                        prev.map((x) =>
                          x.id === pack.id
                            ? { ...x, fee: parseMoney(e.target.value, 0) }
                            : x
                        )
                      )
                    }
                    className="w-full min-h-[42px] rounded-xl border border-[#D8C9C1] bg-white px-3 text-sm tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold mb-1">
                  Descrição curta
                </label>
                <input
                  type="text"
                  value={pack.description}
                  onChange={(e) =>
                    setPacks((prev) =>
                      prev.map((x) =>
                        x.id === pack.id
                          ? { ...x, description: e.target.value }
                          : x
                      )
                    )
                  }
                  className="w-full min-h-[42px] rounded-xl border border-[#D8C9C1] bg-white px-3 text-sm"
                />
              </div>
            </div>
          ))}
        </div>

        <button
          type="submit"
          disabled={savingSection === "packs"}
          className="w-full min-h-[46px] rounded-xl bg-[#C89B3C] hover:bg-[#b5892f] disabled:opacity-55 text-white shadow-neubas-sm active-press font-display font-extrabold text-sm"
        >
          {savingSection === "packs"
            ? "Salvando embalagens..."
            : "Salvar opções de embalagem"}
        </button>
      </form>
    </div>
  );
}

export function ShippingAndThemeManager({
  brand,
  onUpdateBrand,
}: AdminConfigProps) {
  const resolved = resolveShippingConfig(brand.shippingConfig);
  const [pinheirosFee, setPinheirosFee] = useState(String(resolved.pinheirosFee));
  const [correiosOn, setCorreiosOn] = useState(resolved.correiosEnabled);
  const [esFee, setEsFee] = useState(String(resolved.esFee));
  const [esSedexFee, setEsSedexFee] = useState(String(resolved.esSedexFee));
  const [vitoriaSedex12Fee, setVitoriaSedex12Fee] = useState(
    String(resolved.vitoriaSedex12Fee)
  );
  const [brasilFee, setBrasilFee] = useState(String(resolved.brasilFee));
  const [brasilSedexFee, setBrasilSedexFee] = useState(
    String(resolved.brasilSedexFee)
  );
  const [savingShipping, setSavingShipping] = useState(false);
  const [togglingCorreios, setTogglingCorreios] = useState(false);
  const [shippingSaved, setShippingSaved] = useState(false);

  const [events, setEvents] = useState<InPersonEvent[]>(() =>
    Array.isArray(brand.inPersonEvents)
      ? brand.inPersonEvents
      : DEFAULT_IN_PERSON_EVENTS
  );
  const [savingEvents, setSavingEvents] = useState(false);
  const [eventsSaved, setEventsSaved] = useState(false);

  const [togglingTheme, setTogglingTheme] = useState(false);
  const activeSeasonalDecor = resolveSeasonalDecor(brand);

  useEffect(() => {
    const next = resolveShippingConfig(brand.shippingConfig);
    setPinheirosFee(String(next.pinheirosFee));
    setCorreiosOn(next.correiosEnabled);
    setEsFee(String(next.esFee));
    setEsSedexFee(String(next.esSedexFee));
    setVitoriaSedex12Fee(String(next.vitoriaSedex12Fee));
    setBrasilFee(String(next.brasilFee));
    setBrasilSedexFee(String(next.brasilSedexFee));
  }, [brand.shippingConfig]);

  useEffect(() => {
    if (Array.isArray(brand.inPersonEvents)) {
      setEvents(brand.inPersonEvents);
    }
  }, [brand.inPersonEvents]);

  const buildNextShipping = (overrideCorreios?: boolean) => ({
    ...resolved,
    pinheirosFee: parseMoney(pinheirosFee, 5),
    correiosEnabled:
      typeof overrideCorreios === "boolean" ? overrideCorreios : correiosOn,
    esFee: parseMoney(esFee, 29.8),
    esSedexFee: parseMoney(esSedexFee, 34),
    vitoriaSedex12Fee: parseMoney(vitoriaSedex12Fee, 48.1),
    brasilFee: parseMoney(brasilFee, 36),
    brasilSedexFee: parseMoney(brasilSedexFee, 71.4),
  });

  const handleToggleCorreios = async () => {
    const nextState = !correiosOn;
    setCorreiosOn(nextState);
    setTogglingCorreios(true);
    setShippingSaved(false);
    await onUpdateBrand({
      ...brand,
      shippingConfig: buildNextShipping(nextState),
    });
    setTogglingCorreios(false);
    setShippingSaved(true);
  };

  const handleSaveShipping = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingShipping(true);
    setShippingSaved(false);
    await onUpdateBrand({
      ...brand,
      shippingConfig: buildNextShipping(),
    });
    setSavingShipping(false);
    setShippingSaved(true);
  };

  const handleAddEvent = () => {
    setEvents((prev) => [
      ...prev,
      {
        id: `evento-${Date.now().toString(36)}`,
        title: "Novo local / feira",
        city: "Pinheiros - ES",
        dateLabel: "Sábado, 20/12",
        timeLabel: "09h às 16h",
        location: "",
        note: "",
        active: true,
      },
    ]);
    setEventsSaved(false);
  };

  const handleSaveEvents = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = events
      .map((ev) => ({
        ...ev,
        title: ev.title.trim(),
        city: ev.city.trim() || "Pinheiros - ES",
        dateLabel: ev.dateLabel.trim(),
        timeLabel: ev.timeLabel?.trim() || undefined,
        location: ev.location?.trim() || undefined,
        address: ev.address?.trim() || undefined,
        lat: typeof ev.lat === "number" ? ev.lat : undefined,
        lng: typeof ev.lng === "number" ? ev.lng : undefined,
        placeId: ev.placeId?.trim() || undefined,
        giveawayNote: ev.giveawayNote?.trim() || undefined,
        note: ev.note?.trim() || undefined,
      }))
      .filter((ev) => ev.title && ev.dateLabel);

    setSavingEvents(true);
    setEventsSaved(false);
    await onUpdateBrand({
      ...brand,
      inPersonEvents: cleaned,
    });
    setEvents(cleaned);
    setSavingEvents(false);
    setEventsSaved(true);
  };

  const handleSelectSeasonalTheme = async (mode: SeasonalDecorMode) => {
    setTogglingTheme(true);
    const nextPalette =
      mode === "ano_novo"
        ? THEME_PALETTE_PRESETS.ano_novo.palette
        : mode === "natal"
          ? THEME_PALETTE_PRESETS.natal.palette
          : THEME_PALETTE_PRESETS.oficial.palette;

    await onUpdateBrand({
      ...brand,
      seasonalDecor: mode,
      christmasTheme: mode === "natal",
      themePalette: nextPalette,
    });
    setTogglingTheme(false);
  };

  return (
    <div className="space-y-4">
      {/* Entregas em Pinheiros & Toggle Correios */}
      <form
        onSubmit={handleSaveShipping}
        className="rounded-2xl border border-[#1E5631]/25 bg-[#F2F8F4] p-4 sm:p-5 shadow-neubas-sm space-y-4"
      >
        <div className="space-y-1">
          <p className="text-[11px] font-bold text-[#1E5631] inline-flex items-center gap-1">
            <Truck className="w-3.5 h-3.5" />
            <span>Entregas e Correios</span>
          </p>
          <h3 className="font-display font-extrabold text-lg text-[#432724]">
            Pinheiros - ES &amp; Envio para outras cidades
          </h3>
          <p className="text-xs text-[#432724]/80 leading-relaxed">
            Em <strong>Pinheiros - ES (CEP 29980-000)</strong>, o cliente escolhe entre entrega na cidade (taxa abaixo) ou retirada grátis na loja com agendamento. Para outras cidades, o app exibe automaticamente apenas os doces que podem viajar.
          </p>
        </div>

        {/* Taxa de entrega local em Pinheiros */}
        <div className="rounded-xl border border-[#E7DCD6] bg-white p-3.5 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div className="flex-1">
            <label className="block text-xs font-extrabold text-[#432724] mb-1">
              Taxa de entrega dentro de Pinheiros (R$)
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={pinheirosFee}
              onChange={(e) => {
                setPinheirosFee(e.target.value);
                setShippingSaved(false);
              }}
              placeholder="5"
              className="w-full sm:w-40 min-h-[42px] rounded-xl border border-[#D8C9C1] bg-[#FDFBF8] px-3 text-sm font-bold tabular-nums"
            />
          </div>
          <p className="text-xs text-[#1E5631] font-bold">
            Retirada na loja: sempre Grátis (com agendamento)
          </p>
        </div>

        {/* Toggle Correios (Desligado = Frete a combinar) */}
        <div className="rounded-xl border border-[#E7DCD6] bg-white p-3.5 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <p className="text-sm font-extrabold text-[#432724]">
                Envio pelos Correios (outras cidades)
              </p>
              <p className="text-xs text-[#432724]/75 leading-snug">
                {correiosOn
                  ? "LIGADO — Clientes de outras cidades veem PAC, SEDEX e SEDEX 12 (Vitória) calculados na compra."
                  : "DESLIGADO (padrão) — Clientes de outras cidades veem apenas “Frete a combinar” sem somar valor dos Correios agora."}
              </p>
            </div>
            <button
              type="button"
              disabled={togglingCorreios}
              onClick={handleToggleCorreios}
              className={`min-h-[44px] px-4 rounded-xl font-display font-extrabold text-xs whitespace-nowrap shrink-0 active-press ${
                correiosOn
                  ? "bg-[#1E5631] text-white"
                  : "bg-[#FDFBF8] border-2 border-[#D8C9C1] text-[#432724]"
              }`}
            >
              {togglingCorreios
                ? "Atualizando..."
                : correiosOn
                  ? "Correios: LIGADO (Desligar)"
                  : "Correios: DESLIGADO (Ligar)"}
            </button>
          </div>

          {correiosOn && (
            <div className="pt-2 border-t border-[#E7DCD6] space-y-2.5">
              <p className="text-[11px] font-bold text-[#5A2A45]">
                Valores dos Correios ({CORREIOS_BOX_SPEC_LABEL}):
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold mb-1">
                    ES · PAC (R$)
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={esFee}
                    onChange={(e) => {
                      setEsFee(e.target.value);
                      setShippingSaved(false);
                    }}
                    className="w-full min-h-[40px] rounded-lg border border-[#D8C9C1] bg-[#FDFBF8] px-2.5 text-sm font-bold tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold mb-1">
                    ES · SEDEX (R$)
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={esSedexFee}
                    onChange={(e) => {
                      setEsSedexFee(e.target.value);
                      setShippingSaved(false);
                    }}
                    className="w-full min-h-[40px] rounded-lg border border-[#D8C9C1] bg-[#FDFBF8] px-2.5 text-sm font-bold tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold mb-1">
                    Vitória · SEDEX 12 (R$)
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={vitoriaSedex12Fee}
                    onChange={(e) => {
                      setVitoriaSedex12Fee(e.target.value);
                      setShippingSaved(false);
                    }}
                    className="w-full min-h-[40px] rounded-lg border border-[#D8C9C1] bg-[#FDFBF8] px-2.5 text-sm font-bold tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold mb-1">
                    Brasil · PAC (R$)
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={brasilFee}
                    onChange={(e) => {
                      setBrasilFee(e.target.value);
                      setShippingSaved(false);
                    }}
                    className="w-full min-h-[40px] rounded-lg border border-[#D8C9C1] bg-[#FDFBF8] px-2.5 text-sm font-bold tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold mb-1">
                    Brasil · SEDEX (R$)
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={brasilSedexFee}
                    onChange={(e) => {
                      setBrasilSedexFee(e.target.value);
                      setShippingSaved(false);
                    }}
                    className="w-full min-h-[40px] rounded-lg border border-[#D8C9C1] bg-[#FDFBF8] px-2.5 text-sm font-bold tabular-nums"
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="submit"
            disabled={savingShipping}
            className="min-h-[44px] px-4 rounded-xl bg-[#1E5631] hover:bg-[#174627] disabled:opacity-55 text-white shadow-neubas-sm active-press font-display font-extrabold text-xs sm:text-sm"
          >
            {savingShipping ? "Salvando entregas..." : "Salvar configurações de entrega"}
          </button>
          {shippingSaved && (
            <span className="text-xs font-bold text-[#1E5631] inline-flex items-center gap-1">
              <CheckCircle2 className="w-4 h-4" />
              Salvo no Neon!
            </span>
          )}
        </div>
      </form>

      {/* Onde vamos estar (Agenda Presencial) */}
      <form
        onSubmit={handleSaveEvents}
        className="rounded-2xl border border-[#E7DCD6] bg-white p-4 sm:p-5 shadow-neubas-sm space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-bold text-[#B81D38] inline-flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5" />
              <span>Anúncio presencial no app</span>
            </p>
            <h3 className="font-display font-extrabold text-lg text-[#432724]">
              Onde vamos estar (Balneário, feiras e eventos)
            </h3>
            <p className="text-xs text-[#432724]/75">
              Divulgue o lugar e o dia em que vocês estarão vendendo pessoalmente. Aparece em destaque na tela inicial do app.
            </p>
          </div>
          <button
            type="button"
            onClick={handleAddEvent}
            className="min-h-[42px] px-3.5 rounded-xl bg-[#FDFBF8] border border-[#D8C9C1] text-xs font-extrabold text-[#432724] hover:border-[#B81D38] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 active-press"
          >
            <Plus className="w-4 h-4 text-[#B81D38]" />
            <span>Adicionar local / dia</span>
          </button>
        </div>

        {events.length === 0 ? (
          <p className="text-xs text-[#432724]/70 rounded-xl bg-[#FDFBF8] border border-[#E7DCD6] p-3">
            Nenhum evento cadastrado. Clique em “Adicionar local / dia” para anunciar onde vocês estarão!
          </p>
        ) : (
          <div className="space-y-3">
            {events.map((ev) => (
              <div
                key={ev.id}
                className="rounded-xl border border-[#E7DCD6] bg-[#FDFBF8] p-3.5 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-2 text-xs font-bold text-[#432724] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={ev.active}
                      onChange={(e) =>
                        setEvents((prev) =>
                          prev.map((x) =>
                            x.id === ev.id
                              ? { ...x, active: e.target.checked }
                              : x
                          )
                        )
                      }
                      className="w-4 h-4 accent-[#1E5631]"
                    />
                    <span>{ev.active ? "Visível no site" : "Oculto"}</span>
                  </label>

                  <button
                    type="button"
                    onClick={() =>
                      setEvents((prev) => prev.filter((x) => x.id !== ev.id))
                    }
                    className="text-xs font-bold text-[#B81D38] inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-white"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Remover</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold mb-1">
                      Nome do local ou evento *
                    </label>
                    <input
                      type="text"
                      required
                      value={ev.title}
                      onChange={(e) =>
                        setEvents((prev) =>
                          prev.map((x) =>
                            x.id === ev.id ? { ...x, title: e.target.value } : x
                          )
                        )
                      }
                      placeholder="Ex.: Venda presencial no Balneário"
                      className="w-full min-h-[40px] rounded-xl border border-[#D8C9C1] bg-white px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold mb-1">
                      Cidade *
                    </label>
                    <input
                      type="text"
                      required
                      value={ev.city}
                      onChange={(e) =>
                        setEvents((prev) =>
                          prev.map((x) =>
                            x.id === ev.id ? { ...x, city: e.target.value } : x
                          )
                        )
                      }
                      placeholder="Ex.: Pinheiros - ES"
                      className="w-full min-h-[40px] rounded-xl border border-[#D8C9C1] bg-white px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold mb-1">
                      Dia / Data *
                    </label>
                    <input
                      type="text"
                      required
                      value={ev.dateLabel}
                      onChange={(e) =>
                        setEvents((prev) =>
                          prev.map((x) =>
                            x.id === ev.id
                              ? { ...x, dateLabel: e.target.value }
                              : x
                          )
                        )
                      }
                      placeholder="Ex.: Domingo, 14/12"
                      className="w-full min-h-[40px] rounded-xl border border-[#D8C9C1] bg-white px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold mb-1">
                      Horário (opcional)
                    </label>
                    <input
                      type="text"
                      value={ev.timeLabel ?? ""}
                      onChange={(e) =>
                        setEvents((prev) =>
                          prev.map((x) =>
                            x.id === ev.id
                              ? { ...x, timeLabel: e.target.value }
                              : x
                          )
                        )
                      }
                      placeholder="Ex.: 09h às 16h"
                      className="w-full min-h-[40px] rounded-xl border border-[#D8C9C1] bg-white px-3 text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold mb-1">
                      Endereço / Ponto de referência (opcional)
                    </label>
                    <input
                      type="text"
                      value={ev.address ?? ev.location ?? ""}
                      onChange={(e) =>
                        setEvents((prev) =>
                          prev.map((x) =>
                            x.id === ev.id
                              ? {
                                  ...x,
                                  location: e.target.value,
                                  address: e.target.value,
                                }
                              : x
                          )
                        )
                      }
                      placeholder="Ex.: Praça central / Balneário de Pinheiros"
                      className="w-full min-h-[40px] rounded-xl border border-[#D8C9C1] bg-white px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold mb-1">
                      Sorteio ou brinde especial no local (opcional)
                    </label>
                    <input
                      type="text"
                      value={ev.giveawayNote ?? ""}
                      onChange={(e) =>
                        setEvents((prev) =>
                          prev.map((x) =>
                            x.id === ev.id
                              ? { ...x, giveawayNote: e.target.value }
                              : x
                          )
                        )
                      }
                      placeholder="Ex.: Sorteio de uma Cesta Clássica às 16h!"
                      className="w-full min-h-[40px] rounded-xl border border-[#D8C9C1] bg-white px-3 text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold mb-1">
                    Recado curto (opcional)
                  </label>
                  <input
                    type="text"
                    value={ev.note ?? ""}
                    onChange={(e) =>
                      setEvents((prev) =>
                        prev.map((x) =>
                          x.id === ev.id ? { ...x, note: e.target.value } : x
                        )
                      )
                    }
                    placeholder="Ex.: Levando cookies quentinhos, geleias e saladas de fruta!"
                    className="w-full min-h-[40px] rounded-xl border border-[#D8C9C1] bg-white px-3 text-sm"
                  />
                </div>

                <AdminEventLocationPicker
                  lat={ev.lat}
                  lng={ev.lng}
                  address={ev.address}
                  onChange={(patch) =>
                    setEvents((prev) =>
                      prev.map((x) =>
                        x.id === ev.id
                          ? {
                              ...x,
                              lat: patch.lat,
                              lng: patch.lng,
                              address: patch.address ?? x.address,
                              location: patch.location ?? x.location,
                              city: patch.city ?? x.city,
                              placeId: patch.placeId ?? x.placeId,
                            }
                          : x
                      )
                    )
                  }
                />
              </div>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="submit"
            disabled={savingEvents}
            className="min-h-[44px] px-4 rounded-xl bg-[#B81D38] hover:bg-[#9E172F] disabled:opacity-55 text-white shadow-neubas-sm active-press font-display font-extrabold text-xs sm:text-sm"
          >
            {savingEvents ? "Salvando agenda..." : "Salvar agenda presencial"}
          </button>
          {eventsSaved && (
            <span className="text-xs font-bold text-[#1E5631] inline-flex items-center gap-1">
              <CheckCircle2 className="w-4 h-4" />
              Agenda atualizada no site!
            </span>
          )}
        </div>
      </form>

      {/* Tema Sazonal da Loja (Ano Novo / Natal / Oficial) */}
      <section className="rounded-2xl border border-[#C89B3C]/45 bg-[#FDFBF8] p-4 sm:p-5 space-y-3.5">
        <div className="space-y-0.5">
          <p className="text-[11px] font-bold text-[#9A6B16] inline-flex items-center gap-1">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Tema sazonal da loja</span>
          </p>
          <h3 className="font-display font-extrabold text-base text-[#432724]">
            Decoração e cores sazonais (Ano Novo, Natal ou Oficial)
          </h3>
          <p className="text-xs text-[#432724]/75">
            {activeSeasonalDecor === "ano_novo"
              ? "Tema de Ano Novo ativo! A loja está vestida com faixa de fogos dourados, estrelas, taças de brinde e paleta champanhe."
              : activeSeasonalDecor === "natal"
                ? "Tema de Natal ativo! A loja está decorada com guirlanda de pinheiro, azevinho e paleta natalina."
                : "Modo Oficial Neubas ativo (sem enfeites sazonais). Você pode trocar a qualquer momento."}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {(
            [
              {
                id: "nenhum" as const,
                label: "Oficial Neubas (60·30·10)",
                hint: "Branco, marrom café (#4B2E22) e vermelho cereja (#B3122F)",
              },
              {
                id: "ano_novo" as const,
                label: "Ano Novo · Réveillon",
                hint: "Dourado champanhe, azul meia-noite e fogos",
              },
              {
                id: "natal" as const,
                label: "Natal · Guirlanda",
                hint: "Vermelho, pinheiro e detalhes natalinos",
              },
            ]
          ).map((opt) => {
            const active = activeSeasonalDecor === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                disabled={togglingTheme}
                onClick={() => void handleSelectSeasonalTheme(opt.id)}
                className={`min-h-[54px] px-3.5 py-2.5 rounded-xl text-left transition-all active-press border-2 ${
                  active
                    ? "bg-[#4B2E22] text-white border-[#B3122F] shadow-neubas-sm"
                    : "bg-white text-[#4B2E22] border-[#E7DCD6] hover:border-[#4B2E22]/50"
                }`}
              >
                <span className="block font-display font-extrabold text-xs">
                  {togglingTheme && active ? "Atualizando..." : opt.label}
                </span>
                <span
                  className={`block text-[11px] mt-0.5 leading-snug ${
                    active ? "text-white/80" : "text-[#432724]/70"
                  }`}
                >
                  {opt.hint}
                </span>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
