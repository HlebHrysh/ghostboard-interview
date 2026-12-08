export type SupportedLocale = 'ua' | 'en' | 'pl' | 'de' | 'fr' | 'es' | 'pt' | 'it' | 'cs' | 'nl';

export const LOCALE_COOKIE_NAME = 'gb_locale';

const STORAGE_KEY = 'ghostboard_lang';
const UI_STORAGE_KEY = 'ghostboard_ui_lang';

const ALL_LOCALES: readonly SupportedLocale[] = [
  'ua',
  'en',
  'pl',
  'de',
  'fr',
  'es',
  'pt',
  'it',
  'cs',
  'nl',
];

/** Maps browser language prefix → locale */
const LANG_PREFIX_MAP: Record<string, SupportedLocale> = {
  uk: 'ua',
  ua: 'ua',
  en: 'en',
  pl: 'pl',
  de: 'de',
  fr: 'fr',
  es: 'es',
  pt: 'pt',
  it: 'it',
  cs: 'cs',
  sk: 'cs', // Slovak → Czech (closest)
  nl: 'nl',
};

/** Maps ISO-3166-1 alpha-2 country codes → locale */
const COUNTRY_LOCALE_MAP: Record<string, SupportedLocale> = {
  UA: 'ua',
  // English-speaking
  US: 'en', GB: 'en', CA: 'en', AU: 'en', NZ: 'en', IE: 'en', ZA: 'en', SG: 'en', IN: 'en',
  // Polish
  PL: 'pl',
  // German
  DE: 'de', AT: 'de', LI: 'de',
  // French
  FR: 'fr', MC: 'fr', LU: 'fr',
  // Spanish
  ES: 'es', MX: 'es', AR: 'es', CO: 'es', CL: 'es', PE: 'es', VE: 'es', EC: 'es', BO: 'es', PY: 'es', UY: 'es',
  // Portuguese
  PT: 'pt', BR: 'pt', AO: 'pt', MZ: 'pt',
  // Italian
  IT: 'it', SM: 'it', VA: 'it',
  // Czech / Slovak
  CZ: 'cs', SK: 'cs',
  // Dutch
  NL: 'nl', BE: 'nl', SR: 'nl',
};

/** Ukraine timezones */
const UA_TIMEZONES = /Kyiv|Kiev|Uzhgorod|Zaporozhye/i;

/** Normalizes any incoming locale code (e.g. 'uk' → 'ua') to a valid SupportedLocale or null. */
export function normalizeLocale(raw?: string | null): SupportedLocale | null {
  if (!raw) return null;
  const cleaned = raw.trim().toLowerCase();
  const mapped = cleaned === 'uk' ? 'ua' : cleaned;
  if (ALL_LOCALES.includes(mapped as SupportedLocale)) {
    return mapped as SupportedLocale;
  }
  return null;
}

/** Extracts primary supported locale from an HTTP Accept-Language header on the server. */
export function detectLocaleFromAcceptLanguage(header?: string | null): SupportedLocale {
  if (!header) return 'en';
  const entries = header.split(',');
  for (const entry of entries) {
    const code = entry.split(';')[0]?.trim().toLowerCase();
    if (!code) continue;
    const prefix = code.split(/[-_]/)[0];
    if (prefix && prefix in LANG_PREFIX_MAP) {
      return LANG_PREFIX_MAP[prefix];
    }
  }
  return 'en';
}

export function toHtmlLang(locale: SupportedLocale): string {
  return locale === 'ua' ? 'uk' : locale;
}

function readLocaleCookieClient(): SupportedLocale | null {
  if (typeof document === 'undefined') return null;
  try {
    const match = document.cookie.match(new RegExp(`(?:^|;\\s*)${LOCALE_COOKIE_NAME}=([^;]+)`));
    if (!match?.[1]) return null;
    return normalizeLocale(decodeURIComponent(match[1]));
  } catch {
    return null;
  }
}

export function writeLocaleCookieClient(lang: SupportedLocale): void {
  if (typeof document === 'undefined') return;
  try {
    document.cookie = `${LOCALE_COOKIE_NAME}=${encodeURIComponent(lang)}; path=/; max-age=31536000; SameSite=Lax`;
    document.documentElement.lang = toHtmlLang(lang);
  } catch {}
}

/**
 * Fast, synchronous detection from cookie, localStorage, timezone, or browser language.
 */
export function detectInitialLang(): SupportedLocale {
  if (typeof window === 'undefined') return 'en';

  // 1. Explicit cookie or localStorage user choice
  const cookieLang = readLocaleCookieClient();
  if (cookieLang) return cookieLang;

  try {
    const rawSaved = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(UI_STORAGE_KEY);
    const saved = normalizeLocale(rawSaved);
    if (saved) return saved;
  } catch {}

  // 2. Client Timezone hint (instant, no network)
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    if (UA_TIMEZONES.test(tz)) return 'ua';
  } catch {}

  // 3. Browser Language list (instant)
  try {
    const langs = navigator.languages || [navigator.language || ''];
    for (const l of langs) {
      const prefix = l.split(/[-_]/)[0].toLowerCase();
      if (prefix in LANG_PREFIX_MAP) {
        return LANG_PREFIX_MAP[prefix];
      }
    }
  } catch {}

  return 'en';
}

/**
 * Background Geo-IP detection — only applies if the user hasn't explicitly chosen a language.
 */
export async function detectGeoCountryLang(
  onCountryDetected?: (lang: SupportedLocale, country: string) => void
): Promise<SupportedLocale> {
  if (typeof window === 'undefined') return 'en';

  const cookieLang = readLocaleCookieClient();
  if (cookieLang) return cookieLang;

  try {
    const rawSaved = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(UI_STORAGE_KEY);
    const saved = normalizeLocale(rawSaved);
    if (saved) return saved;
  } catch {}

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 2500);

    const res = await fetch('/api/geo', {
      signal: controller.signal,
      cache: 'default',
    });
    clearTimeout(timeoutId);

    if (res.ok) {
      const data = await res.json();
      const detectedLang: SupportedLocale = normalizeLocale(data.suggestedLang) || 'en';

      if (onCountryDetected) {
        onCountryDetected(detectedLang, data.country || 'GLOBAL');
      }

      return detectedLang;
    }
  } catch {
    // Fallback to client-side detection
  }

  return detectInitialLang();
}

/**
 * Persist user language choice in localStorage + gb_locale cookie and notify all listening components.
 */
export function setStoredLang(lang: SupportedLocale) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, lang);
    localStorage.setItem(UI_STORAGE_KEY, lang);
    writeLocaleCookieClient(lang);
    window.dispatchEvent(new CustomEvent('ghostboard:lang_change', { detail: lang }));
  } catch {}
}

export { COUNTRY_LOCALE_MAP, LANG_PREFIX_MAP };
