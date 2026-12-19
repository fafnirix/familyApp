// Texty notifikácií a odoslanie cez Expo Push API.

export type OutboxRow = {
  id: number;
  family_id: string;
  recipient_ids: string[];
  kind: 'message' | 'task_assigned' | 'task_done' | 'member_pending' | 'task_new' | 'shopping_item';
  payload: Record<string, string | null>;
};

/** `forMe`: príjemca je adresát odkazu. */
type Texts = Record<OutboxRow['kind'], (p: OutboxRow['payload'], forMe: boolean) => { title: string; body: string }>;

const TEXTS: Record<'sk' | 'de' | 'en', Texts> = {
  sk: {
    message: (p, forMe) => ({
      title: forMe
        ? `Odkaz pre teba od ${p.author ?? 'člena rodiny'}`
        : `Nový odkaz od ${p.author ?? 'člena rodiny'}${p.recipient ? ` pre ${p.recipient}` : ''}`,
      body: p.body ?? '',
    }),
    task_new: (p) => ({ title: 'Nová úloha', body: `${p.title}${p.by ? ` (od ${p.by})` : ''}` }),
    shopping_item: (p) => ({ title: `Kúpiť: ${p.name ?? ''}`, body: `${p.list ?? 'Nákup'}${p.by ? ` · pridal(a) ${p.by}` : ''}` }),
    task_assigned: (p) => ({ title: 'Nová úloha pre teba', body: `${p.title}${p.by ? ` (od ${p.by})` : ''}` }),
    task_done: (p) => ({ title: 'Úloha čaká na schválenie', body: `${p.by ?? 'Dieťa'}: ${p.title}` }),
    member_pending: (p) => ({ title: 'Nový člen čaká na schválenie', body: p.name ?? '' }),
  },
  de: {
    message: (p, forMe) => ({
      title: forMe
        ? `Nachricht für dich von ${p.author ?? 'einem Familienmitglied'}`
        : `Neue Nachricht von ${p.author ?? 'einem Familienmitglied'}${p.recipient ? ` für ${p.recipient}` : ''}`,
      body: p.body ?? '',
    }),
    task_new: (p) => ({ title: 'Neue Aufgabe', body: `${p.title}${p.by ? ` (von ${p.by})` : ''}` }),
    shopping_item: (p) => ({ title: `Kaufen: ${p.name ?? ''}`, body: `${p.list ?? 'Einkauf'}${p.by ? ` · von ${p.by}` : ''}` }),
    task_assigned: (p) => ({ title: 'Neue Aufgabe für dich', body: `${p.title}${p.by ? ` (von ${p.by})` : ''}` }),
    task_done: (p) => ({ title: 'Aufgabe wartet auf Bestätigung', body: `${p.by ?? 'Kind'}: ${p.title}` }),
    member_pending: (p) => ({ title: 'Neues Mitglied wartet auf Bestätigung', body: p.name ?? '' }),
  },
  en: {
    message: (p, forMe) => ({
      title: forMe
        ? `Note for you from ${p.author ?? 'a family member'}`
        : `New note from ${p.author ?? 'a family member'}${p.recipient ? ` for ${p.recipient}` : ''}`,
      body: p.body ?? '',
    }),
    task_new: (p) => ({ title: 'New task', body: `${p.title}${p.by ? ` (from ${p.by})` : ''}` }),
    shopping_item: (p) => ({ title: `Buy: ${p.name ?? ''}`, body: `${p.list ?? 'Shopping'}${p.by ? ` · added by ${p.by}` : ''}` }),
    task_assigned: (p) => ({ title: 'New task for you', body: `${p.title}${p.by ? ` (from ${p.by})` : ''}` }),
    task_done: (p) => ({ title: 'Task waiting for approval', body: `${p.by ?? 'Child'}: ${p.title}` }),
    member_pending: (p) => ({ title: 'New member waiting for approval', body: p.name ?? '' }),
  },
};

export type PushMessage = {
  to: string;
  title: string;
  body: string;
  data: Record<string, unknown>;
  sound: 'default';
  priority: 'high';
  channelId: 'default';
};

/** Zostaví správy pre všetky tokeny príjemcov v ich jazyku (neznámy jazyk = slovenčina). */
export function buildMessages(
  row: OutboxRow,
  tokens: { profile_id: string; expo_token: string; locale: string | null }[],
): PushMessage[] {
  return tokens
    .filter((t) => row.recipient_ids.includes(t.profile_id))
    .map((t) => {
      const lang = (t.locale ?? 'sk') in TEXTS ? (t.locale as 'sk' | 'de' | 'en') : 'sk';
      const { title, body } = TEXTS[lang][row.kind](row.payload, row.payload.recipient_id === t.profile_id);
      return { to: t.expo_token, title, body, data: { kind: row.kind, ...row.payload }, sound: 'default' as const, priority: 'high' as const, channelId: 'default' as const };
    });
}

export type PushTicketError = { to: string; error: string; message: string };

/**
 * Odošle správy cez Expo. Expo odpovie 200 aj vtedy, keď konkrétna správa zlyhá
 * (napr. DeviceNotRegistered, InvalidCredentials); také chyby vráti zvlášť.
 */
export async function sendExpoPush(
  messages: PushMessage[],
  fetchFn: typeof fetch = fetch,
  accessToken?: string,
): Promise<PushTicketError[]> {
  const errors: PushTicketError[] = [];
  for (let i = 0; i < messages.length; i += 100) {
    const batch = messages.slice(i, i + 100);
    const res = await fetchFn('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: JSON.stringify(batch),
    });
    if (!res.ok) throw new Error(`Expo push ${res.status}: ${await res.text()}`);
    const body = (await res.json().catch(() => null)) as {
      data?: { status: string; message?: string; details?: { error?: string } }[];
    } | null;
    (body?.data ?? []).forEach((ticket, j) => {
      if (ticket.status === 'error') {
        errors.push({ to: batch[j]!.to, error: ticket.details?.error ?? 'Unknown', message: ticket.message ?? '' });
      }
    });
  }
  return errors;
}
