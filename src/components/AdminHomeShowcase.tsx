import {
  ArrowDown,
  ArrowUp,
  CalendarClock,
  CheckCircle2,
  Flame,
  Pencil,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { formatBRL } from "../config/neubasConfig";
import {
  DEFAULT_HOME_SHOWCASE,
  resolveHomeShowcase,
} from "../data/storeDefaults";
import type {
  BenefitIconKey,
  BrandSettings,
  HomeShowcaseConfig,
  Product,
} from "../types/neubas";
import { ProductMedia } from "./ArtisanalArtwork";
import { pickAutoBestSellers } from "./BestSellersStories";
import { NeubasBenefitIcon } from "./NeubasBenefitsSection";

interface AdminHomeShowcaseProps {
  brand: BrandSettings;
  products: Product[];
  onUpdateBrand: (next: BrandSettings) => Promise<void>;
  onJumpToEditProduct: (product: Product) => void;
}

const BENEFIT_ICON_OPTIONS: { id: BenefitIconKey; label: string }[] = [
  { id: "ingredientes", label: "Tigela & ingredientes" },
  { id: "recheio", label: "Cookie recheado" },
  { id: "artesanal", label: "Fouet artesanal" },
  { id: "entrega", label: "Caixa com laço" },
];

export function AdminHomeShowcase({
  brand,
  products,
  onUpdateBrand,
  onJumpToEditProduct,
}: AdminHomeShowcaseProps) {
  const [config, setConfig] = useState<HomeShowcaseConfig>(() =>
    resolveHomeShowcase(brand.homeShowcase)
  );
  const [savingSection, setSavingSection] = useState<
    "favorites" | "seasonal" | "benefits" | null
  >(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [favToAdd, setFavToAdd] = useState("");
  const [seasonalToAdd, setSeasonalToAdd] = useState("");

  useEffect(() => {
    setConfig(resolveHomeShowcase(brand.homeShowcase));
  }, [brand.homeShowcase]);

  const productById = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products]
  );

  const autoFavorites = useMemo(
    () => pickAutoBestSellers(products, null),
    [products]
  );

  const autoSeasonal = useMemo(
    () => products.filter((p) => p.visible && p.availability === "encomenda"),
    [products]
  );

  const notifySaved = (msg: string) => {
    setSavedNotice(msg);
    window.setTimeout(() => setSavedNotice(null), 3500);
  };

  const persistSection = async (
    section: "favorites" | "seasonal" | "benefits",
    nextConfig: HomeShowcaseConfig,
    label: string
  ) => {
    setSavingSection(section);
    await onUpdateBrand({
      ...brand,
      homeShowcase: nextConfig,
    });
    setSavingSection(null);
    notifySaved(label);
  };

  const moveItem = (ids: string[], index: number, dir: -1 | 1): string[] => {
    const target = index + dir;
    if (target < 0 || target >= ids.length) return ids;
    const copy = [...ids];
    const [item] = copy.splice(index, 1);
    copy.splice(target, 0, item);
    return copy;
  };

  // --- FAVORITES HELPERS ---
  const favSelectedIds = config.favorites.productIds;
  const favAvailableToAdd = products.filter(
    (p) => !favSelectedIds.includes(p.id)
  );

  const handleAddFavorite = () => {
    if (!favToAdd) return;
    setConfig((prev) => ({
      ...prev,
      favorites: {
        ...prev.favorites,
        productIds: [...prev.favorites.productIds, favToAdd],
      },
    }));
    setFavToAdd("");
  };

  const handleLoadAutoFavorites = () => {
    setConfig((prev) => ({
      ...prev,
      favorites: {
        ...prev.favorites,
        productIds: autoFavorites.map((p) => p.id),
      },
    }));
  };

  // --- SEASONAL HELPERS ---
  const seasonalSelectedIds = config.seasonal.productIds;
  const seasonalAvailableToAdd = products.filter(
    (p) => !seasonalSelectedIds.includes(p.id)
  );

  const handleAddSeasonal = () => {
    if (!seasonalToAdd) return;
    setConfig((prev) => ({
      ...prev,
      seasonal: {
        ...prev.seasonal,
        productIds: [...prev.seasonal.productIds, seasonalToAdd],
      },
    }));
    setSeasonalToAdd("");
  };

  const handleLoadAutoSeasonal = () => {
    setConfig((prev) => ({
      ...prev,
      seasonal: {
        ...prev.seasonal,
        productIds: autoSeasonal.map((p) => p.id),
      },
    }));
  };

  return (
    <div className="space-y-6">
      {savedNotice && (
        <div className="rounded-xl border border-[#1E5631]/30 bg-[#F2F8F4] px-4 py-3 text-xs sm:text-sm font-bold text-[#1E5631] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{savedNotice}</span>
        </div>
      )}

      {/* 1. OS FAVORITOS DA FORNADA */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void persistSection(
            "favorites",
            config,
            "Seção 'Os favoritos da fornada' salva na vitrine!"
          );
        }}
        className="rounded-2xl border border-[#E7DCD6] bg-white p-4 sm:p-5 shadow-neubas-sm space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-bold text-[#B81D38] inline-flex items-center gap-1.5">
              <Flame className="w-4 h-4" />
              <span>Página inicial · Cards 9:16</span>
            </p>
            <h3 className="font-display font-extrabold text-xl text-[#432724]">
              Os favoritos da fornada
            </h3>
            <p className="text-xs text-[#432724]/75 mt-0.5">
              Edite o título, o subtexto (pode deixar vazio se não quiser mostrar), escolha exatamente quais doces aparecem e escreva um texto opcional para cada card.
            </p>
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-bold text-[#432724] cursor-pointer select-none bg-[#FDFBF8] border border-[#E7DCD6] rounded-xl px-3 py-2">
            <input
              type="checkbox"
              checked={config.favorites.enabled}
              onChange={(e) =>
                setConfig((prev) => ({
                  ...prev,
                  favorites: { ...prev.favorites, enabled: e.target.checked },
                }))
              }
              className="w-4 h-4 accent-[#B81D38]"
            />
            <span>Mostrar na Home</span>
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block space-y-1">
            <span className="text-xs font-bold text-[#432724]">
              Texto pequeno acima (opcional)
            </span>
            <input
              type="text"
              value={config.favorites.kicker}
              onChange={(e) =>
                setConfig((prev) => ({
                  ...prev,
                  favorites: { ...prev.favorites, kicker: e.target.value },
                }))
              }
              placeholder="Ex.: Mais pedidos em Pinheiros"
              className="w-full min-h-[42px] rounded-xl border border-[#D8C9C1] bg-[#FDFBF8] px-3 text-sm"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-bold text-[#432724]">
              Título da seção
            </span>
            <input
              type="text"
              required
              value={config.favorites.title}
              onChange={(e) =>
                setConfig((prev) => ({
                  ...prev,
                  favorites: { ...prev.favorites, title: e.target.value },
                }))
              }
              placeholder="Os favoritos da fornada"
              className="w-full min-h-[42px] rounded-xl border border-[#D8C9C1] bg-[#FDFBF8] px-3 text-sm font-bold"
            />
          </label>
        </div>

        <label className="block space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#432724]">
              Subtexto abaixo do título (deixe vazio para não mostrar)
            </span>
            {config.favorites.subtitle && (
              <button
                type="button"
                onClick={() =>
                  setConfig((prev) => ({
                    ...prev,
                    favorites: { ...prev.favorites, subtitle: "" },
                  }))
                }
                className="text-[11px] font-bold text-[#B81D38] hover:underline"
              >
                Limpar subtexto
              </button>
            )}
          </div>
          <input
            type="text"
            value={config.favorites.subtitle}
            onChange={(e) =>
              setConfig((prev) => ({
                ...prev,
                favorites: { ...prev.favorites, subtitle: e.target.value },
              }))
            }
            placeholder="Ex.: Toque para colocar direto na sua cesta."
            className="w-full min-h-[42px] rounded-xl border border-[#D8C9C1] bg-[#FDFBF8] px-3 text-sm"
          />
        </label>

        {/* Product Selection for Favorites */}
        <div className="rounded-xl border border-[#E7DCD6] bg-[#FDFBF8] p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-extrabold text-[#432724]">
                Produtos exibidos nos Favoritos{" "}
                <span className="font-normal text-[#432724]/70">
                  (
                  {favSelectedIds.length > 0
                    ? `${favSelectedIds.length} escolhidos manualmente`
                    : `Automático · mostrando ${autoFavorites.length} itens`}
                  )
                </span>
              </p>
              {favSelectedIds.length > 0 && favSelectedIds.length < 12 && (
                <p className="text-[11px] text-[#432724]/70 mt-0.5">
                  Os seus escolhidos aparecem primeiro; a vitrine completa automaticamente até 12 produtos para preencher bem a tela do computador.
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {favSelectedIds.length === 0 && autoFavorites.length > 0 && (
                <button
                  type="button"
                  onClick={handleLoadAutoFavorites}
                  className="min-h-[36px] px-3 rounded-lg bg-white border border-[#D8C9C1] hover:border-[#B81D38] text-xs font-bold text-[#432724] active-press"
                >
                  Carregar os {autoFavorites.length} atuais para editar
                </button>
              )}
              {favSelectedIds.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setConfig((prev) => ({
                      ...prev,
                      favorites: { ...prev.favorites, productIds: [] },
                    }))
                  }
                  className="min-h-[36px] px-3 rounded-lg bg-white border border-[#D8C9C1] text-xs font-bold text-[#432724]/80 inline-flex items-center gap-1 active-press"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Usar automático</span>
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <select
              value={favToAdd}
              onChange={(e) => setFavToAdd(e.target.value)}
              aria-label="Escolher produto para Os favoritos da fornada"
              className="flex-1 min-h-[42px] rounded-xl border border-[#D8C9C1] bg-white px-3 text-xs sm:text-sm font-medium"
            >
              <option value="">Adicionar produto aos Favoritos...</option>
              {favAvailableToAdd.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} — {formatBRL(p.price)} ({p.category})
                  {!p.visible ? " [Oculto]" : ""}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleAddFavorite}
              disabled={!favToAdd}
              className="min-h-[42px] px-4 rounded-xl bg-[#B81D38] disabled:opacity-45 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 active-press"
            >
              <Plus className="w-4 h-4" />
              <span>Adicionar</span>
            </button>
          </div>

          {favSelectedIds.length > 0 ? (
            <div className="space-y-2">
              {favSelectedIds.map((pid, idx) => {
                const prod = productById.get(pid);
                if (!prod) return null;
                return (
                  <div
                    key={pid}
                    className="rounded-xl border border-[#E7DCD6] bg-white p-2.5 flex flex-col sm:flex-row sm:items-center gap-2.5"
                  >
                    <div className="flex items-center gap-2.5 min-w-0 sm:w-[44%]">
                      <div className="w-11 h-11 rounded-lg border border-[#E7DCD6] overflow-hidden shrink-0 bg-[#FDFBF8]">
                        <ProductMedia product={prod} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="font-display font-extrabold text-xs sm:text-sm text-[#432724] truncate">
                          {prod.name}
                        </p>
                        <p className="text-[11px] text-[#432724]/70 tabular-nums">
                          {formatBRL(prod.price)} · {prod.category}
                          {!prod.visible ? " · Oculto na loja" : ""}
                        </p>
                      </div>
                    </div>

                    <div className="flex-1 flex items-center gap-1.5">
                      <input
                        type="text"
                        value={config.favorites.cardNotes?.[pid] ?? ""}
                        onChange={(e) =>
                          setConfig((prev) => ({
                            ...prev,
                            favorites: {
                              ...prev.favorites,
                              cardNotes: {
                                ...(prev.favorites.cardNotes ?? {}),
                                [pid]: e.target.value,
                              },
                            },
                          }))
                        }
                        placeholder="Texto extra no card (opcional)..."
                        aria-label={`Texto no card de ${prod.name}`}
                        className="flex-1 min-h-[38px] rounded-lg border border-[#D8C9C1] bg-[#FDFBF8] px-2.5 text-xs"
                      />

                      <button
                        type="button"
                        onClick={() => onJumpToEditProduct(prod)}
                        title="Editar produto completo"
                        aria-label={`Editar produto ${prod.name}`}
                        className="w-9 h-9 rounded-lg border border-[#D8C9C1] bg-[#FDFBF8] hover:border-[#B81D38] text-[#432724] flex items-center justify-center shrink-0"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setConfig((prev) => ({
                            ...prev,
                            favorites: {
                              ...prev.favorites,
                              productIds: moveItem(
                                prev.favorites.productIds,
                                idx,
                                -1
                              ),
                            },
                          }))
                        }
                        disabled={idx === 0}
                        aria-label="Subir posição"
                        className="w-8 h-9 rounded-lg border border-[#D8C9C1] bg-white disabled:opacity-35 flex items-center justify-center shrink-0"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setConfig((prev) => ({
                            ...prev,
                            favorites: {
                              ...prev.favorites,
                              productIds: moveItem(
                                prev.favorites.productIds,
                                idx,
                                1
                              ),
                            },
                          }))
                        }
                        disabled={idx === favSelectedIds.length - 1}
                        aria-label="Descer posição"
                        className="w-8 h-9 rounded-lg border border-[#D8C9C1] bg-white disabled:opacity-35 flex items-center justify-center shrink-0"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setConfig((prev) => ({
                            ...prev,
                            favorites: {
                              ...prev.favorites,
                              productIds: prev.favorites.productIds.filter(
                                (id) => id !== pid
                              ),
                            },
                          }))
                        }
                        aria-label={`Remover ${prod.name} dos Favoritos`}
                        className="w-9 h-9 rounded-lg border border-[#B81D38]/30 bg-white text-[#B81D38] hover:bg-[#B81D38]/5 flex items-center justify-center shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-xs text-[#432724]/70">
              No modo automático, o site escolhe até 8 doces em destaque. Clique em{" "}
              <strong>“Carregar os atuais para editar”</strong> ou adicione um produto acima para montar sua própria lista e personalizar o texto de cada card.
            </p>
          )}
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingSection === "favorites"}
            className="min-h-[44px] px-5 rounded-xl bg-[#B81D38] hover:bg-[#9E172F] text-white shadow-neubas-sm active-press font-display font-extrabold text-sm"
          >
            {savingSection === "favorites"
              ? "Salvando..."
              : "Salvar Favoritos da fornada"}
          </button>
        </div>
      </form>

      {/* 2. SAZONAIS E SOB ENCOMENDA */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void persistSection(
            "seasonal",
            config,
            "Seção 'Sazonais e sob encomenda' salva na vitrine!"
          );
        }}
        className="rounded-2xl border border-[#C89B3C]/45 bg-white p-4 sm:p-5 shadow-neubas-sm space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-bold text-[#9A6B16] inline-flex items-center gap-1.5">
              <CalendarClock className="w-4 h-4" />
              <span>Página inicial · Carrossel de encomendas</span>
            </p>
            <h3 className="font-display font-extrabold text-xl text-[#432724]">
              Sazonais e sob encomenda
            </h3>
            <p className="text-xs text-[#432724]/75 mt-0.5">
              Escolha o que aparece ou sai desta vitrine, mude os textos da seção e edite o texto que aparece dentro de cada card.
            </p>
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-bold text-[#432724] cursor-pointer select-none bg-[#FDFBF8] border border-[#E7DCD6] rounded-xl px-3 py-2">
            <input
              type="checkbox"
              checked={config.seasonal.enabled}
              onChange={(e) =>
                setConfig((prev) => ({
                  ...prev,
                  seasonal: { ...prev.seasonal, enabled: e.target.checked },
                }))
              }
              className="w-4 h-4 accent-[#9A6B16]"
            />
            <span>Mostrar na Home</span>
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block space-y-1">
            <span className="text-xs font-bold text-[#432724]">
              Texto pequeno acima
            </span>
            <input
              type="text"
              value={config.seasonal.kicker}
              onChange={(e) =>
                setConfig((prev) => ({
                  ...prev,
                  seasonal: { ...prev.seasonal, kicker: e.target.value },
                }))
              }
              placeholder="Preparados especialmente para o seu pedido"
              className="w-full min-h-[42px] rounded-xl border border-[#D8C9C1] bg-[#FDFBF8] px-3 text-sm"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-bold text-[#432724]">
              Título da seção
            </span>
            <input
              type="text"
              required
              value={config.seasonal.title}
              onChange={(e) =>
                setConfig((prev) => ({
                  ...prev,
                  seasonal: { ...prev.seasonal, title: e.target.value },
                }))
              }
              placeholder="Sazonais e sob encomenda"
              className="w-full min-h-[42px] rounded-xl border border-[#D8C9C1] bg-[#FDFBF8] px-3 text-sm font-bold"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block space-y-1">
            <span className="text-xs font-bold text-[#432724]">
              Subtexto da seção (pode deixar vazio)
            </span>
            <input
              type="text"
              value={config.seasonal.subtitle}
              onChange={(e) =>
                setConfig((prev) => ({
                  ...prev,
                  seasonal: { ...prev.seasonal, subtitle: e.target.value },
                }))
              }
              placeholder="Receitas feitas sob encomenda..."
              className="w-full min-h-[42px] rounded-xl border border-[#D8C9C1] bg-[#FDFBF8] px-3 text-sm"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-bold text-[#432724]">
              Etiqueta padrão no topo de cada card
            </span>
            <input
              type="text"
              value={config.seasonal.defaultCardLabel}
              onChange={(e) =>
                setConfig((prev) => ({
                  ...prev,
                  seasonal: {
                    ...prev.seasonal,
                    defaultCardLabel: e.target.value,
                  },
                }))
              }
              placeholder="Ex.: Feito sob encomenda"
              className="w-full min-h-[42px] rounded-xl border border-[#D8C9C1] bg-[#FDFBF8] px-3 text-sm"
            />
          </label>
        </div>

        {/* Product Selection for Seasonal */}
        <div className="rounded-xl border border-[#E7DCD6] bg-[#FDFBF8] p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-extrabold text-[#432724]">
              Produtos em Sazonais e sob encomenda{" "}
              <span className="font-normal text-[#432724]/70">
                (
                {seasonalSelectedIds.length > 0
                  ? `${seasonalSelectedIds.length} escolhidos manualmente`
                  : `Automático · ${autoSeasonal.length} marcados como "Sob encomenda"`}
                )
              </span>
            </p>

            <div className="flex flex-wrap items-center gap-2">
              {seasonalSelectedIds.length === 0 && autoSeasonal.length > 0 && (
                <button
                  type="button"
                  onClick={handleLoadAutoSeasonal}
                  className="min-h-[36px] px-3 rounded-lg bg-white border border-[#D8C9C1] hover:border-[#9A6B16] text-xs font-bold text-[#432724] active-press"
                >
                  Carregar os {autoSeasonal.length} atuais para editar
                </button>
              )}
              {seasonalSelectedIds.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setConfig((prev) => ({
                      ...prev,
                      seasonal: { ...prev.seasonal, productIds: [] },
                    }))
                  }
                  className="min-h-[36px] px-3 rounded-lg bg-white border border-[#D8C9C1] text-xs font-bold text-[#432724]/80 inline-flex items-center gap-1 active-press"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Usar automático</span>
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <select
              value={seasonalToAdd}
              onChange={(e) => setSeasonalToAdd(e.target.value)}
              aria-label="Escolher produto para Sazonais e sob encomenda"
              className="flex-1 min-h-[42px] rounded-xl border border-[#D8C9C1] bg-white px-3 text-xs sm:text-sm font-medium"
            >
              <option value="">Adicionar produto em Sazonais e sob encomenda...</option>
              {seasonalAvailableToAdd.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} — {formatBRL(p.price)} ({p.category})
                  {!p.visible ? " [Oculto]" : ""}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleAddSeasonal}
              disabled={!seasonalToAdd}
              className="min-h-[42px] px-4 rounded-xl bg-[#9A6B16] disabled:opacity-45 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 active-press"
            >
              <Plus className="w-4 h-4" />
              <span>Adicionar</span>
            </button>
          </div>

          {seasonalSelectedIds.length > 0 ? (
            <div className="space-y-2">
              {seasonalSelectedIds.map((pid, idx) => {
                const prod = productById.get(pid);
                if (!prod) return null;
                return (
                  <div
                    key={pid}
                    className="rounded-xl border border-[#E7DCD6] bg-white p-2.5 flex flex-col sm:flex-row sm:items-center gap-2.5"
                  >
                    <div className="flex items-center gap-2.5 min-w-0 sm:w-[44%]">
                      <div className="w-11 h-11 rounded-lg border border-[#E7DCD6] overflow-hidden shrink-0 bg-[#FDFBF8]">
                        <ProductMedia product={prod} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="font-display font-extrabold text-xs sm:text-sm text-[#432724] truncate">
                          {prod.name}
                        </p>
                        <p className="text-[11px] text-[#432724]/70 tabular-nums">
                          {formatBRL(prod.price)} · {prod.category}
                          {!prod.visible ? " · Oculto na loja" : ""}
                        </p>
                      </div>
                    </div>

                    <div className="flex-1 flex items-center gap-1.5">
                      <input
                        type="text"
                        value={config.seasonal.cardNotes?.[pid] ?? ""}
                        onChange={(e) =>
                          setConfig((prev) => ({
                            ...prev,
                            seasonal: {
                              ...prev.seasonal,
                              cardNotes: {
                                ...(prev.seasonal.cardNotes ?? {}),
                                [pid]: e.target.value,
                              },
                            },
                          }))
                        }
                        placeholder={
                          prod.unitLabel ||
                          prod.weight ||
                          "Texto no card (ex.: Encomenda c/ 24h)..."
                        }
                        aria-label={`Texto no card de ${prod.name}`}
                        className="flex-1 min-h-[38px] rounded-lg border border-[#D8C9C1] bg-[#FDFBF8] px-2.5 text-xs"
                      />

                      <button
                        type="button"
                        onClick={() => onJumpToEditProduct(prod)}
                        title="Editar produto completo"
                        aria-label={`Editar produto ${prod.name}`}
                        className="w-9 h-9 rounded-lg border border-[#D8C9C1] bg-[#FDFBF8] hover:border-[#B81D38] text-[#432724] flex items-center justify-center shrink-0"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setConfig((prev) => ({
                            ...prev,
                            seasonal: {
                              ...prev.seasonal,
                              productIds: moveItem(
                                prev.seasonal.productIds,
                                idx,
                                -1
                              ),
                            },
                          }))
                        }
                        disabled={idx === 0}
                        aria-label="Subir posição"
                        className="w-8 h-9 rounded-lg border border-[#D8C9C1] bg-white disabled:opacity-35 flex items-center justify-center shrink-0"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setConfig((prev) => ({
                            ...prev,
                            seasonal: {
                              ...prev.seasonal,
                              productIds: moveItem(
                                prev.seasonal.productIds,
                                idx,
                                1
                              ),
                            },
                          }))
                        }
                        disabled={idx === seasonalSelectedIds.length - 1}
                        aria-label="Descer posição"
                        className="w-8 h-9 rounded-lg border border-[#D8C9C1] bg-white disabled:opacity-35 flex items-center justify-center shrink-0"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setConfig((prev) => ({
                            ...prev,
                            seasonal: {
                              ...prev.seasonal,
                              productIds: prev.seasonal.productIds.filter(
                                (id) => id !== pid
                              ),
                            },
                          }))
                        }
                        aria-label={`Remover ${prod.name} de Sazonais`}
                        className="w-9 h-9 rounded-lg border border-[#B81D38]/30 bg-white text-[#B81D38] hover:bg-[#B81D38]/5 flex items-center justify-center shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-xs text-[#432724]/70">
              No modo automático, aparecem todos os produtos marcados como <strong>Sob encomenda</strong>. Clique em{" "}
              <strong>“Carregar os atuais para editar”</strong> para escolher um a um o que entra ou sai e escrever o texto de cada card!
            </p>
          )}
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingSection === "seasonal"}
            className="min-h-[44px] px-5 rounded-xl bg-[#9A6B16] hover:bg-[#7F5610] text-white shadow-neubas-sm active-press font-display font-extrabold text-sm"
          >
            {savingSection === "seasonal"
              ? "Salvando..."
              : "Salvar Sazonais e sob encomenda"}
          </button>
        </div>
      </form>

      {/* 3. DIFERENCIAIS NEUBAS */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void persistSection(
            "benefits",
            config,
            "Bloco de Diferenciais Neubas salvo na vitrine!"
          );
        }}
        className="rounded-2xl border border-[#DFCBB2] bg-[#FDFBF6] p-4 sm:p-5 shadow-neubas-sm space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-bold text-[#1E5631] inline-flex items-center gap-1.5">
              <Sparkles className="w-4 h-4" />
              <span>Página inicial · Bloco artesanal</span>
            </p>
            <h3 className="font-display font-extrabold text-xl text-[#432724]">
              Diferenciais Neubas
            </h3>
            <p className="text-xs text-[#432724]/75 mt-0.5">
              Edite o título e os 4 pilares do bloco “O que faz um doce Neubas ser diferente?”.
            </p>
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-bold text-[#432724] cursor-pointer select-none bg-white border border-[#E7DCD6] rounded-xl px-3 py-2">
            <input
              type="checkbox"
              checked={config.benefits.enabled}
              onChange={(e) =>
                setConfig((prev) => ({
                  ...prev,
                  benefits: { ...prev.benefits, enabled: e.target.checked },
                }))
              }
              className="w-4 h-4 accent-[#1E5631]"
            />
            <span>Mostrar na Home</span>
          </label>
        </div>

        <label className="block space-y-1">
          <span className="text-xs font-bold text-[#432724]">
            Título principal do bloco
          </span>
          <input
            type="text"
            required
            value={config.benefits.heading}
            onChange={(e) =>
              setConfig((prev) => ({
                ...prev,
                benefits: { ...prev.benefits, heading: e.target.value },
              }))
            }
            placeholder="O que faz um doce Neubas ser diferente?"
            className="w-full min-h-[42px] rounded-xl border border-[#D8C9C1] bg-white px-3 text-sm font-bold"
          />
        </label>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {config.benefits.items.map((item, idx) => (
            <div
              key={item.id}
              className="rounded-xl border border-[#E7DCD6] bg-white p-3 space-y-2.5"
            >
              <div className="flex items-center gap-2.5">
                <NeubasBenefitIcon icon={item.icon} className="w-11 h-11 shrink-0" />
                <select
                  value={item.icon}
                  onChange={(e) => {
                    const nextIcon = e.target.value as BenefitIconKey;
                    setConfig((prev) => ({
                      ...prev,
                      benefits: {
                        ...prev.benefits,
                        items: prev.benefits.items.map((b, i) =>
                          i === idx ? { ...b, icon: nextIcon } : b
                        ),
                      },
                    }));
                  }}
                  aria-label="Ícone do diferencial"
                  className="flex-1 min-h-[38px] rounded-lg border border-[#D8C9C1] bg-[#FDFBF8] px-2.5 text-xs font-bold"
                >
                  {BENEFIT_ICON_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <input
                type="text"
                required
                value={item.title}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    benefits: {
                      ...prev.benefits,
                      items: prev.benefits.items.map((b, i) =>
                        i === idx ? { ...b, title: e.target.value } : b
                      ),
                    },
                  }))
                }
                placeholder="Título curto (ex.: Ingredientes reais)"
                className="w-full min-h-[38px] rounded-lg border border-[#D8C9C1] bg-[#FDFBF8] px-2.5 text-sm font-bold"
              />

              <input
                type="text"
                value={item.text}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    benefits: {
                      ...prev.benefits,
                      items: prev.benefits.items.map((b, i) =>
                        i === idx ? { ...b, text: e.target.value } : b
                      ),
                    },
                  }))
                }
                placeholder="Frase curta explicando esse diferencial"
                className="w-full min-h-[38px] rounded-lg border border-[#D8C9C1] bg-[#FDFBF8] px-2.5 text-xs"
              />
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() =>
              setConfig((prev) => ({
                ...prev,
                benefits: DEFAULT_HOME_SHOWCASE.benefits,
              }))
            }
            className="min-h-[40px] px-3 rounded-xl bg-white border border-[#D8C9C1] text-xs font-bold text-[#432724]/80 inline-flex items-center gap-1.5 active-press"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Restaurar textos padrão</span>
          </button>

          <button
            type="submit"
            disabled={savingSection === "benefits"}
            className="min-h-[44px] px-5 rounded-xl bg-[#1E5631] hover:bg-[#174627] text-white shadow-neubas-sm active-press font-display font-extrabold text-sm"
          >
            {savingSection === "benefits"
              ? "Salvando..."
              : "Salvar Diferenciais Neubas"}
          </button>
        </div>
      </form>
    </div>
  );
}
