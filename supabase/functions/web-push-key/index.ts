// Verejný VAPID kľúč pre web appku (prihlásenie na Web Push notifikácie, napr. iPhone z plochy).
import { handler, HttpError, json } from '../_shared/http.ts';

Deno.serve(
  handler(async () => {
    const publicKey = Deno.env.get('VAPID_PUBLIC_KEY');
    if (!publicKey) throw new HttpError(501, 'Web notifikácie ešte nie sú nastavené');
    return json({ publicKey });
  }),
);
