import ICAL from 'ical.js';

export type ParsedEvent = {
  externalId: string;
  title: string;
  startsAt: Date;
  endsAt: Date;
  allDay: boolean;
};

/** webcal:// odkazy z iCloudu a Outlooku sú obyčajné HTTPS adresy. */
export function normalizeIcsUrl(input: string): string {
  const url = new URL(input.trim().replace(/^webcals?:\/\//i, 'https://'));
  if (url.protocol !== 'https:') throw new Error('Odkaz na kalendár musí byť https alebo webcal');
  return url.toString();
}

const MAX_OCCURRENCES = 500;

/**
 * Rozbalí udalosti z ICS (vrátane opakovaných a výnimiek) do intervalu [from, to).
 * Časové pásma z VTIMEZONE sa zaregistrujú, takže časy sedia aj pre letný čas.
 */
export function parseIcs(text: string, from: Date, to: Date): ParsedEvent[] {
  const root = new ICAL.Component(ICAL.parse(text));
  for (const tz of root.getAllSubcomponents('vtimezone')) {
    ICAL.TimezoneService.register(tz);
  }

  const vevents = root.getAllSubcomponents('vevent');
  const masters = new Map<string, InstanceType<typeof ICAL.Event>>();
  const exceptions: InstanceType<typeof ICAL.Event>[] = [];
  for (const v of vevents) {
    const ev = new ICAL.Event(v);
    if (ev.isRecurrenceException()) exceptions.push(ev);
    else masters.set(ev.uid, ev);
  }
  for (const ex of exceptions) {
    const master = masters.get(ex.uid);
    if (master) master.relateException(ex);
    else masters.set(`${ex.uid}#${ex.recurrenceId.toString()}`, ex);
  }

  const out: ParsedEvent[] = [];
  const push = (id: string, title: string, start: ICAL.Time, end: ICAL.Time) => {
    const s = start.toJSDate();
    const e = end.toJSDate();
    if (e > from && s < to) {
      out.push({ externalId: id, title: title || '(bez názvu)', startsAt: s, endsAt: e, allDay: start.isDate });
    }
  };

  for (const ev of masters.values()) {
    if (ev.component.getFirstPropertyValue('status') === 'CANCELLED') continue;
    if (!ev.isRecurring()) {
      push(ev.uid, ev.summary, ev.startDate, ev.endDate ?? ev.startDate);
      continue;
    }
    const it = ev.iterator();
    for (let i = 0, next = it.next(); next && i < MAX_OCCURRENCES; i++, next = it.next()) {
      if (next.toJSDate() >= to) break;
      const occ = ev.getOccurrenceDetails(next);
      if (occ.item.component.getFirstPropertyValue('status') === 'CANCELLED') continue;
      push(`${ev.uid}#${next.toString()}`, occ.item.summary, occ.startDate, occ.endDate);
    }
  }
  return out.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
}
