import { describe, expect, it } from 'vitest';

import { eventRange, monthGrid, onDay, parentColors, parseDate, parseTime, startOfWeek, weekDays } from './calendar';

describe('kalendár', () => {
  it('týždeň začína pondelkom', () => {
    const sat = new Date(2026, 11, 19);
    expect(startOfWeek(sat)).toEqual(new Date(2026, 11, 14));
    expect(weekDays(sat).map((d) => d.getDate())).toEqual([14, 15, 16, 17, 18, 19, 20]);
  });

  it('mriežka mesiaca pokryje celý mesiac po týždňoch', () => {
    const grid = monthGrid(new Date(2026, 11, 5));
    expect(grid[0]![0]).toEqual(new Date(2026, 10, 30));
    expect(grid.at(-1)!.some((d) => d.getMonth() === 11 && d.getDate() === 31)).toBe(true);
    expect(grid.every((w) => w.length === 7)).toBe(true);
  });

  it('celodenná udalosť nezasahuje do ďalšieho dňa', () => {
    const r = eventRange('24.12.2026', '', '', true)!;
    expect(onDay(r, new Date(2026, 11, 24))).toBe(true);
    expect(onDay(r, new Date(2026, 11, 25))).toBe(false);
  });

  it('číta dátum a čas z formulára', () => {
    expect(parseDate('24. 12. 2026')).toEqual(new Date(2026, 11, 24));
    expect(parseDate('2026-12-24')).toEqual(new Date(2026, 11, 24));
    expect(parseDate('31.2.2026')).toBeNull();
    expect(parseTime('8:05')).toBe(485);
    expect(parseTime('18.30')).toBe(1110);
    expect(parseTime('25:00')).toBeNull();
    expect(eventRange('24.12.2026', '18:00', '17:00', false)).toBeNull();
    const r = eventRange('24.12.2026', '18:00', '', false)!;
    expect(new Date(r.ends_at).getTime() - new Date(r.starts_at).getTime()).toBe(60 * 60 * 1000);
  });

  it('dvaja rodičia nemajú rovnakú farbu', () => {
    const c = parentColors([
      { id: 'a', avatar_color: 'blue' },
      { id: 'b', avatar_color: 'blue' },
      { id: 'c', avatar_color: 'pink' },
    ]);
    expect(c).toEqual({ a: 'blue', b: 'yellow', c: 'pink' });
  });
});
