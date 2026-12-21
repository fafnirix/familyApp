import { useCallback, useEffect, useRef, useState } from 'react';

import { AppState } from 'react-native';

import { supabase } from './supabase';

/** Záložné obnovenie, keby Realtime spojenie vypadlo (telefón v pozadí, slabý signál). */
const POLL_MS = 20_000;

type Result<T> = { data: T[] | null; error: { message: string } | null };

/**
 * Načíta dáta rodiny a znova ich načíta pri každej zmene v tabuľke (Supabase Realtime).
 * `load` sa môže meniť pri každom renderi; použije sa vždy posledná verzia.
 * Po vlastnej zmene volaj `refresh()`, aby sa výsledok ukázal hneď, aj keby Realtime meškal.
 */
export function useLiveQuery<T>(table: string, familyId: string, load: () => PromiseLike<Result<T>>) {
  const [state, setState] = useState<{ rows: T[]; error: string | null; loading: boolean }>({
    rows: [],
    error: null,
    loading: true,
  });
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  });

  const apply = useCallback((res: Result<T>) => {
    setState({ rows: res.data ?? [], error: res.error?.message ?? null, loading: false });
  }, []);

  const refresh = useCallback(() => loadRef.current().then(apply), [apply]);

  useEffect(() => {
    let active = true;
    const run = () => loadRef.current().then((res) => active && apply(res));
    run();
    // Unikátny názov: supabase.channel() s rovnakým názvom by vrátil už zatvorený kanál.
    const channel = supabase
      .channel(`${table}:${familyId}:${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table, filter: `family_id=eq.${familyId}` }, run)
      // DELETE udalosti Realtime nefiltruje podľa stĺpcov, preto ich počúvame zvlášť.
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table }, run)
      // Po (znovu)pripojení načítaj, čo sa medzitým zmenilo.
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') run();
      });
    // Návrat appky z pozadia: Realtime zmeny počas spánku nedoručí.
    const appState = AppState.addEventListener('change', (next) => {
      if (next === 'active') run();
    });
    const poll = setInterval(() => {
      const visible = typeof document === 'undefined' || document.visibilityState === 'visible';
      if (AppState.currentState === 'active' && visible) run();
    }, POLL_MS);
    // Po návrate do okna (web) alebo appky načítaj znova pre istotu.
    const onVisible = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') run();
    };
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisible);
    return () => {
      active = false;
      appState.remove();
      clearInterval(poll);
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisible);
      supabase.removeChannel(channel);
    };
  }, [table, familyId, apply]);

  return { ...state, refresh };
}
