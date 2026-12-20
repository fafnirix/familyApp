// Telefón dieťaťa vymení jednorazový kód za prihlasovací token (verifyOtp na klientovi).
import { normalizeCode, sha256Hex } from '../_shared/crypto.ts';
import { handler, HttpError, json, readJson } from '../_shared/http.ts';
import { adminClient } from '../_shared/supabase.ts';

Deno.serve(
  handler(async (req) => {
    const { code } = await readJson<{ code: string }>(req);
    if (!code) throw new HttpError(400, 'Chýba kód');
    const admin = adminClient();
    const hash = await sha256Hex(normalizeCode(code));

    // Atomicky označí kód ako použitý, takže ho nejde použiť dvakrát.
    const { data: row, error } = await admin
      .from('child_login_codes')
      .update({ used_at: new Date().toISOString() })
      .eq('code_hash', hash)
      .is('used_at', null)
      .gt('expires_at', new Date().toISOString())
      .select('child_id')
      .maybeSingle();
    if (error) throw new HttpError(500, error.message);
    if (!row) {
      // Presnejší dôvod, aby rodič vedel, čo urobiť.
      const { data: known } = await admin.from('child_login_codes').select('used_at, expires_at').eq('code_hash', hash).maybeSingle();
      if (!known) throw new HttpError(400, 'Kód nepoznám. Skontroluj písmená alebo vygeneruj nový.');
      if (known.used_at) throw new HttpError(400, 'Tento kód už bol použitý. Vygeneruj nový.');
      throw new HttpError(400, 'Kód vypršal. Vygeneruj nový.');
    }

    const { data: user, error: userErr } = await admin.auth.admin.getUserById(row.child_id);
    if (userErr || !user.user?.email) throw new HttpError(500, 'Účet dieťaťa sa nenašiel');
    const { data: link, error: linkErr } = await admin.auth.admin.generateLink({ type: 'magiclink', email: user.user.email });
    if (linkErr || !link.properties?.hashed_token) throw new HttpError(500, linkErr?.message ?? 'Prihlásenie zlyhalo');
    return json({ token_hash: link.properties.hashed_token });
  }),
);
