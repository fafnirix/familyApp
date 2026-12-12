// Plánovaná synchronizácia všetkých zapnutých kalendárov (každých 15 minút, pozri supabase/schedules.sql).
import { syncSources } from '../_shared/calendar-sync.ts';
import { requireCronSecret } from '../_shared/cron.ts';
import { googleConfig } from '../_shared/google-config.ts';
import { handler, json, requireEnv } from '../_shared/http.ts';
import { adminClient } from '../_shared/supabase.ts';

Deno.serve(
  handler(async (req) => {
    requireCronSecret(req);
    const body = req.headers.get('content-type')?.includes('json') ? await req.json().catch(() => ({})) : {};
    const results = await syncSources(
      adminClient(),
      { secretKey: requireEnv('CALENDAR_SECRET_KEY'), google: googleConfig() },
      Array.isArray(body.source_ids) ? body.source_ids : undefined,
    );
    return json({ results });
  }),
);
