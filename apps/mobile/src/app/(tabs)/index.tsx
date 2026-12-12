import { can, messageInputSchema, type Message } from '@family/shared';
import { useState } from 'react';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, Empty, ErrorText, Field, Row, Screen } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useCurrentFamily } from '@/lib/family';
import { useI18n } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import { useLiveQuery } from '@/lib/use-live-query';

type MessageRow = Message & { author: { display_name: string } | null };

export default function BoardScreen() {
  const { family, role } = useCurrentFamily();
  const { session } = useAuth();
  const { t, intl } = useI18n();
  const [body, setBody] = useState('');
  const [error, setError] = useState<string | null>(null);
  const { rows, error: loadError, loading } = useLiveQuery<MessageRow>('messages', family.id, () =>
    supabase
      .from('messages')
      .select('*, author:profiles!messages_author_id_fkey(display_name)')
      .eq('family_id', family.id)
      .order('pinned', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(100)
      .overrideTypes<MessageRow[], { merge: false }>(),
  );

  async function post() {
    const parsed = messageInputSchema.safeParse({ body });
    if (!parsed.success) return;
    const { error } = await supabase.from('messages').insert({ family_id: family.id, body: parsed.data.body });
    setError(error?.message ?? null);
    if (!error) setBody('');
  }

  const togglePin = (m: MessageRow) => supabase.from('messages').update({ pinned: !m.pinned }).eq('id', m.id);
  const remove = (m: MessageRow) => supabase.from('messages').delete().eq('id', m.id);

  return (
    <Screen title={family.name}>
      <Row>
        <Field placeholder={t('board.placeholder')} value={body} onChangeText={setBody} onSubmitEditing={post} />
        <Button label={t('common.add')} onPress={post} disabled={!body.trim()} />
      </Row>
      <ErrorText text={error ?? loadError} />
      {!loading && rows.length === 0 && <Empty text={t('board.empty')} />}
      {rows.map((m) => {
        const mine = m.author_id === session?.user.id;
        return (
          <Card key={m.id}>
            <ThemedText type="small" themeColor="textSecondary">
              {m.pinned ? `${t('board.pinned')} · ` : ''}
              {m.author?.display_name ?? t('common.familyMember')} · {new Date(m.created_at).toLocaleString(intl)}
            </ThemedText>
            <ThemedText>{m.body}</ThemedText>
            <Row>
              {can(role, 'message.moderate') && (
                <Button variant="quiet" label={m.pinned ? t('board.unpin') : t('board.pin')} onPress={() => togglePin(m)} />
              )}
              {(mine || can(role, 'message.moderate')) && (
                <Button variant="quiet" label={t('common.delete')} onPress={() => remove(m)} />
              )}
            </Row>
          </Card>
        );
      })}
    </Screen>
  );
}
