// Google sem presmeruje po súhlase. Uloží refresh token (zašifrovaný), pridá kalendáre
// ako zdroje rodiny (zapnutý je len hlavný) a vráti používateľa do appky.
import { encryptSecret, verifyState } from '../_shared/crypto.ts';
import { syncSources } from '../_shared/calendar-sync.ts';
import { exchangeCode, fetchEmail, listCalendars } from '../_shared/google.ts';
import { googleConfig } from '../_shared/google-config.ts';
import { requireEnv } from '../_shared/http.ts';
import { adminClient } from '../_shared/supabase.ts';

type State = { uid: string; family_id: string; return_to: string | null; exp: number };

function allowedReturn(target: string | null): string {
  const allowed = (Deno.env.get('APP_REDIRECT_URLS') ?? 'familyapp://').split(',').map((s) => s.trim());
  return target && allowed.some((a) => target.startsWith(a)) ? target : allowed[0]!;
}

function back(target: string, params: Record<string, string>) {
  const url = new URL(target);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  return Response.redirect(url.toString(), 302);
}

Deno.serve(async (req) => {
  const params = new URL(req.url).searchParams;
  let state: State;
  try {
    state = await verifyState<State>(params.get('state') ?? '', requireEnv('OAUTH_STATE_SECRET'));
  } catch {
    return new Response('Neplatný alebo vypršaný odkaz. Skús prepojenie znova z appky.', { status: 400 });
  }
  const target = allowedReturn(state.return_to);
  const code = params.get('code');
  const cfg = googleConfig();
  if (!code || !cfg) return back(target, { calendar: 'error', reason: params.get('error') ?? 'config' });

  try {
    const admin = adminClient();
    const secretKey = requireEnv('CALENDAR_SECRET_KEY');
    const tokens = await exchangeCode(cfg, code);
    if (!tokens.refresh_token) throw new Error('Google nevrátil refresh token');
    const email = await fetchEmail(tokens.access_token);

    // Používateľ musí byť stále aktívny dospelý v rodine.
    const { data: member } = await admin
      .from('family_members')
      .select('role')
      .eq('family_id', state.family_id)
      .eq('profile_id', state.uid)
      .eq('status', 'active')
      .maybeSingle();
    if (!member || member.role === 'child') throw new Error('Nie si dospelý člen rodiny');

    const { data: conn, error } = await admin
      .from('calendar_connections')
      .upsert(
        {
          profile_id: state.uid,
          provider: 'google',
          account_label: email,
          secret_encrypted: await encryptSecret(tokens.refresh_token, secretKey),
          scopes: tokens.scope.split(' '),
        },
        { onConflict: 'profile_id,provider,account_label' },
      )
      .select('id')
      .single();
    if (error) throw error;

    const calendars = await listCalendars(tokens.access_token);
    const sources = calendars.map((c) => ({
      connection_id: conn.id,
      family_id: state.family_id,
      external_calendar_id: c.id,
      name: c.summary,
      color: c.backgroundColor ?? null,
      visible: !!c.primary,
    }));
    if (sources.length) {
      const { error: srcErr } = await admin
        .from('calendar_sources')
        .upsert(sources, { onConflict: 'connection_id,family_id,external_calendar_id', ignoreDuplicates: true });
      if (srcErr) throw srcErr;
    }
    const { data: visible } = await admin
      .from('calendar_sources')
      .select('id')
      .eq('connection_id', conn.id)
      .eq('family_id', state.family_id)
      .eq('visible', true);
    await syncSources(admin, { secretKey, google: cfg }, (visible ?? []).map((s) => s.id));
    return back(target, { calendar: 'connected' });
  } catch (e) {
    console.error('google callback', e);
    return back(target, { calendar: 'error', reason: 'exchange' });
  }
});
