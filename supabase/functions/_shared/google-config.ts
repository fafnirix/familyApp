import type { GoogleConfig } from './google.ts';

/** Google je voliteľný: bez GOOGLE_CLIENT_ID funguje len ICS. */
export function googleConfig(): GoogleConfig | null {
  const clientId = Deno.env.get('GOOGLE_CLIENT_ID');
  const clientSecret = Deno.env.get('GOOGLE_CLIENT_SECRET');
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret, redirectUri: `${Deno.env.get('SUPABASE_URL')}/functions/v1/google-oauth-callback` };
}
