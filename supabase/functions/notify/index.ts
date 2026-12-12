// Odošle čakajúce notifikácie z notification_outbox cez Expo Push.
// Spúšťa ju Database Webhook (INSERT do notification_outbox) a pre istotu aj plánovač.
import { requireCronSecret } from '../_shared/cron.ts';
import { handler, json } from '../_shared/http.ts';
import { buildMessages, sendExpoPush, type OutboxRow } from '../_shared/push.ts';
import { adminClient } from '../_shared/supabase.ts';

Deno.serve(
  handler(async (req) => {
    requireCronSecret(req);
    const db = adminClient();
    const { data: rows, error } = await db
      .from('notification_outbox')
      .select('id, family_id, recipient_ids, kind, payload')
      .is('sent_at', null)
      .order('created_at')
      .limit(100);
    if (error) throw error;

    let sent = 0;
    for (const row of (rows ?? []) as OutboxRow[]) {
      const { data: tokens } = await db
        .from('push_tokens')
        .select('profile_id, expo_token, profile:profiles!inner(locale)')
        .in('profile_id', row.recipient_ids);
      const flat = (tokens ?? []).map((t) => ({
        profile_id: t.profile_id as string,
        expo_token: t.expo_token as string,
        locale: (t.profile as unknown as { locale: string } | null)?.locale ?? null,
      }));
      const messages = buildMessages(row, flat);
      try {
        if (messages.length) await sendExpoPush(messages, fetch, Deno.env.get('EXPO_ACCESS_TOKEN'));
        await db.from('notification_outbox').update({ sent_at: new Date().toISOString() }).eq('id', row.id);
        sent += messages.length;
      } catch (e) {
        console.error('push', row.id, e);
      }
    }
    return json({ processed: rows?.length ?? 0, sent });
  }),
);
