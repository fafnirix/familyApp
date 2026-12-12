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

import { ThemedText } from '@/components/themed-text';
import { Reactions, reactionsQuery, type ReactionRow } from '@/components/reactions';
import { Button, Card, Empty, ErrorText, Field, Row, Screen, Swatch } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useCurrentFamily } from '@/lib/family';
import { useI18n } from '@/lib/i18n';
import { deleteById } from '@/lib/mutations';
import { supabase } from '@/lib/supabase';
import { useLiveQuery } from '@/lib/use-live-query';

type ItemRow = ShoppingItem & { buyer: { display_name: string } | null };

export default function ShoppingScreen() {
  const { family, role } = useCurrentFamily();
  const { session } = useAuth();
  const { t, intl } = useI18n();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [newList, setNewList] = useState('');
  const [newColor, setNewColor] = useState<NoteColor>(randomNoteColor);
  const [error, setError] = useState<string | null>(null);

  const lists = useLiveQuery<ShoppingList>('shopping_lists', family.id, () =>
    supabase.from('shopping_lists').select('*').eq('family_id', family.id).eq('archived', false).order('created_at'),
  );
  const items = useLiveQuery<ItemRow>('shopping_items', family.id, () =>
    supabase
      .from('shopping_items')
      .select('*, buyer:profiles!shopping_items_checked_by_fkey(display_name)')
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
    if (!parsed.success || !list) return;
    const { error } = await supabase.from('shopping_items').insert({ list_id: list.id, name: parsed.data.name });
    setError(error?.message ?? null);
    if (!error) setName('');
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

  async function remove(i: ItemRow) {
    setError(await deleteById('shopping_items', i.id, t('common.notAllowed')));
    items.refresh();
  }

  async function archiveList() {
    if (!list) return;
    const { data, error } = await supabase.from('shopping_lists').update({ archived: true }).eq('id', list.id).select('id');
    setError(error?.message ?? (data?.length ? null : t('common.notAllowed')));
    setSelectedId(null);
    lists.refresh();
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
          <Button color={palette.accent} label={t('common.add')} onPress={addItem} disabled={!name.trim()} />
        </Row>
      ) : (
        !lists.loading && <Empty text={t('shopping.noList')} />
      )}
      <ErrorText text={error ?? lists.error ?? items.error ?? reactions.error} />
      {list && visible.length > 0 && visible.every((i) => i.checked) && (
        <ThemedText type="smallBold">{t('shopping.allBought')}</ThemedText>
      )}
      {visible.map((i) => (
        <Card key={i.id} accent={palette.accent}>
          <ThemedText
            themeColor={i.checked ? 'textSecondary' : 'text'}
            style={i.checked ? { textDecorationLine: 'line-through' } : undefined}>
            {i.checked ? '✅' : '🛒'} {i.name}
            {i.quantity ? ` (${i.quantity})` : ''}
          </ThemedText>
          {i.checked && (
            <ThemedText type="small" themeColor="textSecondary">
              {t('shopping.boughtBy', { name: i.buyer?.display_name ?? t('common.familyMember') })}
              {i.checked_at ? ` · ${new Date(i.checked_at).toLocaleString(intl)}` : ''}
            </ThemedText>
          )}
          <Row wrap>
            <Button
              variant={i.checked ? 'quiet' : 'primary'}
              color={i.checked ? undefined : palette.accent}
              label={i.checked ? t('shopping.undoBought') : t('shopping.markBought')}
              onPress={() => toggle(i)}
            />
            {canDelete(i) && <Button variant="quiet" label={t('common.delete')} onPress={() => remove(i)} />}
          </Row>
          <Reactions
            target={{ item_id: i.id }}
            rows={reactions.rows.filter((r) => r.item_id === i.id)}
            userId={session?.user.id}
            canModerate={can(role, 'message.moderate')}
            onChanged={reactions.refresh}
          />
        </Card>
      ))}
      {list && can(role, 'shopping.list.manage') && (
        <Row wrap>
          <Button color={palette.accent} label={t('shopping.completeList')} onPress={archiveList} />
          <Button variant="quiet" label={t('shopping.deleteList')} onPress={removeList} />
        </Row>
      )}
    </Screen>
  );
}
