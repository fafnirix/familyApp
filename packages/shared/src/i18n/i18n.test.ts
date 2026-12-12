import { describe, expect, it } from 'vitest';

import { LOCALES, matchLocale, translate } from './index';
import sk from './sk';

describe('i18n', () => {
  it('každý jazyk má všetky kľúče a žiadne navyše', () => {
    const keys = Object.keys(sk).sort();
    for (const { messages } of Object.values(LOCALES)) {
      expect(Object.keys(messages).sort()).toEqual(keys);
      for (const v of Object.values(messages)) expect(v.trim()).not.toBe('');
    }
  });

  it('dosadí parametre', () => {
    expect(translate('de', 'tasks.due', { date: '1.1.' })).toBe('bis 1.1.');
  });

  it('jazyk zariadenia sa namapuje alebo spadne na slovenčinu', () => {
    expect(matchLocale('de-AT')).toBe('de');
    expect(matchLocale('en_US')).toBe('en');
    expect(matchLocale('hu-HU')).toBe('sk');
    expect(matchLocale(undefined)).toBe('sk');
  });
});
