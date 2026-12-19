import { NOTE_TEXT, QUICK_EMOJI, reactionInputSchema, type Reaction } from '@family/shared';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Spacing } from '@/constants/theme';
import { useI18n } from '@/lib/i18n';
import { deleteById } from '@/lib/mutations';
import { supabase } from '@/lib/supabase';

import { Button, ErrorText, Field, IconButton, Row } from './ui';

export type ReactionRow = Reaction & { author: { display_name: string } | null };

/** Výber reakcií rodiny s menom autora; `kind` určuje, či ide o nástenku alebo nákup. */
export function reactionsQuery(familyId: string, kind: 'message' | 'item') {
  return supabase
    .from('reactions')
    .select('*, author:profiles!reactions_author_id_fkey(display_name)')
    .eq('family_id', familyId)
    .not(kind === 'message' ? 'message_id' : 'item_id', 'is', null)
    .order('created_at')
    .overrideTypes<ReactionRow[], { merge: false }>();
}

/**
 * Reakcie pod odkazom alebo položkou: emoji so súčtom (ťuknutím pridáš/odoberieš svoje)
 * a krátke textové odpovede. Tlačidlo "Reaguj" otvorí výber emoji a pole na text.
 */
export function Reactions({
  target,
  rows,
  userId,
  canModerate,
  onChanged,
  onNote = false,
  actions,
  header,
  children,
}: {
  target: { message_id: string } | { item_id: string };
  rows: ReactionRow[];
  userId: string | undefined;
  canModerate: boolean;
  onChanged: () => void;
  /** Na farebnom lístočku: tmavý text a polopriehľadné tlačidlá. */
  onNote?: boolean;
  /** Ďalšie ikonky (kúpené, obrázok, zmazať) v tom istom riadku vpravo. */
  actions?: ReactNode;
  /** Obsah vľavo v prvom riadku (názov, autor…); ikonky sú v tom istom riadku vpravo. */
  header?: ReactNode;
  /** Obsah medzi prvým riadkom a reakciami (text, obrázok…). */
  children?: ReactNode;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);

  const emojis = new Map<string, { count: number; mine: ReactionRow | undefined; names: string[] }>();
  for (const r of rows) {
    if (!r.emoji) continue;
    const e = emojis.get(r.emoji) ?? { count: 0, mine: undefined, names: [] };
    e.count += 1;
    if (r.author_id === userId) e.mine = r;
    if (r.author?.display_name) e.names.push(r.author.display_name);
    emojis.set(r.emoji, e);
  }
  const replies = rows.filter((r) => r.body);

  async function add(input: { emoji: string } | { body: string }) {
    const parsed = reactionInputSchema.safeParse(input);
    if (!parsed.success) return;
    const { error } = await supabase.from('reactions').insert({ ...target, ...parsed.data });
    setError(error?.message ?? null);
    if (!error) {
      setText('');
      setOpen(false);
    }
    onChanged();
  }

  async function remove(r: ReactionRow) {
    setError(await deleteById('reactions', r.id, t('common.notAllowed')));
    onChanged();
  }

  const toggleEmoji = (emoji: string) => {
    const mine = emojis.get(emoji)?.mine;
    return mine ? remove(mine) : add({ emoji });
  };

  const textColor = onNote ? { color: NOTE_TEXT } : undefined;
  const chipBg = onNote ? 'rgba(0,0,0,0.08)' : 'rgba(127,127,127,0.15)';

  return (
    <View style={styles.wrap}>
      <View style={styles.headerRow}>
        <View style={styles.header}>{header}</View>
        <IconButton icon="💬" label={t('board.react')} active={open} onPress={() => setOpen((o) => !o)} />
        {actions}
      </View>
      {children}
      {replies.map((r) => (
        <View key={r.id} style={[styles.reply, { backgroundColor: chipBg }]}>
          <Text style={[styles.replyText, textColor]}>
            <Text style={styles.bold}>{r.author?.display_name ?? t('common.familyMember')}: </Text>
            {r.body}
          </Text>
          {(r.author_id === userId || canModerate) && (
            <Pressable accessibilityRole="button" accessibilityLabel={t('common.delete')} onPress={() => remove(r)}>
              <Text style={[styles.x, textColor]}>✕</Text>
            </Pressable>
          )}
        </View>
      ))}
      {emojis.size > 0 && (
        <Row wrap>
          {[...emojis.entries()].map(([emoji, e]) => (
            <Pressable
              key={emoji}
              accessibilityRole="button"
              accessibilityLabel={`${emoji} ${e.names.join(', ')}`}
              onPress={() => toggleEmoji(emoji)}
              style={[styles.chip, { backgroundColor: chipBg, borderColor: e.mine ? '#208AEF' : 'transparent' }]}>
              <Text style={[styles.chipText, textColor]}>
                {emoji} {e.count}
              </Text>
            </Pressable>
          ))}
        </Row>
      )}
      {open && (
        <View style={styles.wrap}>
          <Row wrap>
            {QUICK_EMOJI.map((emoji) => (
              <Pressable
                key={emoji}
                accessibilityRole="button"
                onPress={() => toggleEmoji(emoji)}
                style={[styles.chip, { backgroundColor: chipBg, borderColor: emojis.get(emoji)?.mine ? '#208AEF' : 'transparent' }]}>
                <Text style={styles.emoji}>{emoji}</Text>
              </Pressable>
            ))}
          </Row>
          <Row>
            <Field
              placeholder={t('board.replyPlaceholder')}
              value={text}
              onChangeText={setText}
              onSubmitEditing={() => add({ body: text })}
              style={onNote ? { backgroundColor: 'rgba(255,255,255,0.7)', color: NOTE_TEXT } : undefined}
            />
            <Button label={t('board.send')} onPress={() => add({ body: text })} disabled={!text.trim()} />
          </Row>
        </View>
      )}
      <ErrorText text={error} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.two },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  header: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 8 },
  chip: { borderRadius: 16, paddingHorizontal: 10, paddingVertical: 4, borderWidth: 2 },
  chipText: { fontSize: 14, fontWeight: 600 },
  emoji: { fontSize: 20 },
  reply: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.two, borderRadius: 10, padding: Spacing.two },
  replyText: { flex: 1, fontSize: 14, lineHeight: 20 },
  bold: { fontWeight: 700 },
  x: { fontSize: 14, opacity: 0.6, paddingHorizontal: 4 },
});
