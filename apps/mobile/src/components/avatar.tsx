import { AVATAR_EMOJI, avatarLook, NOTE_COLORS, NOTE_PALETTE, type NoteColor } from '@family/shared';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Row, Swatch } from '@/components/ui';
import { useI18n } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';

export type AvatarProfile = { display_name?: string | null; avatar_emoji?: string | null; avatar_color?: string | null } | null | undefined;

/** Okrúhly avatar: zvolené emoji na farebnom pozadí, inak prvé písmeno mena. */
export function Avatar({ profile, size = 28 }: { profile: AvatarProfile; size?: number }) {
  const look = avatarLook(profile);
  const palette = NOTE_PALETTE[look.color];
  return (
    <View
      accessibilityLabel={profile?.display_name ?? undefined}
      style={[styles.circle, { width: size, height: size, borderRadius: size / 2, backgroundColor: look.isEmoji ? palette.bg : palette.accent }]}>
      <Text style={{ fontSize: size * (look.isEmoji ? 0.6 : 0.45), lineHeight: size * 0.8, color: '#ffffff', fontWeight: 700 }}>{look.text}</Text>
    </View>
  );
}

/** Výber vlastného avatara v záložke Ja: emoji a farba, uloží sa do profilu. */
export function AvatarPicker({ userId }: { userId: string }) {
  const { t } = useI18n();
  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState<string | null>(null);
  const [color, setColor] = useState<NoteColor | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    supabase
      .from('profiles')
      .select('display_name, avatar_emoji, avatar_color')
      .eq('id', userId)
      .single()
      .then(({ data, error }) => {
        if (error) return setError(error.message);
        setName(data.display_name);
        setEmoji(data.avatar_emoji);
        setColor(data.avatar_color);
      });
  }, [userId]);

  async function save(next: { avatar_emoji?: string | null; avatar_color?: NoteColor | null }) {
    if ('avatar_emoji' in next) setEmoji(next.avatar_emoji ?? null);
    if ('avatar_color' in next) setColor(next.avatar_color ?? null);
    setSaved(false);
    const { error } = await supabase.from('profiles').update(next).eq('id', userId);
    setError(error?.message ?? null);
    setSaved(!error);
  }

  const current = avatarLook({ display_name: name, avatar_emoji: emoji, avatar_color: color });

  return (
    <Card>
      <Row>
        <Avatar profile={{ display_name: name, avatar_emoji: emoji, avatar_color: color }} size={56} />
        <View style={{ flex: 1 }}>
          <ThemedText type="smallBold">{t('me.avatar')}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {saved ? t('me.saved') : t('me.avatarHint')}
          </ThemedText>
        </View>
      </Row>
      <View style={styles.grid}>
        {AVATAR_EMOJI.map((e) => (
          <Pressable
            key={e}
            accessibilityRole="radio"
            accessibilityState={{ selected: e === emoji }}
            onPress={() => save({ avatar_emoji: e })}
            style={[styles.option, { borderColor: e === emoji ? NOTE_PALETTE[current.color].accent : 'transparent' }]}>
            <Text style={styles.emoji}>{e}</Text>
          </Pressable>
        ))}
      </View>
      <Row wrap>
        {NOTE_COLORS.map((c) => (
          <Swatch key={c} color={NOTE_PALETTE[c].accent} selected={c === current.color} onPress={() => save({ avatar_color: c })} label={c} />
        ))}
      </Row>
      {emoji && <Button variant="quiet" label={t('me.avatarNone')} onPress={() => save({ avatar_emoji: null })} />}
      <ErrorText text={error} />
    </Card>
  );
}

const styles = StyleSheet.create({
  circle: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  option: { width: 44, height: 44, borderRadius: 22, borderWidth: 3, alignItems: 'center', justifyContent: 'center' },
  emoji: { fontSize: 24 },
});
