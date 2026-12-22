/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import enDict from '../locales/en.json';
import bnDict from '../locales/bn.json';
import type { Locale, Poisha } from '../shared/types/domain';
import { formatBdt, toBanglaDigits } from '../shared/utils/money';

const LOCALE_STORAGE_KEY = 'alpona_locale_v1';

export type LocaleDict = typeof enDict;

interface I18nContextValue {
  locale: Locale;
  dict: LocaleDict;
  setLocale: (next: Locale) => void;
  toggleLocale: () => void;
  formatPrice: (poisha: Poisha) => string;
  formatCount: (count: number) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

function getInitialLocale(): Locale {
  if (typeof window !== 'undefined' && window.localStorage) {
    const saved = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    if (saved === 'bn' || saved === 'en') return saved;
  }
  return 'en';
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(getInitialLocale);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = locale;
    }
  }, [locale]);

  const setLocale = (next: Locale) => {
    setLocaleState(next);
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, next);
    }
  };

  const toggleLocale = () => setLocale(locale === 'en' ? 'bn' : 'en');
  const dict = locale === 'bn' ? bnDict : enDict;

  const value: I18nContextValue = {
    locale,
    dict,
    setLocale,
    toggleLocale,
    formatPrice: (poisha) => formatBdt(poisha, locale),
    formatCount: (count) => (locale === 'bn' ? toBanglaDigits(String(count)) : String(count)),
  };

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used inside I18nProvider');
  return ctx;
}
