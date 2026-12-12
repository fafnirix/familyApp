// Texty notifikácií a odoslanie cez Expo Push API.

export type OutboxRow = {
  id: number;
  family_id: string;
  recipient_ids: string[];
  kind: 'message' | 'task_assigned' | 'task_done' | 'member_pending';
  payload: Record<string, string | null>;
};

type Texts = Record<OutboxRow['kind'], (p: OutboxRow['payload']) => { title: string; body: string }>;

const TEXTS: Record<'sk' | 'de' | 'en', Texts> = {
  sk: {
    message: (p) => ({ title: `Nový odkaz od ${p.author ?? 'člena rodiny'}`, body: p.body ?? '' }),
    task_assigned: (p) => ({ title: 'Nová úloha pre teba', body: `${p.title}${p.by ? ` (od ${p.by})` : ''}` }),
    task_done: (p) => ({ title: 'Úloha čaká na schválenie', body: `${p.by ?? 'Dieťa'}: ${p.title}` }),
    member_pending: (p) => ({ title: 'Nový člen čaká na schválenie', body: p.name ?? '' }),
  },
  de: {
    message: (p) => ({ title: `Neue Nachricht von ${p.author ?? 'einem Familienmitglied'}`, body: p.body ?? '' }),
    task_assigned: (p) => ({ title: 'Neue Aufgabe für dich', body: `${p.title}${p.by ? ` (von ${p.by})` : ''}` }),
    task_done: (p) => ({ title: 'Aufgabe wartet auf Bestätigung', body: `${p.by ?? 'Kind'}: ${p.title}` }),
    member_pending: (p) => ({ title: 'Neues Mitglied wartet auf Bestätigung', body: p.name ?? '' }),
  },
  en: {
    message: (p) => ({ title: `New note from ${p.author ?? 'a family member'}`, body: p.body ?? '' }),
    task_assigned: (p) => ({ title: 'New task for you', body: `${p.title}${p.by ? ` (from ${p.by})` : ''}` }),
    task_done: (p) => ({ title: 'Task waiting for approval', body: `${p.by ?? 'Child'}: ${p.title}` }),
    member_pending: (p) => ({ title: 'New member waiting for approval', body: p.name ?? '' }),
  },
};

export type PushMessage = { to: string; title: string; body: string; data: Record<string, unknown>; sound: 'default' };

/** Zostaví správy pre všetky tokeny príjemcov v ich jazyku (neznámy jazyk = slovenčina). */
export function buildMessages(
  row: OutboxRow,
  tokens: { profile_id: string; expo_token: string; locale: string | null }[],
): PushMessage[] {
  return tokens
    .filter((t) => row.recipient_ids.includes(t.profile_id))
    .map((t) => {
      const lang = (t.locale ?? 'sk') in TEXTS ? (t.locale as 'sk' | 'de' | 'en') : 'sk';
      const { title, body } = TEXTS[lang][row.kind](row.payload);
      return { to: t.expo_token, title, body, data: { kind: row.kind, ...row.payload }, sound: 'default' as const };
    });
}

export async function sendExpoPush(messages: PushMessage[], fetchFn: typeof fetch = fetch, accessToken?: string) {
  for (let i = 0; i < messages.length; i += 100) {
    const res = await fetchFn('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: JSON.stringify(messages.slice(i, i + 100)),
    });
    if (!res.ok) throw new Error(`Expo push ${res.status}: ${await res.text()}`);
  }
}
