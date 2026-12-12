// Dospelý založí dieťaťu účet bez e-mailu. Ak ho zakladá admin, dieťa je hneď aktívne,
// inak čaká na schválenie adminom.
import { handler, HttpError, json, readJson } from '../_shared/http.ts';
import { randomPassword } from '../_shared/crypto.ts';
import { adminClient, requireRole, userClient } from '../_shared/supabase.ts';

type Body = { family_id: string; nickname: string; birth_year: number };

Deno.serve(
  handler(async (req) => {
    const { client, userId } = await userClient(req);
    const body = await readJson<Body>(req);
    const nickname = body.nickname?.trim();
    const year = Number(body.birth_year);
    if (!body.family_id || !nickname || nickname.length < 2 || nickname.length > 30) {
      throw new HttpError(400, 'Prezývka musí mať 2 až 30 znakov');
    }
    if (!Number.isInteger(year) || year < 2000 || year > new Date().getFullYear()) {
      throw new HttpError(400, 'Neplatný rok narodenia');
    }
    const role = await requireRole(client, body.family_id, ['admin', 'adult']);

    const admin = adminClient();
    const domain = Deno.env.get('CHILD_EMAIL_DOMAIN') ?? 'deti.invalid';
    const { data: created, error } = await admin.auth.admin.createUser({
      email: `dieta-${crypto.randomUUID()}@${domain}`,
      password: randomPassword(), // dieťa sa heslom neprihlasuje, len jednorazovým kódom
      email_confirm: true,
      user_metadata: { display_name: nickname, child: true },
    });
    if (error || !created.user) throw new HttpError(500, error?.message ?? 'Účet sa nepodarilo vytvoriť');
    const childId = created.user.id;

    const steps = [
      admin.from('profiles').update({ birth_year: year, is_child_account: true }).eq('id', childId),
      admin.from('family_members').insert({
        family_id: body.family_id,
        profile_id: childId,
        role: 'child',
        status: role === 'admin' ? 'active' : 'pending',
        ...(role === 'admin' ? { approved_by: userId, approved_at: new Date().toISOString() } : {}),
      }),
      admin
        .from('activity_log')
        .insert({ family_id: body.family_id, actor_id: userId, action: 'create_child', entity: 'profile', entity_id: childId }),
    ];
    for (const step of steps) {
      const { error } = await step;
      if (error) {
        await admin.auth.admin.deleteUser(childId);
        throw new HttpError(500, error.message);
      }
    }
    return json({ child_id: childId, status: role === 'admin' ? 'active' : 'pending' });
  }),
);
