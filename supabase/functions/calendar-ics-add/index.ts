// Dospelý pripojí kalendár cez súkromný ICS odkaz (iCloud, Outlook, Google). Len čítanie.
import { encryptSecret } from '../_shared/crypto.ts';
import { syncSources } from '../_shared/calendar-sync.ts';
import { handler, HttpError, json, readJson, requireEnv } from '../_shared/http.ts';
import { normalizeIcsUrl, parseIcs } from '../_shared/ics.ts';
import { adminClient, requireRole, userClient } from '../_shared/supabase.ts';

Deno.serve(
  handler(async (req) => {
    const { client, userId } = await userClient(req);
    const body = await readJson<{ family_id: string; url: string; name: string }>(req);
    const name = body.name?.trim() || 'Kalendár';
    await requireRole(client, body.family_id, ['admin', 'adult']);

    let url: string;
    try {
      url = normalizeIcsUrl(body.url ?? '');
    } catch (e) {
      throw new HttpError(400, e instanceof Error ? e.message : 'Neplatný odkaz');
    }
    // Overí, že odkaz naozaj vracia kalendár.
    const res = await fetch(url, { headers: { Accept: 'text/calendar' } });
    if (!res.ok) throw new HttpError(400, `Kalendár sa nepodarilo stiahnuť (HTTP ${res.status})`);
    try {
      parseIcs(await res.text(), new Date(), new Date());
    } catch {
      throw new HttpError(400, 'Odkaz nevracia kalendár vo formáte ICS');
    }

    const secretKey = requireEnv('CALENDAR_SECRET_KEY');
    const admin = adminClient();
    const { data: conn, error } = await admin
      .from('calendar_connections')
      .insert({ profile_id: userId, provider: 'ics', account_label: name, secret_encrypted: await encryptSecret(url, secretKey) })
      .select('id')
      .single();
    if (error) throw new HttpError(error.code === '23505' ? 409 : 500, error.code === '23505' ? 'Kalendár s týmto názvom už máš' : error.message);
    const { data: source, error: srcErr } = await admin
      .from('calendar_sources')
      .insert({ connection_id: conn.id, family_id: body.family_id, external_calendar_id: 'ics', name })
      .select('id')
      .single();
    if (srcErr) throw new HttpError(500, srcErr.message);

    const [result] = await syncSources(admin, { secretKey, google: null }, [source.id]);
    return json({ connection_id: conn.id, source_id: source.id, sync: result });
  }),
);
