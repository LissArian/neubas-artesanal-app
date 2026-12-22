import { initializeApp } from "firebase/app";
import {
  browserLocalPersistence,
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  setPersistence,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from "firebase/auth";
import firebaseConfig from "../firebase-applet-config.json";

export const DEFAULT_ADMIN_EMAIL = "alissaarian@gmail.com";
export const GOOGLE_CALENDAR_SCOPES = [
  "https://www.googleapis.com/auth/calendar.events",
] as const;

// Firebase is used strictly for Google Sign-In & Google Calendar OAuth token acquisition.
// All store products, settings, customer profiles, orders, photos & 4K videos live in Neon Postgres.
export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);

// Keep the user signed in persistently across reloads, tabs and reopening the installed PWA.
const persistenceReadyPromise = setPersistence(
  auth,
  browserLocalPersistence
).catch(() => {
  // Fallback safely if browser blocks localStorage/IndexedDB (e.g., strict private mode)
});

export async function waitForAuthReady(): Promise<void> {
  await persistenceReadyPromise;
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

function isRunningInIframe(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function describeFirebaseAuthError(err: unknown): {
  code: string;
  message: string;
  cancelled: boolean;
} {
  const code =
    typeof err === "object" && err !== null && "code" in err
      ? String((err as { code?: unknown }).code || "")
      : "";
  const rawMessage = err instanceof Error ? err.message : "";
  const host =
    typeof window !== "undefined" ? window.location.hostname : "este domínio";

  if (
    code === "auth/popup-closed-by-user" ||
    code === "auth/cancelled-popup-request" ||
    rawMessage.includes("popup-closed-by-user")
  ) {
    return {
      code: code || "auth/popup-closed-by-user",
      message: "A janela de login do Google foi fechada antes de concluir.",
      cancelled: true,
    };
  }

  if (code === "auth/unauthorized-domain") {
    return {
      code,
      message: `O domínio "${host}" ainda não está autorizado no Firebase Authentication. Adicione "${host}" em Firebase Console → Authentication → Settings → Domínios autorizados (ou use o código da equipe abaixo).`,
      cancelled: false,
    };
  }

  if (code === "auth/popup-blocked") {
    return {
      code,
      message:
        "O navegador bloqueou o pop-up do Google. Libere pop-ups para este site ou toque novamente para continuar.",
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
        "O login com Google precisa estar ativado no Firebase Authentication do projeto.",
      cancelled: false,
    };
  }

  return {
    code: code || "auth/unknown",
    message:
      "Não foi possível concluir o login com Google agora. Você também pode entrar usando o código da equipe abaixo.",
    cancelled: false,
  };
}

export async function consumeGoogleRedirectResult(): Promise<User | null> {
  try {
    await persistenceReadyPromise;
    const result = await getRedirectResult(auth);
    return result?.user ?? null;
  } catch {
    return null;
  }
}

export async function signInWithGoogle(
  options: { forceAccountPicker?: boolean } = {}
): Promise<User> {
  await persistenceReadyPromise;

  const provider = new GoogleAuthProvider();
  if (options.forceAccountPicker) {
    provider.setCustomParameters({ prompt: "select_account" });
  }

  try {
    const result = await signInWithPopup(auth, provider);
    return result.user;
  } catch (err) {
    const code =
      typeof err === "object" && err !== null && "code" in err
        ? String((err as { code?: unknown }).code || "")
        : "";
    // On standalone mobile browsers/PWAs outside iframes, fall back to redirect if popup is blocked
    if (code === "auth/popup-blocked" && !isRunningInIframe()) {
      await signInWithRedirect(auth, provider);
      throw Object.assign(new Error("Redirecionando para o login do Google..."), {
        code: "auth/redirect-started",
      });
    }
    throw err;
  }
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
