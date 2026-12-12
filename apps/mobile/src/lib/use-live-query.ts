import { useCallback, useEffect, useRef, useState } from 'react';

import { supabase } from './supabase';

type Result<T> = { data: T[] | null; error: { message: string } | null };

/**
 * Načíta dáta rodiny a znova ich načíta pri každej zmene v tabuľke (Supabase Realtime).
 * `load` sa môže meniť pri každom renderi; použije sa vždy posledná verzia.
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
    const channel = supabase
      .channel(`${table}:${familyId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table, filter: `family_id=eq.${familyId}` }, run)
      .subscribe();
    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, [table, familyId, apply]);

  return { ...state, refresh };
}
