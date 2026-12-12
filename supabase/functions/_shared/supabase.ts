import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import { HttpError, requireEnv } from './http.ts';

/** Klient so service role: obchádza RLS, používať len po overení oprávnení. */
export function adminClient(): SupabaseClient {
  return createClient(requireEnv('SUPABASE_URL'), requireEnv('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Klient v mene volajúceho používateľa (RLS platí) a jeho id. */
export async function userClient(req: Request): Promise<{ client: SupabaseClient; userId: string }> {
  const auth = req.headers.get('Authorization');
  if (!auth) throw new HttpError(401, 'Chýba prihlásenie');
  const client = createClient(requireEnv('SUPABASE_URL'), requireEnv('SUPABASE_ANON_KEY'), {
    global: { headers: { Authorization: auth } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await client.auth.getUser(auth.replace(/^Bearer\s+/i, ''));
  if (error || !data.user) throw new HttpError(401, 'Neplatné prihlásenie');
  return { client, userId: data.user.id };
}

export type Role = 'admin' | 'adult' | 'child';

/** Rola volajúceho v rodine (len aktívne členstvo), inak 403. */
export async function requireRole(client: SupabaseClient, familyId: string, allowed: Role[]): Promise<Role> {
  const { data, error } = await client.rpc('my_role', { fid: familyId });
  if (error) throw new HttpError(500, error.message);
  const role = data as Role | null;
  if (!role || !allowed.includes(role)) throw new HttpError(403, 'Na túto akciu nemáš oprávnenie');
  return role;
}
