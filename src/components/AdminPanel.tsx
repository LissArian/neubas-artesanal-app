import {
  AlertTriangle,
  ArrowLeft,
  Calculator,
  CheckCircle2,
  ClipboardList,
  Cloud,
  Compass,
  Copy,
  Crown,
  Database,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Film,
  Globe,
  Image as ImageIcon,
  KeyRound,
  LayoutGrid,
  Palette,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Smartphone,
  Sparkles,
  Star,
  Store,
  Trash2,
  Upload,
  WifiOff,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { formatBRL, resolveGoogleReviewUrl } from "../config/neubasConfig";
import { CATEGORY_DISPLAY_LABELS } from "../data/storeDefaults";
import {
  FIREBASE_AUTHORIZED_DOMAINS_URL,
  getCurrentAuthHost,
  isEmbeddedInAppBrowser,
} from "../firebase";
import {
  deleteLocalMedia,
  isGooglePhotosShareUrl,
  isIdbMediaUrl,
  isNeonMediaUrl,
  isStoredMediaUrl,
  normalizeExternalMediaUrl,
  useResolvedMedia,
} from "../services/mediaStore";
import {
  cleanupNeonMedia,
  downloadAdminNeonBackup,
  fetchAdminNeonDiagnostics,
  fetchCloudinaryUploadConfig,
  fetchNeonStoredImages,
  type InfinitePayTestResult,
  loginAdminSession,
  migrateNeonImagesToCloudinary,
  type NeonDiagnosticsResult,
  prepareAppIconFile,
  resolveExternalMediaLink,
  testInfinitePayConnection,
  uploadMediaAsset,
} from "../services/neonApi";
import type {
  BrandSettings,
  IllustrationKey,
  Product,
  ProductAvailability,
  ProductCategory,
} from "../types/neubas";
import {
  AbandonedCartsPanel,
  OwnerAlertsConfigCard,
  PaletteAndAnalyticsManager,
} from "./AdminAbandonedCartsAndAlerts";
import { AdminHomeShowcase } from "./AdminHomeShowcase";
import { AdminOrdersManager } from "./AdminOrdersManager";
import { AdminPdvPanel } from "./AdminPdvPanel";
import { AdminPricingFinance } from "./AdminPricingFinance";
import { AdminTripPlanner } from "./AdminTripPlanner";
import { ClubsAndBasketsManager, ShippingAndThemeManager } from "./AdminStoreConfig";
import { ProductMedia } from "./ArtisanalArtwork";

const CATEGORY_OPTIONS: ProductCategory[] = [
  "Cookies",
  "Bolos & Bakes",
  "Patisserie",
  "Geleias & Doces de Tacho",
  "Direto da Fazenda",
  "Linha Fitness",
  "Saladas de fruta",
];

const ACCENT_OPTIONS = [
  { label: "Vermelho Natal / Morango", hex: "#B81D38" },
  { label: "Verde Pinheiro", hex: "#1E5631" },
  { label: "Dourado / Doce de leite", hex: "#C89B3C" },
  { label: "Ameixa", hex: "#5A2A45" },
  { label: "Laranja", hex: "#F28C28" },
  { label: "Limão", hex: "#A9C93A" },
  { label: "Goiaba", hex: "#E98A7B" },
];

interface AdminPanelProps {
  isAuthenticated: boolean;
  isAuthChecking?: boolean;
  isFirebaseAdmin?: boolean;
  firebaseUserEmail?: string;
  products: Product[];
  brand: BrandSettings;
  sheetsStatus: { source: "neon" | "local"; count: number };
  onAuthenticated: () => void;
  onGoogleSignIn?: (
    forceAccountPicker?: boolean
  ) => Promise<{
    ok: boolean;
    error?: string;
    needsAuthorizedDomain?: boolean;
    hostname?: string;
  }>;
  onExitAdmin: () => void;
  onCreateProduct: (product: Product) => Promise<void>;
  onUpdateProduct: (product: Product) => Promise<void>;
  onToggleVisibility: (product: Product) => Promise<void>;
  onDeleteProduct: (product: Product) => Promise<void>;
  onUpdateBrand: (
    next: BrandSettings
  ) => Promise<{ ok?: boolean; synced?: boolean; error?: string } | void>;
  onRefreshFromSheets: () => Promise<void>;
}

interface ProductDraft {
  id?: string;
  name: string;
  category: ProductCategory;
  price: string;
  weight: string;
  unitLabel: string;
  availability: ProductAvailability;
  dietaryInfo: string;
  localOnlyPinheiros: boolean;
  description: string;
  image: string;
  videoUrl: string;
  accentColor: string;
  featuredReel: boolean;
  visible: boolean;
}

const EMPTY_DRAFT: ProductDraft = {
  name: "",
  category: "Cookies",
  price: "18",
  weight: "",
  unitLabel: "Cookies artesanais",
  availability: "semanal",
  dietaryInfo: "",
  localOnlyPinheiros: false,
  description: "",
  image: "",
  videoUrl: "",
  accentColor: "#B3122F",
  featuredReel: false,
  visible: true,
};

function defaultIllustration(cat: ProductCategory): IllustrationKey {
  switch (cat) {
    case "Cookies":
      return "cookie-belga";
    case "Bolos & Bakes":
      return "cake-laranja";
    case "Patisserie":
      return "patisserie-berry";
    case "Geleias & Doces de Tacho":
      return "patisserie-berry";
    case "Direto da Fazenda":
      return "cake-laranja";
    case "Linha Fitness":
      return "cookie-belga";
    case "Saladas de fruta":
      return "fruit-tropical";
  }
}

interface InlineProductEditorProps {
  draft: ProductDraft;
  onChange: (next: ProductDraft) => void;
  onSubmit: (e: React.FormEvent) => void;
  onCancel: () => void;
  saving: boolean;
  title: string;
}

function InlineProductEditor({
  draft,
  onChange,
  onSubmit,
  onCancel,
  saving,
  title,
}: InlineProductEditorProps) {
  const formRef = useRef<HTMLFormElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadingField, setUploadingField] = useState<"video" | "image" | null>(null);
  const [uploadPercent, setUploadPercent] = useState(0);
  const [resolvingField, setResolvingField] = useState<"video" | "image" | null>(null);
  const [uploadError, setUploadError] = useState("");

  const previewVideoUrl = useResolvedMedia(draft.videoUrl, "video");
  const previewImageUrl = useResolvedMedia(draft.image, "image");

  useEffect(() => {
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, []);

  const handleFileUpload = async (
    kind: "video" | "image",
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setUploadError("");
    setUploadPercent(0);
    setUploadingField(kind);
    try {
      const uploaded = await uploadMediaAsset(file, kind, (pct) => {
        setUploadPercent(pct);
      });
      if (kind === "video") {
        onChange({
          ...draft,
          videoUrl: uploaded.url,
          featuredReel: true,
        });
      } else {
        onChange({
          ...draft,
          image: uploaded.url,
        });
      }
    } catch (err) {
      setUploadError(
        err instanceof Error
          ? err.message
          : "Não foi possível salvar este arquivo no banco Neon."
      );
    } finally {
      setUploadingField(null);
      setUploadPercent(0);
    }
  };

  const handleResolvePastedLink = async (kind: "video" | "image", raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed || !isGooglePhotosShareUrl(trimmed)) return;
    setUploadError("");
    setResolvingField(kind);
    const resolved = await resolveExternalMediaLink(trimmed, kind);
    setResolvingField(null);
    if (resolved.ok && resolved.url) {
      if (kind === "video") {
        onChange({ ...draft, videoUrl: resolved.url, featuredReel: true });
      } else {
        onChange({ ...draft, image: resolved.url });
      }
    } else if (resolved.error) {
      setUploadError(resolved.error);
    }
  };

  const handleClearMedia = async (kind: "video" | "image") => {
    const current = kind === "video" ? draft.videoUrl : draft.image;
    if (isIdbMediaUrl(current)) {
      await deleteLocalMedia(current);
    }
    if (kind === "video") {
      onChange({ ...draft, videoUrl: "" });
    } else {
      onChange({ ...draft, image: "" });
    }
  };

  return (
    <form
      ref={formRef}
      onSubmit={onSubmit}
      className="rounded-2xl border-[3px] border-[#B3243F] bg-white p-4 sm:p-5 shadow-neubas space-y-4 scroll-mt-20"
    >
      <div className="flex items-center justify-between border-b-2 border-[#3b1f1c]/15 pb-2.5">
        <h3 className="font-display font-extrabold text-lg text-[#3b1f1c]">
          {title}
        </h3>
        <button
          type="button"
          onClick={onCancel}
          className="min-h-[38px] px-3 rounded-xl bg-[#FBF1DE] border-2 border-[#3b1f1c] text-xs font-bold text-[#3b1f1c] inline-flex items-center gap-1 active-press"
        >
          <X className="w-3.5 h-3.5" />
          <span>Cancelar</span>
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="sm:col-span-2">
          <label className="block text-xs font-bold mb-1">Nome do doce</label>
          <input
            type="text"
            required
            value={draft.name}
            onChange={(e) => onChange({ ...draft, name: e.target.value })}
            placeholder="Ex.: Cookie Pistache Belga"
            className="w-full min-h-[44px] rounded-xl border-2 border-[#3b1f1c] bg-[#FBF1DE]/50 px-3 text-sm"
          />
        </div>

        <div>
          <label className="block text-xs font-bold mb-1">Categoria</label>
          <select
            value={draft.category}
            onChange={(e) =>
              onChange({ ...draft, category: e.target.value as ProductCategory })
            }
            className="w-full min-h-[44px] rounded-xl border border-[#D8C9C1] bg-[#FDFBF8] px-3 text-sm"
          >
            {CATEGORY_OPTIONS.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_DISPLAY_LABELS[c] ?? c}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-bold mb-1">Preço (R$)</label>
          <input
            type="text"
            required
            inputMode="decimal"
            value={draft.price}
            onChange={(e) => onChange({ ...draft, price: e.target.value })}
            placeholder="18.00"
            className="w-full min-h-[44px] rounded-xl border border-[#D8C9C1] bg-[#FDFBF8] px-3 text-sm tabular-nums"
          />
        </div>

        <div>
          <label className="block text-xs font-bold mb-1">
            Formato / embalagem (ex.: Pacote c/ 6, Pote 240g, Garrafa 1L)
          </label>
          <input
            type="text"
            value={draft.unitLabel}
            onChange={(e) => onChange({ ...draft, unitLabel: e.target.value })}
            placeholder="Pacote c/ 6 unidades"
            className="w-full min-h-[44px] rounded-xl border border-[#D8C9C1] bg-[#FDFBF8] px-3 text-sm"
          />
        </div>

        <div>
          <label className="block text-xs font-bold mb-1">Disponibilidade</label>
          <select
            value={draft.availability}
            onChange={(e) =>
              onChange({
                ...draft,
                availability: e.target.value as ProductAvailability,
              })
            }
            className="w-full min-h-[44px] rounded-xl border border-[#D8C9C1] bg-[#FDFBF8] px-3 text-sm"
          >
            <option value="semanal">Fornada da semana (pronta entrega)</option>
            <option value="encomenda">Sazonal / Feito sob encomenda</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-bold mb-1">Peso / volume (opcional)</label>
          <input
            type="text"
            value={draft.weight}
            onChange={(e) => onChange({ ...draft, weight: e.target.value })}
            placeholder="Deixe vazio para cookies e biscoitos"
            className="w-full min-h-[44px] rounded-xl border border-[#D8C9C1] bg-[#FDFBF8] px-3 text-sm"
          />
        </div>

        <div>
          <label className="block text-xs font-bold mb-1">Cor de destaque</label>
          <select
            value={draft.accentColor}
            onChange={(e) => onChange({ ...draft, accentColor: e.target.value })}
            className="w-full min-h-[44px] rounded-xl border border-[#D8C9C1] bg-[#FDFBF8] px-3 text-sm"
          >
            {ACCENT_OPTIONS.map((c) => (
              <option key={c.hex} value={c.hex}>
                {c.label}
              </option>
            ))}
          </select>
        </div>

        <div className="sm:col-span-2">
          <label className="block text-xs font-bold mb-1">
            Restrição alimentar / Linha Fitness (opcional)
          </label>
          <input
            type="text"
            value={draft.dietaryInfo}
            onChange={(e) => onChange({ ...draft, dietaryInfo: e.target.value })}
            placeholder="Ex.: Zero açúcar · Apto p/ diabéticos · Sem glúten"
            className="w-full min-h-[44px] rounded-xl border-2 border-[#3b1f1c] bg-[#FBF1DE]/50 px-3 text-sm"
          />
        </div>

        <div className="sm:col-span-2">
          <label className="block text-xs font-bold mb-1">Descrição</label>
          <textarea
            rows={2}
            value={draft.description}
            onChange={(e) => onChange({ ...draft, description: e.target.value })}
            placeholder="Ingredientes e notas de sabor..."
            className="w-full rounded-xl border-2 border-[#3b1f1c] bg-[#FBF1DE]/50 px-3 py-2 text-sm resize-none"
          />
        </div>
      </div>

      {/* Video Upload (Phone File OR URL) */}
      <div className="rounded-xl border-2 border-[#3b1f1c] bg-[#FBF1DE]/65 p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-[#3b1f1c] inline-flex items-center gap-1.5">
            <Film className="w-4 h-4 text-[#B3243F]" />
            Vídeo do Reel (arquivo do celular ou URL)
          </span>
          {draft.videoUrl && (
            <button
              type="button"
              onClick={() => handleClearMedia("video")}
              className="text-[11px] font-bold text-[#B3243F] hover:underline"
            >
              Remover vídeo
            </button>
          )}
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            ref={videoInputRef}
            type="file"
            accept="video/*,.mp4,.mov,.webm"
            onChange={(e) => handleFileUpload("video", e)}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => videoInputRef.current?.click()}
            disabled={uploadingField === "video"}
            className="min-h-[44px] px-3.5 rounded-xl bg-[#5A2A45] text-[#FBF1DE] border-2 border-[#3b1f1c] shadow-neubas-sm active-press text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Upload className="w-4 h-4" />
            <span>
              {uploadingField === "video"
                ? `Enviando vídeo ao Neon (${uploadPercent}%)...`
                : "Subir vídeo do celular (4K / sem limite)"}
            </span>
          </button>

          <input
            type="url"
            value={isStoredMediaUrl(draft.videoUrl) ? "" : draft.videoUrl}
            onChange={(e) =>
              onChange({
                ...draft,
                videoUrl: e.target.value,
                featuredReel: e.target.value.trim() ? true : draft.featuredReel,
              })
            }
            onBlur={(e) => void handleResolvePastedLink("video", e.target.value)}
            placeholder={
              isNeonMediaUrl(draft.videoUrl)
                ? "Vídeo salvo no banco Neon (ou cole um link do Google Drive / .mp4)"
                : isIdbMediaUrl(draft.videoUrl)
                ? "Vídeo salvo neste aparelho (ou cole um link do Google Drive / .mp4)"
                : "Ou cole link do Google Drive ou URL .mp4"
            }
            className="flex-1 min-h-[44px] rounded-xl border-2 border-[#3b1f1c] bg-white px-3 text-xs sm:text-sm"
          />
        </div>

        {uploadingField === "video" && (
          <div className="space-y-1">
            <div className="h-2 w-full rounded-full bg-[#3b1f1c]/15 overflow-hidden">
              <div
                className="h-full bg-[#1E5631] transition-all duration-200"
                style={{ width: `${Math.max(4, uploadPercent)}%` }}
              />
            </div>
            <p className="text-[11px] font-medium text-[#3b1f1c]/75">
              Enviando em partes para o banco Neon... mantenha esta aba aberta até concluir.
            </p>
          </div>
        )}

        {previewVideoUrl && (
          <div className="flex items-center gap-3 pt-1">
            <video
              src={previewVideoUrl}
              autoPlay
              loop
              muted
              playsInline
              className="w-20 aspect-[9/13] rounded-xl border-2 border-[#3b1f1c] object-cover bg-[#3b1f1c] shrink-0"
            />
            <p className="text-[11px] text-[#3b1f1c]/80 leading-snug">
              {isNeonMediaUrl(draft.videoUrl)
                ? "Vídeo salvo no banco Neon! Aparecerá em todos os celulares assim que você salvar o produto."
                : isIdbMediaUrl(draft.videoUrl)
                ? "Prévia local neste aparelho (Neon não configurado neste ambiente)."
                : "Prévia do vídeo pronta para tocar no painel de Reels."}
            </p>
          </div>
        )}
      </div>

      {/* Photo Upload (Phone File OR URL) */}
      <div className="rounded-xl border-2 border-[#3b1f1c] bg-[#FBF1DE]/65 p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-[#3b1f1c] inline-flex items-center gap-1.5">
            <ImageIcon className="w-4 h-4 text-[#C98A4B]" />
            Foto do doce (arquivo do celular ou URL)
          </span>
          {draft.image && (
            <button
              type="button"
              onClick={() => handleClearMedia("image")}
              className="text-[11px] font-bold text-[#B3243F] hover:underline"
            >
              Remover foto
            </button>
          )}
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            ref={imageInputRef}
            type="file"
            accept="image/*"
            onChange={(e) => handleFileUpload("image", e)}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => imageInputRef.current?.click()}
            disabled={uploadingField === "image"}
            className="min-h-[44px] px-3.5 rounded-xl bg-white text-[#3b1f1c] border-2 border-[#3b1f1c] shadow-neubas-sm active-press text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Upload className="w-4 h-4" />
            <span>
              {uploadingField === "image"
                ? `Enviando foto ao Neon (${uploadPercent}%)...`
                : "Subir foto do celular"}
            </span>
          </button>

          <input
            type="url"
            value={isStoredMediaUrl(draft.image) ? "" : draft.image}
            onChange={(e) => onChange({ ...draft, image: e.target.value })}
            onBlur={(e) => void handleResolvePastedLink("image", e.target.value)}
            placeholder={
              isNeonMediaUrl(draft.image)
                ? "Foto salva no banco Neon (ou cole link do Google Drive / Fotos)"
                : isIdbMediaUrl(draft.image)
                ? "Foto salva neste aparelho (ou cole link do Google Drive / Fotos)"
                : "Ou cole link do Google Drive, Google Fotos ou URL https://"
            }
            className="flex-1 min-h-[44px] rounded-xl border-2 border-[#3b1f1c] bg-white px-3 text-xs sm:text-sm"
          />
        </div>

        {resolvingField === "image" && (
          <p className="text-[11px] font-bold text-[#1E5631]">
            Convertendo link do Google Fotos...
          </p>
        )}

        {previewImageUrl && (
          <div className="flex items-center gap-3 pt-1">
            <img
              src={previewImageUrl}
              alt="Prévia da foto"
              referrerPolicy="no-referrer"
              className="w-16 h-16 rounded-xl border-2 border-[#3b1f1c] object-cover bg-[#FBF1DE] shrink-0"
            />
            <p className="text-[11px] text-[#3b1f1c]/80 leading-snug">
              {isNeonMediaUrl(draft.image)
                ? "Foto salva no banco Neon! Aparecerá em todos os dispositivos ao salvar."
                : isIdbMediaUrl(draft.image)
                ? "Prévia local neste aparelho."
                : "Prévia da foto do cardápio."}
            </p>
          </div>
        )}
      </div>

      {uploadError && (
        <p className="text-xs font-bold text-[#B3243F]">{uploadError}</p>
      )}

      <div className="flex flex-wrap gap-5 pt-1 text-xs font-bold">
        <label className="inline-flex items-center gap-2 cursor-pointer min-h-[36px]">
          <input
            type="checkbox"
            checked={draft.featuredReel}
            onChange={(e) => onChange({ ...draft, featuredReel: e.target.checked })}
            className="w-4 h-4 accent-[#B3243F]"
          />
          <span>Mostrar no painel de Reels</span>
        </label>

        <label className="inline-flex items-center gap-2 cursor-pointer min-h-[36px]">
          <input
            type="checkbox"
            checked={draft.visible}
            onChange={(e) => onChange({ ...draft, visible: e.target.checked })}
            className="w-4 h-4 accent-[#B3243F]"
          />
          <span>Visível na loja</span>
        </label>

        <label className="inline-flex items-center gap-2 cursor-pointer min-h-[36px]">
          <input
            type="checkbox"
            checked={draft.localOnlyPinheiros}
            onChange={(e) =>
              onChange({ ...draft, localOnlyPinheiros: e.target.checked })
            }
            className="w-4 h-4 accent-[#B3243F]"
          />
          <span>Somente Pinheiros - ES (fica oculto automaticamente para clientes de outras cidades)</span>
        </label>
      </div>

      <button
        type="submit"
        disabled={saving || uploadingField !== null}
        className="w-full min-h-[48px] rounded-xl bg-[#B3243F] hover:bg-[#9c1d35] disabled:opacity-55 text-[#FBF1DE] border-2 border-[#3b1f1c] shadow-neubas-sm active-press font-display font-extrabold text-sm"
      >
        {saving ? "Salvando produto..." : "Salvar alterações"}
      </button>
    </form>
  );
}

interface ReelVideoAdminCardProps {
  product: Product;
  onQuickUploadVideo: (
    product: Product,
    file: File,
    onProgress?: (pct: number) => void
  ) => Promise<void>;
  onEditFull: (product: Product) => void;
  onRemoveFromReels: (product: Product) => Promise<void>;
}

function ReelVideoAdminCard({
  product,
  onQuickUploadVideo,
  onEditFull,
  onRemoveFromReels,
}: ReelVideoAdminCardProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const resolvedVideo = useResolvedMedia(product.videoUrl, "video");
  const resolvedImage = useResolvedMedia(product.image, "image");
  const [uploading, setUploading] = useState(false);
  const [uploadPercent, setUploadPercent] = useState(0);
  const [cardError, setCardError] = useState("");

  const handlePickVideo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setCardError("");
    setUploadPercent(0);
    setUploading(true);
    try {
      await onQuickUploadVideo(product, file, (pct) => setUploadPercent(pct));
    } catch (err) {
      setCardError(
        err instanceof Error ? err.message : "Não foi possível salvar este vídeo."
      );
    } finally {
      setUploading(false);
      setUploadPercent(0);
    }
  };

  return (
    <article className="rounded-2xl border-[2.5px] border-[#3b1f1c] bg-white p-3.5 shadow-neubas-sm flex flex-col gap-3">
      <div className="flex items-start gap-3">
        <div className="w-20 aspect-[9/13] rounded-xl border-2 border-[#3b1f1c] overflow-hidden shrink-0 bg-[#3b1f1c] relative">
          {resolvedVideo ? (
            <video
              src={resolvedVideo}
              poster={resolvedImage}
              autoPlay
              loop
              muted
              playsInline
              className="w-full h-full object-cover"
            />
          ) : (
            <ProductMedia product={product} />
          )}
        </div>

        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-[11px] font-medium text-[#5A2A45]">
            {product.category} · {resolvedVideo ? "Vídeo ativo" : "Apenas foto"}
          </p>
          <h3 className="font-display font-extrabold text-base text-[#3b1f1c] leading-snug">
            {product.name}
          </h3>
          <p className="font-display font-extrabold text-base text-[#B3243F] tabular-nums">
            {formatBRL(product.price)}
          </p>
          <p className="text-[11px] text-[#3b1f1c]/70 truncate">
            {product.videoUrl
              ? isNeonMediaUrl(product.videoUrl)
                ? "Vídeo salvo no banco Neon"
                : isIdbMediaUrl(product.videoUrl)
                ? "Arquivo salvo localmente"
                : product.videoUrl
              : "Sem vídeo — toque abaixo para subir"}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#3b1f1c]/15">
        <input
          ref={fileInputRef}
          type="file"
          accept="video/*,.mp4,.mov,.webm"
          onChange={handlePickVideo}
          className="hidden"
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={uploading}
          className="flex-1 min-h-[42px] px-3 rounded-xl bg-[#B3243F] text-[#FBF1DE] border-2 border-[#3b1f1c] shadow-neubas-sm active-press text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
        >
          <Upload className="w-3.5 h-3.5" />
          <span>
            {uploading ? `Enviando (${uploadPercent}%)...` : "Subir vídeo"}
          </span>
        </button>

        <button
          type="button"
          onClick={() => onEditFull(product)}
          className="min-h-[42px] px-3 rounded-xl bg-[#FBF1DE] border-2 border-[#3b1f1c] text-xs font-bold inline-flex items-center justify-center gap-1.5 active-press whitespace-nowrap"
        >
          <Pencil className="w-3.5 h-3.5" />
          <span>Editar / URL</span>
        </button>

        <button
          type="button"
          onClick={() => onRemoveFromReels(product)}
          aria-label={`Remover ${product.name} dos destaques`}
          title="Tirar dos destaques"
          className="min-h-[42px] px-2.5 rounded-xl bg-white border-2 border-[#3b1f1c] text-xs font-bold text-[#3b1f1c]/80 hover:text-[#B3243F] active-press whitespace-nowrap"
        >
          Tirar
        </button>
      </div>

      {cardError && (
        <p className="text-[11px] font-bold text-[#B3243F]">{cardError}</p>
      )}
    </article>
  );
}

interface BrandIdentityManagerProps {
  brand: BrandSettings;
  sheetsStatus: { source: "neon" | "local"; count: number };
  isFirebaseAdmin?: boolean;
  firebaseUserEmail?: string;
  refreshing: boolean;
  onUpdateBrand: (
    next: BrandSettings
  ) => Promise<{ ok?: boolean; synced?: boolean; error?: string } | void>;
  onGoogleSignIn?: (forceAccountPicker?: boolean) => Promise<{ ok: boolean; error?: string }>;
  onRefreshFromSheets: () => Promise<void>;
}

function BrandIdentityManager({
  brand,
  sheetsStatus,
  isFirebaseAdmin,
  firebaseUserEmail,
  refreshing,
  onUpdateBrand,
  onGoogleSignIn,
  onRefreshFromSheets,
}: BrandIdentityManagerProps) {
  const [logoUrlInput, setLogoUrlInput] = useState(
    isStoredMediaUrl(brand.logoUrl) ? "" : brand.logoUrl ?? ""
  );
  const [iconUrlInput, setIconUrlInput] = useState(
    isStoredMediaUrl(brand.appIconUrl) ? "" : brand.appIconUrl ?? ""
  );
  const [infinitePayInput, setInfinitePayInput] = useState(
    brand.infinitePayHandle ?? ""
  );
  const [savingHandle, setSavingHandle] = useState(false);
  const [pixKeyInput, setPixKeyInput] = useState(brand.pixConfig?.pixKey ?? "");
  const [pixNameInput, setPixNameInput] = useState(
    brand.pixConfig?.merchantName || brand.brandName || "Neubas Confeitaria"
  );
  const [pixCityInput, setPixCityInput] = useState(
    brand.pixConfig?.merchantCity || "Pinheiros"
  );
  const [savingPixKey, setSavingPixKey] = useState(false);
  const [pixKeyMsg, setPixKeyMsg] = useState<{
    kind: "ok" | "err";
    text: string;
  } | null>(null);
  const [googleReviewInput, setGoogleReviewInput] = useState(
    resolveGoogleReviewUrl(brand.googleReviewUrl)
  );
  const [savingGoogleReview, setSavingGoogleReview] = useState(false);
  const [googleReviewMsg, setGoogleReviewMsg] = useState<{
    kind: "ok" | "err";
    text: string;
  } | null>(null);
  const [testingInfinitePay, setTestingInfinitePay] = useState(false);
  const [infinitePayTest, setInfinitePayTest] =
    useState<InfinitePayTestResult | null>(null);
  const [uploading, setUploading] = useState<"logo" | "icon" | null>(null);
  const [brandError, setBrandError] = useState("");
  const [logoStatus, setLogoStatus] = useState<{ type: "ok" | "error"; text: string } | null>(null);
  const [iconStatus, setIconStatus] = useState<{ type: "ok" | "error"; text: string } | null>(null);
  const [iconImgFailed, setIconImgFailed] = useState(false);
  const [checkingNeon, setCheckingNeon] = useState(false);
  const [neonDiag, setNeonDiag] = useState<NeonDiagnosticsResult | null>(null);
  const [downloadingBackup, setDownloadingBackup] = useState(false);
  const [backupMsg, setBackupMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(
    null
  );
  const [confirmDeleteAllVideos, setConfirmDeleteAllVideos] = useState(false);
  const [cleaningNeon, setCleaningNeon] = useState<"all_videos" | "unused_media" | null>(
    null
  );
  const [cleanupMsg, setCleanupMsg] = useState<{
    kind: "ok" | "err";
    text: string;
    showEmergencySql?: boolean;
  } | null>(null);
  const [cloudinaryCloudName, setCloudinaryCloudName] = useState(
    brand.cloudinary?.cloudName ?? ""
  );
  const [cloudinaryPreset, setCloudinaryPreset] = useState(
    brand.cloudinary?.uploadPreset ?? ""
  );
  const [savingCloudinary, setSavingCloudinary] = useState(false);
  const [cloudinaryServerActive, setCloudinaryServerActive] = useState(false);
  const [cloudinaryMsg, setCloudinaryMsg] = useState<{
    kind: "ok" | "err";
    text: string;
  } | null>(null);
  const [neonImagesInfo, setNeonImagesInfo] = useState<{
    count: number;
    totalMb: number;
    loaded: boolean;
  }>({ count: 0, totalMb: 0, loaded: false });
  const [migratingImages, setMigratingImages] = useState<{
    current: number;
    total: number;
    label: string;
  } | null>(null);
  const [migrateImagesMsg, setMigrateImagesMsg] = useState<{
    kind: "ok" | "err";
    text: string;
  } | null>(null);

  useEffect(() => {
    setCloudinaryCloudName(brand.cloudinary?.cloudName ?? "");
    setCloudinaryPreset(brand.cloudinary?.uploadPreset ?? "");
  }, [brand.cloudinary?.cloudName, brand.cloudinary?.uploadPreset]);

  useEffect(() => {
    setPixKeyInput(brand.pixConfig?.pixKey ?? "");
    setPixNameInput(
      brand.pixConfig?.merchantName || brand.brandName || "Neubas Confeitaria"
    );
    setPixCityInput(brand.pixConfig?.merchantCity || "Pinheiros");
  }, [
    brand.pixConfig?.pixKey,
    brand.pixConfig?.merchantName,
    brand.pixConfig?.merchantCity,
    brand.brandName,
  ]);

  useEffect(() => {
    setGoogleReviewInput(resolveGoogleReviewUrl(brand.googleReviewUrl));
  }, [brand.googleReviewUrl]);

  useEffect(() => {
    void fetchCloudinaryUploadConfig().then((cfg) => {
      if (cfg.configured && cfg.mode === "signed") {
        setCloudinaryServerActive(true);
      }
    });
    void fetchNeonStoredImages().then((res) => {
      if (res.ok) {
        setNeonImagesInfo({
          count: res.totalCount,
          totalMb: res.totalMb,
          loaded: true,
        });
      }
    });
  }, []);

  const handleMigrateNeonImagesToCloudinary = async () => {
    setMigrateImagesMsg(null);
    setMigratingImages({
      current: 0,
      total: Math.max(1, neonImagesInfo.count),
      label: "Preparando transferência das fotos para o Cloudinary...",
    });

    const res = await migrateNeonImagesToCloudinary((prog) => {
      setMigratingImages(prog);
    });
    setMigratingImages(null);

    if (!res.ok) {
      setMigrateImagesMsg({
        kind: "err",
        text: res.error || "Não foi possível mover as fotos para o Cloudinary.",
      });
      return;
    }

    if (res.totalCount === 0) {
      setNeonImagesInfo({ count: 0, totalMb: 0, loaded: true });
      setMigrateImagesMsg({
        kind: "ok",
        text: "Nenhuma foto antiga encontrada no Neon — seu banco já está 100% livre de imagens!",
      });
      return;
    }

    setMigrateImagesMsg({
      kind: res.failedCount > 0 ? "err" : "ok",
      text:
        res.failedCount > 0
          ? `${res.migratedCount} de ${res.totalCount} fotos movidas para o Cloudinary (${res.freedMb} MB liberados no Neon). ${res.failedCount} falharam — clique novamente para tentar o restante.`
          : `Sucesso! ${res.migratedCount} foto(s) movida(s) para o Cloudinary e removida(s) do Neon (${res.freedMb} MB liberados). Agora o Neon fica só para o banco de dados!`,
    });

    const [updatedList] = await Promise.all([
      fetchNeonStoredImages(),
      onRefreshFromSheets?.(),
    ]);
    if (updatedList.ok) {
      setNeonImagesInfo({
        count: updatedList.totalCount,
        totalMb: updatedList.totalMb,
        loaded: true,
      });
    }
  };

  const handleSaveCloudinary = async (e: React.FormEvent) => {
    e.preventDefault();
    setCloudinaryMsg(null);
    const cleanCloud = cloudinaryCloudName.trim().toLowerCase();
    const cleanPreset = cloudinaryPreset.trim();
    if ((cleanCloud && !cleanPreset) || (!cleanCloud && cleanPreset)) {
      setCloudinaryMsg({
        kind: "err",
        text: "Preencha tanto o Cloud Name quanto o Upload Preset (Unsigned) do Cloudinary.",
      });
      return;
    }
    if (cleanCloud && !/^[a-z0-9_-]{2,64}$/.test(cleanCloud)) {
      setCloudinaryMsg({
        kind: "err",
        text: "Cloud Name inválido. Copie apenas o nome curto que aparece no painel inicial do Cloudinary.",
      });
      return;
    }
    if (cleanPreset && !/^[a-zA-Z0-9_-]{2,64}$/.test(cleanPreset)) {
      setCloudinaryMsg({
        kind: "err",
        text: "Upload Preset inválido. Use o nome do preset Unsigned criado no Cloudinary.",
      });
      return;
    }
    setSavingCloudinary(true);
    const res = await onUpdateBrand({
      ...brand,
      cloudinary: {
        cloudName: cleanCloud,
        uploadPreset: cleanPreset,
      },
    });
    setSavingCloudinary(false);
    if (res && res.ok === false && res.error) {
      setCloudinaryMsg({ kind: "err", text: res.error });
      return;
    }
    setCloudinaryMsg({
      kind: "ok",
      text: cleanCloud
        ? `Cloudinary (${cleanCloud}) ativado! Todos os novos vídeos e fotos serão salvos lá com compressão automática e 0 MB gastos no Neon.`
        : "Cloudinary desconectado.",
    });
  };

  const handleCleanupNeon = async (mode: "all_videos" | "unused_media") => {
    setCleaningNeon(mode);
    setCleanupMsg(null);
    setConfirmDeleteAllVideos(false);
    const res = await cleanupNeonMedia(mode);
    setCleaningNeon(null);
    if (res.ok) {
      const label =
        mode === "all_videos"
          ? `${res.deletedCount ?? 0} vídeo(s) apagado(s)`
          : `${res.deletedCount ?? 0} arquivo(s) antigo(s) removido(s)`;
      setCleanupMsg({
        kind: "ok",
        text: `${label} com sucesso! Liberados cerca de ${res.freedMb ?? 0} MB (espaço atual do Neon: ${res.remainingDbMb ?? 0} MB de 512 MB).`,
      });
      void handleCheckNeonHealth();
      void onRefreshFromSheets();
    } else {
      setCleanupMsg({
        kind: "err",
        text:
          res.error ||
          "Não foi possível apagar pelo botão porque o Neon está bloqueado no limite máximo.",
        showEmergencySql: true,
      });
    }
  };

  const handleCheckNeonHealth = async () => {
    setCheckingNeon(true);
    setBackupMsg(null);
    const res = await fetchAdminNeonDiagnostics();
    setNeonDiag(res);
    setCheckingNeon(false);
  };

  const handleDownloadBackup = async () => {
    setDownloadingBackup(true);
    setBackupMsg(null);
    const res = await downloadAdminNeonBackup();
    setDownloadingBackup(false);
    if (res.ok) {
      setBackupMsg({
        kind: "ok",
        text: `Backup salvo (${res.filename})! Guarde esse arquivo no seu computador ou Google Drive como cópia de segurança.`,
      });
    } else {
      setBackupMsg({
        kind: "err",
        text: res.error || "Não foi possível baixar o backup agora.",
      });
    }
  };

  useEffect(() => {
    setInfinitePayInput(brand.infinitePayHandle ?? "");
  }, [brand.infinitePayHandle]);

  const resolvedLogo = useResolvedMedia(brand.logoUrl);
  const resolvedIcon = useResolvedMedia(brand.appIconUrl);

  useEffect(() => {
    setIconImgFailed(false);
  }, [resolvedIcon]);

  const handleSaveInfinitePay = async (e: React.FormEvent) => {
    e.preventDefault();
    setBrandError("");
    const cleaned = infinitePayInput.trim().replace(/^\$+/, "");
    if (cleaned && !/^[a-zA-Z0-9._-]{2,45}$/.test(cleaned)) {
      setBrandError(
        "InfiniteTag inválida. Digite apenas o nome da sua InfiniteTag sem o símbolo $ (ex.: neubas)."
      );
      return;
    }
    setSavingHandle(true);
    const res = await onUpdateBrand({
      ...brand,
      infinitePayHandle: cleaned || undefined,
    });
    setSavingHandle(false);
    if (res && res.ok === false && res.error) {
      setBrandError(res.error);
    }
  };

  const handleUploadBrandAsset = async (
    kind: "logo" | "icon",
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    const setStatus = kind === "logo" ? setLogoStatus : setIconStatus;
    setBrandError("");
    setStatus(null);
    setUploading(kind);
    try {
      // Automatically convert any chosen icon (PNG, JPG, WebP, ICO, BMP, SVG or high-res Canva export)
      // into a crisp 512x512 PNG so favicons, iOS/Android PWA icons, and Neon upload always succeed.
      const readyFile = kind === "icon" ? await prepareAppIconFile(file) : file;
      const uploaded = await uploadMediaAsset(readyFile, "image");
      const previous = kind === "logo" ? brand.logoUrl : brand.appIconUrl;
      if (isIdbMediaUrl(previous)) {
        await deleteLocalMedia(previous);
      }
      if (kind === "logo") {
        setLogoUrlInput("");
        const saveRes = await onUpdateBrand({ ...brand, logoUrl: uploaded.url });
        if (saveRes && saveRes.ok === false && saveRes.error) {
          setStatus({ type: "error", text: saveRes.error });
        } else {
          setStatus({
            type: "ok",
            text: uploaded.cloud
              ? "Logo salva no Neon para todos os aparelhos!"
              : "Logo salva neste aparelho!",
          });
        }
      } else {
        setIconUrlInput("");
        setIconImgFailed(false);
        const saveRes = await onUpdateBrand({ ...brand, appIconUrl: uploaded.url });
        if (saveRes && saveRes.ok === false && saveRes.error) {
          setStatus({ type: "error", text: saveRes.error });
        } else {
          setStatus({
            type: "ok",
            text: uploaded.cloud
              ? "Novo ícone 512×512 salvo no Neon com sucesso!"
              : "Novo ícone salvo neste aparelho!",
          });
        }
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Não foi possível salvar a imagem. Tente outro arquivo PNG ou JPG.";
      setStatus({ type: "error", text: msg });
      setBrandError(msg);
    } finally {
      setUploading(null);
    }
  };

  const handleApplyBrandUrl = async (kind: "logo" | "icon") => {
    const setStatus = kind === "logo" ? setLogoStatus : setIconStatus;
    setBrandError("");
    setStatus(null);
    const raw = (kind === "logo" ? logoUrlInput : iconUrlInput).trim();
    if (!raw) {
      setStatus({
        type: "error",
        text: "Cole um link HTTPS válido (Google Drive, Google Fotos ou URL direta).",
      });
      return;
    }
    setUploading(kind);
    const resolved = await resolveExternalMediaLink(raw, "image");
    setUploading(null);
    if (!resolved.ok || !resolved.url) {
      const msg =
        resolved.error ||
        "Link inválido. Use um endereço seguro começando com https:// (Google Drive, Google Fotos ou imagem direta).";
      setStatus({ type: "error", text: msg });
      return;
    }
    const previous = kind === "logo" ? brand.logoUrl : brand.appIconUrl;
    if (isIdbMediaUrl(previous)) {
      await deleteLocalMedia(previous);
    }
    if (kind === "logo") {
      setLogoUrlInput(resolved.url);
      const saveRes = await onUpdateBrand({ ...brand, logoUrl: resolved.url });
      if (saveRes && saveRes.ok === false && saveRes.error) {
        setStatus({ type: "error", text: saveRes.error });
      } else {
        setStatus({ type: "ok", text: "Logo atualizada com sucesso!" });
      }
    } else {
      setIconUrlInput(resolved.url);
      setIconImgFailed(false);
      const saveRes = await onUpdateBrand({ ...brand, appIconUrl: resolved.url });
      if (saveRes && saveRes.ok === false && saveRes.error) {
        setStatus({ type: "error", text: saveRes.error });
      } else {
        setStatus({ type: "ok", text: "Novo ícone aplicado com sucesso!" });
      }
    }
  };

  const handleClearBrandAsset = async (kind: "logo" | "icon") => {
    const setStatus = kind === "logo" ? setLogoStatus : setIconStatus;
    setBrandError("");
    setStatus(null);
    const previous = kind === "logo" ? brand.logoUrl : brand.appIconUrl;
    if (isIdbMediaUrl(previous)) {
      await deleteLocalMedia(previous);
    }
    if (kind === "logo") {
      setLogoUrlInput("");
      await onUpdateBrand({ ...brand, logoUrl: undefined });
    } else {
      setIconUrlInput("");
      await onUpdateBrand({ ...brand, appIconUrl: undefined });
    }
  };

  return (
    <div className="space-y-4">
      {brandError && (
        <div className="rounded-xl border-2 border-[#B3243F] bg-[#B3243F]/10 px-3.5 py-2.5 text-xs font-bold text-[#B3243F]">
          {brandError}
        </div>
      )}

      {/* 1. Logo do Cabeçalho */}
      <section className="rounded-2xl border-[2.5px] border-[#3b1f1c] bg-white p-4 sm:p-5 shadow-neubas-sm space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold text-[#5A2A45]">Cabeçalho da loja</p>
            <h3 className="font-display font-extrabold text-lg text-[#3b1f1c]">
              Logo da empresa (250 × 100 px)
            </h3>
            <p className="text-xs text-[#3b1f1c]/75 mt-0.5">
              Envie em <strong>PNG ou JPG</strong> no tamanho 250×100 px. Ela fica grande e encaixada no cabeçalho branco do app.
            </p>
          </div>
          {brand.logoUrl && (
            <button
              type="button"
              onClick={() => handleClearBrandAsset("logo")}
              className="text-xs font-bold text-[#B3243F] hover:underline whitespace-nowrap shrink-0"
            >
              Usar texto Neubas
            </button>
          )}
        </div>

        {/* Live White Top-Bar Preview (exact 250x100 fitted proportion) */}
        <div className="rounded-xl border-2 border-[#3b1f1c] bg-white px-3.5 py-2.5 flex items-center justify-between gap-3">
          <div className="flex items-center">
            {resolvedLogo ? (
              <span className="block w-[160px] h-[64px] sm:w-[250px] sm:h-[100px] overflow-hidden flex items-center">
                <img
                  src={resolvedLogo}
                  alt="Prévia da logo no topo"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain object-left"
                />
              </span>
            ) : (
              <span className="font-display font-extrabold text-3xl tracking-tight text-[#B3243F]">
                Neubas
              </span>
            )}
          </div>
          <div className="px-3 py-1.5 rounded-lg bg-[#B3243F] text-white border border-[#3b1f1c] text-[11px] font-bold inline-flex items-center gap-1.5 shrink-0">
            <ShoppingBag className="w-3.5 h-3.5" />
            <span>Sacola</span>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <label
            className={`min-h-[44px] px-4 rounded-xl bg-[#B3243F] text-white border-2 border-[#3b1f1c] shadow-neubas-sm active-press text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
              uploading === "logo" ? "opacity-60 pointer-events-none" : ""
            }`}
          >
            <input
              type="file"
              accept="image/*,.png,.jpg,.jpeg,.webp"
              disabled={uploading === "logo"}
              onChange={(e) => handleUploadBrandAsset("logo", e)}
              className="sr-only"
            />
            <Upload className="w-4 h-4" />
            <span>
              {uploading === "logo" ? "Salvando logo..." : "Subir logo (PNG ou JPG)"}
            </span>
          </label>

          <div className="flex-1 flex gap-2">
            <input
              type="url"
              value={logoUrlInput}
              onChange={(e) => setLogoUrlInput(e.target.value)}
              placeholder={
                isNeonMediaUrl(brand.logoUrl)
                  ? "Logo salva no banco Neon (ou cole link do Google Drive / Fotos)"
                  : isIdbMediaUrl(brand.logoUrl)
                  ? "Logo salva localmente (ou cole link do Google Drive / Fotos)"
                  : "Ou cole link do Google Drive, Google Fotos ou URL"
              }
              className="flex-1 min-h-[44px] rounded-xl border-2 border-[#3b1f1c] bg-[#FAF7F7] px-3 text-xs sm:text-sm"
            />
            <button
              type="button"
              disabled={uploading === "logo"}
              onClick={() => handleApplyBrandUrl("logo")}
              className="min-h-[44px] px-3.5 rounded-xl bg-white border-2 border-[#3b1f1c] text-xs font-bold active-press whitespace-nowrap disabled:opacity-60"
            >
              Aplicar
            </button>
          </div>
        </div>

        {logoStatus && (
          <div
            className={`rounded-xl border px-3 py-2 text-xs font-bold ${
              logoStatus.type === "ok"
                ? "border-[#1E5631]/35 bg-[#F2F8F4] text-[#1E5631]"
                : "border-[#B3243F]/40 bg-[#FFF5F5] text-[#B3243F]"
            }`}
          >
            {logoStatus.text}
          </div>
        )}
      </section>

      {/* 2. Ícone do Aplicativo (Favicon / Tela Inicial) */}
      <section className="rounded-2xl border-[2.5px] border-[#3b1f1c] bg-white p-4 sm:p-5 shadow-neubas-sm space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold text-[#5A2A45]">Aba do navegador e celular</p>
            <h3 className="font-display font-extrabold text-lg text-[#3b1f1c]">
              Ícone do aplicativo
            </h3>
            <p className="text-xs text-[#3b1f1c]/75 mt-0.5">
              Aparece na aba do navegador e ao salvar o app na tela inicial. Use uma imagem quadrada (ex.: 512×512 PNG).
            </p>
          </div>
          {brand.appIconUrl && (
            <button
              type="button"
              onClick={() => handleClearBrandAsset("icon")}
              className="text-xs font-bold text-[#B3243F] hover:underline whitespace-nowrap shrink-0"
            >
              Restaurar padrão
            </button>
          )}
        </div>

        {/* Smartphone Home-Screen Tile Preview */}
        <div className="rounded-xl border-2 border-[#3b1f1c] bg-[#FAF7F7] p-3.5 flex items-center gap-4">
          <div className="flex flex-col items-center gap-1 shrink-0">
            <div className="w-16 h-16 rounded-2xl border-[2.5px] border-[#3b1f1c] shadow-neubas-sm overflow-hidden bg-[#B3243F] flex items-center justify-center">
              {resolvedIcon && !iconImgFailed ? (
                <img
                  src={resolvedIcon}
                  alt="Prévia do ícone do aplicativo"
                  referrerPolicy="no-referrer"
                  onError={() => setIconImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="font-display font-extrabold text-3xl text-white">
                  N
                </span>
              )}
            </div>
            <span className="text-[10px] font-bold text-[#3b1f1c]">Neubas</span>
          </div>

          <div className="text-xs text-[#3b1f1c]/80 space-y-1 leading-relaxed">
            <p className="font-bold text-[#3b1f1c] inline-flex items-center gap-1.5">
              <Smartphone className="w-4 h-4 text-[#B3243F]" />
              <span>
                {brand.appIconUrl
                  ? "Ícone personalizado ativo"
                  : "Usando ícone padrão Neubas"}
              </span>
            </p>
            <p>
              Aceita PNG, JPG, WebP, ICO ou SVG — o app converte e ajusta automaticamente para 512×512 PNG. Se o app já estava instalado no celular, remova o atalho antigo e instale novamente para exibir o ícone novo.
            </p>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <label
            className={`min-h-[44px] px-4 rounded-xl bg-[#5A2A45] text-white border-2 border-[#3b1f1c] shadow-neubas-sm active-press text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
              uploading === "icon" ? "opacity-60 pointer-events-none" : ""
            }`}
          >
            <input
              type="file"
              accept="image/*,.png,.jpg,.jpeg,.webp,.ico,.svg"
              disabled={uploading === "icon"}
              onChange={(e) => handleUploadBrandAsset("icon", e)}
              className="sr-only"
            />
            <Upload className="w-4 h-4" />
            <span>
              {uploading === "icon" ? "Convertendo e salvando..." : "Subir novo ícone"}
            </span>
          </label>

          <div className="flex-1 flex gap-2">
            <input
              type="url"
              value={iconUrlInput}
              onChange={(e) => setIconUrlInput(e.target.value)}
              placeholder={
                isNeonMediaUrl(brand.appIconUrl)
                  ? "Ícone salvo no banco Neon (ou cole link do Google Drive / Fotos)"
                  : isIdbMediaUrl(brand.appIconUrl)
                  ? "Ícone salvo localmente (ou cole link do Google Drive / Fotos)"
                  : "Ou cole link do Google Drive, Google Fotos ou URL"
              }
              className="flex-1 min-h-[44px] rounded-xl border-2 border-[#3b1f1c] bg-[#FAF7F7] px-3 text-xs sm:text-sm"
            />
            <button
              type="button"
              disabled={uploading === "icon"}
              onClick={() => handleApplyBrandUrl("icon")}
              className="min-h-[44px] px-3.5 rounded-xl bg-white border-2 border-[#3b1f1c] text-xs font-bold active-press whitespace-nowrap disabled:opacity-60"
            >
              Aplicar
            </button>
          </div>
        </div>

        {iconStatus && (
          <div
            className={`rounded-xl border px-3 py-2 text-xs font-bold ${
              iconStatus.type === "ok"
                ? "border-[#1E5631]/35 bg-[#F2F8F4] text-[#1E5631]"
                : "border-[#B3243F]/40 bg-[#FFF5F5] text-[#B3243F]"
            }`}
          >
            {iconStatus.text}
          </div>
        )}
      </section>

      {/* 3. InfinitePay (Pagamento Online Pix e Cartão) */}
      <section className="rounded-2xl border-[2.5px] border-[#3b1f1c] bg-white p-4 sm:p-5 shadow-neubas-sm space-y-3">
        <div>
          <p className="text-[11px] font-bold text-[#5A2A45]">Pagamento online integrado</p>
          <h3 className="font-display font-extrabold text-lg text-[#3b1f1c]">
            InfinitePay (sua InfiniteTag)
          </h3>
          <p className="text-xs text-[#3b1f1c]/80 mt-0.5 leading-relaxed">
            Digite abaixo a sua <strong>InfiniteTag</strong> da conta InfinitePay (sem o símbolo <code>$</code>). Assim, quando o cliente finalizar a compra escolhendo InfinitePay, o app gera automaticamente o link oficial para ele pagar no Pix ou Cartão!
          </p>
        </div>

        <form onSubmit={handleSaveInfinitePay} className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={infinitePayInput}
            onChange={(e) => setInfinitePayInput(e.target.value)}
            placeholder="Ex.: neubasdoces (sem $)"
            className="flex-1 min-h-[44px] rounded-xl border-2 border-[#3b1f1c] bg-[#FAF7F7] px-3 text-sm font-medium"
          />
          <button
            type="submit"
            disabled={savingHandle}
            className="min-h-[44px] px-4 rounded-xl bg-[#B3243F] hover:bg-[#9c1d35] text-white border-2 border-[#3b1f1c] shadow-neubas-sm active-press text-xs font-bold whitespace-nowrap shrink-0"
          >
            {savingHandle ? "Salvando..." : "Salvar InfiniteTag"}
          </button>
        </form>

        {brand.infinitePayHandle && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <p className="text-xs font-bold text-[#5b7514] inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>InfinitePay ativa para: ${brand.infinitePayHandle}</span>
            </p>
            <button
              type="button"
              disabled={testingInfinitePay}
              onClick={async () => {
                setTestingInfinitePay(true);
                const result = await testInfinitePayConnection(
                  infinitePayInput.trim() || brand.infinitePayHandle
                );
                setTestingInfinitePay(false);
                setInfinitePayTest(result);
              }}
              className="min-h-[38px] px-3 rounded-xl bg-[#1E5631] hover:bg-[#174627] disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 active-press"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>
                {testingInfinitePay ? "Testando..." : "Testar cobrança agora"}
              </span>
            </button>
          </div>
        )}

        {infinitePayTest && (
          <div
            className={`rounded-xl border p-3 text-xs space-y-1.5 ${
              infinitePayTest.ok
                ? "bg-[#F2F8F4] border-[#1E5631]/35 text-[#1E5631]"
                : "bg-[#FFF5F5] border-[#B81D38]/35 text-[#B81D38]"
            }`}
          >
            <p className="font-bold">
              {infinitePayTest.ok
                ? `Conexão confirmada! Link de R$ 1,00 gerado em ${infinitePayTest.latencyMs ?? 0}ms para $${infinitePayTest.handle}.`
                : infinitePayTest.error}
            </p>
            {infinitePayTest.ok && infinitePayTest.testUrl && (
              <a
                href={infinitePayTest.testUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-extrabold underline text-[#1E5631]"
              >
                <span>Abrir página de cobrança teste</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        )}
      </section>

      {/* 3B. Chave Pix da loja (QR Code + Copia e Cola oficial nos Pedidos e PDV) */}
      <section className="rounded-2xl border-[2.5px] border-[#3b1f1c] bg-white p-4 sm:p-5 shadow-neubas-sm space-y-3">
        <div>
          <p className="text-[11px] font-bold text-[#1E5631]">
            QR Code Pix instantâneo na tela
          </p>
          <h3 className="font-display font-extrabold text-lg text-[#3b1f1c]">
            Chave Pix da loja (QR Code + Copia e Cola)
          </h3>
          <p className="text-xs text-[#3b1f1c]/80 mt-0.5 leading-relaxed">
            Cadastre sua <strong>Chave Pix</strong> (pode ser a da sua conta InfinitePay: CNPJ, CPF, telefone, e-mail ou chave aleatória). Assim, em qualquer pedido ou venda no PDV, o app gera o <strong>QR Code Pix com o valor exato</strong> na hora!
          </p>
        </div>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setPixKeyMsg(null);
            const cleanKey = pixKeyInput.trim();
            setSavingPixKey(true);
            try {
              await onUpdateBrand({
                ...brand,
                pixConfig: {
                  pixKey: cleanKey,
                  merchantName: pixNameInput.trim() || "Neubas Confeitaria",
                  merchantCity: pixCityInput.trim() || "Pinheiros",
                },
              });
              setPixKeyMsg({
                kind: "ok",
                text: cleanKey
                  ? "Chave Pix salva! Agora o botão Gerar Pix (QR Code) nos Pedidos e no PDV já funciona na hora."
                  : "Chave Pix removida.",
              });
            } catch {
              setPixKeyMsg({
                kind: "err",
                text: "Não foi possível salvar a Chave Pix agora.",
              });
            } finally {
              setSavingPixKey(false);
            }
          }}
          className="space-y-2.5"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              type="text"
              value={pixKeyInput}
              onChange={(e) => setPixKeyInput(e.target.value)}
              placeholder="Chave Pix (CPF, CNPJ, tel, e-mail...)"
              className="sm:col-span-3 min-h-[44px] rounded-xl border-2 border-[#3b1f1c] bg-[#FAF7F7] px-3 text-sm font-medium"
            />
            <input
              type="text"
              value={pixNameInput}
              onChange={(e) => setPixNameInput(e.target.value)}
              maxLength={25}
              placeholder="Nome na conta (ex.: Neubas Confeitaria)"
              className="sm:col-span-2 min-h-[42px] rounded-xl border border-[#D8C9C1] bg-[#FAF7F7] px-3 text-xs font-medium"
            />
            <input
              type="text"
              value={pixCityInput}
              onChange={(e) => setPixCityInput(e.target.value)}
              maxLength={15}
              placeholder="Cidade (ex.: Pinheiros)"
              className="min-h-[42px] rounded-xl border border-[#D8C9C1] bg-[#FAF7F7] px-3 text-xs font-medium"
            />
          </div>
          <button
            type="submit"
            disabled={savingPixKey}
            className="min-h-[44px] px-4 rounded-xl bg-[#1E5631] hover:bg-[#174627] text-white border-2 border-[#3b1f1c] shadow-neubas-sm active-press text-xs font-bold whitespace-nowrap"
          >
            {savingPixKey ? "Salvando..." : "Salvar Chave Pix"}
          </button>
        </form>

        {brand.pixConfig?.pixKey && !pixKeyMsg && (
          <p className="text-xs font-bold text-[#1E5631] inline-flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>Chave Pix ativa: {brand.pixConfig.pixKey}</span>
          </p>
        )}

        {pixKeyMsg && (
          <p
            className={`text-xs font-bold ${
              pixKeyMsg.kind === "ok" ? "text-[#1E5631]" : "text-[#B3243F]"
            }`}
          >
            {pixKeyMsg.text}
          </p>
        )}
      </section>

      {/* 3C. Link de Avaliação no Google Meu Negócio (pós-entrega) */}
      <section className="rounded-2xl border-[2.5px] border-[#3b1f1c] bg-white p-4 sm:p-5 shadow-neubas-sm space-y-3">
        <div>
          <p className="text-[11px] font-bold text-[#9A6B16] inline-flex items-center gap-1">
            <Star className="w-3.5 h-3.5 fill-[#C89B3C] text-[#C89B3C]" />
            <span>Avaliações pós-entrega</span>
          </p>
          <h3 className="font-display font-extrabold text-lg text-[#3b1f1c]">
            Link de avaliação no Google Meu Negócio
          </h3>
          <p className="text-xs text-[#3b1f1c]/80 mt-0.5 leading-relaxed">
            Cole aqui o link de avaliação do seu perfil no <strong>Google Meu Negócio</strong> (no Google, abra seu perfil da loja → <strong>Pedir avaliações</strong> → <strong>Copiar link</strong>). Quando um pedido for marcado como <strong>Entregue</strong>, o botão para avaliar aparece automaticamente no pedido da cliente e já vai pronto na mensagem do WhatsApp!
          </p>
        </div>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setGoogleReviewMsg(null);
            const raw = googleReviewInput.trim();
            let normalized = "";
            if (raw) {
              try {
                const parsed = new URL(
                  /^https?:\/\//i.test(raw) ? raw : `https://${raw}`
                );
                if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
                  throw new Error("invalid");
                }
                normalized = parsed.toString();
              } catch {
                setGoogleReviewMsg({
                  kind: "err",
                  text: "Cole um link válido (ex.: https://g.page/r/.../review).",
                });
                return;
              }
            }
            setSavingGoogleReview(true);
            try {
              await onUpdateBrand({
                ...brand,
                googleReviewUrl: normalized,
              });
              setGoogleReviewInput(normalized);
              setGoogleReviewMsg({
                kind: "ok",
                text: normalized
                  ? "Link do Google Meu Negócio salvo! Ele já aparece automaticamente em todos os pedidos entregues."
                  : "Link de avaliação removido.",
              });
            } catch {
              setGoogleReviewMsg({
                kind: "err",
                text: "Não foi possível salvar o link agora.",
              });
            } finally {
              setSavingGoogleReview(false);
            }
          }}
          className="space-y-2.5"
        >
          <input
            type="url"
            value={googleReviewInput}
            onChange={(e) => setGoogleReviewInput(e.target.value)}
            placeholder="https://g.page/r/.../review"
            className="w-full min-h-[44px] rounded-xl border-2 border-[#3b1f1c] bg-[#FAF7F7] px-3 text-sm font-medium"
          />
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              disabled={savingGoogleReview}
              className="min-h-[44px] px-4 rounded-xl bg-[#C89B3C] hover:bg-[#B2852C] text-[#3b1f1c] border-2 border-[#3b1f1c] shadow-neubas-sm active-press text-xs font-extrabold whitespace-nowrap inline-flex items-center gap-1.5"
            >
              <Star className="w-4 h-4 fill-[#3b1f1c]" />
              <span>
                {savingGoogleReview ? "Salvando..." : "Salvar link do Google"}
              </span>
            </button>
            {resolveGoogleReviewUrl(brand.googleReviewUrl) && (
              <a
                href={resolveGoogleReviewUrl(brand.googleReviewUrl)}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] px-3.5 rounded-xl border border-[#D8C9C1] bg-[#FAF7F5] text-xs font-bold text-[#3b1f1c] inline-flex items-center gap-1.5"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Testar link</span>
              </a>
            )}
          </div>
        </form>

        {!googleReviewMsg && (
          <p className="text-xs font-bold text-[#1E5631] inline-flex items-center gap-1.5 break-all">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>
              Link ativo nos pedidos entregues:{" "}
              {resolveGoogleReviewUrl(brand.googleReviewUrl)}
            </span>
          </p>
        )}

        {googleReviewMsg && (
          <p
            className={`text-xs font-bold ${
              googleReviewMsg.kind === "ok" ? "text-[#1E5631]" : "text-[#B3243F]"
            }`}
          >
            {googleReviewMsg.text}
          </p>
        )}
      </section>

      {/* 3.2. SEO no Google & Proteção do Site */}
      <section className="rounded-2xl border-[2.5px] border-[#1E5631]/45 bg-[#F2F8F4] p-4 sm:p-5 shadow-neubas-sm space-y-3">
        <div className="flex items-start gap-2.5">
          <ShieldCheck className="w-5 h-5 text-[#1E5631] shrink-0 mt-0.5" />
          <div>
            <p className="text-[11px] font-bold text-[#1E5631]">
              Presença no Google &amp; Site protegido
            </p>
            <h3 className="font-display font-extrabold text-lg text-[#432724]">
              SEO local (Pinheiros - ES) e segurança ativos
            </h3>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-[#432724]/90">
          <div className="rounded-xl bg-white border border-[#1E5631]/20 p-3 space-y-1">
            <p className="font-bold text-[#1E5631] inline-flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5" />
              <span>Já configurado no site para o Google</span>
            </p>
            <ul className="space-y-0.5 text-[11px] leading-relaxed">
              <li>• Dados estruturados de Confeitaria local, Produtos e FAQ</li>
              <li>• Localização geográfica de Pinheiros - ES + horários</li>
              <li>• Sitemap XML e Robots.txt prontos para indexação</li>
              <li>• Cartões de compartilhamento (WhatsApp, Instagram, Google)</li>
            </ul>
          </div>

          <div className="rounded-xl bg-white border border-[#1E5631]/20 p-3 space-y-1">
            <p className="font-bold text-[#1E5631] inline-flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Proteção e próximos passos p/ 1º lugar</span>
            </p>
            <ul className="space-y-0.5 text-[11px] leading-relaxed">
              <li>• Cabeçalhos HTTPS/HSTS, anti-sniff e rotas protegidas ativos</li>
              <li>• <strong>Passo 1:</strong> Cadastre/atualize o <strong>Google Perfil da Empresa</strong> (Pinheiros - ES) apontando para neubas.com.br</li>
              <li>• <strong>Passo 2:</strong> Envie <code>sitemap.xml</code> no Google Search Console</li>
            </ul>
          </div>
        </div>
      </section>

      {/* 3.5. Paleta Oficial & Sazonal + Google Analytics 4 */}
      <PaletteAndAnalyticsManager
        brand={brand}
        onUpdateBrand={async (next) => {
          await onUpdateBrand(next);
        }}
      />

      {/* 3.6. Alertas Automáticos (Push, WhatsApp, Instagram/Webhook) */}
      <OwnerAlertsConfigCard />

      {/* 3.7. Frete para Pinheiros - ES, Correios & Decoração de Natal */}
      <ShippingAndThemeManager
        brand={brand}
        onUpdateBrand={async (next) => {
          await onUpdateBrand(next);
        }}
      />

      {/* 4. Status do Banco Neon, Saúde & Backup Completo (Google Sheets desvinculado) */}
      <section className="rounded-2xl border-[2.5px] border-[#3b1f1c] bg-white p-4 sm:p-5 shadow-neubas-sm space-y-3.5">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            {sheetsStatus.source === "neon" ? (
              <CheckCircle2 className="w-5 h-5 text-[#1E5631] shrink-0 mt-0.5" />
            ) : (
              <WifiOff className="w-5 h-5 text-[#B3243F] shrink-0 mt-0.5" />
            )}
            <div className="text-xs text-[#3b1f1c]/85 space-y-0.5">
              <p className="text-[11px] font-bold text-[#1E5631]">
                Banco único · Google Sheets desvinculado
              </p>
              <p className="font-bold text-sm text-[#3b1f1c]">
                {sheetsStatus.source === "neon"
                  ? `Banco Neon conectado (${sheetsStatus.count} produtos)`
                  : `Banco Neon offline ou local (${sheetsStatus.count} produtos em cache)`}
              </p>
              <p className="leading-relaxed">
                {sheetsStatus.source === "neon"
                  ? isFirebaseAdmin
                    ? `Conectada com Google (${firebaseUserEmail}). Todos os produtos, pedidos, precificação, fotos e vídeos ficam salvos exclusivamente no banco Neon.`
                    : "Todos os produtos, pedidos, precificação, fotos e vídeos ficam salvos exclusivamente no banco Neon."
                  : "Enquanto o Neon não responde, o cardápio continua visível pelo cache local. Clique em Verificar saúde do Neon abaixo para ver o motivo exato."}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onRefreshFromSheets}
            disabled={refreshing}
            className="min-h-[42px] px-3.5 rounded-xl bg-white border-2 border-[#3b1f1c] shadow-neubas-sm active-press text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
            <span>Sincronizar agora</span>
          </button>
        </div>

        {/* Saúde do Neon, Limpeza de Vídeos & Backup Completo em 1 clique */}
        <div className="flex flex-wrap gap-2 pt-2 border-t border-[#3b1f1c]/15">
          <button
            type="button"
            onClick={() => void handleCheckNeonHealth()}
            disabled={checkingNeon}
            className="min-h-[42px] px-3.5 rounded-xl bg-[#FAF7F5] hover:bg-[#F3ECE8] text-[#3b1f1c] border-2 border-[#3b1f1c] active-press text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Database className="w-3.5 h-3.5 text-[#1E5631]" />
            <span>{checkingNeon ? "Verificando Neon..." : "Verificar saúde do Neon"}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleCleanupNeon("unused_media")}
            disabled={cleaningNeon !== null}
            className="min-h-[42px] px-3.5 rounded-xl bg-white hover:bg-[#FAF7F5] text-[#3b1f1c] border-2 border-[#3b1f1c] active-press text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5 text-[#5A2A45]" />
            <span>
              {cleaningNeon === "unused_media"
                ? "Limpando..."
                : "Limpar mídias não usadas"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setConfirmDeleteAllVideos(true)}
            disabled={cleaningNeon !== null}
            className="min-h-[42px] px-3.5 rounded-xl bg-[#B3243F] hover:bg-[#961B33] text-white border-2 border-[#3b1f1c] shadow-neubas-sm active-press text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>
              {cleaningNeon === "all_videos"
                ? "Apagando vídeos..."
                : "Apagar TODOS os vídeos do Neon"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => void handleDownloadBackup()}
            disabled={downloadingBackup}
            className="min-h-[42px] px-3.5 rounded-xl bg-[#1E5631] hover:bg-[#174627] text-white border-2 border-[#3b1f1c] shadow-neubas-sm active-press text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>
              {downloadingBackup
                ? "Gerando backup..."
                : "Baixar backup completo (JSON)"}
            </span>
          </button>
        </div>

        {confirmDeleteAllVideos && (
          <div className="rounded-xl border-2 border-[#B3243F] bg-[#B3243F]/5 p-3 text-xs space-y-2">
            <p className="font-bold text-[#B3243F]">
              Confirmar exclusão de todos os vídeos salvos no Neon?
            </p>
            <p className="text-[#3b1f1c]/85 leading-relaxed">
              Isso apaga todos os vídeos que estão ocupando o espaço do Neon e libera centenas de MB na hora. Suas fotos, produtos, pedidos, clientes e precificação continuam intactos.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void handleCleanupNeon("all_videos")}
                className="min-h-[40px] px-3.5 rounded-xl bg-[#B3243F] text-white border-2 border-[#3b1f1c] font-bold text-xs active-press whitespace-nowrap"
              >
                Sim, apagar todos os vídeos agora
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteAllVideos(false)}
                className="min-h-[40px] px-3.5 rounded-xl bg-white text-[#3b1f1c] border-2 border-[#3b1f1c] font-bold text-xs active-press whitespace-nowrap"
              >
                Cancelar
              </button>
            </div>
          </div>
        )}

        {cleanupMsg && (
          <div
            className={`rounded-xl border-2 p-3 text-xs space-y-2 ${
              cleanupMsg.kind === "ok"
                ? "border-[#1E5631] bg-[#1E5631]/5 text-[#1E5631]"
                : "border-[#B3243F] bg-[#B3243F]/5 text-[#B3243F]"
            }`}
          >
            <p className="font-bold leading-relaxed">{cleanupMsg.text}</p>
            {cleanupMsg.showEmergencySql && (
              <div className="text-[#3b1f1c] space-y-1">
                <p className="font-bold">
                  Se o Neon travou em 100% do limite, rode esta linha uma vez em console.neon.tech → SQL Editor:
                </p>
                <code className="block rounded-lg bg-white border border-[#3b1f1c]/30 px-2.5 py-2 font-mono text-[11px] select-all">
                  DELETE FROM media_assets WHERE mime_type LIKE &apos;video/%&apos;; UPDATE products SET video_url = NULL WHERE video_url LIKE &apos;/api/media/%&apos;;
                </code>
              </div>
            )}
          </div>
        )}

        {neonDiag && (
          <div
            className={`rounded-xl border-2 p-3 text-xs space-y-1.5 ${
              neonDiag.ok
                ? "border-[#1E5631] bg-[#1E5631]/5 text-[#3b1f1c]"
                : "border-[#B3243F] bg-[#B3243F]/5 text-[#3b1f1c]"
            }`}
          >
            {neonDiag.ok ? (
              <>
                <p className="font-bold text-[#1E5631]">
                  Neon saudável e respondendo em {neonDiag.latencyMs ?? 0} ms
                </p>
                <p className="tabular-nums text-[#3b1f1c]/85">
                  Espaço usado: <strong>{neonDiag.dbSizeMb ?? 0} MB</strong> de{" "}
                  <strong>{neonDiag.freeLimitMb ?? 512} MB</strong> (mídias:{" "}
                  {neonDiag.mediaSizeMb ?? 0} MB) ·{" "}
                  {neonDiag.counts?.products ?? 0} produtos ·{" "}
                  {neonDiag.counts?.orders ?? 0} pedidos ·{" "}
                  {neonDiag.counts?.customers ?? 0} clientes ·{" "}
                  {neonDiag.counts?.mediaAssets ?? 0} arquivos
                </p>
                {neonDiag.host && (
                  <p className="text-[11px] text-[#3b1f1c]/65 font-mono break-all">
                    {neonDiag.sourceEnv || "DATABASE_URL"} → {neonDiag.host}
                  </p>
                )}
              </>
            ) : (
              <>
                <p className="font-bold text-[#B3243F]">
                  {neonDiag.title || "Erro ao conectar no Neon"}
                </p>
                {neonDiag.hint && (
                  <p className="text-[#3b1f1c]/85 leading-relaxed">{neonDiag.hint}</p>
                )}
                {(neonDiag.host || neonDiag.sourceEnv || neonDiag.pgCode) && (
                  <p className="text-[11px] text-[#3b1f1c]/70 font-mono break-all">
                    {neonDiag.sourceEnv ? `Variável lida: ${neonDiag.sourceEnv}` : "Nenhuma variável encontrada"}
                    {neonDiag.host ? ` · Host: ${neonDiag.host}` : ""}
                    {neonDiag.pgCode ? ` · Código: ${neonDiag.pgCode}` : ""}
                  </p>
                )}
                {neonDiag.authExpired && onGoogleSignIn && (
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={async () => {
                        await onGoogleSignIn(false);
                        await handleCheckNeonHealth();
                      }}
                      className="min-h-[36px] px-3 rounded-lg bg-[#1E5631] hover:bg-[#174627] text-white font-display font-extrabold text-[11px] active-press"
                    >
                      Entrar novamente com Google e testar
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {backupMsg && (
          <p
            className={`text-xs font-bold leading-relaxed ${
              backupMsg.kind === "ok" ? "text-[#1E5631]" : "text-[#B3243F]"
            }`}
          >
            {backupMsg.text}
          </p>
        )}

        {!isFirebaseAdmin && onGoogleSignIn && (
          <div className="flex flex-wrap gap-2 pt-1 border-t border-[#3b1f1c]/15">
            <button
              type="button"
              onClick={() => void onGoogleSignIn(false)}
              className="min-h-[42px] px-4 rounded-xl bg-[#1E5631] hover:bg-[#174627] text-white font-display font-extrabold text-xs shadow-neubas-sm active-press"
            >
              Entrar com conta Google de administradora
            </button>
          </div>
        )}
      </section>

      {/* 5. Cloudinary — Vídeos e Fotos Grátis (25 GB/mês, sem cartão, 0 MB no Neon) */}
      <section className="rounded-2xl border-[2.5px] border-[#3b1f1c] bg-white p-4 sm:p-5 shadow-neubas-sm space-y-3.5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold text-[#1E5631] inline-flex items-center gap-1.5">
              <Cloud className="w-3.5 h-3.5" />
              <span>Armazenamento grátis de vídeos e fotos · Sem cartão</span>
            </p>
            <h3 className="font-display font-extrabold text-lg text-[#3b1f1c]">
              Cloudinary (Vídeos leves + Neon sempre livre)
            </h3>
            <p className="text-xs text-[#3b1f1c]/75 mt-0.5 leading-relaxed">
              Quando conectado, todo vídeo e foto que você subir no painel vai direto para o <strong>Cloudinary</strong> com compressão automática para abrir rápido no celular — sem gastar 1 MB do seu banco Neon.
            </p>
          </div>
        </div>

        {cloudinaryServerActive ? (
          <div className="rounded-xl border-2 border-[#1E5631] bg-[#1E5631]/5 p-3 text-xs font-bold text-[#1E5631]">
            Cloudinary conectado pelas chaves do servidor! Todos os envios já vão automaticamente para o Cloudinary.
          </div>
        ) : (
          <>
            <div className="rounded-xl border border-[#E7DCD6] bg-[#FAF7F5] p-3 text-xs text-[#3b1f1c]/85 space-y-1 leading-relaxed">
              <p className="font-bold text-[#3b1f1c]">Como conectar em 1 minuto (sem cartão):</p>
              <p>
                1. Crie sua conta grátis em{" "}
                <a
                  href="https://cloudinary.com/users/register_free"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-bold text-[#B3243F] underline"
                >
                  cloudinary.com
                </a>{" "}
                e copie o <strong>Cloud Name</strong> do painel inicial.
              </p>
              <p>
                2. No menu <strong>Settings → Upload → Upload presets → Add upload preset</strong>, mude <em>Signing Mode</em> para <strong>Unsigned</strong>, clique em Save e copie o nome do preset.
              </p>
              <p>3. Cole os dois campos abaixo e clique em Salvar — pronto!</p>
            </div>

            <form onSubmit={handleSaveCloudinary} className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text"
                value={cloudinaryCloudName}
                onChange={(e) => setCloudinaryCloudName(e.target.value)}
                placeholder="Cloud Name (ex.: dxyz123ab)"
                className="min-h-[44px] rounded-xl border-2 border-[#3b1f1c] bg-[#FAF7F7] px-3 text-xs sm:text-sm font-mono"
              />
              <input
                type="text"
                value={cloudinaryPreset}
                onChange={(e) => setCloudinaryPreset(e.target.value)}
                placeholder="Upload Preset Unsigned (ex.: neubas_media)"
                className="min-h-[44px] rounded-xl border-2 border-[#3b1f1c] bg-[#FAF7F7] px-3 text-xs sm:text-sm font-mono"
              />
              <button
                type="submit"
                disabled={savingCloudinary}
                className="min-h-[44px] px-4 rounded-xl bg-[#1E5631] hover:bg-[#174627] text-white border-2 border-[#3b1f1c] shadow-neubas-sm active-press text-xs font-bold whitespace-nowrap"
              >
                {savingCloudinary ? "Salvando..." : "Salvar Cloudinary"}
              </button>
            </form>

            {brand.cloudinary?.cloudName && brand.cloudinary?.uploadPreset && !cloudinaryMsg && (
              <p className="text-xs font-bold text-[#1E5631]">
                Cloudinary ativo ({brand.cloudinary.cloudName}) — novos vídeos e fotos vão direto para lá!
              </p>
            )}

            {cloudinaryMsg && (
              <p
                className={`text-xs font-bold leading-relaxed ${
                  cloudinaryMsg.kind === "ok" ? "text-[#1E5631]" : "text-[#B3243F]"
                }`}
              >
                {cloudinaryMsg.text}
              </p>
            )}
          </>
        )}

        {/* 1-Click Migration: Move all existing Neon images to Cloudinary */}
        <div className="pt-3 border-t border-[#E7DCD6] space-y-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="text-xs text-[#3b1f1c]/85 space-y-0.5">
              <p className="font-bold text-[#3b1f1c]">
                Mover fotos antigas do Neon para o Cloudinary (Neon só para o banco)
              </p>
              <p>
                {neonImagesInfo.loaded
                  ? neonImagesInfo.count > 0
                    ? `Existem ${neonImagesInfo.count} foto(s) salvas no Neon (${neonImagesInfo.totalMb} MB). Clique abaixo para transferir todas para o Cloudinary e apagar do Neon automaticamente.`
                    : "Nenhuma foto salva dentro do Neon — seu banco já está 100% dedicado só aos dados da loja!"
                  : "Transfere todas as fotos antigas de produtos, logo e ícone do banco Neon para o Cloudinary com 1 clique."}
              </p>
            </div>
            <button
              type="button"
              disabled={
                Boolean(migratingImages) ||
                (!cloudinaryServerActive &&
                  (!brand.cloudinary?.cloudName || !brand.cloudinary?.uploadPreset)) ||
                (neonImagesInfo.loaded && neonImagesInfo.count === 0)
              }
              onClick={() => void handleMigrateNeonImagesToCloudinary()}
              className="min-h-[42px] px-4 rounded-xl bg-[#432724] hover:bg-[#2F1B18] disabled:opacity-50 text-white border-2 border-[#3b1f1c] shadow-neubas-sm active-press text-xs font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
            >
              <Cloud className="w-4 h-4" />
              <span>
                {migratingImages
                  ? `Movendo (${migratingImages.current}/${migratingImages.total})...`
                  : neonImagesInfo.loaded && neonImagesInfo.count > 0
                    ? `Mover ${neonImagesInfo.count} foto(s) para o Cloudinary`
                    : "Mover fotos do Neon p/ Cloudinary"}
              </span>
            </button>
          </div>

          {!cloudinaryServerActive &&
            (!brand.cloudinary?.cloudName || !brand.cloudinary?.uploadPreset) && (
              <p className="text-[11px] font-bold text-[#9A6B16]">
                Salve seu Cloud Name e Upload Preset acima para liberar a transferência automática das fotos.
              </p>
            )}

          {migratingImages && (
            <div className="space-y-1.5">
              <p className="text-xs font-bold text-[#1E5631]">
                {migratingImages.label}
              </p>
              <div className="w-full h-2 rounded-full bg-[#EFE6E0] overflow-hidden">
                <div
                  className="h-full bg-[#1E5631] transition-all duration-300"
                  style={{
                    width: `${Math.min(
                      100,
                      Math.round(
                        (migratingImages.current / Math.max(1, migratingImages.total)) *
                          100
                      )
                    )}%`,
                  }}
                />
              </div>
            </div>
          )}

          {migrateImagesMsg && (
            <p
              className={`text-xs font-bold leading-relaxed ${
                migrateImagesMsg.kind === "ok"
                  ? "text-[#1E5631]"
                  : "text-[#B3243F]"
              }`}
            >
              {migrateImagesMsg.text}
            </p>
          )}
        </div>
      </section>
    </div>
  );
}

export function AdminPanel({
  isAuthenticated,
  isAuthChecking,
  isFirebaseAdmin,
  firebaseUserEmail,
  products,
  brand,
  sheetsStatus,
  onAuthenticated,
  onGoogleSignIn,
  onExitAdmin,
  onCreateProduct,
  onUpdateProduct,
  onToggleVisibility,
  onDeleteProduct,
  onUpdateBrand,
  onRefreshFromSheets,
}: AdminPanelProps) {
  const [code, setCode] = useState("");
  const [authError, setAuthError] = useState("");
  const [googleAuthError, setGoogleAuthError] = useState("");
  const [googleSigningIn, setGoogleSigningIn] = useState(false);
  const [checking, setChecking] = useState(false);

  const [adminSection, setAdminSection] = useState<
    | "pedidos"
    | "pdv"
    | "financeiro"
    | "viagens"
    | "vitrine"
    | "reels"
    | "produtos"
    | "clubes"
    | "identidade"
  >("pedidos");
  const [pedidosSubTab, setPedidosSubTab] = useState<"pedidos" | "carrinhos">("pedidos");
  const [openOrdersCount, setOpenOrdersCount] = useState<number | null>(null);
  const [abandonedCartsCount, setAbandonedCartsCount] = useState<number | null>(null);
  const [isCreatingNew, setIsCreatingNew] = useState(false);
  const [duplicatingFromName, setDuplicatingFromName] = useState<string | null>(null);
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [draft, setDraft] = useState<ProductDraft>(EMPTY_DRAFT);
  const newEditorRef = useRef<HTMLDivElement | null>(null);
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [selectedProductToFeature, setSelectedProductToFeature] = useState("");
  const [productSearch, setProductSearch] = useState("");
  const [productVisFilter, setProductVisFilter] = useState<"todos" | "visiveis" | "ocultos">("todos");

  const duplicateGroups = useMemo(() => {
    const groups = new Map<string, Product[]>();
    const normalize = (s: string) =>
      s
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]+/g, " ")
        .trim();

    for (const p of products) {
      const key = normalize(p.name).split(" ").slice(0, 3).join(" ");
      if (!key) continue;
      const list = groups.get(key) ?? [];
      list.push(p);
      groups.set(key, list);
    }
    return Array.from(groups.values()).filter((list) => list.length > 1);
  }, [products]);

  const filteredAdminProducts = useMemo(() => {
    const q = productSearch
      .trim()
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
    return products.filter((p) => {
      if (productVisFilter === "visiveis" && !p.visible) return false;
      if (productVisFilter === "ocultos" && p.visible) return false;
      if (!q) return true;
      const hay = `${p.name} ${p.category} ${p.price}`
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "");
      return hay.includes(q);
    });
  }, [products, productSearch, productVisFilter]);

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError("");
    setChecking(true);
    const result = await loginAdminSession(code);
    setChecking(false);
    if (result.ok) {
      setCode("");
      onAuthenticated();
    } else if (result.lockedSeconds) {
      setAuthError(
        `Muitas tentativas. Aguarde ${result.lockedSeconds}s para tentar novamente.`
      );
    } else {
      setAuthError(result.error || "Código da equipe inválido.");
    }
  };

  const [googleAuthNeedsDomain, setGoogleAuthNeedsDomain] = useState(false);
  const [copiedDomain, setCopiedDomain] = useState(false);

  const handleTriggerGoogleLogin = (forcePicker = false) => {
    if (!onGoogleSignIn) return;
    setGoogleAuthError("");
    setGoogleAuthNeedsDomain(false);
    setGoogleSigningIn(true);
    // Call synchronously inside click handler (no await before onGoogleSignIn)
    void onGoogleSignIn(forcePicker).then((res) => {
      setGoogleSigningIn(false);
      if (!res.ok && res.error) {
        setGoogleAuthError(res.error);
        setGoogleAuthNeedsDomain(Boolean(res.needsAuthorizedDomain));
      }
    });
  };

  if (!isAuthenticated && isAuthChecking) {
    return (
      <div className="max-w-lg mx-auto py-12 text-center space-y-3">
        <div className="w-10 h-10 mx-auto rounded-full border-4 border-[#E7DCD6] border-t-[#1E5631] animate-spin" />
        <p className="font-display font-extrabold text-base text-[#432724]">
          Restaurando sua sessão Google...
        </p>
        <p className="text-xs text-[#432724]/70">
          Verificando seu login salvo neste aparelho.
        </p>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="max-w-lg mx-auto py-4 space-y-5">
        <button
          type="button"
          onClick={onExitAdmin}
          className="min-h-[42px] px-3.5 rounded-xl bg-white border-2 border-[#3b1f1c] shadow-neubas-sm active-press text-xs font-bold inline-flex items-center gap-1.5"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Voltar para a loja</span>
        </button>

        <section className="rounded-2xl border-[3px] border-[#3b1f1c] bg-white p-5 shadow-neubas space-y-4">
          <div>
            <p className="text-xs font-bold text-[#5A2A45]">Área restrita</p>
            <h2 className="font-display font-extrabold text-2xl text-[#3b1f1c]">
              Acesso da equipe Neubas
            </h2>
            <p className="text-xs text-[#3b1f1c]/75 mt-1 leading-relaxed">
              Ao entrar com sua conta Google de administradora, você continua conectada neste aparelho sempre que abrir o aplicativo.
            </p>
          </div>

          {onGoogleSignIn && (
            <div className="space-y-2.5">
              <button
                type="button"
                disabled={googleSigningIn}
                onClick={() => void handleTriggerGoogleLogin(false)}
                className="w-full min-h-[50px] px-4 rounded-xl bg-white hover:bg-[#FAF7F7] disabled:opacity-60 text-[#3b1f1c] border-2 border-[#3b1f1c] shadow-neubas-sm active-press font-display font-extrabold text-sm inline-flex items-center justify-center gap-2.5"
              >
                <svg
                  viewBox="0 0 48 48"
                  className="w-5 h-5 shrink-0"
                  aria-hidden="true"
                >
                  <path
                    fill="#EA4335"
                    d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                  />
                  <path
                    fill="#34A853"
                    d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                  />
                </svg>
                <span>
                  {googleSigningIn
                    ? "Conectando conta Google..."
                    : "Continuar com Google (Admin)"}
                </span>
              </button>

              {firebaseUserEmail && !isFirebaseAdmin && (
                <div className="rounded-xl border border-[#C89B3C]/50 bg-[#FFFBEB] p-3 text-xs text-[#432724] space-y-2">
                  <p>
                    Você está conectada como <strong>{firebaseUserEmail}</strong>, mas o acesso de administradora está vinculado a{" "}
                    <strong>alissaarian@gmail.com</strong>.
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleTriggerGoogleLogin(true)}
                    className="min-h-[36px] px-3 rounded-lg bg-[#432724] text-white font-bold text-xs"
                  >
                    Trocar para outra conta Google
                  </button>
                </div>
              )}

              {isEmbeddedInAppBrowser() && (
                <div className="rounded-xl border border-[#C89B3C]/50 bg-[#FFFBEB] p-3 text-xs text-[#432724] leading-relaxed">
                  <strong>Dica no celular:</strong> você abriu o link dentro do WhatsApp ou Instagram. Para entrar com sua conta Google, toque nos <strong>3 pontinhos</strong> e escolha <strong>Abrir no Chrome / Safari</strong>.
                </div>
              )}

              {googleAuthError && (
                <div className="rounded-xl border border-[#B81D38]/40 bg-[#FFF5F5] p-3 text-xs font-medium text-[#B81D38] leading-relaxed space-y-2.5">
                  <p>{googleAuthError}</p>
                  {googleAuthNeedsDomain && getCurrentAuthHost() && (
                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard
                            ?.writeText(getCurrentAuthHost())
                            .then(() => {
                              setCopiedDomain(true);
                              window.setTimeout(() => setCopiedDomain(false), 2200);
                            })
                            .catch(() => {});
                        }}
                        className="min-h-[34px] px-2.5 rounded-lg bg-white border border-[#B81D38]/35 text-[#B81D38] font-bold text-[11px]"
                      >
                        {copiedDomain
                          ? "Domínio copiado!"
                          : `Copiar domínio: ${getCurrentAuthHost()}`}
                      </button>
                      <a
                        href={FIREBASE_AUTHORIZED_DOMAINS_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[34px] px-2.5 rounded-lg bg-[#B81D38] text-white font-bold text-[11px] inline-flex items-center gap-1"
                      >
                        <span>Abrir Firebase Console</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  )}
                </div>
              )}

              <p className="text-[11px] text-center text-[#3b1f1c]/65">
                ou acesse com o código da equipe abaixo
              </p>
            </div>
          )}

          <form onSubmit={handleAuth} className="space-y-3">
            <div className="relative">
              <KeyRound className="w-4 h-4 text-[#3b1f1c]/55 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="Código da equipe"
                className="w-full min-h-[46px] pl-9 pr-3 rounded-xl border-2 border-[#3b1f1c] bg-[#FBF1DE]/60 text-sm"
              />
            </div>

            {authError && (
              <p className="text-xs font-bold text-[#B3243F]">{authError}</p>
            )}

            <button
              type="submit"
              disabled={checking}
              className="w-full min-h-[48px] rounded-xl bg-[#5A2A45] text-[#FBF1DE] border-2 border-[#3b1f1c] shadow-neubas-sm active-press font-display font-extrabold text-sm"
            >
              {checking ? "Validando..." : "Desbloquear painel"}
            </button>
          </form>
        </section>
      </div>
    );
  }

  const featuredReels = products.filter((p) => p.featuredReel);
  const nonFeaturedProducts = products.filter((p) => !p.featuredReel);

  const openNewForm = (asReel = false) => {
    setEditingProductId(null);
    setDuplicatingFromName(null);
    setDraft({ ...EMPTY_DRAFT, featuredReel: asReel });
    setIsCreatingNew(true);
  };

  const openEditForm = (product: Product) => {
    setIsCreatingNew(false);
    setDuplicatingFromName(null);
    setDraft({
      id: product.id,
      name: product.name,
      category: product.category,
      price: String(product.price),
      weight: product.weight ?? "",
      unitLabel: product.unitLabel ?? "",
      availability: product.availability ?? "semanal",
      dietaryInfo: product.dietaryInfo ?? "",
      localOnlyPinheiros: Boolean(
        product.localOnlyPinheiros ||
          product.category === "Saladas de fruta" ||
          product.category === "Direto da Fazenda"
      ),
      description: product.description,
      image: product.image ?? "",
      videoUrl: product.videoUrl ?? "",
      accentColor: product.accentColor,
      featuredReel: product.featuredReel,
      visible: product.visible,
    });
    setEditingProductId(product.id);
  };

  const openDuplicateForm = (product: Product) => {
    setEditingProductId(null);
    setDuplicatingFromName(product.name);
    setDraft({
      id: undefined,
      name: `${product.name} (cópia)`,
      category: product.category,
      price: String(product.price),
      weight: product.weight ?? "",
      unitLabel: product.unitLabel ?? "",
      availability: product.availability ?? "semanal",
      dietaryInfo: product.dietaryInfo ?? "",
      localOnlyPinheiros: Boolean(
        product.localOnlyPinheiros ||
          product.category === "Saladas de fruta" ||
          product.category === "Direto da Fazenda"
      ),
      description: product.description,
      image: product.image ?? "",
      videoUrl: product.videoUrl ?? "",
      accentColor: product.accentColor,
      featuredReel: false,
      visible: product.visible,
    });
    setIsCreatingNew(true);
    requestAnimationFrame(() => {
      newEditorRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  const closeEditor = () => {
    setIsCreatingNew(false);
    setDuplicatingFromName(null);
    setEditingProductId(null);
    setDraft(EMPTY_DRAFT);
  };

  const handleSaveDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericPrice = Number(draft.price.replace(",", "."));
    if (!draft.name.trim() || !Number.isFinite(numericPrice) || numericPrice <= 0) {
      return;
    }

    setSaving(true);
    const existing = draft.id ? products.find((p) => p.id === draft.id) : undefined;
    const rawImage = draft.image.trim();
    const rawVideo = draft.videoUrl.trim();

    let safeImage: string | undefined;
    if (rawImage) {
      if (isIdbMediaUrl(rawImage)) {
        safeImage = rawImage;
      } else if (isGooglePhotosShareUrl(rawImage)) {
        const res = await resolveExternalMediaLink(rawImage, "image");
        safeImage = res.ok && res.url ? res.url : normalizeExternalMediaUrl(rawImage, "image");
      } else {
        safeImage = normalizeExternalMediaUrl(rawImage, "image");
      }
    }

    let safeVideo: string | undefined;
    if (rawVideo) {
      if (isIdbMediaUrl(rawVideo)) {
        safeVideo = rawVideo;
      } else {
        safeVideo = normalizeExternalMediaUrl(rawVideo, "video");
      }
    }

    const payload: Product = {
      id:
        draft.id ??
        `nb-${Date.now().toString(36)}-${draft.name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .slice(0, 18)}`,
      pid: existing?.pid,
      tag: existing?.tag,
      name: draft.name.trim(),
      category: draft.category,
      price: Number(numericPrice.toFixed(2)),
      weight: draft.weight.trim() || undefined,
      unitLabel: draft.unitLabel.trim() || undefined,
      availability: draft.availability,
      dietaryInfo: draft.dietaryInfo.trim() || undefined,
      localOnlyPinheiros: draft.localOnlyPinheiros,
      description:
        draft.description.trim() ||
        "Receita artesanal da cozinha Neubas preparada em pequenos lotes.",
      image: safeImage || undefined,
      videoUrl: safeVideo || undefined,
      illustration: existing?.illustration ?? defaultIllustration(draft.category),
      accentColor: draft.accentColor,
      featuredReel: draft.featuredReel,
      visible: draft.visible,
    };

    if (draft.id) {
      await onUpdateProduct(payload);
    } else {
      await onCreateProduct(payload);
    }

    setSaving(false);
    closeEditor();
  };

  const handleQuickUploadVideo = async (
    product: Product,
    file: File,
    onProgress?: (pct: number) => void
  ) => {
    const uploaded = await uploadMediaAsset(file, "video", onProgress);
    await onUpdateProduct({
      ...product,
      videoUrl: uploaded.url,
      featuredReel: true,
    });
  };

  const handlePromoteProductToReels = async () => {
    const prod = products.find((p) => p.id === selectedProductToFeature);
    if (!prod) return;
    await onUpdateProduct({ ...prod, featuredReel: true, visible: true });
    setSelectedProductToFeature("");
  };

  const handleRemoveFromReels = async (product: Product) => {
    await onUpdateProduct({ ...product, featuredReel: false });
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    await onRefreshFromSheets();
    setRefreshing(false);
  };

  return (
    <div className="max-w-4xl mx-auto pb-8 space-y-5">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onExitAdmin}
          className="min-h-[42px] px-3.5 rounded-xl bg-white border-2 border-[#3b1f1c] shadow-neubas-sm active-press text-xs font-bold inline-flex items-center gap-1.5"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Voltar para a loja</span>
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleRefresh}
            disabled={refreshing}
            className="min-h-[42px] px-3.5 rounded-xl bg-white border-2 border-[#3b1f1c] shadow-neubas-sm active-press text-xs font-bold inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
            <span>Sincronizar</span>
          </button>

          {(adminSection === "reels" || adminSection === "produtos") && (
            <button
              type="button"
              onClick={() => openNewForm(adminSection === "reels")}
              className="min-h-[42px] px-3.5 rounded-xl bg-[#B81D38] text-white shadow-neubas-sm active-press text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>{adminSection === "reels" ? "Novo destaque" : "Novo doce"}</span>
            </button>
          )}
        </div>
      </div>

      <header>
        <p className="text-xs font-bold text-[#1E5631]">Painel administrativo</p>
        <h2 className="font-display font-extrabold text-2xl sm:text-3xl text-[#432724]">
          Gestão Neubas
        </h2>
      </header>

      {/* Admin Section Switcher */}
      <div
        role="tablist"
        aria-label="Seções do painel administrativo"
        className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1.5 rounded-2xl bg-[#FDFBF8] border border-[#E7DCD6]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={adminSection === "pedidos"}
          onClick={() => {
            setAdminSection("pedidos");
            closeEditor();
          }}
          className={`min-h-[44px] px-2 sm:px-3 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
            adminSection === "pedidos"
              ? "bg-[#B81D38] text-white shadow-neubas-sm"
              : "text-[#432724] hover:bg-white"
          }`}
        >
          <ClipboardList className="w-4 h-4 shrink-0" />
          <span className="truncate tabular-nums">
            Pedidos{openOrdersCount !== null ? ` (${openOrdersCount})` : ""}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={adminSection === "pdv"}
          onClick={() => {
            setAdminSection("pdv");
            closeEditor();
          }}
          className={`min-h-[44px] px-2 sm:px-3 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
            adminSection === "pdv"
              ? "bg-[#1E5631] text-white shadow-neubas-sm"
              : "text-[#432724] hover:bg-white"
          }`}
        >
          <Store className="w-4 h-4 shrink-0" />
          <span className="truncate">PDV Caixa</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={adminSection === "financeiro"}
          onClick={() => {
            setAdminSection("financeiro");
            closeEditor();
          }}
          className={`min-h-[44px] px-2 sm:px-3 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
            adminSection === "financeiro"
              ? "bg-[#1E5631] text-white shadow-neubas-sm"
              : "text-[#432724] hover:bg-white"
          }`}
        >
          <Calculator className="w-4 h-4 shrink-0" />
          <span className="truncate">Financeiro</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={adminSection === "viagens"}
          onClick={() => {
            setAdminSection("viagens");
            closeEditor();
          }}
          className={`min-h-[44px] px-2 sm:px-3 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
            adminSection === "viagens"
              ? "bg-[#B81D38] text-white shadow-neubas-sm"
              : "text-[#432724] hover:bg-white"
          }`}
        >
          <Compass className="w-4 h-4 shrink-0" />
          <span className="truncate">Para onde vamos</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={adminSection === "vitrine"}
          onClick={() => {
            setAdminSection("vitrine");
            closeEditor();
          }}
          className={`min-h-[44px] px-2 sm:px-3 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
            adminSection === "vitrine"
              ? "bg-[#1E5631] text-white shadow-neubas-sm"
              : "text-[#432724] hover:bg-white"
          }`}
        >
          <LayoutGrid className="w-4 h-4 shrink-0" />
          <span className="truncate">Vitrine Home</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={adminSection === "reels"}
          onClick={() => {
            setAdminSection("reels");
            closeEditor();
          }}
          className={`min-h-[44px] px-2 sm:px-3 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
            adminSection === "reels"
              ? "bg-[#B81D38] text-white shadow-neubas-sm"
              : "text-[#432724] hover:bg-white"
          }`}
        >
          <Film className="w-4 h-4 shrink-0" />
          <span className="truncate tabular-nums">Vídeos ({featuredReels.length})</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={adminSection === "produtos"}
          onClick={() => {
            setAdminSection("produtos");
            closeEditor();
          }}
          className={`min-h-[44px] px-2 sm:px-3 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
            adminSection === "produtos"
              ? "bg-[#B81D38] text-white shadow-neubas-sm"
              : "text-[#432724] hover:bg-white"
          }`}
        >
          <Pencil className="w-4 h-4 shrink-0" />
          <span className="truncate tabular-nums">Produtos ({products.length})</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={adminSection === "clubes"}
          onClick={() => {
            setAdminSection("clubes");
            closeEditor();
          }}
          className={`min-h-[44px] px-2 sm:px-3 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
            adminSection === "clubes"
              ? "bg-[#1E5631] text-white shadow-neubas-sm"
              : "text-[#432724] hover:bg-white"
          }`}
        >
          <Crown className="w-4 h-4 shrink-0" />
          <span className="truncate">Clubes &amp; Cestas</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={adminSection === "identidade"}
          onClick={() => {
            setAdminSection("identidade");
            closeEditor();
          }}
          className={`min-h-[44px] px-2 sm:px-3 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
            adminSection === "identidade"
              ? "bg-[#B81D38] text-white shadow-neubas-sm"
              : "text-[#432724] hover:bg-white"
          }`}
        >
          <Palette className="w-4 h-4 shrink-0" />
          <span className="truncate">Paleta &amp; Alertas</span>
        </button>
      </div>

      {/* New Product / Highlight Editor */}
      {isCreatingNew && (adminSection === "reels" || adminSection === "produtos") && (
        <div ref={newEditorRef} className="scroll-mt-4">
          <InlineProductEditor
            draft={draft}
            onChange={setDraft}
            onSubmit={handleSaveDraft}
            onCancel={closeEditor}
            saving={saving}
            title={
              duplicatingFromName
                ? `Duplicando: ${duplicatingFromName}`
                : draft.featuredReel
                  ? "Novo vídeo para os Destaques"
                  : "Cadastrar novo doce"
            }
          />
        </div>
      )}

      {/* SECTION: Pedidos/Carrinhos, Financeiro, Vitrine Home, Identidade, Clubes, Vídeos ou Produtos */}
      {adminSection === "pedidos" ? (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setPedidosSubTab("pedidos")}
              className={`min-h-[42px] px-4 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 transition-colors ${
                pedidosSubTab === "pedidos"
                  ? "bg-[#B81D38] text-white shadow-neubas-sm"
                  : "bg-white text-[#432724] border border-[#E7DCD6]"
              }`}
            >
              <ClipboardList className="w-4 h-4" />
              <span className="tabular-nums">
                Pedidos recebidos{openOrdersCount !== null ? ` (${openOrdersCount})` : ""}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setPedidosSubTab("carrinhos")}
              className={`min-h-[42px] px-4 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 transition-colors ${
                pedidosSubTab === "carrinhos"
                  ? "bg-[#1E5631] text-white shadow-neubas-sm"
                  : "bg-white text-[#432724] border border-[#E7DCD6]"
              }`}
            >
              <ShoppingCart className="w-4 h-4" />
              <span className="tabular-nums">
                Carrinhos abandonados
                {abandonedCartsCount !== null ? ` (${abandonedCartsCount})` : ""}
              </span>
            </button>
          </div>

          {pedidosSubTab === "pedidos" ? (
            <AdminOrdersManager
              onOpenCountChange={setOpenOrdersCount}
              brand={brand}
              onUpdateBrand={onUpdateBrand}
              onReconnectGoogle={
                onGoogleSignIn ? () => onGoogleSignIn(false) : undefined
              }
            />
          ) : (
            <AbandonedCartsPanel onActiveCountChange={setAbandonedCartsCount} />
          )}
        </div>
      ) : adminSection === "pdv" ? (
        <AdminPdvPanel
          products={products}
          brand={brand}
          onUpdateBrand={onUpdateBrand}
        />
      ) : adminSection === "financeiro" ? (
        <AdminPricingFinance
          products={products}
          onUpdateProduct={onUpdateProduct}
        />
      ) : adminSection === "viagens" ? (
        <AdminTripPlanner />
      ) : adminSection === "vitrine" ? (
        <AdminHomeShowcase
          brand={brand}
          products={products}
          onUpdateBrand={async (next) => {
            await onUpdateBrand(next);
          }}
          onJumpToEditProduct={(product) => {
            setAdminSection("produtos");
            setProductSearch("");
            setProductVisFilter("todos");
            openEditForm(product);
          }}
        />
      ) : adminSection === "identidade" ? (
        <BrandIdentityManager
          brand={brand}
          sheetsStatus={sheetsStatus}
          isFirebaseAdmin={isFirebaseAdmin}
          firebaseUserEmail={firebaseUserEmail}
          refreshing={refreshing}
          onUpdateBrand={onUpdateBrand}
          onGoogleSignIn={onGoogleSignIn}
          onRefreshFromSheets={handleRefresh}
        />
      ) : adminSection === "clubes" ? (
        <ClubsAndBasketsManager
          brand={brand}
          onUpdateBrand={async (next) => {
            await onUpdateBrand(next);
          }}
        />
      ) : adminSection === "reels" ? (
        <div className="space-y-4">
          <div className="rounded-2xl border-2 border-[#3b1f1c] bg-white p-3.5 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
            <div className="text-xs text-[#3b1f1c]/80">
              <strong className="text-[#3b1f1c] block text-sm">
                Gerenciar vídeos do carrossel Destaques
              </strong>
              Troque o vídeo direto do seu celular ou cole uma URL em qualquer card abaixo.
            </div>

            {nonFeaturedProducts.length > 0 && (
              <div className="flex gap-2 shrink-0">
                <select
                  value={selectedProductToFeature}
                  onChange={(e) => setSelectedProductToFeature(e.target.value)}
                  aria-label="Escolher produto para destacar nos Reels"
                  className="min-h-[42px] rounded-xl border-2 border-[#3b1f1c] bg-[#FBF1DE] px-2.5 text-xs font-bold max-w-[200px]"
                >
                  <option value="">Adicionar produto...</option>
                  {nonFeaturedProducts.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handlePromoteProductToReels}
                  disabled={!selectedProductToFeature}
                  className="min-h-[42px] px-3 rounded-xl bg-[#5A2A45] disabled:opacity-45 text-[#FBF1DE] border-2 border-[#3b1f1c] text-xs font-bold whitespace-nowrap"
                >
                  Destacar
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {featuredReels.map((product) => {
              if (editingProductId === product.id) {
                return (
                  <div key={product.id} className="md:col-span-2">
                    <InlineProductEditor
                      draft={draft}
                      onChange={setDraft}
                      onSubmit={handleSaveDraft}
                      onCancel={closeEditor}
                      saving={saving}
                      title={`Editando vídeo destaque: ${product.name}`}
                    />
                  </div>
                );
              }

              return (
                <ReelVideoAdminCard
                  key={product.id}
                  product={product}
                  onQuickUploadVideo={handleQuickUploadVideo}
                  onEditFull={openEditForm}
                  onRemoveFromReels={handleRemoveFromReels}
                />
              );
            })}
          </div>
        </div>
      ) : (
        /* SECTION 2: Todos os Produtos — Search, Visibility Filter, Duplicate Alert & Inline Editing */
        <div className="space-y-3.5">
          {duplicateGroups.length > 0 && (
            <div className="rounded-2xl border-2 border-[#C89B3C] bg-[#FFFBEB] p-3.5 space-y-1.5 text-xs text-[#432724]">
              <p className="font-display font-extrabold text-sm text-[#8A6417] inline-flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  Atenção: encontramos itens parecidos cadastrados no banco
                </span>
              </p>
              <p className="text-[#432724]/80">
                Confira se algum produto antigo ficou duplicado com outro preço — você pode excluir ou ocultar o repetido abaixo:
              </p>
              <ul className="space-y-1 pt-0.5">
                {duplicateGroups.map((group, idx) => (
                  <li key={idx} className="font-medium">
                    •{" "}
                    {group
                      .map(
                        (item) =>
                          `${item.name} (${formatBRL(item.price)} · ${
                            item.visible ? "Visível" : "Oculto"
                          })`
                      )
                      .join("  /  ")}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#432724]/50 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={productSearch}
                onChange={(e) => setProductSearch(e.target.value)}
                placeholder="Buscar produto por nome ou preço (ex.: Red Velvet)..."
                aria-label="Buscar produto no painel"
                className="w-full min-h-[44px] pl-9 pr-3 rounded-xl border border-[#D8C9C1] bg-white text-sm"
              />
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {(
                [
                  { id: "todos", label: `Todos (${products.length})` },
                  {
                    id: "visiveis",
                    label: `Visíveis (${products.filter((p) => p.visible).length})`,
                  },
                  {
                    id: "ocultos",
                    label: `Ocultos (${products.filter((p) => !p.visible).length})`,
                  },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setProductVisFilter(opt.id)}
                  className={`min-h-[44px] px-3 rounded-xl text-xs font-bold whitespace-nowrap tabular-nums transition-colors ${
                    productVisFilter === opt.id
                      ? "bg-[#B81D38] text-white shadow-neubas-sm"
                      : "bg-white text-[#432724] border border-[#D8C9C1]"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {filteredAdminProducts.map((product) => {
            const isEditingThis = editingProductId === product.id;

            if (isEditingThis) {
              return (
                <div key={product.id} className="md:col-span-2">
                  <InlineProductEditor
                    draft={draft}
                    onChange={setDraft}
                    onSubmit={handleSaveDraft}
                    onCancel={closeEditor}
                    saving={saving}
                    title={`Editando: ${product.name}`}
                  />
                </div>
              );
            }

            return (
              <article
                key={product.id}
                className={`rounded-2xl border-[2.5px] border-[#3b1f1c] p-3.5 shadow-neubas-sm flex flex-col justify-between gap-3 ${
                  product.visible ? "bg-white" : "bg-[#FBF1DE]/75 opacity-80"
                }`}
              >
                <div className="flex items-center gap-3">
                  <div className="w-16 h-16 rounded-xl border-2 border-[#3b1f1c] overflow-hidden shrink-0 bg-[#FBF1DE]">
                    <ProductMedia product={product} />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-1.5 text-[11px] font-medium text-[#5A2A45]">
                      <span>{product.category}</span>
                      <span>·</span>
                      <span>{product.visible ? "Visível" : "Oculto"}</span>
                      {product.videoUrl && (
                        <>
                          <span>·</span>
                          <span className="font-bold text-[#B3243F]">Com vídeo</span>
                        </>
                      )}
                      {product.featuredReel && (
                        <>
                          <span>·</span>
                          <span className="font-bold text-[#5A2A45]">Reel</span>
                        </>
                      )}
                    </div>
                    <h3 className="font-display font-extrabold text-sm sm:text-base text-[#3b1f1c] truncate mt-0.5">
                      {product.name}
                    </h3>
                    <p className="font-display font-extrabold text-base text-[#B3243F] tabular-nums">
                      {formatBRL(product.price)}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#3b1f1c]/15">
                  <button
                    type="button"
                    onClick={() => openEditForm(product)}
                    className="flex-1 min-w-[84px] min-h-[42px] px-2.5 rounded-xl bg-[#FBF1DE] border-2 border-[#3b1f1c] text-xs font-bold inline-flex items-center justify-center gap-1.5 active-press"
                  >
                    <Pencil className="w-3.5 h-3.5 shrink-0" />
                    <span>Editar</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openDuplicateForm(product)}
                    className="flex-1 min-w-[92px] min-h-[42px] px-2.5 rounded-xl bg-[#FBF1DE]/60 border-2 border-[#3b1f1c] text-xs font-bold inline-flex items-center justify-center gap-1.5 active-press"
                    title={`Duplicar ${product.name}`}
                  >
                    <Copy className="w-3.5 h-3.5 shrink-0" />
                    <span>Duplicar</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onToggleVisibility(product)}
                    className="flex-1 min-w-[88px] min-h-[42px] px-2.5 rounded-xl bg-white border-2 border-[#3b1f1c] text-xs font-bold inline-flex items-center justify-center gap-1.5 active-press"
                  >
                    {product.visible ? (
                      <>
                        <EyeOff className="w-3.5 h-3.5 shrink-0" />
                        <span>Ocultar</span>
                      </>
                    ) : (
                      <>
                        <Eye className="w-3.5 h-3.5 shrink-0" />
                        <span>Mostrar</span>
                      </>
                    )}
                  </button>

                  {confirmDeleteId === product.id ? (
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmDeleteId(null);
                        onDeleteProduct(product);
                      }}
                      className="min-h-[42px] px-3 rounded-xl bg-[#B3243F] text-[#FBF1DE] border-2 border-[#3b1f1c] text-xs font-bold active-press"
                    >
                      Confirmar
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(product.id)}
                      aria-label={`Excluir ${product.name}`}
                      className="w-10 h-10 rounded-xl bg-white border-2 border-[#3b1f1c] text-[#B3243F] flex items-center justify-center active-press shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </article>
            );
          })}
          </div>
        </div>
      )}
    </div>
  );
}
