import { describe, expect, it } from 'vitest';

import { ACTIONS, can } from './permissions';
import { childAccountSchema, messageInputSchema } from './schemas';

describe('can()', () => {
  it('admin môže všetko', () => {
    for (const a of ACTIONS) expect(can('admin', a)).toBe(true);
  });

  it('dieťa nemôže spravovať rodinu ani moderovať', () => {
    expect(can('child', 'family.manage')).toBe(false);
    expect(can('child', 'message.moderate')).toBe(false);
    expect(can('child', 'task.create.any')).toBe(false);
    expect(can('child', 'calendar.connect')).toBe(false);
  });

  it('dieťa môže písať odkazy, nakupovať a robiť vlastné úlohy', () => {
    expect(can('child', 'message.create')).toBe(true);
    expect(can('child', 'shopping.item.write')).toBe(true);
    expect(can('child', 'task.complete.own')).toBe(true);
  });

  it('dospelý nespravuje členov', () => {
    expect(can('adult', 'family.manage')).toBe(false);
    expect(can('adult', 'task.approve')).toBe(true);
  });

  it('bez roly nič', () => {
    expect(can(null, 'message.create')).toBe(false);
  });
});

describe('schémy', () => {
  it('odkaz nesmie byť prázdny', () => {
    expect(messageInputSchema.safeParse({ body: '   ' }).success).toBe(false);
    expect(messageInputSchema.parse({ body: ' Ahoj ' }).body).toBe('Ahoj');
  });

  it('PIN dieťaťa má 4 až 6 číslic', () => {
    const base = { nickname: 'Miško', birth_year: 2016 };
    expect(childAccountSchema.safeParse({ ...base, pin: '123' }).success).toBe(false);
    expect(childAccountSchema.safeParse({ ...base, pin: '1234' }).success).toBe(true);
  });
});
