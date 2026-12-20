// Dospelý vygeneruje jednorazový kód (QR) na prihlásenie dieťaťa na jeho telefóne. Platí 10 minút.
import { normalizeCode, randomCode, sha256Hex } from '../_shared/crypto.ts';
import { handler, HttpError, json, readJson } from '../_shared/http.ts';
import { adminClient, requireRole, userClient } from '../_shared/supabase.ts';

const TTL_MS = 10 * 60 * 1000;

Deno.serve(
  handler(async (req) => {
    const { client, userId } = await userClient(req);
    const { family_id, child_id } = await readJson<{ family_id: string; child_id: string }>(req);
    await requireRole(client, family_id, ['admin', 'adult']);

    const admin = adminClient();
    // Väzbu na profiles treba pomenovať: family_members má dve (profile_id aj approved_by).
    const { data: member, error: memberError } = await admin
      .from('family_members')
      .select('role, status, profile:profiles!family_members_profile_id_fkey!inner(is_child_account)')
      .eq('family_id', family_id)
      .eq('profile_id', child_id)
      .maybeSingle();
    if (memberError) throw new HttpError(500, memberError.message);
    const profile = member?.profile as unknown as { is_child_account: boolean } | undefined;
    if (!member || member.role !== 'child' || !profile?.is_child_account) {
      throw new HttpError(404, 'Dieťa v tejto rodine neexistuje');
    }
    if (member.status !== 'active') throw new HttpError(409, 'Dieťa ešte musí schváliť admin rodiny');

    // Staré kódy nechá platiť do ich vypršania (rodič mohol ťuknúť dvakrát), zmaže len vypršané.
    await admin.from('child_login_codes').delete().eq('child_id', child_id).lt('expires_at', new Date().toISOString());
    const code = randomCode();
    const expiresAt = new Date(Date.now() + TTL_MS).toISOString();
    const { error } = await admin.from('child_login_codes').insert({
      family_id,
      child_id,
      code_hash: await sha256Hex(normalizeCode(code)),
      created_by: userId,
      expires_at: expiresAt,
    });
    if (error) throw new HttpError(500, error.message);
    return json({ code, expires_at: expiresAt });
  }),
);
