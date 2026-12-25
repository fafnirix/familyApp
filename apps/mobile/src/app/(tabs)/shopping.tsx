import {
  can,
  NOTE_COLORS,
  NOTE_PALETTE,
  randomNoteColor,
  shoppingItemInputSchema,
  type NoteColor,
  type ShoppingItem,
  type ShoppingList,
} from '@family/shared';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Attachment, ImageChooser } from '@/components/images';
import { Avatar } from '@/components/avatar';
import { ThemedText } from '@/components/themed-text';
import { Reactions, reactionsQuery, type ReactionRow } from '@/components/reactions';
import { Button, Card, Empty, ErrorText, Field, DONE_TEXT, ICON_COLORS, IconButton, Row, Screen, Swatch } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useCurrentFamily } from '@/lib/family';
import { useI18n } from '@/lib/i18n';
import { pickImage, removeImage, uploadImage, type PickedImage } from '@/lib/images';
import { deleteById } from '@/lib/mutations';
import { supabase } from '@/lib/supabase';
import { useLiveQuery } from '@/lib/use-live-query';

type Who = { display_name: string; avatar_emoji: string | null; avatar_color: string | null } | null;
type ItemRow = ShoppingItem & { buyer: Who; adder: Who };

export default function ShoppingScreen() {
  const { family, role } = useCurrentFamily();
  const { session } = useAuth();
  const { t, intl } = useI18n();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [newList, setNewList] = useState('');
  const [newColor, setNewColor] = useState<NoteColor>(randomNoteColor);
  const [error, setError] = useState<string | null>(null);
  const [image, setImage] = useState<PickedImage | null>(null);
  const [busy, setBusy] = useState(false);

  const allLists = useLiveQuery<ShoppingList>('shopping_lists', family.id, () =>
    supabase.from('shopping_lists').select('*').eq('family_id', family.id).order('created_at'),
  );
  const lists = { ...allLists, rows: allLists.rows.filter((l) => !l.archived) };
  const archived = allLists.rows.filter((l) => l.archived);
  const [showArchive, setShowArchive] = useState(false);
  const items = useLiveQuery<ItemRow>('shopping_items', family.id, () =>
    supabase
      .from('shopping_items')
      .select(
        '*, buyer:profiles!shopping_items_checked_by_fkey(display_name, avatar_emoji, avatar_color), adder:profiles!shopping_items_added_by_fkey(display_name, avatar_emoji, avatar_color)',
      )
      .eq('family_id', family.id)
      .order('checked')
      .order('created_at')
      .overrideTypes<ItemRow[], { merge: false }>(),
  );
  const reactions = useLiveQuery<ReactionRow>('reactions', family.id, () => reactionsQuery(family.id, 'item'));

  // Bez výberu sa zobrazí prvý zoznam.
  const list = lists.rows.find((l) => l.id === selectedId) ?? lists.rows[0] ?? null;
  const palette = NOTE_PALETTE[list?.color ?? 'blue'] ?? NOTE_PALETTE.blue;

  async function addItem() {
    const parsed = shoppingItemInputSchema.safeParse({ name });
    if (!parsed.success || !list || busy) return;
    setBusy(true);
    try {
      const image_path = image ? await uploadImage(family.id, image) : null;
      const { error } = await supabase.from('shopping_items').insert({ list_id: list.id, name: parsed.data.name, image_path });
      setError(error?.message ?? null);
      if (!error) {
        setName('');
        setImage(null);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
    items.refresh();
  }

  async function addList() {
    const { data, error } = await supabase
      .from('shopping_lists')
      .insert({ family_id: family.id, name: newList.trim(), color: newColor })
      .select('id')
      .single();
    setError(error?.message ?? null);
    if (data) {
      setNewList('');
      setNewColor(randomNoteColor());
      setSelectedId(data.id as string);
    }
    lists.refresh();
  }

  async function toggle(i: ItemRow) {
    const { error } = await supabase.from('shopping_items').update({ checked: !i.checked }).eq('id', i.id);
    setError(error?.message ?? null);
    items.refresh();
  }

  /** Pridá alebo vymení obrázok pri existujúcej položke (napr. fotka konkrétneho výrobku). */
  async function attach(i: ItemRow) {
    const img = await pickImage();
    if (!img) return;
    setBusy(true);
    try {
      const image_path = await uploadImage(family.id, img);
      const { error } = await supabase.from('shopping_items').update({ image_path }).eq('id', i.id);
      setError(error?.message ?? null);
      if (!error) await removeImage(i.image_path);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
    items.refresh();
  }

  async function remove(i: ItemRow) {
    const err = await deleteById('shopping_items', i.id, t('common.notAllowed'));
    setError(err);
    if (!err) await removeImage(i.image_path);
    items.refresh();
  }

  async function archiveList() {
    if (!list) return;
    const { data, error } = await supabase.from('shopping_lists').update({ archived: true }).eq('id', list.id).select('id');
    setError(error?.message ?? (data?.length ? null : t('common.notAllowed')));
    setSelectedId(null);
    lists.refresh();
  }

  async function restoreList(id: string) {
    const { data, error } = await supabase.from('shopping_lists').update({ archived: false }).eq('id', id).select('id');
    setError(error?.message ?? (data?.length ? null : t('common.notAllowed')));
    if (!error) setSelectedId(id);
    lists.refresh();
  }

  async function removeArchived(id: string) {
    setError(await deleteById('shopping_lists', id, t('common.notAllowed')));
    lists.refresh();
    items.refresh();
  }

  async function removeList() {
    if (!list) return;
    setError(await deleteById('shopping_lists', list.id, t('common.notAllowed')));
    setSelectedId(null);
    lists.refresh();
    items.refresh();
  }

  const visible = items.rows.filter((i) => i.list_id === list?.id);
  const canDelete = (i: ItemRow) => can(role, 'shopping.list.manage') || i.added_by === session?.user.id;

  return (
    <Screen title={t('shopping.title')}>
      <Row wrap>
        {lists.rows.map((l) => {
          const c = NOTE_PALETTE[l.color] ?? NOTE_PALETTE.blue;
          return (
            <Button
              key={l.id}
              variant="quiet"
              color={l.id === list?.id ? c.accent : undefined}
              label={l.name}
              onPress={() => setSelectedId(l.id)}
            />
          );
        })}
      </Row>
      {can(role, 'shopping.list.manage') && (
        <>
          <Row>
            <Field placeholder={t('shopping.newList')} value={newList} onChangeText={setNewList} onSubmitEditing={addList} />
            <Button variant="quiet" color={NOTE_PALETTE[newColor].accent} label={t('shopping.createList')} onPress={addList} disabled={!newList.trim()} />
          </Row>
          <Row wrap>
            {NOTE_COLORS.map((c) => (
              <Swatch key={c} color={NOTE_PALETTE[c].accent} selected={c === newColor} onPress={() => setNewColor(c)} label={`${t('board.color')} ${c}`} />
            ))}
          </Row>
        </>
      )}
      {list ? (
        <Row>
          <Field placeholder={t('shopping.itemPlaceholder')} value={name} onChangeText={setName} onSubmitEditing={addItem} />
          <Button
            color={palette.accent}
            label={busy ? t('common.uploading') : t('common.add')}
            onPress={addItem}
            disabled={!name.trim() || busy}
          />
        </Row>
      ) : (
        !lists.loading && <Empty text={t('shopping.noList')} />
      )}
      {list && (
        <ImageChooser value={image} onChange={setImage} />
      )}
      <ErrorText text={error ?? lists.error ?? items.error ?? reactions.error} />
      {list && visible.length > 0 && visible.every((i) => i.checked) && (
        <ThemedText type="smallBold">{t('shopping.allBought')}</ThemedText>
      )}
      {visible.map((i) => (
        <Card key={i.id} accent={palette.accent}>
          <Reactions
            target={{ item_id: i.id }}
            rows={reactions.rows.filter((r) => r.item_id === i.id)}
            userId={session?.user.id}
            canModerate={can(role, 'message.moderate')}
            onChanged={reactions.refresh}
            leading={
              <View style={styles.line}>
                <IconButton
                  icon="✓"
                  color={i.checked ? ICON_COLORS.done : ICON_COLORS.ok}
                  label={i.checked ? t('shopping.undoBought') : t('shopping.markBought')}
                  onPress={() => toggle(i)}
                />
                <View style={styles.grow}>
                  <ThemedText style={i.checked ? DONE_TEXT : undefined}>
                    {i.name}
                    {i.quantity ? ` (${i.quantity})` : ''}
                  </ThemedText>
                  {!i.checked && i.adder && (
                    <View style={styles.by}>
                      <Avatar profile={i.adder} size={20} />
                      <ThemedText type="small" themeColor="textSecondary" style={styles.grow}>
                        {t('shopping.addedBy', { name: i.adder.display_name })}
                      </ThemedText>
                    </View>
                  )}
                  {i.checked && (
                    <View style={styles.by}>
                      <Avatar profile={i.buyer} size={20} />
                      <ThemedText type="small" themeColor="textSecondary" style={styles.grow}>
                        {t('shopping.boughtBy', { name: i.buyer?.display_name ?? t('common.familyMember') })}
                        {i.checked_at ? ` · ${new Date(i.checked_at).toLocaleString(intl)}` : ''}
                      </ThemedText>
                    </View>
                  )}
                </View>
              </View>
            }
            actions={
              <>
                <IconButton icon="🖼️" label={i.image_path ? t('common.changeImage') : t('common.image')} onPress={() => attach(i)} disabled={busy} />
                {canDelete(i) && <IconButton icon="✕" color={ICON_COLORS.danger} label={t('common.delete')} onPress={() => remove(i)} />}
              </>
            }
          />
          <Attachment path={i.image_path} height={140} />
        </Card>
      ))}
      {list && can(role, 'shopping.list.manage') && (
        <Row wrap>
          <Button color={palette.accent} label={t('shopping.completeList')} onPress={archiveList} />
          <Button variant="quiet" label={t('shopping.deleteList')} onPress={removeList} />
        </Row>
      )}
      {can(role, 'shopping.list.manage') && archived.length > 0 && (
        <>
          <Button
            variant="quiet"
            label={`${t('shopping.archive')} (${archived.length}) ${showArchive ? '▲' : '▼'}`}
            onPress={() => setShowArchive((v) => !v)}
          />
          {showArchive &&
            archived.map((l) => {
              const count = items.rows.filter((i) => i.list_id === l.id).length;
              return (
                <Card key={l.id}>
                  <View style={styles.line}>
                    <View style={[styles.dot, { backgroundColor: (NOTE_PALETTE[l.color] ?? NOTE_PALETTE.blue).accent }]} />
                    <View style={styles.grow}>
                      <ThemedText>{l.name}</ThemedText>
                      <ThemedText type="small" themeColor="textSecondary">
                        {t('shopping.archivedItems', { n: String(count) })}
                      </ThemedText>
                    </View>
                    <Button variant="quiet" label={t('shopping.restore')} onPress={() => restoreList(l.id)} />
                    <IconButton icon="✕" color={ICON_COLORS.danger} label={t('common.delete')} onPress={() => removeArchived(l.id)} />
                  </View>
                </Card>
              );
            })}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  by: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  grow: { flex: 1 },
  dot: { width: 12, height: 12, borderRadius: 6 },
  // Kúpená položka: obyčajné (nie tučné) písmo, prečiarknuté.
});
