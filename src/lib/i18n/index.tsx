'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { LOCALES, type Dictionary, type LocaleCode } from './types';
import { en } from './locales/en';
import { pl } from './locales/pl';
import { de } from './locales/de';
import { cs } from './locales/cs';
import { uk } from './locales/uk';
import { fr } from './locales/fr';
import { es } from './locales/es';
import { it } from './locales/it';
import { ru } from './locales/ru';
import { zh } from './locales/zh';

export { LOCALES };
export type { LocaleCode, Dictionary };

const DICTIONARIES: Record<LocaleCode, Dictionary> = { en, pl, de, cs, uk, fr, es, it, ru, zh };
const STORAGE_KEY = 'simrail-map:locale';

interface I18nValue {
  locale: LocaleCode;
  t: Dictionary;
  setLocale: (code: LocaleCode) => void;
}

const I18nContext = createContext<I18nValue | null>(null);

function isLocale(value: string): value is LocaleCode {
  return LOCALES.some((l) => l.code === value);
}

/** Picks the closest supported locale from the browser's preference list. */
function detectLocale(): LocaleCode {
  if (typeof navigator === 'undefined') return 'en';
  for (const tag of navigator.languages ?? [navigator.language]) {
    const base = tag.split('-')[0]?.toLowerCase() ?? '';
    if (isLocale(base)) return base;
  }
  return 'en';
}

export function I18nProvider({ children }: { children: React.ReactNode }) {
  // Always start at 'en' so server and first client render agree; the stored or
  // detected locale is applied in an effect to avoid a hydration mismatch.
  const [locale, setLocaleState] = useState<LocaleCode>('en');

  useEffect(() => {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    // Reading browser-only storage after hydration is the point of this effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLocaleState(stored && isLocale(stored) ? stored : detectLocale());
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const setLocale = useCallback((code: LocaleCode) => {
    setLocaleState(code);
    window.localStorage.setItem(STORAGE_KEY, code);
  }, []);

  const value = useMemo<I18nValue>(
    () => ({ locale, t: DICTIONARIES[locale], setLocale }),
    [locale, setLocale],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const context = useContext(I18nContext);
  if (!context) throw new Error('useI18n must be used inside <I18nProvider>');
  return context;
}

/** Shorthand for components that only need the dictionary. */
export function useT(): Dictionary {
  return useI18n().t;
}
