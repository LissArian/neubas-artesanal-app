import {
  BarChart3,
  BellRing,
  CheckCircle2,
  ExternalLink,
  MessageCircle,
  Palette,
  RefreshCw,
  Send,
  ShoppingCart,
  Trash2,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { formatBRL } from "../config/neubasConfig";
import {
  resolveThemePalette,
  THEME_PALETTE_PRESETS,
} from "../data/storeDefaults";
import {
  deleteAdminAbandonedCart,
  fetchAdminAbandonedCarts,
  fetchAdminOwnerAlerts,
  saveAdminOwnerAlerts,
  testAdminOwnerAlerts,
  updateAdminAbandonedCartStatus,
} from "../services/neonApi";
import type { AbandonedCartRecord, OwnerAlertConfig } from "../types/finance";
import type { BrandSettings, ThemePaletteConfig } from "../types/neubas";
import {
  DEFAULT_GA4_MEASUREMENT_ID,
  extractGa4MeasurementId,
  readCookieConsent,
} from "../utils/cookieConsent";

function formatShortDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function buildCustomerRecoveryWhatsAppUrl(
  cart: AbandonedCartRecord,
  discountNote: string
): string | null {
  const digits = cart.customerWhatsapp.replace(/\D/g, "");
  if (digits.length < 10) return null;
  const fullPhone = digits.startsWith("55") ? digits : `55${digits}`;
  const firstName = cart.customerName.trim().split(/\s+/)[0] || "oi";
  const itemsText = cart.items
    .map((i) => `• ${i.qty}x ${i.title}`)
    .join("\n");
  const lines = [
    `Oi ${firstName}! Tudo bem? Aqui é a Heloisa da Neubas Confeitaria.`,
    `Vi que você deixou uns docinhos na sua sacola:`,
    itemsText,
    `Total: ${formatBRL(cart.subtotal)}.`,
    discountNote.trim()
      ? discountNote.trim()
      : "Se tiver qualquer dúvida sobre sabores, retirada ou entrega, posso te ajudar por aqui!",
  ];
  return `https://wa.me/${fullPhone}?text=${encodeURIComponent(lines.join("\n\n"))}`;
}

interface AbandonedCartsPanelProps {
  onActiveCountChange?: (count: number) => void;
}

export function AbandonedCartsPanel({
  onActiveCountChange,
}: AbandonedCartsPanelProps) {
  const [carts, setCarts] = useState<AbandonedCartRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<"ativos" | "contatados" | "todos">("ativos");
  const [recoveryMessage, setRecoveryMessage] = useState(
    "Se quiser fechar ainda hoje, consigo preparar um mimo especial ou 5% de desconto no seu pedido!"
  );

  const loadCarts = useCallback(async () => {
    setLoading(true);
    setError("");
    const res = await fetchAdminAbandonedCarts();
    setLoading(false);
    if (!res.ok) {
      setError(res.error || "Não foi possível carregar carrinhos abandonados.");
      return;
    }
    setCarts(res.carts);
    const activeCount = res.carts.filter((c) => c.status === "ativo").length;
    onActiveCountChange?.(activeCount);
  }, [onActiveCountChange]);

  useEffect(() => {
    void loadCarts();
  }, [loadCarts]);

  const filteredCarts = useMemo(() => {
    if (filter === "ativos") return carts.filter((c) => c.status === "ativo");
    if (filter === "contatados") return carts.filter((c) => c.status === "contatado");
    return carts;
  }, [carts, filter]);

  const handleMarkStatus = async (
    sessionId: string,
    nextStatus: "ativo" | "contatado" | "convertido"
  ) => {
    const ok = await updateAdminAbandonedCartStatus(sessionId, nextStatus);
    if (ok) {
      setCarts((prev) => {
        const next = prev.map((c) =>
          c.sessionId === sessionId ? { ...c, status: nextStatus } : c
        );
        onActiveCountChange?.(next.filter((c) => c.status === "ativo").length);
        return next;
      });
    }
  };

  const handleDelete = async (sessionId: string) => {
    const ok = await deleteAdminAbandonedCart(sessionId);
    if (ok) {
      setCarts((prev) => {
        const next = prev.filter((c) => c.sessionId !== sessionId);
        onActiveCountChange?.(next.filter((c) => c.status === "ativo").length);
        return next;
      });
    }
  };

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-[#E7DCD6] bg-white p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#B81D38]">
              Recuperação de vendas
            </p>
            <h3 className="font-display font-extrabold text-lg text-[#432724]">
              Carrinhos abandonados e clientes que não finalizaram
            </h3>
            <p className="text-xs text-[#432724]/75 mt-0.5 max-w-2xl">
              Sempre que alguém adiciona doces à sacola ou começa a preencher o checkout e sai antes de concluir, o registro aparece aqui automaticamente. Se já digitou o WhatsApp, você chama em 1 toque.
            </p>
          </div>
          <button
            type="button"
            onClick={loadCarts}
            disabled={loading}
            className="min-h-[40px] px-3.5 rounded-xl bg-[#FDFBF8] border border-[#D8C9C1] text-xs font-bold text-[#432724] inline-flex items-center gap-1.5 active-press"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Atualizar</span>
          </button>
        </div>

        <div className="rounded-xl border border-[#E7DCD6] bg-[#FAF7F5] p-3 space-y-1.5">
          <label className="block text-[11px] font-bold text-[#432724]">
            Mensagem padrão de recuperação (usada ao clicar em “Chamar no WhatsApp”)
          </label>
          <input
            type="text"
            value={recoveryMessage}
            onChange={(e) => setRecoveryMessage(e.target.value)}
            className="w-full min-h-[40px] rounded-lg border border-[#D8C9C1] bg-white px-3 text-xs text-[#432724]"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(
            [
              {
                id: "ativos",
                label: `Em aberto (${carts.filter((c) => c.status === "ativo").length})`,
              },
              {
                id: "contatados",
                label: `Contatados (${carts.filter((c) => c.status === "contatado").length})`,
              },
              { id: "todos", label: `Todos (${carts.length})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`min-h-[38px] px-3 rounded-xl text-xs font-bold tabular-nums transition-colors ${
                filter === tab.id
                  ? "bg-[#B81D38] text-white"
                  : "bg-[#FAF7F5] text-[#432724] border border-[#E7DCD6]"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </section>

      {error && (
        <div className="rounded-xl border border-[#B81D38] bg-[#FFF5F6] px-4 py-3 text-xs font-bold text-[#B81D38]">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-[#E7DCD6] bg-white p-8 text-center text-sm text-[#432724]/70">
          Carregando sacolas em aberto...
        </div>
      ) : filteredCarts.length === 0 ? (
        <div className="rounded-2xl border border-[#E7DCD6] bg-white p-8 text-center space-y-1.5">
          <ShoppingCart className="w-7 h-7 mx-auto text-[#432724]/35" />
          <p className="font-display font-bold text-sm text-[#432724]">
            Nenhum carrinho abandonado nesta aba.
          </p>
          <p className="text-xs text-[#432724]/65">
            Assim que clientes montarem sacolas sem fechar o pedido, eles aparecerão aqui.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {filteredCarts.map((cart) => {
            const waUrl = buildCustomerRecoveryWhatsAppUrl(cart, recoveryMessage);
            return (
              <article
                key={cart.sessionId}
                className="rounded-2xl border border-[#E7DCD6] bg-white p-4 space-y-3 shadow-sm"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h4 className="font-display font-extrabold text-sm text-[#432724] truncate">
                        {cart.customerName || "Visitante sem nome ainda"}
                      </h4>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          cart.status === "ativo"
                            ? "bg-[#FEF3C7] text-[#92400E]"
                            : cart.status === "contatado"
                            ? "bg-[#E0F2FE] text-[#075985]"
                            : "bg-[#DCFCE7] text-[#166534]"
                        }`}
                      >
                        {cart.status === "ativo"
                          ? "Em aberto"
                          : cart.status === "contatado"
                          ? "Contatado"
                          : "Convertido"}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#432724]/70 mt-0.5">
                      Atualizado em {formatShortDateTime(cart.updatedAt)}
                      {cart.city ? ` · ${cart.city}` : ""}
                    </p>
                  </div>
                  <p className="font-display font-extrabold text-base text-[#B81D38] tabular-nums shrink-0">
                    {formatBRL(cart.subtotal)}
                  </p>
                </div>

                <div className="rounded-xl bg-[#FAF7F5] border border-[#E7DCD6]/80 p-2.5 space-y-1 text-xs text-[#432724]">
                  {cart.items.map((item, idx) => (
                    <div
                      key={`${cart.sessionId}-${idx}`}
                      className="flex items-center justify-between gap-2"
                    >
                      <span className="truncate">
                        <strong>{item.qty}x</strong> {item.title}
                      </span>
                      <span className="tabular-nums text-[#432724]/75 shrink-0">
                        {formatBRL(item.unitPrice * item.qty)}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="text-xs text-[#432724]/80 space-y-0.5">
                  <p>
                    <strong>WhatsApp:</strong>{" "}
                    {cart.customerWhatsapp || "Não informado ainda (só adicionou à sacola)"}
                  </p>
                  {cart.customerEmail && (
                    <p>
                      <strong>E-mail:</strong> {cart.customerEmail}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#E7DCD6]">
                  {waUrl ? (
                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => {
                        if (cart.status === "ativo") {
                          void handleMarkStatus(cart.sessionId, "contatado");
                        }
                      }}
                      className="flex-1 min-h-[40px] px-3 rounded-xl bg-[#1E5631] hover:bg-[#174627] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>Chamar no WhatsApp</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  ) : (
                    <span className="flex-1 text-[11px] text-[#432724]/60">
                      Aguardando o cliente preencher contato no checkout
                    </span>
                  )}

                  {cart.status === "ativo" ? (
                    <button
                      type="button"
                      onClick={() => void handleMarkStatus(cart.sessionId, "contatado")}
                      className="min-h-[40px] px-3 rounded-xl bg-[#FAF7F5] border border-[#D8C9C1] text-xs font-bold text-[#432724]"
                    >
                      Marcar contatado
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleMarkStatus(cart.sessionId, "ativo")}
                      className="min-h-[40px] px-3 rounded-xl bg-[#FAF7F5] border border-[#D8C9C1] text-xs font-bold text-[#432724]"
                    >
                      Reabrir
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => void handleDelete(cart.sessionId)}
                    aria-label="Excluir registro de carrinho"
                    className="w-10 h-10 rounded-xl bg-white border border-[#D8C9C1] text-[#B81D38] flex items-center justify-center shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

const DEFAULT_ALERTS: OwnerAlertConfig = {
  enabled: true,
  ownerWhatsapp: "5527996402387",
  ownerInstagram: "@neubasconfeitaria",
  callMeBotApiKey: "",
  ntfyTopic: "",
  customWebhookUrl: "",
  notifyOnNewOrder: true,
  notifyOnCheckoutLead: true,
};

export function OwnerAlertsConfigCard() {
  const [config, setConfig] = useState<OwnerAlertConfig>(DEFAULT_ALERTS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [feedback, setFeedback] = useState<{
    kind: "ok" | "err";
    text: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    fetchAdminOwnerAlerts().then((res) => {
      if (!active) return;
      if (res.ok && res.alerts) {
        setConfig({ ...DEFAULT_ALERTS, ...res.alerts });
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    const res = await saveAdminOwnerAlerts(config);
    setSaving(false);
    if (res.ok) {
      setFeedback({
        kind: "ok",
        text: "Configurações de alertas automáticos salvas no servidor!",
      });
    } else {
      setFeedback({
        kind: "err",
        text: res.error || "Não foi possível salvar os alertas.",
      });
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setFeedback(null);
    const res = await testAdminOwnerAlerts();
    setTesting(false);
    if (res.ok && res.sentChannels.length > 0) {
      setFeedback({
        kind: "ok",
        text: `Alerta de teste enviado com sucesso via: ${res.sentChannels.join(", ")}.`,
      });
    } else {
      setFeedback({
        kind: "err",
        text:
          res.errors.join(" ") ||
          "Preencha e salve pelo menos um canal (ntfy.sh, CallMeBot WhatsApp ou Webhook HTTPS) antes de testar.",
      });
    }
  };

  return (
    <section className="rounded-2xl border-[2.5px] border-[#3b1f1c] bg-white p-4 sm:p-5 shadow-neubas-sm space-y-4">
      <div>
        <p className="text-[11px] font-bold text-[#1E5631] inline-flex items-center gap-1.5">
          <BellRing className="w-3.5 h-3.5" />
          <span>Alertas automáticos no seu celular</span>
        </p>
        <h3 className="font-display font-extrabold text-lg text-[#3b1f1c]">
          Receber pedidos e carrinhos no WhatsApp, Push ou Instagram
        </h3>
        <p className="text-xs text-[#3b1f1c]/75 mt-0.5 leading-relaxed">
          Mesmo que o cliente não clique no botão final do WhatsApp, o servidor da Neubas dispara um aviso automático para você assim que o pedido entra ou quando um cliente preenche o telefone no checkout.
        </p>
      </div>

      {loading ? (
        <p className="text-xs text-[#3b1f1c]/65">Carregando alertas...</p>
      ) : (
        <form onSubmit={handleSave} className="space-y-3.5">
          <div className="flex flex-wrap gap-4 text-xs font-bold text-[#3b1f1c]">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={config.enabled}
                onChange={(e) => setConfig({ ...config, enabled: e.target.checked })}
                className="w-4 h-4 accent-[#1E5631]"
              />
              <span>Alertas automáticos ativados</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={config.notifyOnNewOrder}
                onChange={(e) =>
                  setConfig({ ...config, notifyOnNewOrder: e.target.checked })
                }
                className="w-4 h-4 accent-[#B81D38]"
              />
              <span>Avisar a cada novo pedido</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={config.notifyOnCheckoutLead}
                onChange={(e) =>
                  setConfig({ ...config, notifyOnCheckoutLead: e.target.checked })
                }
                className="w-4 h-4 accent-[#B81D38]"
              />
              <span>Avisar quando cliente digitar WhatsApp no checkout (mesmo sem finalizar)</span>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Canal 1: ntfy.sh (mais rápido e 100% grátis) */}
            <div className="rounded-xl border border-[#E7DCD6] bg-[#FAF7F5] p-3 space-y-1.5">
              <label className="block text-xs font-bold text-[#3b1f1c]">
                1. Push instantâneo no celular (ntfy.sh — grátis)
              </label>
              <input
                type="text"
                value={config.ntfyTopic}
                onChange={(e) => setConfig({ ...config, ntfyTopic: e.target.value })}
                placeholder="Ex.: neubas-pedidos-heloisa-9482"
                className="w-full min-h-[42px] rounded-xl border border-[#D8C9C1] bg-white px-3 text-xs"
              />
              <p className="text-[11px] text-[#3b1f1c]/70 leading-snug">
                Mais simples: baixe o app gratuito <strong>ntfy</strong> no celular, assine o mesmo nome secreto acima e receba notificação na tela na hora.
              </p>
            </div>

            {/* Canal 2: CallMeBot WhatsApp */}
            <div className="rounded-xl border border-[#E7DCD6] bg-[#FAF7F5] p-3 space-y-1.5">
              <label className="block text-xs font-bold text-[#3b1f1c]">
                2. WhatsApp automático (CallMeBot)
              </label>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={config.ownerWhatsapp}
                  onChange={(e) =>
                    setConfig({ ...config, ownerWhatsapp: e.target.value })
                  }
                  placeholder="5527999999999"
                  className="min-h-[42px] rounded-xl border border-[#D8C9C1] bg-white px-2.5 text-xs"
                />
                <input
                  type="password"
                  value={config.callMeBotApiKey}
                  onChange={(e) =>
                    setConfig({ ...config, callMeBotApiKey: e.target.value })
                  }
                  placeholder="API Key CallMeBot"
                  className="min-h-[42px] rounded-xl border border-[#D8C9C1] bg-white px-2.5 text-xs"
                />
              </div>
              <p className="text-[11px] text-[#3b1f1c]/70 leading-snug">
                Envie <em>&ldquo;I allow callmebot to send me messages&rdquo;</em> no WhatsApp do CallMeBot (+34 644 71 98 38) para receber sua chave grátis e cole aqui.
              </p>
            </div>

            {/* Canal 3: Webhook HTTPS (Make / Zapier / n8n / Instagram / WhatsApp Business) */}
            <div className="sm:col-span-2 rounded-xl border border-[#E7DCD6] bg-[#FAF7F5] p-3 space-y-1.5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-[#3b1f1c] mb-1">
                    3. Webhook HTTPS (Make / Zapier / n8n → Instagram DM ou WhatsApp)
                  </label>
                  <input
                    type="url"
                    value={config.customWebhookUrl}
                    onChange={(e) =>
                      setConfig({ ...config, customWebhookUrl: e.target.value })
                    }
                    placeholder="https://hook.us1.make.com/..."
                    className="w-full min-h-[42px] rounded-xl border border-[#D8C9C1] bg-white px-3 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#3b1f1c] mb-1">
                    Seu @ do Instagram
                  </label>
                  <input
                    type="text"
                    value={config.ownerInstagram}
                    onChange={(e) =>
                      setConfig({ ...config, ownerInstagram: e.target.value })
                    }
                    placeholder="@neubasconfeitaria"
                    className="w-full min-h-[42px] rounded-xl border border-[#D8C9C1] bg-white px-3 text-xs"
                  />
                </div>
              </div>
              <p className="text-[11px] text-[#3b1f1c]/70 leading-snug">
                Opcional: se você conectar uma automação gratuita no Make.com, Zapier ou ManyChat, enviamos um JSON completo com pedido, cliente e seu @ do Instagram.
              </p>
            </div>
          </div>

          {feedback && (
            <div
              className={`rounded-xl px-3.5 py-2.5 text-xs font-bold ${
                feedback.kind === "ok"
                  ? "bg-[#ECFDF5] border border-[#1E5631]/30 text-[#1E5631]"
                  : "bg-[#FFF5F6] border border-[#B81D38]/30 text-[#B81D38]"
              }`}
            >
              {feedback.text}
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] px-4 rounded-xl bg-[#B81D38] hover:bg-[#99172E] text-white border-2 border-[#3b1f1c] shadow-neubas-sm active-press text-xs font-bold"
            >
              {saving ? "Salvando..." : "Salvar alertas automáticos"}
            </button>

            <button
              type="button"
              onClick={handleTest}
              disabled={testing}
              className="min-h-[44px] px-4 rounded-xl bg-white text-[#3b1f1c] border-2 border-[#3b1f1c] shadow-neubas-sm active-press text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{testing ? "Enviando teste..." : "Testar alerta agora"}</span>
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

interface PaletteAndAnalyticsManagerProps {
  brand: BrandSettings;
  onUpdateBrand: (next: BrandSettings) => Promise<void>;
}

const COLOR_FIELDS: {
  key: keyof Omit<ThemePaletteConfig, "preset">;
  label: string;
  hint: string;
}[] = [
  { key: "primary", label: "Cor principal", hint: "Botões, preços e destaques" },
  { key: "secondary", label: "Cor secundária", hint: "Ações de apoio e tags" },
  { key: "accent", label: "Cor de detalhe", hint: "Selo, linha editorial e realces" },
  { key: "ink", label: "Cor dos textos", hint: "Títulos e leitura confortável" },
  { key: "surface", label: "Fundo principal", hint: "Fundo das páginas e cards" },
  { key: "softSurface", label: "Fundo suave", hint: "Caixas secundárias e inputs" },
];

export function PaletteAndAnalyticsManager({
  brand,
  onUpdateBrand,
}: PaletteAndAnalyticsManagerProps) {
  const [palette, setPalette] = useState<ThemePaletteConfig>(() =>
    resolveThemePalette(brand.themePalette)
  );
  const [ga4Id, setGa4Id] = useState(
    brand.analytics?.ga4MeasurementId === ""
      ? ""
      : brand.analytics?.ga4MeasurementId ?? DEFAULT_GA4_MEASUREMENT_ID
  );
  const [savingPalette, setSavingPalette] = useState(false);
  const [savingGa4, setSavingGa4] = useState(false);
  const [testingGa4, setTestingGa4] = useState(false);
  const [paletteSaved, setPaletteSaved] = useState(false);
  const [ga4Msg, setGa4Msg] = useState<{ kind: "ok" | "err"; text: string } | null>(
    null
  );

  useEffect(() => {
    setPalette(resolveThemePalette(brand.themePalette));
  }, [brand.themePalette]);

  useEffect(() => {
    setGa4Id(
      brand.analytics?.ga4MeasurementId === ""
        ? ""
        : brand.analytics?.ga4MeasurementId ?? DEFAULT_GA4_MEASUREMENT_ID
    );
  }, [brand.analytics?.ga4MeasurementId]);

  const applyPreset = (presetKey: keyof typeof THEME_PALETTE_PRESETS) => {
    setPalette({ ...THEME_PALETTE_PRESETS[presetKey].palette });
    setPaletteSaved(false);
  };

  const handleColorChange = (
    field: keyof Omit<ThemePaletteConfig, "preset">,
    value: string
  ) => {
    setPalette((prev) => ({
      ...prev,
      preset: "personalizada",
      [field]: value.toUpperCase(),
    }));
    setPaletteSaved(false);
  };

  const handleSavePalette = async () => {
    setSavingPalette(true);
    setPaletteSaved(false);
    const nextDecor =
      palette.preset === "ano_novo"
        ? "ano_novo"
        : palette.preset === "natal"
          ? "natal"
          : palette.preset === "oficial" || palette.preset === "pascoa"
            ? "nenhum"
            : brand.seasonalDecor;
    await onUpdateBrand({
      ...brand,
      themePalette: palette,
      seasonalDecor: nextDecor,
      christmasTheme: nextDecor === "natal",
    });
    setSavingPalette(false);
    setPaletteSaved(true);
  };

  const handleSaveGa4 = async (e: React.FormEvent) => {
    e.preventDefault();
    setGa4Msg(null);
    const extracted = extractGa4MeasurementId(ga4Id);
    if (extracted && !/^G-[A-Z0-9]{6,20}$/.test(extracted)) {
      setGa4Msg({
        kind: "err",
        text: "Formato inválido. Cole o código G-XXXXXXXXXX (ou a tag HTML do Google que eu extraio o ID automaticamente).",
      });
      return;
    }
    setGa4Id(extracted);
    setSavingGa4(true);
    await onUpdateBrand({
      ...brand,
      analytics: { ga4MeasurementId: extracted },
    });
    setSavingGa4(false);
    setGa4Msg({
      kind: "ok",
      text: extracted
        ? `Google Analytics (${extracted}) salvo e ativo no site e aplicativo! Não precisa colar a tag HTML manualmente.`
        : "Google Analytics desativado. O contador interno de visualizações continua ativo.",
    });
  };

  const handleTestGa4 = () => {
    setTestingGa4(true);
    const extracted = extractGa4MeasurementId(ga4Id);
    if (!/^G-[A-Z0-9]{6,20}$/.test(extracted)) {
      setGa4Msg({
        kind: "err",
        text: "Digite e salve um código válido (ex.: G-1J8ZR8NT4J) antes de testar.",
      });
      setTestingGa4(false);
      return;
    }

    const scriptLoaded = Boolean(
      document.querySelector(
        `script[src*="googletagmanager.com/gtag/js?id=${encodeURIComponent(extracted)}"]`
      )
    );
    const win = window as unknown as {
      dataLayer?: unknown[];
      gtag?: (...args: unknown[]) => void;
    };
    const hasGtag = typeof win.gtag === "function" && Array.isArray(win.dataLayer);
    const consent = readCookieConsent();

    if (!scriptLoaded || !hasGtag) {
      setGa4Msg({
        kind: "err",
        text: `A tag ${extracted} ainda não foi carregada nesta aba. Clique em "Salvar Google Analytics" primeiro e teste novamente.`,
      });
      setTestingGa4(false);
      return;
    }

    win.gtag?.("event", "neubas_admin_tag_test", {
      send_to: extracted,
      debug_source: "admin_panel",
    });

    const consentNote =
      consent === "accepted"
        ? "Cookies aceitos neste aparelho — abra 'Relatórios → Tempo real' no Google Analytics que o acesso já aparece em até 30 segundos."
        : "Neste aparelho os cookies de análise ainda não foram aceitos (LGPD). Para ver o seu acesso no Tempo Real do Google, clique em Aceitar cookies no cardzinho do site.";

    setGa4Msg({
      kind: "ok",
      text: `Tag ${extracted} conectada e funcionando! ${consentNote}`,
    });
    setTestingGa4(false);
  };

  return (
    <div className="space-y-4">
      {/* 1. Paleta Oficial & Paletas Sazonais */}
      <section className="rounded-2xl border-[2.5px] border-[#3b1f1c] bg-white p-4 sm:p-5 shadow-neubas-sm space-y-4">
        <div>
          <p className="text-[11px] font-bold text-[#5A2A45] inline-flex items-center gap-1.5">
            <Palette className="w-3.5 h-3.5" />
            <span>Identidade visual editável</span>
          </p>
          <h3 className="font-display font-extrabold text-lg text-[#3b1f1c]">
            Paleta Oficial Neubas e Paletas Sazonais
          </h3>
          <p className="text-xs text-[#3b1f1c]/75 mt-0.5 leading-relaxed">
            Alterne entre as paletas sazonais (Ano Novo, Natal ou Páscoa), a paleta oficial fixa da Neubas ou ajuste cada cor manualmente. Ao salvar, cores e enfeites atualizam no site e no aplicativo.
          </p>
        </div>

        {/* Presets */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {(
            Object.keys(THEME_PALETTE_PRESETS) as (keyof typeof THEME_PALETTE_PRESETS)[]
          ).map((key) => {
            const preset = THEME_PALETTE_PRESETS[key];
            const isSelected = palette.preset === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => applyPreset(key)}
                className={`text-left rounded-xl p-3 border-2 transition-all ${
                  isSelected
                    ? "border-[#3b1f1c] bg-[#FAF7F5] shadow-neubas-sm"
                    : "border-[#E7DCD6] bg-white hover:border-[#3b1f1c]/50"
                }`}
              >
                <div className="flex items-center gap-1.5 mb-2">
                  {[
                    preset.palette.primary,
                    preset.palette.secondary,
                    preset.palette.accent,
                    preset.palette.ink,
                  ].map((hex) => (
                    <span
                      key={hex}
                      className="w-5 h-5 rounded-full border border-black/15"
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
                <p className="font-display font-extrabold text-xs text-[#3b1f1c]">
                  {preset.label}
                </p>
                <p className="text-[11px] text-[#3b1f1c]/70 mt-0.5 leading-snug">
                  {preset.description}
                </p>
              </button>
            );
          })}
        </div>

        {/* Fine Color Pickers */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          {COLOR_FIELDS.map((field) => (
            <label
              key={field.key}
              className="rounded-xl border border-[#E7DCD6] bg-[#FAF7F5] p-2.5 flex items-center gap-2.5 cursor-pointer"
            >
              <input
                type="color"
                value={palette[field.key]}
                onChange={(e) => handleColorChange(field.key, e.target.value)}
                className="w-9 h-9 rounded-lg border border-[#3b1f1c]/20 cursor-pointer shrink-0 bg-transparent"
              />
              <div className="min-w-0 flex-1">
                <span className="block text-xs font-bold text-[#3b1f1c] truncate">
                  {field.label}
                </span>
                <span className="block text-[10px] text-[#3b1f1c]/65 truncate">
                  {field.hint}
                </span>
                <span className="block text-[10px] font-mono font-bold text-[#3b1f1c]/80">
                  {palette[field.key]}
                </span>
              </div>
            </label>
          ))}
        </div>

        {/* Live Mini Preview */}
        <div
          className="rounded-xl border-2 p-4 space-y-2.5"
          style={{
            backgroundColor: palette.surface,
            borderColor: palette.primary,
            color: palette.ink,
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span
                className="text-[10px] font-bold uppercase tracking-widest"
                style={{ color: palette.accent }}
              >
                Prévia ao vivo · Neubas
              </span>
              <h4 className="font-display font-extrabold text-base">
                Cookie Artesanal da Fornada
              </h4>
            </div>
            <span
              className="font-display font-extrabold text-base tabular-nums"
              style={{ color: palette.primary }}
            >
              R$ 18,00
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            <span
              className="px-3 py-1.5 rounded-lg text-xs font-bold text-white"
              style={{ backgroundColor: palette.primary }}
            >
              Botão Principal
            </span>
            <span
              className="px-3 py-1.5 rounded-lg text-xs font-bold text-white"
              style={{ backgroundColor: palette.secondary }}
            >
              Destaque Secundário
            </span>
            <span
              className="px-3 py-1.5 rounded-lg text-xs font-bold border"
              style={{
                backgroundColor: palette.softSurface,
                borderColor: palette.accent,
                color: palette.ink,
              }}
            >
              Cartão suave
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleSavePalette}
            disabled={savingPalette}
            className="min-h-[44px] px-4 rounded-xl bg-[#B81D38] hover:bg-[#99172E] text-white border-2 border-[#3b1f1c] shadow-neubas-sm active-press text-xs font-bold"
          >
            {savingPalette ? "Aplicando paleta..." : "Salvar paleta no site e app"}
          </button>

          {paletteSaved && (
            <span className="text-xs font-bold text-[#1E5631] inline-flex items-center gap-1">
              <CheckCircle2 className="w-4 h-4" />
              <span>Paleta salva e aplicada!</span>
            </span>
          )}
        </div>
      </section>

      {/* 2. Google Analytics 4 (GA4) */}
      <section className="rounded-2xl border-[2.5px] border-[#3b1f1c] bg-white p-4 sm:p-5 shadow-neubas-sm space-y-3">
        <div>
          <p className="text-[11px] font-bold text-[#1E5631] inline-flex items-center gap-1.5">
            <BarChart3 className="w-3.5 h-3.5" />
            <span>Métricas e acessos</span>
          </p>
          <h3 className="font-display font-extrabold text-lg text-[#3b1f1c]">
            Google Analytics 4 (GA4)
          </h3>
          <p className="text-xs text-[#3b1f1c]/75 mt-0.5 leading-relaxed">
            No Google Analytics 4, configure o fluxo como <strong>Web (Site)</strong> para{" "}
            <strong className="font-mono">www.neubas.com.br</strong> e cole abaixo apenas o{" "}
            <strong>ID de Métrica (G-XXXXXXXXXX)</strong> — você não precisa colar a tag HTML manualmente, pois o site já instala o código oficial do Google com aviso de cookies (LGPD). Esse único código já mede site e app instalado.
          </p>
        </div>

        <form onSubmit={handleSaveGa4} className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={ga4Id}
            onChange={(e) => setGa4Id(e.target.value)}
            placeholder="Ex.: G-1J8ZR8NT4J"
            className="flex-1 min-h-[44px] rounded-xl border-2 border-[#3b1f1c] bg-[#FAF7F7] px-3 text-sm font-mono uppercase"
          />
          <button
            type="submit"
            disabled={savingGa4}
            className="min-h-[44px] px-4 rounded-xl bg-[#1E5631] hover:bg-[#174627] text-white border-2 border-[#3b1f1c] shadow-neubas-sm active-press text-xs font-bold whitespace-nowrap"
          >
            {savingGa4 ? "Salvando..." : "Salvar Google Analytics"}
          </button>
          <button
            type="button"
            disabled={testingGa4}
            onClick={handleTestGa4}
            className="min-h-[44px] px-4 rounded-xl bg-white hover:bg-[#FAF7F5] text-[#3b1f1c] border-2 border-[#3b1f1c] active-press text-xs font-bold whitespace-nowrap"
          >
            {testingGa4 ? "Testando..." : "Testar tag agora"}
          </button>
        </form>

        {ga4Msg && (
          <p
            className={`text-xs font-bold leading-relaxed ${
              ga4Msg.kind === "ok" ? "text-[#1E5631]" : "text-[#B81D38]"
            }`}
          >
            {ga4Msg.text}
          </p>
        )}
      </section>
    </div>
  );
}
