// Google OAuth 2.0 a Calendar API v3 cez fetch (bez SDK).
import type { ParsedEvent } from './ics.ts';

export const GOOGLE_SCOPES = [
  'openid',
  'email',
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
  'https://www.googleapis.com/auth/calendar.events.readonly',
];

export type GoogleConfig = { clientId: string; clientSecret: string; redirectUri: string };

export function buildAuthUrl(cfg: GoogleConfig, state: string): string {
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search = new URLSearchParams({
    client_id: cfg.clientId,
    redirect_uri: cfg.redirectUri,
    response_type: 'code',
    scope: GOOGLE_SCOPES.join(' '),
    access_type: 'offline',
    prompt: 'consent', // aby Google vždy vrátil refresh token
    include_granted_scopes: 'true',
    state,
  }).toString();
  return url.toString();
}

type TokenResponse = { access_token: string; refresh_token?: string; scope: string; expires_in: number };

async function tokenRequest(body: Record<string, string>, fetchFn: typeof fetch): Promise<TokenResponse> {
  const res = await fetchFn('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(body),
  });
  if (!res.ok) throw new Error(`Google token ${res.status}: ${await res.text()}`);
  return (await res.json()) as TokenResponse;
}

export function exchangeCode(cfg: GoogleConfig, code: string, fetchFn: typeof fetch = fetch) {
  return tokenRequest(
    { code, client_id: cfg.clientId, client_secret: cfg.clientSecret, redirect_uri: cfg.redirectUri, grant_type: 'authorization_code' },
    fetchFn,
  );
}

export function refreshAccessToken(cfg: GoogleConfig, refreshToken: string, fetchFn: typeof fetch = fetch) {
  return tokenRequest(
    { refresh_token: refreshToken, client_id: cfg.clientId, client_secret: cfg.clientSecret, grant_type: 'refresh_token' },
    fetchFn,
  );
}

async function api<T>(accessToken: string, url: string, fetchFn: typeof fetch): Promise<T> {
  const res = await fetchFn(url, { headers: { Authorization: `Bearer ${accessToken}` } });
  if (!res.ok) throw new Error(`Google API ${res.status}: ${await res.text()}`);
  return (await res.json()) as T;
}

export async function fetchEmail(accessToken: string, fetchFn: typeof fetch = fetch): Promise<string> {
  const info = await api<{ email: string }>(accessToken, 'https://openidconnect.googleapis.com/v1/userinfo', fetchFn);
  return info.email;
}

export type GoogleCalendar = { id: string; summary: string; primary?: boolean; backgroundColor?: string };

export async function listCalendars(accessToken: string, fetchFn: typeof fetch = fetch): Promise<GoogleCalendar[]> {
  const out: GoogleCalendar[] = [];
  let pageToken: string | undefined;
  do {
    const url = new URL('https://www.googleapis.com/calendar/v3/users/me/calendarList');
    url.searchParams.set('maxResults', '250');
    if (pageToken) url.searchParams.set('pageToken', pageToken);
    const page = await api<{ items?: GoogleCalendar[]; nextPageToken?: string }>(accessToken, url.toString(), fetchFn);
    out.push(...(page.items ?? []));
    pageToken = page.nextPageToken;
  } while (pageToken);
  return out;
}

type GoogleEvent = {
  id: string;
  status?: string;
  summary?: string;
  start?: { date?: string; dateTime?: string };
  end?: { date?: string; dateTime?: string };
};

/** Celodenný dátum "2026-12-20" ako polnoc UTC, rovnako ako pri ICS. */
const parseWhen = (w: { date?: string; dateTime?: string } | undefined) =>
  w?.dateTime ? new Date(w.dateTime) : w?.date ? new Date(`${w.date}T00:00:00Z`) : null;

export function mapGoogleEvent(e: GoogleEvent): ParsedEvent | null {
  if (e.status === 'cancelled') return null;
  const start = parseWhen(e.start);
  const end = parseWhen(e.end) ?? start;
  if (!start || !end) return null;
  return { externalId: e.id, title: e.summary || '(bez názvu)', startsAt: start, endsAt: end, allDay: !!e.start?.date };
}

/** Udalosti v okne [from, to), opakované rozbalené (singleEvents). */
export async function listEvents(
  accessToken: string,
  calendarId: string,
  from: Date,
  to: Date,
  fetchFn: typeof fetch = fetch,
): Promise<ParsedEvent[]> {
  const out: ParsedEvent[] = [];
  let pageToken: string | undefined;
  do {
    const url = new URL(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`);
    url.search = new URLSearchParams({
      singleEvents: 'true',
      orderBy: 'startTime',
      timeMin: from.toISOString(),
      timeMax: to.toISOString(),
      maxResults: '2500',
      ...(pageToken ? { pageToken } : {}),
    }).toString();
    const page = await api<{ items?: GoogleEvent[]; nextPageToken?: string }>(accessToken, url.toString(), fetchFn);
    for (const item of page.items ?? []) {
      const ev = mapGoogleEvent(item);
      if (ev) out.push(ev);
    }
    pageToken = page.nextPageToken;
  } while (pageToken);
  return out;
}
