import {
  Camera,
  Check,
  ChevronDown,
  Image as ImageIcon,
  Loader2,
  Package,
  Search,
  X,
  ZoomIn,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { formatBRL } from "../config/neubasConfig";
import { getIngredientUnitCost } from "../data/neubasPricingData";
import { useResolvedMedia } from "../services/mediaStore";
import type { IngredientItem } from "../types/finance";

interface IngredientPhotoThumbProps {
  imageUrl?: string;
  alt: string;
  isPackaging?: boolean;
  className?: string;
  imgClassName?: string;
  iconClassName?: string;
}

export function IngredientPhotoThumb({
  imageUrl,
  alt,
  isPackaging = true,
  className = "w-10 h-10 rounded-lg",
  imgClassName = "w-full h-full object-cover",
  iconClassName = "w-4 h-4 text-[#432724]/40",
}: IngredientPhotoThumbProps) {
  const resolved = useResolvedMedia(imageUrl, "image");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [resolved]);

  if (resolved && !failed) {
    return (
      <div
        className={`relative overflow-hidden bg-[#FAF7F5] border border-[#E7DCD6] shrink-0 ${className}`}
      >
        <img
          src={resolved}
          alt={alt}
          loading="lazy"
          onError={() => setFailed(true)}
          className={imgClassName}
        />
      </div>
    );
  }

  return (
    <div
      className={`relative overflow-hidden bg-[#FAF7F5] border border-dashed border-[#D8C9C1] flex items-center justify-center shrink-0 ${className}`}
    >
      {isPackaging ? (
        <Package className={iconClassName} />
      ) : (
        <ImageIcon className={iconClassName} />
      )}
    </div>
  );
}

interface IngredientPhotoLightboxProps {
  item: IngredientItem | null;
  onClose: () => void;
}

export function IngredientPhotoLightbox({
  item,
  onClose,
}: IngredientPhotoLightboxProps) {
  const resolved = useResolvedMedia(item?.imageUrl, "image");

  useEffect(() => {
    if (!item) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [item, onClose]);

  if (!item || !resolved) return null;

  const unitCost = getIngredientUnitCost(item);

  return (
    <div
      className="fixed inset-0 z-[70] bg-[#2D1917]/80 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Foto de ${item.name}`}
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl bg-white border border-[#E7DCD6] overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 px-4 py-3 border-b border-[#E7DCD6] bg-[#FAF7F5]">
          <div className="min-w-0">
            <p className="text-[11px] font-bold text-[#5A2A45]">
              {item.category} ·{" "}
              {item.status === "comprado"
                ? "Em estoque"
                : item.status === "fazenda"
                  ? "Fazenda"
                  : "Cotação"}
            </p>
            <h4 className="font-display font-extrabold text-sm sm:text-base text-[#432724] leading-snug">
              {item.name}
            </h4>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-xl border border-[#D8C9C1] bg-white text-[#432724] flex items-center justify-center shrink-0 hover:bg-[#FAF7F5]"
            aria-label="Fechar foto"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="bg-[#FAF7F5] p-3 flex items-center justify-center max-h-[68vh]">
          <img
            src={resolved}
            alt={item.name}
            className="max-h-[62vh] w-auto max-w-full rounded-xl object-contain"
          />
        </div>

        <div className="px-4 py-3 bg-white border-t border-[#E7DCD6] flex flex-wrap items-center justify-between gap-2 text-xs text-[#432724]/80">
          <span className="font-bold text-[#1E5631] tabular-nums">
            {formatBRL(unitCost)} / {item.unit} · Pacote: {item.packageSize}
            {item.unit} ({formatBRL(item.packagePrice)})
          </span>
          {item.supplier && (
            <span className="text-[11px] text-[#432724]/65">
              {item.supplier}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

interface PackagingCardItemProps {
  item: IngredientItem;
  selected: boolean;
  uploading: boolean;
  onSelect: () => void;
  onZoom: () => void;
  onTriggerUpload?: () => void;
}

function PackagingCardItem({
  item,
  selected,
  uploading,
  onSelect,
  onZoom,
  onTriggerUpload,
}: PackagingCardItemProps) {
  const resolved = useResolvedMedia(item.imageUrl, "image");
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [resolved]);

  const hasPhoto = Boolean(resolved && !imgFailed);
  const unitCost = getIngredientUnitCost(item);
  const isBought = item.status === "comprado";

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect();
        }
      }}
      className={`group rounded-2xl border-2 text-left overflow-hidden transition cursor-pointer flex flex-col bg-white ${
        selected
          ? "border-[#1E5631] ring-2 ring-[#1E5631]/20 shadow-neubas-sm"
          : "border-[#E7DCD6] hover:border-[#B81D38]/55"
      }`}
    >
      <div className="relative aspect-[4/3] w-full bg-[#FAF7F5] border-b border-[#E7DCD6] overflow-hidden flex items-center justify-center">
        {hasPhoto && resolved ? (
          <img
            src={resolved}
            alt={item.name}
            loading="lazy"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
          />
        ) : (
          <div className="flex flex-col items-center justify-center gap-1.5 text-[#432724]/40 px-2 text-center">
            <Package className="w-7 h-7" />
            <span className="text-[10px] font-bold">Sem foto ainda</span>
          </div>
        )}

        <span
          className={`absolute top-2 left-2 px-2 py-0.5 rounded-md text-[10px] font-extrabold shadow-sm ${
            isBought
              ? "bg-[#1E5631] text-white"
              : "bg-[#9A6B16] text-white"
          }`}
        >
          {isBought ? `Estoque: ${item.stockQty}` : "Cotação"}
        </span>

        {selected && (
          <span
            className="absolute top-2 right-2 w-6 h-6 rounded-full bg-[#1E5631] text-white flex items-center justify-center shadow"
            aria-label="Selecionada"
          >
            <Check className="w-3.5 h-3.5" />
          </span>
        )}

        <div
          className="absolute bottom-2 right-2 flex items-center gap-1"
          onClick={(e) => e.stopPropagation()}
        >
          {hasPhoto && (
            <button
              type="button"
              onClick={onZoom}
              className="h-7 px-2 rounded-lg bg-white/95 border border-[#D8C9C1] text-[#432724] text-[10px] font-bold inline-flex items-center gap-1 shadow-sm hover:bg-white"
              title="Ver foto maior"
            >
              <ZoomIn className="w-3 h-3" />
            </button>
          )}
          {onTriggerUpload && (
            <button
              type="button"
              disabled={uploading}
              onClick={onTriggerUpload}
              className="h-7 px-2 rounded-lg bg-white/95 border border-[#D8C9C1] text-[#432724] text-[10px] font-bold inline-flex items-center gap-1 shadow-sm hover:bg-white disabled:opacity-60"
              title={hasPhoto ? "Trocar foto da embalagem" : "Adicionar foto da embalagem"}
            >
              {uploading ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <Camera className="w-3 h-3" />
              )}
              <span>{hasPhoto ? "Trocar" : "+ Foto"}</span>
            </button>
          )}
        </div>
      </div>

      <div className="p-2.5 flex-1 flex flex-col justify-between gap-1.5">
        <div>
          <p className="font-display font-extrabold text-xs text-[#432724] leading-snug line-clamp-2">
            {item.name}
          </p>
          {item.supplier && (
            <p className="text-[10px] text-[#432724]/60 truncate mt-0.5">
              {item.supplier}
            </p>
          )}
        </div>
        <div className="pt-1 border-t border-[#E7DCD6]/70 flex items-baseline justify-between gap-1 tabular-nums">
          <span className="text-xs font-extrabold text-[#1E5631]">
            {formatBRL(unitCost)}/un.
          </span>
          <span className="text-[10px] text-[#432724]/65">
            pct {item.packageSize} {item.unit}
          </span>
        </div>
      </div>
    </div>
  );
}

export interface PackagingVisualPickerProps {
  value: string;
  bought: IngredientItem[];
  quotes: IngredientItem[];
  onChange: (ingredientId: string) => void;
  onUploadPhoto?: (ingredientId: string, file: File) => Promise<void>;
  uploadingIngredientId?: string | null;
  emptyLabel?: string;
  compact?: boolean;
}

export function PackagingVisualPicker({
  value,
  bought,
  quotes,
  onChange,
  onUploadPhoto,
  uploadingIngredientId = null,
  emptyLabel = "Sem embalagem cadastrada (só extra)",
  compact = false,
}: PackagingVisualPickerProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<
    "todas" | "compradas" | "cotacoes" | "com_foto"
  >("todas");
  const [zoomItem, setZoomItem] = useState<IngredientItem | null>(null);
  const [uploadTargetId, setUploadTargetId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const allItems = useMemo(() => [...bought, ...quotes], [bought, quotes]);
  const selectedItem = useMemo(
    () => allItems.find((i) => i.id === value) ?? null,
    [allItems, value]
  );

  const withPhotoCount = useMemo(
    () => allItems.filter((i) => Boolean(i.imageUrl)).length,
    [allItems]
  );

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allItems.filter((item) => {
      if (filter === "compradas" && item.status !== "comprado") return false;
      if (filter === "cotacoes" && item.status === "comprado") return false;
      if (filter === "com_foto" && !item.imageUrl) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        (item.supplier || "").toLowerCase().includes(q) ||
        (item.notes || "").toLowerCase().includes(q)
      );
    });
  }, [allItems, filter, search]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !zoomItem) {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, zoomItem]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const targetId = uploadTargetId;
    e.target.value = "";
    setUploadTargetId(null);
    if (!file || !targetId || !onUploadPhoto) return;
    await onUploadPhoto(targetId, file);
  };

  return (
    <>
      <div className="flex items-stretch gap-1.5">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={`flex-1 min-w-0 rounded-xl border border-[#D8C9C1] bg-white hover:border-[#432724] transition text-left flex items-center gap-2.5 ${
            compact ? "min-h-[44px] px-2 py-1.5" : "min-h-[48px] px-2.5 py-1.5"
          }`}
        >
          <IngredientPhotoThumb
            imageUrl={selectedItem?.imageUrl}
            alt={selectedItem?.name || "Sem embalagem"}
            isPackaging
            className={compact ? "w-9 h-9 rounded-lg" : "w-10 h-10 rounded-lg"}
          />

          <div className="min-w-0 flex-1">
            {selectedItem ? (
              <>
                <p className="text-xs font-extrabold text-[#432724] truncate leading-tight">
                  {selectedItem.name}
                </p>
                <p className="text-[11px] font-bold text-[#432724]/70 truncate tabular-nums mt-0.5">
                  <span className="text-[#1E5631]">
                    {formatBRL(getIngredientUnitCost(selectedItem))}/un.
                  </span>{" "}
                  ·{" "}
                  {selectedItem.status === "comprado" ? (
                    <span className="text-[#1E5631]">
                      Estoque: {selectedItem.stockQty}
                    </span>
                  ) : (
                    <span className="text-[#9A6B16]">Cotação</span>
                  )}
                </p>
              </>
            ) : (
              <p className="text-xs font-bold text-[#432724]/75 truncate">
                {emptyLabel}
              </p>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0 text-[#432724]/60 pr-0.5">
            <span className="hidden sm:inline text-[10px] font-bold text-[#5A2A45]">
              Escolher
            </span>
            <ChevronDown className="w-4 h-4" />
          </div>
        </button>

        {selectedItem?.imageUrl && (
          <button
            type="button"
            onClick={() => setZoomItem(selectedItem)}
            className="w-10 rounded-xl border border-[#D8C9C1] bg-white hover:border-[#432724] text-[#432724] flex items-center justify-center shrink-0"
            title="Ver foto da embalagem selecionada"
            aria-label="Ver foto da embalagem selecionada"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
        )}
      </div>

      {open && (
        <div
          className="fixed inset-0 z-[60] bg-[#2D1917]/65 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Selecionar embalagem com foto"
          onClick={() => setOpen(false)}
        >
          <div
            className="w-full sm:max-w-3xl max-h-[88vh] rounded-t-3xl sm:rounded-2xl bg-[#FAF7F5] border border-[#E7DCD6] shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3.5 bg-white border-b border-[#E7DCD6] flex items-center justify-between gap-3">
              <div>
                <h4 className="font-display font-extrabold text-base text-[#432724] flex items-center gap-2">
                  <Package className="w-4 h-4 text-[#1E5631]" />
                  <span>Escolher embalagem da receita</span>
                </h4>
                <p className="text-[11px] text-[#432724]/70 mt-0.5">
                  Toque na embalagem certa pela foto. Você também pode clicar em{" "}
                  <strong>+ Foto</strong> em qualquer item para subir a imagem na hora.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="w-9 h-9 rounded-xl border border-[#D8C9C1] bg-white text-[#432724] flex items-center justify-center shrink-0 hover:bg-[#FAF7F5]"
                aria-label="Fechar seletor"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-4 py-3 bg-white/80 border-b border-[#E7DCD6] space-y-2.5">
              <div className="relative">
                <Search className="w-4 h-4 text-[#432724]/45 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar embalagem por nome, tamanho, cor ou fornecedor..."
                  className="w-full min-h-[40px] rounded-xl border border-[#D8C9C1] bg-white pl-9 pr-3 text-xs font-medium text-[#432724]"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      ["todas", `Todas (${allItems.length})`],
                      ["compradas", `Compradas (${bought.length})`],
                      ["cotacoes", `Cotações (${quotes.length})`],
                      ["com_foto", `Com foto (${withPhotoCount})`],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setFilter(key)}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition ${
                        filter === key
                          ? key === "cotacoes"
                            ? "bg-[#9A6B16] text-white"
                            : "bg-[#1E5631] text-white"
                          : "bg-white border border-[#D8C9C1] text-[#432724]"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    onChange("");
                    setOpen(false);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-bold border transition ${
                    value === ""
                      ? "border-[#432724] bg-[#432724] text-white"
                      : "border-[#D8C9C1] bg-white text-[#432724]/80 hover:border-[#432724]"
                  }`}
                >
                  Sem embalagem cadastrada
                </button>
              </div>
            </div>

            <div className="p-4 overflow-y-auto flex-1">
              {filteredItems.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[#D8C9C1] bg-white p-8 text-center text-xs text-[#432724]/70">
                  Nenhuma embalagem encontrada com esse filtro.
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {filteredItems.map((item) => (
                    <PackagingCardItem
                      key={item.id}
                      item={item}
                      selected={item.id === value}
                      uploading={uploadingIngredientId === item.id}
                      onSelect={() => {
                        onChange(item.id);
                        setOpen(false);
                      }}
                      onZoom={() => setZoomItem(item)}
                      onTriggerUpload={
                        onUploadPhoto
                          ? () => {
                              setUploadTargetId(item.id);
                              fileInputRef.current?.click();
                            }
                          : undefined
                      }
                    />
                  ))}
                </div>
              )}
            </div>

            {onUploadPhoto && (
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
                onChange={(e) => void handleFileChange(e)}
                className="hidden"
              />
            )}
          </div>
        </div>
      )}

      <IngredientPhotoLightbox
        item={zoomItem}
        onClose={() => setZoomItem(null)}
      />
    </>
  );
}
