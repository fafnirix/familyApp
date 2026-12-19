import type { SupabaseClient } from '@supabase/supabase-js';

import { decryptSecret } from './crypto.ts';
import { listEvents, refreshAccessToken, type GoogleConfig } from './google.ts';
import { parseIcs, type ParsedEvent } from './ics.ts';

const DAY = 24 * 60 * 60 * 1000;

export type SyncEnv = { secretKey: string; google: GoogleConfig | null };

type SourceRow = {
  id: string;
  family_id: string;
  external_calendar_id: string;
  connection: { provider: string; secret_encrypted: string };
};

/** Okno synchronizácie: týždeň dozadu, 60 dní dopredu. */
export function syncWindow(now = new Date()) {
  return { from: new Date(now.getTime() - 7 * DAY), to: new Date(now.getTime() + 60 * DAY) };
}

async function fetchSourceEvents(src: SourceRow, env: SyncEnv, from: Date, to: Date): Promise<ParsedEvent[]> {
  const secret = await decryptSecret(src.connection.secret_encrypted, env.secretKey);
  if (src.connection.provider === 'ics') {
    const res = await fetch(secret, { headers: { Accept: 'text/calendar' } });
    if (!res.ok) throw new Error(`ICS ${res.status}`);
    return parseIcs(await res.text(), from, to);
  }
  if (src.connection.provider === 'google') {
    if (!env.google) throw new Error('Google nie je nastavený (GOOGLE_CLIENT_ID)');
    const { access_token } = await refreshAccessToken(env.google, secret);
    return listEvents(access_token, src.external_calendar_id, from, to);
  }
  throw new Error(`Poskytovateľ ${src.connection.provider} zatiaľ nie je podporovaný`);
}

/** Synchronizuje zdroje (všetky viditeľné alebo vybrané) a vráti počty udalostí a chyby. */
export async function syncSources(db: SupabaseClient, env: SyncEnv, sourceIds?: string[]) {
  let q = db
    .from('calendar_sources')
    .select('id, family_id, external_calendar_id, connection:calendar_connections!inner(provider, secret_encrypted)')
    .eq('visible', true);
  if (sourceIds?.length) q = q.in('id', sourceIds);
  const { data, error } = await q;
  if (error) throw error;

  const { from, to } = syncWindow();
  const results: { source_id: string; events?: number; error?: string }[] = [];
  for (const src of (data ?? []) as unknown as SourceRow[]) {
    try {
      const events = await fetchSourceEvents(src, env, from, to);
      // Zverejnenie a názov pre rodinu si rodič nastavil sám: pri novom načítaní ich zachováme.
      const prev = await db.from('calendar_events').select('external_event_id, shared, shared_title').eq('source_id', src.id);
      if (prev.error) throw prev.error;
      const kept = new Map(
        (prev.data ?? []).map((p: { external_event_id: string; shared: boolean; shared_title: string | null }) => [p.external_event_id, p]),
      );
      const rows = events.map((e) => ({
        shared: kept.get(e.externalId)?.shared ?? false,
        shared_title: kept.get(e.externalId)?.shared_title ?? null,
        source_id: src.id,
        family_id: src.family_id,
        external_event_id: e.externalId,
        title: e.title,
        starts_at: e.startsAt.toISOString(),
        ends_at: e.endsAt.toISOString(),
        all_day: e.allDay,
      }));
      // Nahradí udalosti zdroja: zmazané v kalendári zmiznú aj tu.
      const del = await db.from('calendar_events').delete().eq('source_id', src.id);
      if (del.error) throw del.error;
      for (let i = 0; i < rows.length; i += 500) {
        const ins = await db.from('calendar_events').insert(rows.slice(i, i + 500));
        if (ins.error) throw ins.error;
      }
      await db.from('calendar_sources').update({ last_synced_at: new Date().toISOString() }).eq('id', src.id);
      results.push({ source_id: src.id, events: rows.length });
    } catch (e) {
      console.error('sync', src.id, e);
      results.push({ source_id: src.id, error: e instanceof Error ? e.message : String(e) });
    }
  }
  return results;
}
