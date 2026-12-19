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
import { StyleSheet, Text, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Attachment, ImageChooser } from '@/components/images';
import { Reactions, reactionsQuery, type ReactionRow } from '@/components/reactions';
import { Button, Card, Empty, ErrorText, Field, IconButton, IconColors, Row, Screen, Swatch } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useCurrentFamily } from '@/lib/family';
import { useI18n } from '@/lib/i18n';
import { removeImage, uploadImage, type PickedImage } from '@/lib/images';
import { useMembers } from '@/lib/members';
import { deleteById } from '@/lib/mutations';
import { supabase } from '@/lib/supabase';
import { useLiveQuery } from '@/lib/use-live-query';

type MessageRow = Message & {
  author: { display_name: string } | null;
  recipient: { display_name: string } | null;
};

export default function BoardScreen() {
  const { family, role } = useCurrentFamily();
  const { session } = useAuth();
  const userId = session?.user.id;
  const { t, intl } = useI18n();
  const [body, setBody] = useState('');
  const [color, setColor] = useState<NoteColor>(randomNoteColor);
  // null = odkaz pre všetkých (predvolené)
  const [recipient, setRecipient] = useState<string | null>(null);
  const [image, setImage] = useState<PickedImage | null>(null);
  const [reacting, setReacting] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const members = useMembers(family.id).rows.filter((m) => m.status === 'active');
  const [error, setError] = useState<string | null>(null);
  const messages = useLiveQuery<MessageRow>('messages', family.id, () =>
    supabase
      .from('messages')
      .select('*, author:profiles!messages_author_id_fkey(display_name), recipient:profiles!messages_recipient_id_fkey(display_name)')
      .eq('family_id', family.id)
      .order('created_at', { ascending: false })
      .limit(100)
      .overrideTypes<MessageRow[], { merge: false }>(),
  );
  const reactions = useLiveQuery<ReactionRow>('reactions', family.id, () => reactionsQuery(family.id, 'message'));
  const moderator = can(role, 'message.moderate');

  async function post() {
    const parsed = messageInputSchema.safeParse({ body, color, recipient_id: recipient });
    if (!parsed.success || busy) return;
    setBusy(true);
    try {
      const image_path = image ? await uploadImage(family.id, image) : null;
      const { error } = await supabase.from('messages').insert({
        family_id: family.id,
        body: parsed.data.body,
        color: parsed.data.color,
        recipient_id: parsed.data.recipient_id,
        image_path,
      });
      setError(error?.message ?? null);
      if (!error) {
        setBody('');
        setColor(randomNoteColor());
        setRecipient(null);
        setImage(null);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
    messages.refresh();
  }

  async function remove(m: MessageRow) {
    const err = await deleteById('messages', m.id, t('common.notAllowed'));
    setError(err);
    if (!err) await removeImage(m.image_path);
    messages.refresh();
  }

  return (
    <Screen title={family.name}>
      <Row>
        <Field placeholder={t('board.placeholder')} value={body} onChangeText={setBody} onSubmitEditing={post} />
        <Button label={busy ? t('common.uploading') : t('common.add')} onPress={post} disabled={!body.trim() || busy} />
      </Row>
      <ImageChooser value={image} onChange={setImage} />
      <Row wrap>
        {NOTE_COLORS.map((c) => (
          <Swatch key={c} color={NOTE_PALETTE[c].bg} selected={c === color} onPress={() => setColor(c)} label={`${t('board.color')} ${c}`} />
        ))}
      </Row>
      <Row wrap>
        <ThemedText type="smallBold">{t('board.to')}</ThemedText>
        <Button variant={recipient === null ? 'primary' : 'quiet'} label={t('board.everyone')} onPress={() => setRecipient(null)} />
        {members.map((m) => (
          <Button
            key={m.profile_id}
            variant={recipient === m.profile_id ? 'primary' : 'quiet'}
            label={m.profile?.display_name ?? '?'}
            onPress={() => setRecipient(m.profile_id)}
          />
        ))}
      </Row>
      <ErrorText text={error ?? messages.error ?? reactions.error} />
      {!messages.loading && messages.rows.length === 0 && <Empty text={t('board.empty')} />}
      {messages.rows.map((m) => {
        const palette = NOTE_PALETTE[m.color] ?? NOTE_PALETTE.yellow;
        const forMe = m.recipient_id !== null && m.recipient_id === userId;
        return (
          <Card key={m.id} color={palette.bg} accent={m.recipient_id ? palette.accent : undefined}>
            {m.recipient_id && (
              <Text style={[styles.to, forMe && styles.toMe, { color: forMe ? '#ffffff' : NOTE_TEXT, backgroundColor: forMe ? palette.accent : 'rgba(0,0,0,0.08)' }]}>
                {forMe ? t('board.forYou') : t('board.forName', { name: m.recipient?.display_name ?? t('common.familyMember') })}
              </Text>
            )}
            <View style={styles.line}>
              <Text style={[styles.meta, styles.grow]}>
                {m.author?.display_name ?? t('common.familyMember')} · {new Date(m.created_at).toLocaleString(intl)}
              </Text>
              <IconButton
                icon="💬"
                label={t('board.react')}
                active={reacting === m.id}
                onPress={() => setReacting(reacting === m.id ? null : m.id)}
              />
              {(m.author_id === userId || moderator) && (
                <IconButton icon="✕" color={IconColors.delete} label={t('common.delete')} onPress={() => remove(m)} />
              )}
            </View>
            <Text style={styles.body}>{m.body}</Text>
            <Attachment path={m.image_path} />
            <Reactions
              target={{ message_id: m.id }}
              rows={reactions.rows.filter((r) => r.message_id === m.id)}
              userId={userId}
              canModerate={moderator}
              onChanged={reactions.refresh}
              onNote
              open={reacting === m.id}
              onOpenChange={(o) => setReacting(o ? m.id : null)}
            />
          </Card>
        );
      })}
    </Screen>
  );
}

const styles = StyleSheet.create({
  to: { alignSelf: 'flex-start', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2, fontSize: 13, fontWeight: 700 },
  toMe: { fontSize: 14 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  grow: { flex: 1 },
  meta: { color: NOTE_TEXT, opacity: 0.65, fontSize: 13, fontWeight: 500 },
  body: { color: NOTE_TEXT, fontSize: 17, lineHeight: 24 },
});
