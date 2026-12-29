import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  ChevronRight,
  ExternalLink,
  KeyRound,
  LogOut,
  Mail,
  MessageCircle,
  PackageCheck,
  RefreshCcw,
  Search,
  Send,
  ShieldCheck,
  Star,
  Truck,
  User,
} from "lucide-react";
import type { User as FirebaseUser } from "firebase/auth";
import { useEffect, useState } from "react";
import {
  buildWhatsAppUrl,
  formatBRL,
  resolveGoogleReviewUrl,
} from "../config/neubasConfig";
import {
  FIREBASE_AUTHORIZED_DOMAINS_URL,
  getCurrentAuthHost,
  isEmbeddedInAppBrowser,
} from "../firebase";
import {
  loginAdminSession,
  trackOrderByCode,
  type TrackedOrderStatus,
} from "../services/neonApi";
import {
  submitContactMessage,
  submitNewsletterEmail,
} from "../services/sheetsApi";
import type {
  AccountSubPage,
  CustomerProfile,
  OrderRecord,
  OrderStatus,
  ShippingConfig,
} from "../types/neubas";
import {
  DELIVERY_ETA_LABEL,
  formatDateYmdPtBr,
  getDeliveryScheduleSummaryText,
  getNewYearOrderPhase,
} from "../utils/deliverySchedule";
import {
  MIN_ORDER_FOR_DELIVERY,
  resolveShippingConfig,
} from "../utils/shippingZones";
import { PWAInstallButton } from "./PWAInstallButton";

const TRACKING_STEPS: { id: OrderStatus; label: string }[] = [
  { id: "agendado", label: "Agendado" },
  { id: "em_preparo", label: "Em preparo" },
  { id: "saiu_entrega", label: "Saiu p/ entrega" },
  { id: "entregue", label: "Entregue" },
];

function getTrackingStepIndex(status?: OrderStatus): number {
  switch (status) {
    case "entregue":
      return 3;
    case "saiu_entrega":
      return 2;
    case "em_preparo":
      return 1;
    case "agendado":
    case "novo":
    default:
      return 0;
  }
}

function getOrderStatusLabel(status?: OrderStatus): string {
  switch (status) {
    case "agendado":
      return "Agendado";
    case "em_preparo":
      return "Em preparo";
    case "saiu_entrega":
      return `Saiu para entrega (${DELIVERY_ETA_LABEL})`;
    case "entregue":
      return "Entregue";
    case "cancelado":
      return "Cancelado";
    default:
      return "Pedido recebido";
  }
}

interface NewsletterCardProps {
  onToast?: (msg: string) => void;
}

export function NewsletterCard({ onToast }: NewsletterCardProps) {
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = email.trim();
    if (!trimmed || !trimmed.includes("@")) return;
    setSending(true);
    await submitNewsletterEmail(trimmed);
    setSending(false);
    setDone(true);
    setEmail("");
    onToast?.("E-mail cadastrado na lista da fornada!");
  };

  return (
    <section
      aria-label="Newsletter Neubas"
      className="rounded-2xl border border-[#1E5631]/25 bg-gradient-to-br from-[#1E5631] to-[#174627] text-white p-5 shadow-neubas space-y-3"
    >
      <div>
        <p className="text-xs font-bold text-[#F6DA8B]">Clube da Fornada</p>
        <h3 className="font-display font-extrabold text-xl leading-tight text-white">
          Receba os sabores da semana
        </h3>
        <p className="text-xs sm:text-sm text-white/85 mt-1 leading-relaxed">
          Avisamos primeiro quando saem fornadas fresquinhas, doces sazonais e cestas de Natal.
        </p>
      </div>

      {done ? (
        <div className="rounded-xl bg-white text-[#432724] px-3.5 py-2.5 flex items-center gap-2 text-xs font-bold">
          <CheckCircle2 className="w-4 h-4 text-[#1E5631] shrink-0" />
          <span>Pronto! Você já está na lista da fornada da Neubas.</span>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="flex gap-2">
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="seu@email.com"
            aria-label="Seu e-mail para newsletter"
            className="flex-1 min-h-[44px] rounded-xl border border-white/25 bg-white px-3 text-sm text-[#432724] placeholder:text-[#432724]/50"
          />
          <button
            type="submit"
            disabled={sending}
            className="min-h-[44px] px-4 rounded-xl bg-[#C89B3C] hover:bg-[#b5892f] text-white shadow-neubas-sm active-press font-display font-extrabold text-sm whitespace-nowrap shrink-0"
          >
            {sending ? "..." : "Quero"}
          </button>
        </form>
      )}
    </section>
  );
}

interface AccountAndPagesProps {
  customer: CustomerProfile | null;
  orders: OrderRecord[];
  shippingConfig?: ShippingConfig;
  googleReviewUrl?: string;
  initialTrackCode?: string;
  isStaffAuthenticated: boolean;
  firebaseUser?: FirebaseUser | null;
  isFirebaseAdmin?: boolean;
  onGoogleSignIn?: () => Promise<{
    ok: boolean;
    error?: string;
    needsAuthorizedDomain?: boolean;
    hostname?: string;
  }>;
  onGoogleAdminSignIn?: () => Promise<{
    ok: boolean;
    error?: string;
    needsAuthorizedDomain?: boolean;
    hostname?: string;
  }>;
  onGoogleSignOut?: () => Promise<void>;
  onSaveCustomer: (profile: CustomerProfile) => void;
  onLogoutCustomer: () => void;
  onStaffAuthenticated: () => void;
  onOpenAdmin: () => void;
  onLogoutStaff: () => void;
  onToast: (msg: string) => void;
}

export function AccountAndPages({
  customer,
  orders,
  shippingConfig,
  googleReviewUrl,
  initialTrackCode,
  isStaffAuthenticated,
  firebaseUser,
  isFirebaseAdmin,
  onGoogleSignIn,
  onGoogleAdminSignIn,
  onGoogleSignOut,
  onSaveCustomer,
  onLogoutCustomer,
  onStaffAuthenticated,
  onOpenAdmin,
  onLogoutStaff,
  onToast,
}: AccountAndPagesProps) {
  const resolvedShipping = resolveShippingConfig(shippingConfig);
  const activeGoogleReviewUrl = resolveGoogleReviewUrl(googleReviewUrl);
  const [subPage, setSubPage] = useState<AccountSubPage>("main");
  const [editingProfile, setEditingProfile] = useState(!customer);
  const [googleBusy, setGoogleBusy] = useState<"customer" | "admin" | null>(null);
  const [googleError, setGoogleError] = useState<{
    message: string;
    needsAuthorizedDomain?: boolean;
    scope: "customer" | "admin";
  } | null>(null);
  const [profileForm, setProfileForm] = useState<CustomerProfile>(
    customer ?? {
      name: "",
      email: "",
      whatsapp: "",
      cep: "",
      number: "",
      address: "",
    }
  );

  const triggerGoogleLogin = (scope: "customer" | "admin") => {
    const fn = scope === "admin" ? onGoogleAdminSignIn : onGoogleSignIn;
    if (!fn) return;
    setGoogleError(null);
    setGoogleBusy(scope);
    void fn().then((res) => {
      setGoogleBusy(null);
      if (res && !res.ok && res.error) {
        setGoogleError({
          message: res.error,
          needsAuthorizedDomain: res.needsAuthorizedDomain,
          scope,
        });
      }
    });
  };

  // Staff SHA-256 access form
  const [showStaffBox, setShowStaffBox] = useState(false);
  const [staffCode, setStaffCode] = useState("");
  const [staffError, setStaffError] = useState("");
  const [verifyingStaff, setVerifyingStaff] = useState(false);

  // Contact form
  const [contactName, setContactName] = useState(customer?.name ?? "");
  const [contactInfo, setContactInfo] = useState(customer?.whatsapp || customer?.email || "");
  const [contactSubject, setContactSubject] = useState("Encomenda especial");
  const [contactMessage, setContactMessage] = useState("");
  const [sendingContact, setSendingContact] = useState(false);
  const [contactSent, setContactSent] = useState(false);

  // Live In-App Order Tracking by code
  const [trackCodeInput, setTrackCodeInput] = useState(
    initialTrackCode || orders[0]?.code || ""
  );
  const [trackingBusy, setTrackingBusy] = useState(false);
  const [trackingError, setTrackingError] = useState("");
  const [trackedResult, setTrackedResult] = useState<TrackedOrderStatus | null>(null);
  const [liveStatusByCode, setLiveStatusByCode] = useState<
    Record<string, OrderStatus>
  >({});

  const handleTrackOrder = async (codeOverride?: string) => {
    const query = (codeOverride ?? trackCodeInput).trim();
    if (!query) {
      setTrackingError("Digite o código do pedido (ex.: NB12345).");
      return;
    }
    setTrackingBusy(true);
    setTrackingError("");
    const res = await trackOrderByCode(query);
    setTrackingBusy(false);
    if (!res.ok || !res.tracking) {
      setTrackedResult(null);
      setTrackingError(res.error || "Pedido não encontrado.");
      return;
    }
    setTrackedResult(res.tracking);
    setLiveStatusByCode((prev) => ({
      ...prev,
      [res.tracking!.code]: res.tracking!.orderStatus,
    }));
  };

  useEffect(() => {
    if (!initialTrackCode) return;
    setTrackCodeInput(initialTrackCode);
    void handleTrackOrder(initialTrackCode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialTrackCode]);

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    if (!profileForm.name.trim() || !profileForm.email.trim()) return;
    onSaveCustomer({
      name: profileForm.name.trim(),
      email: profileForm.email.trim(),
      whatsapp: profileForm.whatsapp.trim(),
      cep: profileForm.cep.trim(),
      number: profileForm.number.trim(),
      address: profileForm.address.trim(),
    });
    setEditingProfile(false);
    onToast("Dados salvos para agilizar seu checkout!");
  };

  const handleVerifyStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setStaffError("");
    setVerifyingStaff(true);
    const result = await loginAdminSession(staffCode);
    setVerifyingStaff(false);

    if (result.ok) {
      setStaffCode("");
      onStaffAuthenticated();
      onOpenAdmin();
    } else if (result.lockedSeconds) {
      setStaffError(
        `Muitas tentativas. Aguarde ${result.lockedSeconds}s para tentar novamente.`
      );
    } else {
      setStaffError(
        result.error || "Código não reconhecido. Confira com a equipe Neubas."
      );
    }
  };

  const handleSendContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contactName.trim() || !contactMessage.trim()) return;
    setSendingContact(true);
    await submitContactMessage({
      name: contactName.trim(),
      contact: contactInfo.trim(),
      subject: contactSubject,
      message: contactMessage.trim(),
      createdAt: new Date().toISOString(),
    });
    setSendingContact(false);
    setContactSent(true);
    setContactMessage("");
    onToast("Mensagem enviada para a cozinha da Neubas!");
  };

  if (subPage === "entregas") {
    return (
      <div className="max-w-3xl mx-auto pb-6 space-y-4">
        <button
          type="button"
          onClick={() => setSubPage("main")}
          className="min-h-[42px] px-3 rounded-xl bg-white border-2 border-[#3b1f1c] shadow-neubas-sm active-press text-xs font-bold inline-flex items-center gap-1.5"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Voltar para Conta</span>
        </button>

        <header>
          <p className="text-xs font-medium text-[#5A2A45]">Informações</p>
          <h2 className="font-display font-extrabold text-2xl text-[#3b1f1c]">
            Entregas e prazos
          </h2>
        </header>

        <div className="space-y-3 text-sm text-[#3b1f1c]/85">
          <section className="rounded-2xl border border-[#E7DCD6] bg-white p-4 shadow-neubas-sm space-y-1.5">
            <h3 className="font-display font-extrabold text-base text-[#432724]">
              Retirada grátis &amp; Entregas em Pinheiros - ES
            </h3>
            <p className="leading-relaxed font-semibold text-[#1B2A4A]">
              {getDeliveryScheduleSummaryText(
                formatBRL(resolvedShipping.pinheirosFee)
              )}
            </p>
            <p className="leading-relaxed">
              Todas as encomendas são feitas <strong>por agendamento</strong>. Na semana (segunda a sexta), a retirada grátis acontece à noite (após 18h); nos fins de semana, sábado após 13h30 e domingo o dia inteiro.
            </p>
          </section>

          <section className="rounded-2xl border border-[#C89B3C]/40 bg-[#FBF9F4] p-4 shadow-neubas-sm space-y-2.5">
            <h3 className="font-display font-extrabold text-base text-[#1B2A4A]">
              Resumo dos horários e taxas
            </h3>
            <ul className="space-y-2 text-sm text-[#432724]/90">
              {getNewYearOrderPhase() !== "normal" && (
                <li>
                  <strong>Retirada especial de Ano Novo (Grátis):</strong> Dia <strong>31/12, das 9h às 19h30</strong>, em Pinheiros - ES{" "}
                  {getNewYearOrderPhase() === "open"
                    ? "(encomendas por agendamento até 30/12, às 8h da manhã)."
                    : "(encomendas de Ano Novo encerradas)."}
                </li>
              )}
              <li>
                <strong>Retirada na loja (Grátis):</strong> Seg–Sex após as 18h, Sábado após as 13h30 e Domingo o dia todo (sempre por agendamento).
              </li>
              <li>
                <strong>Entrega em Pinheiros ({formatBRL(resolvedShipping.pinheirosFee)}):</strong> Liberada apenas para pedidos a partir de <strong>{formatBRL(MIN_ORDER_FOR_DELIVERY)}</strong>, à noite ou no fim de semana · Prazo de <strong>{DELIVERY_ETA_LABEL}</strong>.
              </li>
              <li>
                <strong>Compra presencial (Grátis):</strong> Na semana geralmente à noite e no fim de semana o dia todo — confira o mapa em <strong>Onde estaremos na próxima vez</strong> na página inicial.
              </li>
              <li>
                <strong>Agendamentos futuros:</strong> Você pode agendar para qualquer data futura e acompanhar tudo pelo rastreio do app (status <strong>Agendado → Em preparo → Saiu para entrega → Entregue</strong>).
              </li>
              <li>
                <strong>Outras cidades:</strong>{" "}
                {resolvedShipping.correiosEnabled
                  ? "Enviamos pelos Correios (PAC, SEDEX e SEDEX 12 para Vitória) com os valores calculados no seu CEP."
                  : "Combinamos o frete pelo WhatsApp após finalizar o pedido para buscar a opção mais em conta até você."}
              </li>
              <li>
                Todas as assinaturas do <strong>Club Neubas</strong> têm frete grátis garantido.
              </li>
            </ul>
          </section>

          <section className="rounded-2xl border border-[#E7DCD6] bg-white p-4 shadow-neubas-sm space-y-1.5">
            <h3 className="font-display font-extrabold text-base text-[#432724]">
              Conservação dos doces
            </h3>
            <p className="leading-relaxed">
              Cookies ficam perfeitos aquecidos por 15 segundos no micro-ondas ou 3 minutos na airfryer. Sobremesas de colher, leite fresco e saladas de fruta devem ser mantidos refrigerados.
            </p>
          </section>
        </div>
      </div>
    );
  }

  if (subPage === "trocas") {
    return (
      <div className="max-w-3xl mx-auto pb-6 space-y-4">
        <button
          type="button"
          onClick={() => setSubPage("main")}
          className="min-h-[42px] px-3 rounded-xl bg-white border-2 border-[#3b1f1c] shadow-neubas-sm active-press text-xs font-bold inline-flex items-center gap-1.5"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Voltar para Conta</span>
        </button>

        <header>
          <p className="text-xs font-medium text-[#5A2A45]">Garantia artesanal</p>
          <h2 className="font-display font-extrabold text-2xl text-[#3b1f1c]">
            Trocas e cuidados
          </h2>
        </header>

        <div className="space-y-3 text-sm text-[#3b1f1c]/85">
          <section className="rounded-2xl border-[2.5px] border-[#3b1f1c] bg-white p-4 shadow-neubas-sm space-y-2">
            <h3 className="font-display font-extrabold text-base text-[#3b1f1c]">
              Chegou algo avariado ou fora do combinado?
            </h3>
            <p className="leading-relaxed">
              Como nossos doces são frescos e perecíveis, não realizamos trocas por mudança de sabor após a entrega. Porém, se qualquer item chegar danificado no transporte ou diferente do pedido, resolvemos imediatamente com reenvio ou reembolso integral.
            </p>
            <p className="leading-relaxed">
              Basta nos chamar em até 24 horas após o recebimento com o código do pedido (ex.: NB12345) e uma foto da embalagem.
            </p>
          </section>

          <a
            href={buildWhatsAppUrl("Olá Neubas! Preciso de ajuda com uma troca ou pedido.")}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full min-h-[48px] px-4 py-3 rounded-2xl bg-[#B3243F] text-[#FBF1DE] border-[2.5px] border-[#3b1f1c] shadow-neubas active-press font-display font-extrabold text-sm flex items-center justify-center gap-2"
          >
            <MessageCircle className="w-4 h-4" />
            <span>Resolver rápido pelo WhatsApp</span>
          </a>
        </div>
      </div>
    );
  }

  if (subPage === "contato") {
    return (
      <div className="max-w-3xl mx-auto pb-6 space-y-4">
        <button
          type="button"
          onClick={() => {
            setSubPage("main");
            setContactSent(false);
          }}
          className="min-h-[42px] px-3 rounded-xl bg-white border-2 border-[#3b1f1c] shadow-neubas-sm active-press text-xs font-bold inline-flex items-center gap-1.5"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Voltar para Conta</span>
        </button>

        <header>
          <p className="text-xs font-medium text-[#5A2A45]">Atendimento Neubas</p>
          <h2 className="font-display font-extrabold text-2xl text-[#3b1f1c]">
            Fale com a gente
          </h2>
          <p className="text-sm text-[#3b1f1c]/75 mt-1">
            Dúvidas, festas, lembranças corporativas ou elogios? Mande seu recado aqui.
          </p>
        </header>

        {contactSent ? (
          <div className="rounded-2xl border-[2.5px] border-[#3b1f1c] bg-white p-5 text-center shadow-neubas space-y-3">
            <div className="w-12 h-12 rounded-full bg-[#A9C93A] border-2 border-[#3b1f1c] flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6 text-[#3b1f1c]" />
            </div>
            <h3 className="font-display font-extrabold text-lg text-[#3b1f1c]">
              Mensagem recebida!
            </h3>
            <p className="text-xs text-[#3b1f1c]/80 leading-relaxed">
              Registramos seu recado no nosso atendimento e responderemos rapidinho.
            </p>
            <button
              type="button"
              onClick={() => setContactSent(false)}
              className="min-h-[44px] px-4 rounded-xl bg-[#FBF1DE] border-2 border-[#3b1f1c] text-xs font-bold"
            >
              Enviar outra mensagem
            </button>
          </div>
        ) : (
          <form
            onSubmit={handleSendContact}
            className="rounded-2xl border-[2.5px] border-[#3b1f1c] bg-white p-4 shadow-neubas space-y-3"
          >
            <div>
              <label className="block text-xs font-bold mb-1">Seu nome</label>
              <input
                type="text"
                required
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
                placeholder="Como podemos te chamar?"
                className="w-full min-h-[44px] rounded-xl border-2 border-[#3b1f1c] bg-[#FBF1DE]/50 px-3 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold mb-1">WhatsApp ou E-mail</label>
              <input
                type="text"
                required
                value={contactInfo}
                onChange={(e) => setContactInfo(e.target.value)}
                placeholder="(27) 99999-9999 ou seu@email.com"
                className="w-full min-h-[44px] rounded-xl border-2 border-[#3b1f1c] bg-[#FBF1DE]/50 px-3 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold mb-1">Assunto</label>
              <select
                value={contactSubject}
                onChange={(e) => setContactSubject(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border-2 border-[#3b1f1c] bg-[#FBF1DE]/50 px-3 text-sm font-medium"
              >
                <option value="Encomenda especial">Encomenda especial / Festas</option>
                <option value="Club Neubas">Dúvida sobre o Club Neubas</option>
                <option value="Pedido em andamento">Pedido em andamento</option>
                <option value="Outro assunto">Outro assunto</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold mb-1">Mensagem</label>
              <textarea
                rows={4}
                required
                value={contactMessage}
                onChange={(e) => setContactMessage(e.target.value)}
                placeholder="Conte para a gente como podemos adoçar o seu dia..."
                className="w-full rounded-xl border-2 border-[#3b1f1c] bg-[#FBF1DE]/50 px-3 py-2.5 text-sm resize-none"
              />
            </div>

            <button
              type="submit"
              disabled={sendingContact}
              className="w-full min-h-[48px] px-4 rounded-xl bg-[#B3243F] hover:bg-[#9c1d35] text-[#FBF1DE] border-2 border-[#3b1f1c] shadow-neubas-sm active-press font-display font-extrabold text-sm flex items-center justify-center gap-2"
            >
              <Send className="w-4 h-4" />
              <span>{sendingContact ? "Enviando..." : "Enviar mensagem"}</span>
            </button>
          </form>
        )}
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto pb-6 space-y-5">
      <header>
        <p className="text-xs font-medium text-[#5A2A45]">Seu espaço na Neubas</p>
        <h2 className="font-display font-extrabold text-[26px] sm:text-3xl leading-tight text-[#3b1f1c]">
          Minha Conta
        </h2>
      </header>

      {/* Google Sign-In Cloud Account Sync (Firebase Auth) */}
      <section className="rounded-2xl border border-[#1E5631]/25 bg-[#F2F8F4] p-4 shadow-neubas-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          {firebaseUser?.photoURL ? (
            <img
              src={firebaseUser.photoURL}
              alt={firebaseUser.displayName || "Conta Google"}
              referrerPolicy="no-referrer"
              className="w-11 h-11 rounded-full border-2 border-[#1E5631] object-cover shrink-0"
            />
          ) : (
            <div className="w-11 h-11 rounded-full bg-white border border-[#1E5631]/30 flex items-center justify-center shrink-0">
              <User className="w-5 h-5 text-[#1E5631]" />
            </div>
          )}
          <div className="min-w-0">
            <h3 className="font-display font-extrabold text-sm sm:text-base text-[#432724] truncate">
              {firebaseUser
                ? firebaseUser.displayName || "Conta Google conectada"
                : "Sincronize sua conta com o Google"}
            </h3>
            <p className="text-xs text-[#432724]/75 truncate">
              {firebaseUser
                ? `${firebaseUser.email ?? ""}${isFirebaseAdmin ? " · Admin" : " · Pedidos salvos na nuvem"}`
                : "Salve seu endereço e acompanhe seus pedidos no celular e computador"}
            </p>
          </div>
        </div>

        {firebaseUser ? (
          <button
            type="button"
            onClick={() => onGoogleSignOut?.()}
            className="min-h-[42px] px-3.5 rounded-xl bg-white border border-[#D8C9C1] text-xs font-bold text-[#B81D38] inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 active-press"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sair do Google</span>
          </button>
        ) : (
          <button
            type="button"
            disabled={googleBusy !== null}
            onClick={() => triggerGoogleLogin("customer")}
            className="min-h-[44px] px-4 rounded-xl bg-white hover:bg-[#FDFBF8] disabled:opacity-60 border border-[#D8C9C1] shadow-neubas-sm text-xs sm:text-sm font-extrabold text-[#432724] inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 active-press"
          >
            <span>
              {googleBusy === "customer" ? "Abrindo Google..." : "Entrar com Google"}
            </span>
          </button>
        )}
      </section>

      {googleError?.scope === "customer" && (
        <div className="rounded-xl border border-[#B81D38]/35 bg-[#FFF5F5] p-3 text-xs font-medium text-[#B81D38] leading-relaxed space-y-2">
          <p>{googleError.message}</p>
          {googleError.needsAuthorizedDomain && getCurrentAuthHost() && (
            <a
              href={FIREBASE_AUTHORIZED_DOMAINS_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#B81D38] text-white font-bold text-[11px]"
            >
              <span>Autorizar "{getCurrentAuthHost()}" no Firebase Console</span>
            </a>
          )}
        </div>
      )}

      {/* Client Simple Login / Saved Checkout Data */}
      <section className="rounded-2xl border-[2.5px] border-[#3b1f1c] bg-white p-4 shadow-neubas space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-[#FAF7F7] border-2 border-[#3b1f1c] flex items-center justify-center shrink-0">
              <User className="w-5 h-5 text-[#B3243F]" />
            </div>
            <div>
              <h3 className="font-display font-extrabold text-base text-[#3b1f1c]">
                {customer ? `Olá, ${customer.name.split(" ")[0]}!` : "Seus dados de entrega"}
              </h3>
              <p className="text-xs text-[#3b1f1c]/70">
                {customer
                  ? customer.email
                  : "Salve seus dados para preencher o checkout automaticamente"}
              </p>
            </div>
          </div>

          {customer && !editingProfile && (
            <button
              type="button"
              onClick={() => {
                setProfileForm(customer);
                setEditingProfile(true);
              }}
              className="min-h-[38px] px-3 rounded-xl bg-white border-2 border-[#3b1f1c] text-xs font-bold active-press"
            >
              Editar
            </button>
          )}
        </div>

        {editingProfile ? (
          <form onSubmit={handleSaveProfile} className="space-y-2.5 pt-1">
            <input
              type="text"
              required
              value={profileForm.name}
              onChange={(e) => setProfileForm({ ...profileForm, name: e.target.value })}
              placeholder="Nome completo"
              className="w-full min-h-[44px] rounded-xl border-2 border-[#3b1f1c] bg-[#FAF7F7] px-3 text-sm"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="email"
                required
                value={profileForm.email}
                onChange={(e) => setProfileForm({ ...profileForm, email: e.target.value })}
                placeholder="E-mail"
                className="w-full min-h-[44px] rounded-xl border-2 border-[#3b1f1c] bg-[#FAF7F7] px-3 text-sm"
              />
              <input
                type="tel"
                value={profileForm.whatsapp}
                onChange={(e) =>
                  setProfileForm({ ...profileForm, whatsapp: e.target.value })
                }
                placeholder="WhatsApp"
                className="w-full min-h-[44px] rounded-xl border-2 border-[#3b1f1c] bg-[#FAF7F7] px-3 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <input
                type="text"
                value={profileForm.cep}
                onChange={(e) => setProfileForm({ ...profileForm, cep: e.target.value })}
                placeholder="CEP"
                className="w-full min-h-[44px] rounded-xl border-2 border-[#3b1f1c] bg-[#FAF7F7] px-3 text-sm"
              />
              <input
                type="text"
                value={profileForm.number}
                onChange={(e) => setProfileForm({ ...profileForm, number: e.target.value })}
                placeholder="Número / Apto"
                className="w-full min-h-[44px] rounded-xl border-2 border-[#3b1f1c] bg-[#FAF7F7] px-3 text-sm"
              />
            </div>
            <input
              type="text"
              value={profileForm.address}
              onChange={(e) => setProfileForm({ ...profileForm, address: e.target.value })}
              placeholder="Endereço (rua, bairro)"
              className="w-full min-h-[44px] rounded-xl border-2 border-[#3b1f1c] bg-[#FAF7F7] px-3 text-sm"
            />

            <div className="flex gap-2 pt-1">
              <button
                type="submit"
                className="flex-1 min-h-[46px] rounded-xl bg-[#B3243F] text-white border-2 border-[#3b1f1c] shadow-neubas-sm active-press font-display font-extrabold text-sm"
              >
                Salvar meus dados
              </button>
              {customer && (
                <button
                  type="button"
                  onClick={() => setEditingProfile(false)}
                  className="min-h-[46px] px-4 rounded-xl bg-white border-2 border-[#3b1f1c] text-xs font-bold"
                >
                  Cancelar
                </button>
              )}
            </div>
          </form>
        ) : (
          customer && (
            <div className="space-y-2.5">
              <div className="rounded-xl bg-[#FAF7F7] border border-[#3b1f1c]/20 p-3 text-xs text-[#3b1f1c]/85 space-y-1">
                {customer.whatsapp && <p>WhatsApp: {customer.whatsapp}</p>}
                {customer.address && (
                  <p>
                    Endereço: {customer.address}
                    {customer.number ? `, nº ${customer.number}` : ""}
                    {customer.cep ? ` · CEP ${customer.cep}` : ""}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  onLogoutCustomer();
                  setProfileForm({
                    name: "",
                    email: "",
                    whatsapp: "",
                    cep: "",
                    number: "",
                    address: "",
                  });
                  setEditingProfile(true);
                }}
                className="text-xs font-bold text-[#B3243F] inline-flex items-center gap-1.5 py-1"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sair desta conta neste aparelho</span>
              </button>
            </div>
          )
        )}
      </section>

      {/* Live In-App Order Tracking by Code */}
      <section className="rounded-2xl border border-[#1E5631]/30 bg-[#F2F8F4] p-4 shadow-neubas-sm space-y-3">
        <div className="flex items-center gap-2">
          <Truck className="w-4 h-4 text-[#1E5631]" />
          <div>
            <h3 className="font-display font-extrabold text-base text-[#432724]">
              Rastrear pedido em tempo real
            </h3>
            <p className="text-xs text-[#432724]/75">
              Digite o código do seu pedido para ver se está agendado, em preparo ou saiu para entrega ({DELIVERY_ETA_LABEL}).
            </p>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleTrackOrder();
          }}
          className="flex gap-2"
        >
          <input
            type="text"
            value={trackCodeInput}
            onChange={(e) => setTrackCodeInput(e.target.value.toUpperCase())}
            placeholder="Ex.: NB12345"
            aria-label="Código do pedido para rastreio"
            className="flex-1 min-h-[44px] rounded-xl border border-[#D8C9C1] bg-white px-3 text-sm font-bold text-[#432724] uppercase tabular-nums"
          />
          <button
            type="submit"
            disabled={trackingBusy}
            className="min-h-[44px] px-4 rounded-xl bg-[#1E5631] hover:bg-[#174627] disabled:opacity-55 text-white font-display font-extrabold text-xs sm:text-sm inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 active-press"
          >
            <Search className="w-4 h-4" />
            <span>{trackingBusy ? "Buscando..." : "Rastrear"}</span>
          </button>
        </form>

        {trackingError && (
          <p className="text-xs font-bold text-[#B81D38]">{trackingError}</p>
        )}

        {trackedResult && (
          <div className="rounded-xl border border-[#E7DCD6] bg-white p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-display font-extrabold text-sm text-[#432724] tabular-nums">
                  {trackedResult.code} · {trackedResult.customerFirstName}
                </p>
                <p className="text-xs font-bold text-[#1E5631]">
                  {getOrderStatusLabel(trackedResult.orderStatus)}
                </p>
              </div>
              <span className="font-display font-extrabold text-sm text-[#B81D38] tabular-nums">
                {formatBRL(trackedResult.total)}
              </span>
            </div>

            {trackedResult.scheduledDate && (
              <p className="text-xs text-[#432724]/85 inline-flex items-center gap-1.5 font-medium">
                <Calendar className="w-3.5 h-3.5 text-[#B81D38] shrink-0" />
                <span>
                  {formatDateYmdPtBr(trackedResult.scheduledDate)}
                  {trackedResult.scheduledWindow
                    ? ` · ${trackedResult.scheduledWindow}`
                    : ""}
                </span>
              </p>
            )}

            {trackedResult.orderStatus === "cancelado" ? (
              <p className="text-xs font-bold text-[#7A6B66]">
                Pedido cancelado
                {trackedResult.cancelReason
                  ? ` — ${trackedResult.cancelReason}`
                  : "."}
              </p>
            ) : (
              <div className="grid grid-cols-4 gap-1.5 pt-1">
                {TRACKING_STEPS.map((step, idx) => {
                  const activeIdx = getTrackingStepIndex(trackedResult.orderStatus);
                  const reached = idx <= activeIdx;
                  const firstStepLabel =
                    idx === 0 && trackedResult.orderStatus === "novo"
                      ? "Recebido"
                      : step.label;
                  return (
                    <div key={step.id} className="space-y-1">
                      <div
                        className={`h-1.5 rounded-full transition-colors ${
                          reached ? "bg-[#1E5631]" : "bg-[#E7DCD6]"
                        }`}
                      />
                      <p
                        className={`text-[10px] leading-tight font-bold ${
                          reached ? "text-[#1E5631]" : "text-[#432724]/45"
                        }`}
                      >
                        {firstStepLabel}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}

            {trackedResult.orderStatus === "entregue" && activeGoogleReviewUrl && (
              <div className="mt-2 rounded-xl border-2 border-[#C89B3C] bg-[#FFFBEB] p-3.5 space-y-2.5">
                <div className="flex items-center gap-1" aria-label="5 estrelas">
                  {[0, 1, 2, 3, 4].map((idx) => (
                    <Star
                      key={idx}
                      className="w-4 h-4 fill-[#C89B3C] text-[#C89B3C]"
                    />
                  ))}
                </div>
                <div className="space-y-0.5">
                  <p className="font-display font-extrabold text-sm text-[#3b1f1c]">
                    Pedido entregue! Conta pra gente o que você achou?
                  </p>
                  <p className="text-xs text-[#3b1f1c]/80 leading-relaxed">
                    Sua avaliação no Google Meu Negócio ajuda muito nossa confeitaria artesanal em Pinheiros!
                  </p>
                </div>
                <a
                  href={activeGoogleReviewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full min-h-[44px] px-4 rounded-xl bg-[#C89B3C] hover:bg-[#B2852C] text-[#3b1f1c] border-2 border-[#3b1f1c] shadow-neubas-sm font-display font-extrabold text-xs sm:text-sm inline-flex items-center justify-center gap-2 active-press"
                >
                  <Star className="w-4 h-4 fill-[#3b1f1c]" />
                  <span>Avaliar a Neubas no Google</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Recent Local Orders with Tracking Stepper */}
      {orders.length > 0 && (
        <section className="rounded-2xl border-[2.5px] border-[#3b1f1c] bg-white p-4 shadow-neubas-sm space-y-2.5">
          <div className="flex items-center gap-2">
            <PackageCheck className="w-4 h-4 text-[#B3243F]" />
            <h3 className="font-display font-extrabold text-base text-[#3b1f1c]">
              Seus últimos pedidos
            </h3>
          </div>
          <div className="space-y-2.5">
            {orders.slice(0, 5).map((ord) => {
              const effectiveStatus =
                liveStatusByCode[ord.code] ?? ord.orderStatus;
              const statusLabel = getOrderStatusLabel(effectiveStatus);
              const statusColor =
                effectiveStatus === "cancelado"
                  ? "text-[#7A6B66]"
                  : effectiveStatus === "entregue" ||
                      effectiveStatus === "saiu_entrega" ||
                      effectiveStatus === "agendado"
                    ? "text-[#1E5631]"
                    : "text-[#B81D38]";
              const activeIdx = getTrackingStepIndex(effectiveStatus);
              return (
                <div
                  key={ord.code}
                  className="rounded-xl bg-white border-2 border-[#3b1f1c] p-3 space-y-2 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-display font-extrabold text-sm text-[#3b1f1c] tabular-nums">
                        {ord.code} · {formatBRL(ord.total)}
                      </p>
                      <p className={`font-bold mt-0.5 ${statusColor}`}>
                        {statusLabel}
                        {effectiveStatus === "cancelado" && ord.cancelReason
                          ? ` · ${ord.cancelReason}`
                          : ""}
                      </p>
                      {ord.scheduledDate && (
                        <p className="text-[#3b1f1c]/80 font-medium mt-0.5">
                          {formatDateYmdPtBr(ord.scheduledDate)}
                          {ord.scheduledWindow ? ` · ${ord.scheduledWindow}` : ""}
                        </p>
                      )}
                      <p className="text-[#3b1f1c]/70 mt-0.5">
                        {ord.payment} · {new Date(ord.createdAt).toLocaleDateString("pt-BR")}
                      </p>
                    </div>
                    <div className="flex flex-col gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setTrackCodeInput(ord.code);
                          void handleTrackOrder(ord.code);
                        }}
                        className="min-h-[34px] px-2.5 rounded-lg bg-[#F2F8F4] border border-[#1E5631]/35 font-bold text-[#1E5631] text-[11px] whitespace-nowrap"
                      >
                        Atualizar status
                      </button>
                      <a
                        href={buildWhatsAppUrl(ord.whatsappSummary)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[34px] px-2.5 rounded-lg bg-[#A9C93A]/40 border-2 border-[#3b1f1c] font-bold text-[#3b1f1c] flex items-center justify-center gap-1 whitespace-nowrap"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>WhatsApp</span>
                      </a>
                    </div>
                  </div>

                  {effectiveStatus !== "cancelado" && (
                    <div className="grid grid-cols-4 gap-1 pt-1">
                      {TRACKING_STEPS.map((step, idx) => {
                        const reached = idx <= activeIdx;
                        const label =
                          idx === 0 && effectiveStatus !== "agendado"
                            ? "Recebido"
                            : step.label;
                        return (
                          <div key={step.id} className="space-y-0.5">
                            <div
                              className={`h-1.5 rounded-full ${
                                reached ? "bg-[#1E5631]" : "bg-[#E7DCD6]"
                              }`}
                            />
                            <p
                              className={`text-[10px] leading-tight font-bold ${
                                reached ? "text-[#1E5631]" : "text-[#432724]/45"
                              }`}
                            >
                              {label}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {effectiveStatus === "entregue" && activeGoogleReviewUrl && (
                    <a
                      href={activeGoogleReviewUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-1.5 w-full min-h-[40px] px-3 rounded-xl bg-[#FFFBEB] hover:bg-[#FEF3C7] border-2 border-[#C89B3C] text-[#3b1f1c] font-extrabold text-xs inline-flex items-center justify-center gap-1.5 active-press"
                    >
                      <Star className="w-4 h-4 fill-[#C89B3C] text-[#C89B3C]" />
                      <span>Gostou do pedido? Avalie a Neubas no Google</span>
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    </a>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Extra Pages Navigation List */}
      <section className="rounded-2xl border-[2.5px] border-[#3b1f1c] bg-white overflow-hidden shadow-neubas">
        <button
          type="button"
          onClick={() => setSubPage("entregas")}
          className="w-full min-h-[58px] px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-[#FBF1DE]/60 transition-colors border-b-2 border-[#3b1f1c]/15"
        >
          <div className="flex items-center gap-3">
            <Truck className="w-5 h-5 text-[#B3243F] shrink-0" />
            <div>
              <div className="font-bold text-sm text-[#3b1f1c]">Entregas e prazos</div>
              <div className="text-xs text-[#3b1f1c]/70">
                Horários de fornada, taxas e conservação
              </div>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-[#3b1f1c]/60 shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => setSubPage("trocas")}
          className="w-full min-h-[58px] px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-[#FBF1DE]/60 transition-colors border-b-2 border-[#3b1f1c]/15"
        >
          <div className="flex items-center gap-3">
            <RefreshCcw className="w-5 h-5 text-[#C98A4B] shrink-0" />
            <div>
              <div className="font-bold text-sm text-[#3b1f1c]">Trocas</div>
              <div className="text-xs text-[#3b1f1c]/70">
                Política de frescor e suporte em caso de avaria
              </div>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-[#3b1f1c]/60 shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => setSubPage("contato")}
          className="w-full min-h-[58px] px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-[#FBF1DE]/60 transition-colors"
        >
          <div className="flex items-center gap-3">
            <Mail className="w-5 h-5 text-[#5A2A45] shrink-0" />
            <div>
              <div className="font-bold text-sm text-[#3b1f1c]">Fale com a gente</div>
              <div className="text-xs text-[#3b1f1c]/70">
                Envie um recado direto para a cozinha Neubas
              </div>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-[#3b1f1c]/60 shrink-0" />
        </button>
      </section>

      {/* Install App CTA on Mobile (auto-hides once installed) */}
      <PWAInstallButton />

      {/* Newsletter */}
      <NewsletterCard onToast={onToast} />

      {/* Staff Access (SHA-256 -> /#/admin) */}
      <section className="rounded-2xl border-2 border-[#3b1f1c] bg-white p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[#5A2A45]" />
            <div>
              <h3 className="font-display font-extrabold text-sm text-[#3b1f1c]">
                Acesso da equipe
              </h3>
              <p className="text-[11px] text-[#3b1f1c]/70">
                Gerenciar cardápio, estoque e pedidos Neubas
              </p>
            </div>
          </div>

          {!isStaffAuthenticated && (
            <button
              type="button"
              onClick={() => setShowStaffBox((v) => !v)}
              className="min-h-[40px] px-3 rounded-xl bg-white border-2 border-[#3b1f1c] text-xs font-bold active-press"
            >
              {showStaffBox ? "Fechar" : "Entrar"}
            </button>
          )}
        </div>

        {isStaffAuthenticated ? (
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onOpenAdmin}
              className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#5A2A45] text-[#FBF1DE] border-2 border-[#3b1f1c] shadow-neubas-sm active-press font-display font-extrabold text-sm"
            >
              Abrir Painel Admin
            </button>
            <button
              type="button"
              onClick={onLogoutStaff}
              className="min-h-[44px] px-3 rounded-xl bg-white border-2 border-[#3b1f1c] text-xs font-bold"
            >
              Sair
            </button>
          </div>
        ) : (
          showStaffBox && (
            <div className="space-y-3 pt-1">
              {onGoogleAdminSignIn && (
                <div className="space-y-2">
                  <button
                    type="button"
                    disabled={googleBusy !== null}
                    onClick={() => triggerGoogleLogin("admin")}
                    className="w-full min-h-[46px] px-4 rounded-xl bg-[#1E5631] hover:bg-[#174627] disabled:opacity-60 text-white font-display font-extrabold text-sm shadow-neubas-sm active-press"
                  >
                    {googleBusy === "admin"
                      ? "Abrindo Google..."
                      : "Entrar com conta Google (Admin)"}
                  </button>

                  {isEmbeddedInAppBrowser() && (
                    <p className="text-[11px] font-medium text-[#8A6417] bg-[#FFFBEB] border border-[#C89B3C]/40 rounded-lg px-2.5 py-2">
                      Abra o site no Chrome ou Safari (fora do navegador do WhatsApp/Instagram) para usar o login Google.
                    </p>
                  )}

                  {googleError?.scope === "admin" && (
                    <div className="rounded-xl border border-[#B81D38]/35 bg-[#FFF5F5] p-3 text-xs font-medium text-[#B81D38] leading-relaxed space-y-2">
                      <p>{googleError.message}</p>
                      {googleError.needsAuthorizedDomain && getCurrentAuthHost() && (
                        <a
                          href={FIREBASE_AUTHORIZED_DOMAINS_URL}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#B81D38] text-white font-bold text-[11px]"
                        >
                          <span>
                            Autorizar "{getCurrentAuthHost()}" no Firebase Console
                          </span>
                        </a>
                      )}
                    </div>
                  )}
                </div>
              )}

              <form onSubmit={handleVerifyStaff} className="space-y-2.5">
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <KeyRound className="w-4 h-4 text-[#3b1f1c]/55 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="password"
                      required
                      value={staffCode}
                      onChange={(e) => setStaffCode(e.target.value)}
                      placeholder="Ou digite o código da equipe"
                      aria-label="Código de acesso da equipe"
                      className="w-full min-h-[44px] pl-9 pr-3 rounded-xl border-2 border-[#3b1f1c] bg-white text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={verifyingStaff}
                    className="min-h-[44px] px-4 rounded-xl bg-[#5A2A45] text-[#FBF1DE] border-2 border-[#3b1f1c] shadow-neubas-sm active-press text-xs font-bold whitespace-nowrap"
                  >
                    {verifyingStaff ? "..." : "Validar"}
                  </button>
                </div>
                {staffError && (
                  <p className="text-xs font-bold text-[#B3243F]">{staffError}</p>
                )}
              </form>
            </div>
          )
        )}
      </section>
    </div>
  );
}
