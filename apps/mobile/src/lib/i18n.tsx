import { LOCALES, matchLocale, translate, type Locale, type MessageKey } from '@family/shared';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type PropsWithChildren } from 'react';

import { useAuth } from './auth';
import { supabase } from './supabase';

type I18n = {
  locale: Locale;
  intl: string;
  t: (key: MessageKey, params?: Record<string, string | number>) => string;
  setLocale: (locale: Locale) => Promise<void>;
};

const deviceLocale = () => matchLocale(Intl.DateTimeFormat().resolvedOptions().locale);

const I18nContext = createContext<I18n | null>(null);

export function I18nProvider({ children }: PropsWithChildren) {
  const { session } = useAuth();
  const userId = session?.user.id;
  const [locale, setLocaleState] = useState<Locale>(deviceLocale);

  // Po prihlásení sa použije jazyk uložený v profile.
  useEffect(() => {
    if (!userId) return;
    let active = true;
    supabase
      .from('profiles')
      .select('locale')
      .eq('id', userId)
      .single()
      .then(({ data }) => {
        if (active && data) setLocaleState(matchLocale(data.locale as string));
      });
    return () => {
      active = false;
    };
  }, [userId]);

  const setLocale = useCallback(
    async (next: Locale) => {
      setLocaleState(next);
      if (userId) await supabase.from('profiles').update({ locale: next }).eq('id', userId);
    },
    [userId],
  );

  const value = useMemo<I18n>(
    () => ({
      locale,
      intl: LOCALES[locale].intl,
      t: (key, params) => translate(locale, key, params),
      setLocale,
    }),
    [locale, setLocale],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n musí byť vnútri I18nProvider');
  return ctx;
}
