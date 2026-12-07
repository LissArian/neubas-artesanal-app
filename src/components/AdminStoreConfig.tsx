import {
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
  DEFAULT_PACKAGING_OPTIONS,
} from "../data/initialProducts";
import type {
  BasketTier,
  BrandSettings,
  ClubPlan,
  PackagingOption,
  ShippingConfig,
} from "../types/neubas";
import { resolveShippingConfig } from "../utils/shippingZones";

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
  const initialCfg = resolveShippingConfig(brand.shippingConfig);
  const [shipping, setShipping] = useState<ShippingConfig>(initialCfg);
  const [savingShipping, setSavingShipping] = useState(false);
  const [togglingTheme, setTogglingTheme] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    setShipping(resolveShippingConfig(brand.shippingConfig));
  }, [brand.shippingConfig]);

  const christmasOn = brand.christmasTheme !== false;

  const handleSaveShipping = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingShipping(true);
    await onUpdateBrand({
      ...brand,
      shippingConfig: shipping,
    });
    setSavingShipping(false);
    setFeedback("Valores de frete atualizados para Pinheiros e Correios!");
    window.setTimeout(() => setFeedback(null), 3500);
  };

  const handleToggleChristmas = async () => {
    setTogglingTheme(true);
    await onUpdateBrand({
      ...brand,
      christmasTheme: !christmasOn,
    });
    setTogglingTheme(false);
  };

  return (
    <div className="space-y-4">
      {feedback && (
        <div className="rounded-xl border border-[#1E5631]/30 bg-[#F2F8F4] px-4 py-2.5 text-xs font-bold text-[#1E5631] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Frete Pinheiros - ES e Correios */}
      <form
        onSubmit={handleSaveShipping}
        className="rounded-2xl border border-[#E7DCD6] bg-white p-4 sm:p-5 shadow-neubas-sm space-y-4"
      >
        <div>
          <p className="text-[11px] font-bold text-[#1E5631] inline-flex items-center gap-1">
            <Truck className="w-3.5 h-3.5" />
            <span>Valores de entrega</span>
          </p>
          <h3 className="font-display font-extrabold text-lg text-[#432724]">
            Frete para Pinheiros - ES &amp; Correios
          </h3>
          <p className="text-xs text-[#432724]/75 mt-0.5">
            Altere o valor da entrega pessoal em Pinheiros - ES (sem Correios) e o pedido mínimo para frete grátis. Coloque <strong>0</strong> se quiser entrega sempre grátis.
          </p>
        </div>

        <div className="rounded-xl border border-[#1E5631]/25 bg-[#F2F8F4] p-3.5 space-y-2.5">
          <p className="text-xs font-extrabold text-[#1E5631]">
            Entrega pessoal em Pinheiros - ES
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold mb-1">
                Valor do frete em Pinheiros (R$)
              </label>
              <input
                type="number"
                step="0.5"
                min="0"
                value={shipping.pinheirosFee}
                onChange={(e) =>
                  setShipping({
                    ...shipping,
                    pinheirosFee: parseMoney(e.target.value, 0),
                  })
                }
                className="w-full min-h-[44px] rounded-xl border border-[#D8C9C1] bg-white px-3 text-sm font-bold tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold mb-1">
                Frete grátis em Pinheiros acima de (R$)
              </label>
              <input
                type="number"
                step="1"
                min="0"
                value={shipping.pinheirosFreeThreshold}
                onChange={(e) =>
                  setShipping({
                    ...shipping,
                    pinheirosFreeThreshold: parseMoney(e.target.value, 0),
                  })
                }
                className="w-full min-h-[44px] rounded-xl border border-[#D8C9C1] bg-white px-3 text-sm font-bold tabular-nums"
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="rounded-xl border border-[#E7DCD6] bg-[#FDFBF8] p-3 space-y-2">
            <p className="text-xs font-bold text-[#432724]">
              Correios — Espírito Santo (ES)
            </p>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-bold mb-1">
                  Frete (R$)
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  value={shipping.esFee}
                  onChange={(e) =>
                    setShipping({
                      ...shipping,
                      esFee: parseMoney(e.target.value, 0),
                    })
                  }
                  className="w-full min-h-[40px] rounded-lg border border-[#D8C9C1] bg-white px-2.5 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold mb-1">
                  Grátis acima (R$)
                </label>
                <input
                  type="number"
                  step="1"
                  min="0"
                  value={shipping.esFreeThreshold}
                  onChange={(e) =>
                    setShipping({
                      ...shipping,
                      esFreeThreshold: parseMoney(e.target.value, 0),
                    })
                  }
                  className="w-full min-h-[40px] rounded-lg border border-[#D8C9C1] bg-white px-2.5 text-sm tabular-nums"
                />
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-[#E7DCD6] bg-[#FDFBF8] p-3 space-y-2">
            <p className="text-xs font-bold text-[#432724]">
              Correios — Outros estados
            </p>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-bold mb-1">
                  Frete (R$)
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  value={shipping.brasilFee}
                  onChange={(e) =>
                    setShipping({
                      ...shipping,
                      brasilFee: parseMoney(e.target.value, 0),
                    })
                  }
                  className="w-full min-h-[40px] rounded-lg border border-[#D8C9C1] bg-white px-2.5 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold mb-1">
                  Grátis acima (R$)
                </label>
                <input
                  type="number"
                  step="1"
                  min="0"
                  value={shipping.brasilFreeThreshold}
                  onChange={(e) =>
                    setShipping({
                      ...shipping,
                      brasilFreeThreshold: parseMoney(e.target.value, 0),
                    })
                  }
                  className="w-full min-h-[40px] rounded-lg border border-[#D8C9C1] bg-white px-2.5 text-sm tabular-nums"
                />
              </div>
            </div>
          </div>
        </div>

        <button
          type="submit"
          disabled={savingShipping}
          className="w-full min-h-[46px] rounded-xl bg-[#1E5631] hover:bg-[#174627] disabled:opacity-55 text-white shadow-neubas-sm active-press font-display font-extrabold text-sm"
        >
          {savingShipping ? "Salvando frete..." : "Salvar valores de frete"}
        </button>
      </form>

      {/* Decoração Natalina Toggle */}
      <section className="rounded-2xl border border-[#C89B3C]/45 bg-[#FDFBF8] p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div className="space-y-0.5">
          <p className="text-[11px] font-bold text-[#9A6B16] inline-flex items-center gap-1">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Tema sazonal da loja</span>
          </p>
          <h3 className="font-display font-extrabold text-base text-[#432724]">
            Decoração de Natal (guirlanda, visquinhos e bolinhas)
          </h3>
          <p className="text-xs text-[#432724]/75">
            {christmasOn
              ? "Ativa! A loja está decorada com guirlanda de pinheiro, azevinho e detalhes natalinos."
              : "Desativada. Você pode reativar a decoração natalina a qualquer momento."}
          </p>
        </div>

        <button
          type="button"
          disabled={togglingTheme}
          onClick={handleToggleChristmas}
          className={`min-h-[44px] px-4 rounded-xl font-display font-extrabold text-xs whitespace-nowrap shrink-0 active-press ${
            christmasOn
              ? "bg-[#1E5631] text-white"
              : "bg-white border border-[#D8C9C1] text-[#432724]"
          }`}
        >
          {togglingTheme
            ? "Atualizando..."
            : christmasOn
            ? "Natal Ativo (Desativar)"
            : "Ativar Natal"}
        </button>
      </section>
    </div>
  );
}
