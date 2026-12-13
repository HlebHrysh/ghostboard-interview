'use client';

import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, type ReactNode } from 'react';
import {
  detectInitialLang,
  detectGeoCountryLang,
  setStoredLang,
  toHtmlLang,
  writeLocaleCookieClient,
  type SupportedLocale,
} from '@/lib/geoLang';
import { getTranslations, type Translations } from '@/lib/i18n';

interface LocaleContextValue {
  locale: SupportedLocale;
  setLocale: (lang: SupportedLocale) => void;
  t: Translations;
}

const LocaleContext = createContext<LocaleContextValue | null>(null);

interface LocaleProviderProps {
  children: ReactNode;
  initialLocale?: SupportedLocale;
  hasServerLocaleCookie?: boolean;
}

export function LocaleProvider({
  children,
  initialLocale = 'en',
  hasServerLocaleCookie = false,
}: LocaleProviderProps) {
  const [locale, setLocaleState] = useState<SupportedLocale>(initialLocale);

  const setLocale = useCallback((lang: SupportedLocale) => {
    setLocaleState(lang);
    setStoredLang(lang);
  }, []);

  useEffect(() => {
    document.documentElement.lang = toHtmlLang(locale);
  }, [locale]);

  useEffect(() => {
    // If server didn't have an explicit gb_locale cookie, refine once on client
    // from localStorage / timezone / browser language / Geo-IP and persist cookie
    if (!hasServerLocaleCookie) {
      const detected = detectInitialLang();
      if (detected !== initialLocale) {
        setLocaleState(detected);
      }
      writeLocaleCookieClient(detected);

      detectGeoCountryLang((geoLang) => {
        setLocaleState(geoLang);
        writeLocaleCookieClient(geoLang);
      });
    }

    const handleLangEvent = (e: Event) => {
      const customEvent = e as CustomEvent<SupportedLocale>;
      if (customEvent.detail) {
        setLocaleState(customEvent.detail);
      }
    };

    window.addEventListener('ghostboard:lang_change', handleLangEvent);
    return () => window.removeEventListener('ghostboard:lang_change', handleLangEvent);
  }, [hasServerLocaleCookie, initialLocale]);

  const t = useMemo(() => getTranslations(locale), [locale]);
  const value = useMemo(() => ({ locale, setLocale, t }), [locale, setLocale, t]);

  return (
    <LocaleContext.Provider value={value}>
      {children}
    </LocaleContext.Provider>
  );
}

export function useLocale(): LocaleContextValue {
  const ctx = useContext(LocaleContext);
  if (!ctx) {
    const locale: SupportedLocale = 'en';
    return {
      locale,
      setLocale: () => {},
      t: getTranslations(locale),
    };
  }
  return ctx;
}
