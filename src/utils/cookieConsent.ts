export const COOKIE_CONSENT_STORAGE_KEY = "neubas_cookie_consent_v1";
export const DEFAULT_GA4_MEASUREMENT_ID = "G-1J8ZR8NT4J";

export type CookieConsentChoice = "accepted" | "rejected";

type GtagWindow = Window & {
  dataLayer?: unknown[];
  gtag?: (...args: unknown[]) => void;
  [key: string]: unknown;
};

export function readCookieConsent(): CookieConsentChoice | null {
  try {
    const raw = window.localStorage.getItem(COOKIE_CONSENT_STORAGE_KEY);
    if (raw === "accepted" || raw === "rejected") return raw;
    return null;
  } catch {
    return null;
  }
}

export function saveCookieConsent(choice: CookieConsentChoice): void {
  try {
    window.localStorage.setItem(COOKIE_CONSENT_STORAGE_KEY, choice);
  } catch {
    // ignore private browsing quota issues
  }
}

/**
 * Accepts either a plain GA4 Measurement ID ("G-1J8ZR8NT4J") or the full
 * Google tag HTML snippet pasted from GA4 Admin and extracts the valid ID.
 */
export function extractGa4MeasurementId(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return "";
  const match = trimmed.toUpperCase().match(/\bG-[A-Z0-9]{6,20}\b/);
  return match ? match[0] : trimmed.toUpperCase();
}

/**
 * Removes Google Analytics cookies (_ga, _ga_*, _gid, _gat) from the browser
 * whenever a visitor declines optional analytics cookies.
 */
export function clearAnalyticsCookies(): void {
  if (typeof document === "undefined") return;
  const rawCookies = document.cookie ? document.cookie.split(";") : [];
  const host = window.location.hostname;
  const hostParts = host.split(".");
  const domains: (string | null)[] = [null, host, `.${host}`];
  if (hostParts.length >= 2) {
    const apex = hostParts.slice(-2).join(".");
    domains.push(apex, `.${apex}`);
  }
  if (hostParts.length >= 3) {
    const apexBr = hostParts.slice(-3).join(".");
    domains.push(apexBr, `.${apexBr}`);
  }

  for (const cookie of rawCookies) {
    const name = cookie.split("=")[0]?.trim();
    if (!name) continue;
    if (
      name === "_ga" ||
      name.startsWith("_ga_") ||
      name === "_gid" ||
      name.startsWith("_gat")
    ) {
      for (const domain of domains) {
        const domainAttr = domain ? `; domain=${domain}` : "";
        document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/${domainAttr}; SameSite=Lax`;
      }
    }
  }
}

/**
 * Applies LGPD cookie preference using Google Consent Mode v2 so GA4 never sets
 * analytics cookies unless the visitor explicitly accepted.
 */
export function applyGa4Consent(
  choice: CookieConsentChoice | null,
  measurementId?: string
): void {
  if (typeof window === "undefined") return;
  const win = window as unknown as GtagWindow;
  const granted = choice === "accepted";

  if (measurementId && /^G-[A-Z0-9]{6,20}$/.test(measurementId)) {
    win[`ga-disable-${measurementId}`] = choice === "rejected";
  }

  if (typeof win.gtag === "function") {
    win.gtag("consent", "update", {
      analytics_storage: granted ? "granted" : "denied",
      ad_storage: "denied",
      ad_user_data: "denied",
      ad_personalization: "denied",
    });
  }

  if (!granted) {
    clearAnalyticsCookies();
  }
}
