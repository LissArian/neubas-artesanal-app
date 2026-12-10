import {
  ArrowLeft,
  CheckCircle2,
  ChevronRight,
  KeyRound,
  LogOut,
  Mail,
  MessageCircle,
  PackageCheck,
  RefreshCcw,
  Send,
  ShieldCheck,
  Truck,
  User,
} from "lucide-react";
import type { User as FirebaseUser } from "firebase/auth";
import { useState } from "react";
import { buildWhatsAppUrl, formatBRL } from "../config/neubasConfig";
import { loginAdminSession } from "../services/neonApi";
import {
  submitContactMessage,
  submitNewsletterEmail,
} from "../services/sheetsApi";
import type {
  AccountSubPage,
  CustomerProfile,
  OrderRecord,
  ShippingConfig,
} from "../types/neubas";
import { resolveShippingConfig } from "../utils/shippingZones";
import { PWAInstallButton } from "./PWAInstallButton";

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
  isStaffAuthenticated: boolean;
  firebaseUser?: FirebaseUser | null;
  isFirebaseAdmin?: boolean;
  onGoogleSignIn?: () => Promise<void>;
  onGoogleAdminSignIn?: () => Promise<void>;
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
  const [subPage, setSubPage] = useState<AccountSubPage>("main");
  const [editingProfile, setEditingProfile] = useState(!customer);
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
              Fornadas frescas da semana &amp; Sob encomenda
            </h3>
            <p className="leading-relaxed">
              Os itens da fornada da semana saem fresquinhos a pronta entrega. Doces sazonais, bolos especiais e geleias de tacho podem ser encomendados direto pelo app para combinarmos o melhor horário.
            </p>
          </section>

          <section className="rounded-2xl border border-[#1E5631]/25 bg-[#F2F8F4] p-4 shadow-neubas-sm space-y-2.5">
            <h3 className="font-display font-extrabold text-base text-[#1E5631]">
              Como entregamos e retiramos
            </h3>
            <ul className="space-y-2 text-sm text-[#432724]/90">
              <li>
                <strong>Pinheiros - ES (CEP 29980-000):</strong> Entrega dentro da cidade com taxa fixa de{" "}
                <strong>{formatBRL(resolvedShipping.pinheirosFee)}</strong> ou{" "}
                <strong>retirada grátis na loja</strong> com agendamento de horário.
              </li>
              <li>
                <strong>Outras cidades:</strong>{" "}
                {resolvedShipping.correiosEnabled
                  ? "Enviamos pelos Correios (PAC, SEDEX e SEDEX 12 para Vitória) com os valores calculados no seu CEP."
                  : "Combinamos o frete pelo WhatsApp após finalizar o pedido para buscar a opção mais em conta até você."}
              </li>
              <li>
                <strong>Onde vamos estar presencialmente:</strong> Confira na tela inicial do app os próximos dias e lugares (Balneário, feiras e eventos) onde você pode nos encontrar pessoalmente.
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
              Registramos seu recado na nossa planilha de atendimento e responderemos rapidinho.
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
            onClick={() => onGoogleSignIn?.()}
            className="min-h-[44px] px-4 rounded-xl bg-white hover:bg-[#FDFBF8] border border-[#D8C9C1] shadow-neubas-sm text-xs sm:text-sm font-extrabold text-[#432724] inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 active-press"
          >
            <span>Entrar com Google</span>
          </button>
        )}
      </section>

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

      {/* Recent Local Orders */}
      {orders.length > 0 && (
        <section className="rounded-2xl border-[2.5px] border-[#3b1f1c] bg-white p-4 shadow-neubas-sm space-y-2.5">
          <div className="flex items-center gap-2">
            <PackageCheck className="w-4 h-4 text-[#B3243F]" />
            <h3 className="font-display font-extrabold text-base text-[#3b1f1c]">
              Seus últimos pedidos
            </h3>
          </div>
          <div className="space-y-2">
            {orders.slice(0, 5).map((ord) => {
              const statusLabel =
                ord.orderStatus === "em_preparo"
                  ? "Em preparo"
                  : ord.orderStatus === "saiu_entrega"
                    ? "Saiu para entrega"
                    : ord.orderStatus === "entregue"
                      ? "Entregue"
                      : ord.orderStatus === "cancelado"
                        ? "Cancelado"
                        : "Pedido recebido";
              const statusColor =
                ord.orderStatus === "cancelado"
                  ? "text-[#7A6B66]"
                  : ord.orderStatus === "entregue" || ord.orderStatus === "saiu_entrega"
                    ? "text-[#1E5631]"
                    : "text-[#B81D38]";
              return (
                <div
                  key={ord.code}
                  className="rounded-xl bg-white border-2 border-[#3b1f1c] p-3 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-display font-extrabold text-sm text-[#3b1f1c] tabular-nums">
                      {ord.code} · {formatBRL(ord.total)}
                    </p>
                    <p className={`font-bold mt-0.5 ${statusColor}`}>
                      {statusLabel}
                      {ord.orderStatus === "cancelado" && ord.cancelReason
                        ? ` · ${ord.cancelReason}`
                        : ""}
                    </p>
                    <p className="text-[#3b1f1c]/70 mt-0.5">
                      {ord.payment} · {new Date(ord.createdAt).toLocaleDateString("pt-BR")}
                    </p>
                  </div>
                  <a
                    href={buildWhatsAppUrl(ord.whatsappSummary)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[38px] px-3 rounded-lg bg-[#A9C93A]/40 border-2 border-[#3b1f1c] font-bold text-[#3b1f1c] flex items-center gap-1 whitespace-nowrap shrink-0"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>WhatsApp</span>
                  </a>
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
                Gerenciar cardápio e planilha Neubas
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
                <button
                  type="button"
                  onClick={() => onGoogleAdminSignIn()}
                  className="w-full min-h-[46px] px-4 rounded-xl bg-[#1E5631] hover:bg-[#174627] text-white font-display font-extrabold text-sm shadow-neubas-sm active-press"
                >
                  Entrar com conta Google (Admin)
                </button>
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
