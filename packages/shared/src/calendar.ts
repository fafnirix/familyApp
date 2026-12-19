import { avatarLook, NOTE_COLORS, type NoteColor } from './types';

const DAY = 24 * 60 * 60 * 1000;

/** Začiatok dňa (lokálny čas). */
export function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

export function addDays(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}

/** Pondelok týždňa, v ktorom je deň d. */
export function startOfWeek(d: Date): Date {
  const day = (d.getDay() + 6) % 7; // pondelok = 0
  return addDays(startOfDay(d), -day);
}

/** Dni týždňa (pondelok až nedeľa). */
export function weekDays(d: Date): Date[] {
  const start = startOfWeek(d);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

/** Mriežka mesiaca po týždňoch (od pondelka), vrátane dní susedných mesiacov. */
export function monthGrid(d: Date): Date[][] {
  const first = new Date(d.getFullYear(), d.getMonth(), 1);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0);
  const weeks: Date[][] = [];
  for (let w = startOfWeek(first); w <= last; w = addDays(w, 7)) weeks.push(weekDays(w));
  return weeks;
}

export function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/** Zasahuje udalosť do daného dňa? Koniec je výlučný (celodenná udalosť končí o polnoci ďalšieho dňa). */
export function onDay(ev: { starts_at: string; ends_at: string }, day: Date): boolean {
  const from = startOfDay(day).getTime();
  const to = from + DAY;
  const s = new Date(ev.starts_at).getTime();
  const e = new Date(ev.ends_at).getTime();
  if (e <= s) return s >= from && s < to;
  return s < to && e > from;
}

/** Dátum v tvare 24.12.2026 (aj 24. 12. 2026) alebo 2026-12-24; inak null. */
export function parseDate(text: string): Date | null {
  const t = text.trim();
  let y: number, m: number, d: number;
  const sk = /^(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})$/.exec(t);
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
  if (sk) [d, m, y] = [Number(sk[1]), Number(sk[2]), Number(sk[3])];
  else if (iso) [y, m, d] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  else return null;
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d ? date : null;
}

/** Čas v tvare 8:00, 08:30 alebo 18.15; vráti minúty od polnoci, inak null. */
export function parseTime(text: string): number | null {
  const m = /^(\d{1,2})[:.](\d{2})$/.exec(text.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h < 24 && min < 60 ? h * 60 + min : null;
}

export function formatDate(d: Date): string {
  return `${d.getDate()}.${d.getMonth() + 1}.${d.getFullYear()}`;
}

export function formatTime(d: Date): string {
  return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** Začiatok a koniec udalosti z formulára; pri celom dni koniec o polnoci nasledujúceho dňa. */
export function eventRange(
  date: string,
  start: string,
  end: string,
  allDay: boolean,
): { starts_at: string; ends_at: string } | null {
  const day = parseDate(date);
  if (!day) return null;
  if (allDay) return { starts_at: day.toISOString(), ends_at: addDays(day, 1).toISOString() };
  const s = parseTime(start);
  const e = end.trim() ? parseTime(end) : s === null ? null : s + 60;
  if (s === null || e === null || e < s) return null;
  const at = (min: number) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, min).toISOString();
  return { starts_at: at(s), ends_at: at(e) };
}

/**
 * Farba každého rodiča v kalendári: jeho farba avatara, a keď ju už má iný rodič,
 * prvá voľná farba. Poradie rodičov rozhoduje, kto má prednosť.
 */
export function parentColors(
  parents: { id: string; display_name?: string | null; avatar_color?: string | null }[],
): Record<string, NoteColor> {
  const used = new Set<NoteColor>();
  const out: Record<string, NoteColor> = {};
  for (const p of parents) {
    let c = avatarLook(p).color;
    if (used.has(c)) c = NOTE_COLORS.find((x) => !used.has(x)) ?? c;
    used.add(c);
    out[p.id] = c;
  }
  return out;
}
