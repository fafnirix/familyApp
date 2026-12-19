// Odoslanie Web Push notifikácií (web appka, aj iPhone s appkou pridanou na plochu).
import webpush from 'web-push';

export type WebPushConfig = { publicKey: string; privateKey: string; subject: string };

export function webPushConfig(): WebPushConfig | null {
  const publicKey = Deno.env.get('VAPID_PUBLIC_KEY');
  const privateKey = Deno.env.get('VAPID_PRIVATE_KEY');
  if (!publicKey || !privateKey) return null;
  return { publicKey, privateKey, subject: Deno.env.get('VAPID_SUBJECT') ?? 'https://familyapp-mobile.vercel.app' };
}

export type WebPushResult = { token: string; ok: boolean; gone: boolean; status: number; message: string };

/** `token` je JSON PushSubscription uložený v push_tokens.expo_token. */
export async function sendWebPush(
  token: string,
  payload: { title: string; body: string; url?: string; data?: Record<string, unknown> },
  cfg: WebPushConfig,
  fetchFn: typeof fetch = fetch,
): Promise<WebPushResult> {
  let sub: { endpoint: string; keys: { p256dh: string; auth: string } };
  try {
    sub = JSON.parse(token);
  } catch {
    return { token, ok: false, gone: true, status: 0, message: 'Neplatná subscription' };
  }
  const details = webpush.generateRequestDetails(sub, JSON.stringify(payload), {
    TTL: 24 * 3600,
    urgency: 'high',
    vapidDetails: { subject: cfg.subject, publicKey: cfg.publicKey, privateKey: cfg.privateKey },
  });
  const res = await fetchFn(details.endpoint, {
    method: details.method,
    headers: details.headers as Record<string, string>,
    body: details.body,
  });
  const ok = res.status >= 200 && res.status < 300;
  return {
    token,
    ok,
    // 404/410: prehliadač subscription zrušil, už nikdy nebude fungovať.
    gone: res.status === 404 || res.status === 410,
    status: res.status,
    message: ok ? '' : (await res.text().catch(() => '')).slice(0, 200),
  };
}
