import { describe, expect, it } from 'vitest';

import { AVATAR_EMOJI, avatarLook, NOTE_COLORS } from './types';

describe('avatar', () => {
  it('zvolené emoji a farba majú prednosť', () => {
    expect(avatarLook({ display_name: 'Mama', avatar_emoji: '🦊', avatar_color: 'green' })).toEqual({
      text: '🦊',
      isEmoji: true,
      color: 'green',
    });
  });

  it('bez voľby je to prvé písmeno a stála farba podľa mena', () => {
    const a = avatarLook({ display_name: 'ľubo' });
    expect(a).toMatchObject({ text: 'Ľ', isEmoji: false });
    expect(NOTE_COLORS).toContain(a.color);
    expect(avatarLook({ display_name: 'ľubo' }).color).toBe(a.color);
    expect(avatarLook({ display_name: 'Ivka', avatar_color: 'neznáma' }).color).toBe(avatarLook({ display_name: 'Ivka' }).color);
    expect(avatarLook(null).text).toBe('?');
  });

  it('výber emoji nemá duplicity', () => {
    expect(new Set(AVATAR_EMOJI).size).toBe(AVATAR_EMOJI.length);
  });
});
