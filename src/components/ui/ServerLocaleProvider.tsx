import type { ReactNode } from 'react';
import { cookies, headers } from 'next/headers';
import { LocaleProvider } from '@/contexts/LocaleContext';
import {
  LOCALE_COOKIE_NAME,
  detectLocaleFromAcceptLanguage,
  normalizeLocale,
  type SupportedLocale,
} from '@/lib/geoLang';

export async function resolveServerLocale(): Promise<{
  locale: SupportedLocale;
  hasCookie: boolean;
}> {
  const cookieStore = await cookies();
  const cookieValue = cookieStore.get(LOCALE_COOKIE_NAME)?.value;
  const normalized = normalizeLocale(cookieValue);
  if (normalized) {
    return { locale: normalized, hasCookie: true };
  }

  const headerStore = await headers();
  const acceptLang = headerStore.get('accept-language');
  return {
    locale: detectLocaleFromAcceptLanguage(acceptLang),
    hasCookie: false,
  };
}

export async function ServerLocaleProvider({ children }: { children: ReactNode }) {
  const { locale, hasCookie } = await resolveServerLocale();

  return (
    <LocaleProvider initialLocale={locale} hasServerLocaleCookie={hasCookie}>
      {children}
    </LocaleProvider>
  );
}
