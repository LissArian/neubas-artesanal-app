import { initializeApp } from "firebase/app";
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  browserSessionPersistence,
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  indexedDBLocalPersistence,
  initializeAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type Auth,
  type User,
} from "firebase/auth";
import firebaseConfig from "../firebase-applet-config.json";

export const DEFAULT_ADMIN_EMAIL = "alissaarian@gmail.com";
export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;
export const FIREBASE_AUTHORIZED_DOMAINS_URL = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/settings`;
export const GOOGLE_CALENDAR_SCOPES = [
  "https://www.googleapis.com/auth/calendar.events",
] as const;

// Firebase is used strictly for Google Sign-In & Google Calendar OAuth token acquisition.
// All store products, settings, customer profiles, orders, photos & 4K videos live in Neon Postgres.
export const app = initializeApp(firebaseConfig);

// Configure persistent storage SYNCHRONOUSLY at initialization so signInWithPopup can run
// directly inside the button click handler (zero `await` before window.open on mobile/PWA!).
function initPersistentAuth(): Auth {
  try {
    return initializeAuth(app, {
      persistence: [
        indexedDBLocalPersistence,
        browserLocalPersistence,
        browserSessionPersistence,
      ],
      popupRedirectResolver: browserPopupRedirectResolver,
    });
  } catch {
    return getAuth(app);
  }
}

export const auth = initPersistentAuth();

export async function waitForAuthReady(): Promise<void> {
  if (typeof auth.authStateReady === "function") {
    await auth.authStateReady();
  }
}

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });

const calendarProvider = new GoogleAuthProvider();
for (const scope of GOOGLE_CALENDAR_SCOPES) {
  calendarProvider.addScope(scope);
}
calendarProvider.setCustomParameters({ prompt: "select_account" });

// Strictly in-memory OAuth access token cache (never stored in localStorage/sessionStorage).
let cachedCalendarAccessToken: string | null = null;

onAuthStateChanged(auth, (user) => {
  if (!user) {
    cachedCalendarAccessToken = null;
  }
});

export function isEmbeddedInAppBrowser(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  return /Instagram|FBAN|FBAV|FB_IAB|WhatsApp|Line\/|MicroMessenger|wv\)/i.test(ua);
}

export function getCurrentAuthHost(): string {
  return typeof window !== "undefined" ? window.location.hostname : "";
}

export interface FirebaseAuthErrorInfo {
  code: string;
  message: string;
  cancelled: boolean;
  needsAuthorizedDomain?: boolean;
  hostname?: string;
}

export function describeFirebaseAuthError(
  err: unknown,
  elapsedMs?: number
): FirebaseAuthErrorInfo {
  const code =
    typeof err === "object" && err !== null && "code" in err
      ? String((err as { code?: unknown }).code || "")
      : "";
  const rawMessage = err instanceof Error ? err.message : "";
  const host = getCurrentAuthHost() || "este domínio";

  if (code === "auth/unauthorized-domain") {
    return {
      code,
      hostname: host,
      needsAuthorizedDomain: true,
      message: `O domínio "${host}" ainda não está autorizado no Firebase Authentication. Adicione "${host}" em Domínios autorizados no Firebase Console (ou entre com o código da equipe abaixo).`,
      cancelled: false,
    };
  }

  if (
    code === "auth/popup-closed-by-user" ||
    code === "auth/cancelled-popup-request" ||
    rawMessage.includes("popup-closed-by-user")
  ) {
    // If the popup closed almost immediately (< 2.5s), it was closed automatically by the browser
    // or Firebase (typically unauthorized domain, blocked third-party cookies, or in-app WebView).
    const closedAutomatically =
      typeof elapsedMs === "number" && elapsedMs < 2500;
    if (closedAutomatically) {
      return {
        code: code || "auth/popup-closed-by-user",
        hostname: host,
        needsAuthorizedDomain: true,
        message: isEmbeddedInAppBrowser()
          ? "O navegador interno do WhatsApp/Instagram bloqueia o login do Google. Abra o site no Chrome ou Safari (toque nos 3 pontinhos → Abrir no navegador)."
          : `A janela do Google abriu e fechou sozinha. Confira se o domínio "${host}" está autorizado no Firebase Console (Authentication → Settings → Domínios autorizados) e se pop-ups estão liberados neste navegador.`,
        cancelled: false,
      };
    }
    return {
      code: code || "auth/popup-closed-by-user",
      message: "A janela de login do Google foi fechada antes de concluir.",
      cancelled: true,
    };
  }

  if (code === "auth/popup-blocked") {
    return {
      code,
      message: isEmbeddedInAppBrowser()
        ? "O navegador interno do WhatsApp/Instagram bloqueia o login do Google. Abra este site no Chrome ou Safari para entrar com sua conta Google."
        : "O navegador bloqueou a janela do Google. Libere pop-ups para este site e toque novamente no botão.",
      cancelled: false,
    };
  }

  if (code === "auth/network-request-failed") {
    return {
      code,
      message:
        "Sem conexão com o Google agora. Confira sua internet e tente novamente.",
      cancelled: false,
    };
  }

  if (code === "auth/operation-not-allowed") {
    return {
      code,
      message:
        "O login com Google precisa estar ativado em Firebase Console → Authentication → Sign-in method.",
      cancelled: false,
    };
  }

  return {
    code: code || "auth/unknown",
    message: `Não foi possível concluir o login com Google agora (${code || "erro inesperado"}). Você também pode entrar com o código da equipe abaixo.`,
    cancelled: false,
  };
}

export async function consumeGoogleRedirectResult(): Promise<{
  user: User | null;
  error?: FirebaseAuthErrorInfo;
}> {
  try {
    const result = await getRedirectResult(auth, browserPopupRedirectResolver);
    return { user: result?.user ?? null };
  } catch (err) {
    return { user: null, error: describeFirebaseAuthError(err) };
  }
}

/**
 * IMPORTANT: Calls signInWithPopup SYNCHRONOUSLY (no `await` before it!) so iOS Safari,
 * Android Chrome and installed PWAs preserve the user tap gesture and open the Google window.
 */
export function signInWithGoogle(
  options: { forceAccountPicker?: boolean } = {}
): Promise<User> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({
    prompt: options.forceAccountPicker === false ? "select_account" : "select_account",
  });

  const startedAt = Date.now();
  return signInWithPopup(auth, provider, browserPopupRedirectResolver)
    .then((result) => result.user)
    .catch((err) => {
      const elapsedMs = Date.now() - startedAt;
      const wrapped =
        typeof err === "object" && err !== null
          ? Object.assign(err, { __elapsedMs: elapsedMs })
          : Object.assign(new Error(String(err)), { __elapsedMs: elapsedMs });
      throw wrapped;
    });
}

export async function signOutFirebase(): Promise<void> {
  cachedCalendarAccessToken = null;
  await signOut(auth);
}

export function checkIsFirebaseAdmin(user: User | null): boolean {
  if (!user || !user.emailVerified) return false;
  return user.email?.toLowerCase() === DEFAULT_ADMIN_EMAIL.toLowerCase();
}

export function getCachedCalendarAccessToken(): string | null {
  return cachedCalendarAccessToken;
}

export function clearCachedCalendarAccessToken(): void {
  cachedCalendarAccessToken = null;
}

/**
 * Must be invoked directly from a user interaction (button click) so popups are permitted.
 */
export async function connectGoogleCalendar(): Promise<{
  user: User;
  accessToken: string;
}> {
  const result = await signInWithPopup(auth, calendarProvider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (!credential?.accessToken) {
    throw new Error(
      "Não foi possível obter autorização do Google Calendar. Tente novamente."
    );
  }
  cachedCalendarAccessToken = credential.accessToken;
  return { user: result.user, accessToken: credential.accessToken };
}

export interface CalendarEventDraft {
  summary: string;
  description: string;
  location?: string;
  dateYmd: string; // YYYY-MM-DD
  startHour?: number; // 0..23
  startMinute?: number; // 0..59
  durationMinutes?: number;
  reminderMinutes?: number[];
}

export function isCalendarDateFuture(dateYmd: string): boolean {
  const todaySp = new Date().toLocaleDateString("en-CA", {
    timeZone: "America/Sao_Paulo",
  });
  return dateYmd > todaySp;
}

export function resolveOrderCalendarReminders(dateYmd: string): number[] {
  if (isCalendarDateFuture(dateYmd)) {
    // Pedido agendado para outro dia: aviso 1 dia antes (1440 min) + 2 horas antes (120 min)
    return [1440, 120];
  }
  // Pedido do mesmo dia: aviso 2 horas antes (120 min) + 30 min antes
  return [120, 30];
}

export function getCalendarRemindersLabel(dateYmd: string): string {
  if (isCalendarDateFuture(dateYmd)) {
    return "Alarmes automáticos: 1 dia antes e 2 horas antes";
  }
  return "Alarmes automáticos: 2 horas antes e 30 min antes (mesmo dia)";
}

export interface CalendarEventCreateResult {
  ok: boolean;
  htmlLink?: string;
  eventId?: string;
  needsReauth?: boolean;
  error?: string;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function buildSaoPauloIso(dateYmd: string, hour: number, minute: number): string {
  return `${dateYmd}T${pad2(hour)}:${pad2(minute)}:00-03:00`;
}

/**
 * Creates a real event in the user's primary Google Calendar.
 * Always call ONLY after explicit user confirmation in a confirmation dialog.
 */
export async function createGoogleCalendarEvent(
  draft: CalendarEventDraft,
  explicitToken?: string
): Promise<CalendarEventCreateResult> {
  const token = explicitToken || cachedCalendarAccessToken;
  if (!token) {
    return {
      ok: false,
      needsReauth: true,
      error: "Conecte sua conta Google para salvar o evento no Google Calendar.",
    };
  }

  const startHour = draft.startHour ?? 11;
  const startMinute = draft.startMinute ?? 30;
  const durationMinutes = draft.durationMinutes ?? 60;
  const totalEndMinutes = startHour * 60 + startMinute + durationMinutes;
  const endHour = Math.min(23, Math.floor(totalEndMinutes / 60));
  const endMinute = totalEndMinutes % 60;

  const reminderMinutes =
    draft.reminderMinutes && draft.reminderMinutes.length > 0
      ? draft.reminderMinutes
      : resolveOrderCalendarReminders(draft.dateYmd);

  const payload = {
    summary: draft.summary,
    description: draft.description,
    location: draft.location || "Pinheiros - ES",
    start: {
      dateTime: buildSaoPauloIso(draft.dateYmd, startHour, startMinute),
      timeZone: "America/Sao_Paulo",
    },
    end: {
      dateTime: buildSaoPauloIso(draft.dateYmd, endHour, endMinute),
      timeZone: "America/Sao_Paulo",
    },
    reminders: {
      useDefault: false,
      overrides: reminderMinutes.map((minutes) => ({
        method: "popup",
        minutes,
      })),
    },
  };

  try {
    const res = await fetch(
      "https://www.googleapis.com/calendar/v3/calendars/primary/events",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      }
    );

    if (res.status === 401 || res.status === 403) {
      cachedCalendarAccessToken = null;
      return {
        ok: false,
        needsReauth: true,
        error:
          "Sua autorização do Google Calendar expirou ou precisa de permissão. Conecte novamente para agendar.",
      };
    }

    if (!res.ok) {
      const errBody = await res.text().catch(() => "");
      console.error("Google Calendar API error:", res.status, errBody);
      return {
        ok: false,
        error: "Não foi possível salvar o evento no Google Calendar agora.",
      };
    }

    const data = (await res.json()) as { id?: string; htmlLink?: string };
    return {
      ok: true,
      eventId: data.id,
      htmlLink: data.htmlLink,
    };
  } catch (err) {
    console.error("Google Calendar network error:", err);
    return {
      ok: false,
      error: "Sem conexão para falar com o Google Calendar agora.",
    };
  }
}
