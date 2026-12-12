import { can, shoppingItemInputSchema, type ShoppingItem, type ShoppingList } from '@family/shared';
import { useState } from 'react';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, Empty, ErrorText, Field, Row, Screen } from '@/components/ui';
import { useCurrentFamily } from '@/lib/family';
import { useI18n } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import { useLiveQuery } from '@/lib/use-live-query';

export default function ShoppingScreen() {
  const { family, role } = useCurrentFamily();
  const { t } = useI18n();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [newList, setNewList] = useState('');
  const [error, setError] = useState<string | null>(null);

  const lists = useLiveQuery<ShoppingList>('shopping_lists', family.id, () =>
    supabase.from('shopping_lists').select('*').eq('family_id', family.id).eq('archived', false).order('created_at'),
  );
  const items = useLiveQuery<ShoppingItem>('shopping_items', family.id, () =>
    supabase.from('shopping_items').select('*').eq('family_id', family.id).order('checked').order('created_at'),
  );

  // Bez výberu sa zobrazí prvý zoznam.
  const listId = lists.rows.find((l) => l.id === selectedId)?.id ?? lists.rows[0]?.id ?? null;

  async function addItem() {
    const parsed = shoppingItemInputSchema.safeParse({ name });
    if (!parsed.success || !listId) return;
    const { error } = await supabase.from('shopping_items').insert({ list_id: listId, name: parsed.data.name });
    setError(error?.message ?? null);
    if (!error) setName('');
  }

  async function addList() {
    const { data, error } = await supabase
      .from('shopping_lists')
      .insert({ family_id: family.id, name: newList.trim() })
      .select('id')
      .single();
    setError(error?.message ?? null);
    if (data) {
      setNewList('');
      setSelectedId(data.id as string);
    }
  }

  const toggle = (i: ShoppingItem) => supabase.from('shopping_items').update({ checked: !i.checked }).eq('id', i.id);
  const visible = items.rows.filter((i) => i.list_id === listId);

  return (
    <Screen title={t('shopping.title')}>
      <Row>
        {lists.rows.map((l) => (
          <Button key={l.id} variant={l.id === listId ? 'primary' : 'quiet'} label={l.name} onPress={() => setSelectedId(l.id)} />
        ))}
      </Row>
      {can(role, 'shopping.list.manage') && (
        <Row>
          <Field placeholder={t('shopping.newList')} value={newList} onChangeText={setNewList} />
          <Button variant="quiet" label={t('shopping.createList')} onPress={addList} disabled={!newList.trim()} />
        </Row>
      )}
      {listId ? (
        <Row>
          <Field placeholder={t('shopping.itemPlaceholder')} value={name} onChangeText={setName} onSubmitEditing={addItem} />
          <Button label={t('common.add')} onPress={addItem} disabled={!name.trim()} />
        </Row>
      ) : (
        !lists.loading && <Empty text={t('shopping.noList')} />
      )}
      <ErrorText text={error ?? lists.error ?? items.error} />
      {visible.map((i) => (
        <Card key={i.id} onPress={() => toggle(i)}>
          <ThemedText
            themeColor={i.checked ? 'textSecondary' : 'text'}
            style={i.checked ? { textDecorationLine: 'line-through' } : undefined}>
            {i.checked ? '☑' : '☐'} {i.name}
            {i.quantity ? ` (${i.quantity})` : ''}
          </ThemedText>
        </Card>
      ))}
    </Screen>
  );
}
