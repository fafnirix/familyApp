import type { Family, FamilyRole } from '@family/shared';
import { createContext, useCallback, useContext, useEffect, useState, type PropsWithChildren } from 'react';

import { useAuth } from './auth';
import { supabase } from './supabase';

type Membership = { family: Family; role: FamilyRole };

type FamilyState = {
  loading: boolean;
  memberships: Membership[];
  current: Membership | null;
  select: (familyId: string) => void;
  reload: () => Promise<void>;
};

const FamilyContext = createContext<FamilyState | null>(null);

async function fetchMemberships(userId: string | undefined): Promise<Membership[]> {
  if (!userId) return [];
  const { data, error } = await supabase
    .from('family_members')
    .select('role, family:families(*)')
    .eq('profile_id', userId);
  if (error) console.warn(error.message);
  return ((data ?? []) as unknown as Membership[]).filter((r) => r.family);
}

export function FamilyProvider({ children }: PropsWithChildren) {
  const { session } = useAuth();
  const userId = session?.user.id;
  // Pre ktorého používateľa sú členstvá načítané; pri zmene účtu sa tým zobrazí načítavanie.
  const [loaded, setLoaded] = useState<{ userId: string | undefined; memberships: Membership[] } | null>(null);
  const memberships = loaded && loaded.userId === userId ? loaded.memberships : [];
  const loading = loaded?.userId !== userId;
  const [currentId, setCurrentId] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoaded({ userId, memberships: await fetchMemberships(userId) });
  }, [userId]);

  useEffect(() => {
    let active = true;
    fetchMemberships(userId).then((rows) => {
      if (active) setLoaded({ userId, memberships: rows });
    });
    return () => {
      active = false;
    };
  }, [userId]);

  const current = memberships.find((m) => m.family.id === currentId) ?? memberships[0] ?? null;

  return (
    <FamilyContext.Provider value={{ loading, memberships, current, select: setCurrentId, reload }}>
      {children}
    </FamilyContext.Provider>
  );
}

export function useFamily() {
  const ctx = useContext(FamilyContext);
  if (!ctx) throw new Error('useFamily musí byť vnútri FamilyProvider');
  return ctx;
}

/** Aktuálna rodina a rola; použiť len na obrazovkách za prihlásením a výberom rodiny. */
export function useCurrentFamily() {
  const { current } = useFamily();
  if (!current) throw new Error('Žiadna vybraná rodina');
  return current;
}
