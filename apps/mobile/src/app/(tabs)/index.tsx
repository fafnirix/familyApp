import {
  can,
  messageInputSchema,
  NOTE_COLORS,
  NOTE_PALETTE,
  NOTE_TEXT,
  randomNoteColor,
  type Message,
  type NoteColor,
} from '@family/shared';
import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';

import { Reactions, reactionsQuery, type ReactionRow } from '@/components/reactions';
import { Button, Card, Empty, ErrorText, Field, Row, Screen, Swatch } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useCurrentFamily } from '@/lib/family';
import { useI18n } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import { useLiveQuery } from '@/lib/use-live-query';

type MessageRow = Message & { author: { display_name: string } | null };

export default function BoardScreen() {
  const { family, role } = useCurrentFamily();
  const { session } = useAuth();
  const userId = session?.user.id;
  const { t, intl } = useI18n();
  const [body, setBody] = useState('');
  const [color, setColor] = useState<NoteColor>(randomNoteColor);
  const [error, setError] = useState<string | null>(null);
  const messages = useLiveQuery<MessageRow>('messages', family.id, () =>
    supabase
      .from('messages')
      .select('*, author:profiles!messages_author_id_fkey(display_name)')
      .eq('family_id', family.id)
      .order('created_at', { ascending: false })
      .limit(100)
      .overrideTypes<MessageRow[], { merge: false }>(),
  );
  const reactions = useLiveQuery<ReactionRow>('reactions', family.id, () => reactionsQuery(family.id, 'message'));
  const moderator = can(role, 'message.moderate');

  async function post() {
    const parsed = messageInputSchema.safeParse({ body, color });
    if (!parsed.success) return;
    const { error } = await supabase
      .from('messages')
      .insert({ family_id: family.id, body: parsed.data.body, color: parsed.data.color });
    setError(error?.message ?? null);
    if (!error) {
      setBody('');
      setColor(randomNoteColor());
    }
    messages.refresh();
  }

  async function remove(m: MessageRow) {
    const { error } = await supabase.from('messages').delete().eq('id', m.id);
    setError(error?.message ?? null);
    messages.refresh();
  }

  return (
    <Screen title={family.name}>
      <Row>
        <Field placeholder={t('board.placeholder')} value={body} onChangeText={setBody} onSubmitEditing={post} />
        <Button label={t('common.add')} onPress={post} disabled={!body.trim()} />
      </Row>
      <Row wrap>
        {NOTE_COLORS.map((c) => (
          <Swatch key={c} color={NOTE_PALETTE[c].bg} selected={c === color} onPress={() => setColor(c)} label={`${t('board.color')} ${c}`} />
        ))}
      </Row>
      <ErrorText text={error ?? messages.error ?? reactions.error} />
      {!messages.loading && messages.rows.length === 0 && <Empty text={t('board.empty')} />}
      {messages.rows.map((m) => {
        const palette = NOTE_PALETTE[m.color] ?? NOTE_PALETTE.yellow;
        return (
          <Card key={m.id} color={palette.bg}>
            <Text style={styles.meta}>
              {m.author?.display_name ?? t('common.familyMember')} · {new Date(m.created_at).toLocaleString(intl)}
            </Text>
            <Text style={styles.body}>{m.body}</Text>
            <Reactions
              target={{ message_id: m.id }}
              rows={reactions.rows.filter((r) => r.message_id === m.id)}
              userId={userId}
              canModerate={moderator}
              onChanged={reactions.refresh}
              onNote
            />
            {(m.author_id === userId || moderator) && (
              <Row>
                <Button variant="onNote" label={t('common.delete')} onPress={() => remove(m)} />
              </Row>
            )}
          </Card>
        );
      })}
    </Screen>
  );
}

const styles = StyleSheet.create({
  meta: { color: NOTE_TEXT, opacity: 0.65, fontSize: 13, fontWeight: 500 },
  body: { color: NOTE_TEXT, fontSize: 17, lineHeight: 24 },
});
