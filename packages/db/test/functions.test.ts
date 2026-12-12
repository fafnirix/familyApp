import { describe, expect, it } from 'vitest';

import {
  decryptSecret,
  encryptSecret,
  normalizeCode,
  randomCode,
  sha256Hex,
  signState,
  verifyState,
} from '../../../supabase/functions/_shared/crypto.ts';
import { normalizeIcsUrl, parseIcs } from '../../../supabase/functions/_shared/ics.ts';

const KEY = Buffer.alloc(32, 7).toString('base64');

describe('crypto', () => {
  it('zašifruje a dešifruje tajomstvo, iný kľúč zlyhá', async () => {
    const enc = await encryptSecret('https://p01-caldav.icloud.com/secret.ics', KEY);
    expect(enc.startsWith('v1.')).toBe(true);
    expect(enc).not.toContain('icloud');
    expect(await decryptSecret(enc, KEY)).toBe('https://p01-caldav.icloud.com/secret.ics');
    await expect(decryptSecret(enc, Buffer.alloc(32, 8).toString('base64'))).rejects.toThrow();
  });

  it('kód pre dieťa má tvar XXXX-XXXX a dá sa zadať aj ručne', () => {
    const code = randomCode();
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
    expect(normalizeCode(code.toLowerCase().replace('-', ' '))).toBe(code);
  });

  it('hash je stabilný', async () => {
    expect(await sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });

  it('podpísaný stav OAuth odhalí úpravu a vypršanie', async () => {
    const state = await signState({ uid: 'u1', family_id: 'f1', exp: Date.now() + 60_000 }, 'tajne');
    expect((await verifyState<{ uid: string; exp: number }>(state, 'tajne')).uid).toBe('u1');
    await expect(verifyState(state, 'ine')).rejects.toThrow();
    const [body, sig] = state.split('.');
    const forged = Buffer.from(JSON.stringify({ uid: 'u2', exp: Date.now() + 60_000 })).toString('base64url');
    await expect(verifyState(`${forged}.${sig}`, 'tajne')).rejects.toThrow();
    expect(body).toBeTruthy();
    await expect(verifyState(state, 'tajne', Date.now() + 120_000)).rejects.toThrow();
  });
});

const VTIMEZONE = `BEGIN:VTIMEZONE
TZID:Europe/Bratislava
BEGIN:DAYLIGHT
TZOFFSETFROM:+0100
TZOFFSETTO:+0200
TZNAME:CEST
DTSTART:19700329T020000
RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU
END:DAYLIGHT
BEGIN:STANDARD
TZOFFSETFROM:+0200
TZOFFSETTO:+0100
TZNAME:CET
DTSTART:19701025T030000
RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU
END:STANDARD
END:VTIMEZONE`;

const ICS = `BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//Test//SK
${VTIMEZONE}
BEGIN:VEVENT
UID:zubar
SUMMARY:Zubár
DTSTART:20261215T090000Z
DTEND:20261215T093000Z
END:VEVENT
BEGIN:VEVENT
UID:narodeniny
SUMMARY:Narodeniny babky
DTSTART;VALUE=DATE:20261220
DTEND;VALUE=DATE:20261221
END:VEVENT
BEGIN:VEVENT
UID:plavanie
SUMMARY:Plávanie
DTSTART;TZID=Europe/Bratislava:20261019T170000
DTEND;TZID=Europe/Bratislava:20261019T180000
RRULE:FREQ=WEEKLY;BYDAY=MO
EXDATE;TZID=Europe/Bratislava:20261102T170000
END:VEVENT
BEGIN:VEVENT
UID:plavanie
RECURRENCE-ID;TZID=Europe/Bratislava:20261109T170000
SUMMARY:Plávanie (neskôr)
DTSTART;TZID=Europe/Bratislava:20261109T190000
DTEND;TZID=Europe/Bratislava:20261109T200000
END:VEVENT
BEGIN:VEVENT
UID:zrusene
SUMMARY:Zrušené
STATUS:CANCELLED
DTSTART:20261216T090000Z
DTEND:20261216T100000Z
END:VEVENT
END:VCALENDAR`.replace(/\n/g, '\r\n');

describe('ICS kalendár', () => {
  const events = parseIcs(ICS, new Date('2026-10-19T00:00:00Z'), new Date('2026-11-17T00:00:00Z'));

  it('rozbalí týždenné opakovanie s výnimkou a vynechaným dňom', () => {
    const swims = events.filter((e) => e.externalId.startsWith('plavanie'));
    expect(swims.map((e) => e.startsAt.toISOString())).toEqual([
      '2026-10-19T15:00:00.000Z', // CEST: 17:00 = 15:00 UTC
      '2026-10-26T16:00:00.000Z', // po zmene času CET: 17:00 = 16:00 UTC
      // 2.11. vynechané (EXDATE)
      '2026-11-09T18:00:00.000Z', // presunuté na 19:00
      '2026-11-16T16:00:00.000Z',
    ]);
    expect(swims[2]?.title).toBe('Plávanie (neskôr)');
    expect(new Set(swims.map((e) => e.externalId)).size).toBe(4);
  });

  it('jednorazové, celodenné a zrušené udalosti', () => {
    const dec = parseIcs(ICS, new Date('2026-12-14T00:00:00Z'), new Date('2026-12-31T00:00:00Z'));
    expect(dec.filter((e) => !e.externalId.startsWith('plavanie')).map((e) => [e.externalId, e.allDay])).toEqual([
      ['zubar', false],
      ['narodeniny', true],
    ]);
  });

  it('webcal odkaz sa zmení na https a http sa odmietne', () => {
    expect(normalizeIcsUrl(' webcal://p52-caldav.icloud.com/published/2/abc ')).toBe(
      'https://p52-caldav.icloud.com/published/2/abc',
    );
    expect(() => normalizeIcsUrl('http://example.com/a.ics')).toThrow();
  });
});

describe('Google a push', async () => {
  const { mapGoogleEvent, buildAuthUrl } = await import('../../../supabase/functions/_shared/google.ts');
  const { buildMessages } = await import('../../../supabase/functions/_shared/push.ts');

  it('mapuje udalosti z Google vrátane celodenných a zrušených', () => {
    expect(mapGoogleEvent({ id: 'a', status: 'cancelled' })).toBeNull();
    expect(mapGoogleEvent({ id: 'b', summary: 'Výlet', start: { date: '2026-12-24' }, end: { date: '2026-12-25' } })).toEqual({
      externalId: 'b',
      title: 'Výlet',
      startsAt: new Date('2026-12-24T00:00:00Z'),
      endsAt: new Date('2026-12-25T00:00:00Z'),
      allDay: true,
    });
  });

  it('OAuth adresa žiada offline prístup a len čítanie kalendára', () => {
    const url = new URL(buildAuthUrl({ clientId: 'id', clientSecret: 's', redirectUri: 'https://x/cb' }, 'st'));
    expect(url.searchParams.get('access_type')).toBe('offline');
    expect(url.searchParams.get('scope')).toContain('calendar.events.readonly');
    expect(url.searchParams.get('scope')).not.toMatch(/auth\/calendar(\s|$)/);
  });

  it('notifikácia ide len príjemcom a v ich jazyku', () => {
    const msgs = buildMessages(
      { id: 1, family_id: 'f', recipient_ids: ['p1', 'p2'], kind: 'task_assigned', payload: { title: 'Upratať', by: 'Mama' } },
      [
        { profile_id: 'p1', expo_token: 'T1', locale: 'de' },
        { profile_id: 'p2', expo_token: 'T2', locale: 'xx' },
        { profile_id: 'p3', expo_token: 'T3', locale: 'sk' },
      ],
    );
    expect(msgs.map((m) => [m.to, m.title, m.body])).toEqual([
      ['T1', 'Neue Aufgabe für dich', 'Upratať (von Mama)'],
      ['T2', 'Nová úloha pre teba', 'Upratať (od Mama)'],
    ]);
  });

  it('adresát odkazu dostane "pre teba", ostatní vidia komu je odkaz; nákup a nová úloha majú vlastný text', () => {
    const tokens = [
      { profile_id: 'p1', expo_token: 'T1', locale: 'sk' },
      { profile_id: 'p2', expo_token: 'T2', locale: 'en' },
    ];
    const msg = buildMessages(
      { id: 2, family_id: 'f', recipient_ids: ['p1', 'p2'], kind: 'message', payload: { author: 'Otec', body: 'Volala babka', recipient_id: 'p1', recipient: 'Mama' } },
      tokens,
    );
    expect(msg.map((m) => m.title)).toEqual(['Odkaz pre teba od Otec', 'New note from Otec for Mama']);
    const shop = buildMessages(
      { id: 3, family_id: 'f', recipient_ids: ['p1'], kind: 'shopping_item', payload: { name: 'Mlieko', list: 'Potraviny', by: 'Miško' } },
      tokens,
    );
    expect(shop.map((m) => [m.title, m.body])).toEqual([['Kúpiť: Mlieko', 'Potraviny · pridal(a) Miško']]);
    const task = buildMessages(
      { id: 4, family_id: 'f', recipient_ids: ['p2'], kind: 'task_new', payload: { title: 'Vyniesť smeti', by: 'Otec' } },
      tokens,
    );
    expect(task.map((m) => m.title)).toEqual(['New task']);
  });
});
