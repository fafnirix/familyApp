// Vráti adresu Google súhlasu; appka ju otvorí v prehliadači.
import { signState } from '../_shared/crypto.ts';
import { buildAuthUrl } from '../_shared/google.ts';
import { googleConfig } from '../_shared/google-config.ts';
import { handler, HttpError, json, readJson, requireEnv } from '../_shared/http.ts';
import { requireRole, userClient } from '../_shared/supabase.ts';

Deno.serve(
  handler(async (req) => {
    const cfg = googleConfig();
    if (!cfg) throw new HttpError(501, 'Prepojenie s Googlom ešte nie je nastavené');
    const { client, userId } = await userClient(req);
    const { family_id, return_to } = await readJson<{ family_id: string; return_to?: string }>(req);
    await requireRole(client, family_id, ['admin', 'adult']);
    const state = await signState(
      { uid: userId, family_id, return_to: return_to ?? null, exp: Date.now() + 10 * 60 * 1000 },
      requireEnv('OAUTH_STATE_SECRET'),
    );
    return json({ url: buildAuthUrl(cfg, state) });
  }),
);
