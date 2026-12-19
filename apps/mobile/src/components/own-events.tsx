import { eventRange, formatDate, formatTime, type CalendarEvent } from '@family/shared';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, Empty, ErrorText, Field, ICON_COLORS, IconButton, Row } from '@/components/ui';
import { useI18n } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import { useLiveQuery } from '@/lib/use-live-query';

type Own = Pick<CalendarEvent, 'id' | 'title' | 'starts_at' | 'ends_at' | 'all_day' | 'source_id' | 'shared' | 'shared_title'> & {
  source: { name: string } | null;
};

const DAY = 24 * 60 * 60 * 1000;

const empty = () => ({ title: '', date: formatDate(new Date()), start: '', end: '', allDay: false });

/** Vlastné termíny rodiča v záložke Ja: pridanie, úprava a zmazanie. Rodina ich vidí v Kalendári. */
export function OwnEvents({ familyId, userId }: { familyId: string; userId: string }) {
  const { t } = useI18n();
  const [form, setForm] = useState(empty);
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const events = useLiveQuery<Own>('calendar_events', familyId, () => {
    const from = new Date();
    from.setHours(0, 0, 0, 0);
    return supabase
      .from('calendar_events')
      .select('id, title, starts_at, ends_at, all_day, source_id, shared, shared_title, source:calendar_sources(name)')
      .eq('family_id', familyId)
      .eq('owner_id', userId)
      .gte('ends_at', from.toISOString())
      .lt('starts_at', new Date(from.getTime() + 60 * DAY).toISOString())
      .order('starts_at')
      .overrideTypes<Own[], { merge: false }>();
  });

  async function save() {
    const range = eventRange(form.date, form.start, form.end, form.allDay);
    const title = form.title.trim();
    if (!range || !title || busy) {
      setError(t('calendar.badInput'));
      return;
    }
    setBusy(true);
    const row = { title, all_day: form.allDay, ...range };
    const { error } = editing
      ? await supabase.from('calendar_events').update(row).eq('id', editing)
      : await supabase.from('calendar_events').insert({ ...row, family_id: familyId, shared: true });
    setBusy(false);
    setError(error?.message ?? null);
    if (!error) {
      setForm(empty());
      setEditing(null);
    }
    events.refresh();
  }

  function edit(e: Own) {
    const s = new Date(e.starts_at);
    setEditing(e.id);
    setError(null);
    setForm({
      title: e.title,
      date: formatDate(s),
      start: e.all_day ? '' : formatTime(s),
      end: e.all_day ? '' : formatTime(new Date(e.ends_at)),
      allDay: e.all_day,
    });
  }

  async function remove(e: Own) {
    const { error } = await supabase.from('calendar_events').delete().eq('id', e.id);
    setError(error?.message ?? null);
    if (editing === e.id) {
      setEditing(null);
      setForm(empty());
    }
    events.refresh();
  }

  const set = (patch: Partial<ReturnType<typeof empty>>) => setForm((f) => ({ ...f, ...patch }));

  return (
    <Card>
      <ThemedText type="smallBold">{t('calendar.myEvents')}</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        {t('calendar.myEventsHint')}
      </ThemedText>
      <Row>
        <Field placeholder={t('calendar.eventTitle')} value={form.title} onChangeText={(title) => set({ title })} />
      </Row>
      <Row wrap>
        <Field placeholder={t('calendar.date')} value={form.date} onChangeText={(date) => set({ date })} style={styles.date} />
        {!form.allDay && (
          <>
            <Field placeholder={t('calendar.start')} value={form.start} onChangeText={(start) => set({ start })} style={styles.time} />
            <Field placeholder={t('calendar.end')} value={form.end} onChangeText={(end) => set({ end })} style={styles.time} />
          </>
        )}
      </Row>
      <Row wrap>
        <Button variant={form.allDay ? 'primary' : 'quiet'} label={t('calendar.allDay')} onPress={() => set({ allDay: !form.allDay })} />
        <Button label={t('calendar.save')} onPress={save} disabled={busy} />
        {editing && (
          <Button
            variant="quiet"
            label={t('calendar.cancel')}
            onPress={() => {
              setEditing(null);
              setForm(empty());
            }}
          />
        )}
      </Row>
      <ErrorText text={error ?? events.error} />
      {!events.loading && events.rows.length === 0 && <Empty text={t('calendar.noOwnEvents')} />}
      {events.rows.map((e) => (
        <EventItem key={e.id} event={e} editing={editing === e.id} onEdit={() => edit(e)} onRemove={() => remove(e)} onChanged={events.refresh} />
      ))}
    </Card>
  );
}

/** Jeden termín: zverejniť alebo skryť, názov pre rodinu; vlastný termín aj upraviť a zmazať. */
function EventItem({
  event: e,
  editing,
  onEdit,
  onRemove,
  onChanged,
}: {
  event: Own;
  editing: boolean;
  onEdit: () => void;
  onRemove: () => void;
  onChanged: () => void;
}) {
  const { t, intl } = useI18n();
  const [name, setName] = useState(e.shared_title ?? e.title);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function update(patch: Partial<Pick<Own, 'shared' | 'shared_title'>>) {
    const { error } = await supabase.from('calendar_events').update(patch).eq('id', e.id);
    setError(error?.message ?? null);
    onChanged();
    return !error;
  }

  async function saveName() {
    const clean = name.trim();
    const shared_title = !clean || clean === e.title ? null : clean;
    if (shared_title === e.shared_title) return;
    if (await update({ shared_title })) {
      setSaved(true);
      setTimeout(() => setSaved(false), 1500);
    }
  }

  return (
    <View style={[styles.item, editing && styles.itemEditing]}>
      <View style={styles.itemHead}>
        <View style={{ flex: 1 }}>
          <ThemedText>{e.title}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {new Date(e.starts_at).toLocaleDateString(intl)} ·{' '}
            {e.all_day ? t('calendar.allDay') : `${formatTime(new Date(e.starts_at))}–${formatTime(new Date(e.ends_at))}`}
            {e.source && ` · ${t('calendar.fromSource', { name: e.source.name })}`}
          </ThemedText>
        </View>
        <Button
          variant={e.shared ? 'primary' : 'quiet'}
          label={e.shared ? t('calendar.shared') : t('calendar.private')}
          onPress={() => update({ shared: !e.shared })}
        />
        {!e.source_id && (
          <>
            <IconButton icon="✏️" label={t('calendar.edit')} onPress={onEdit} />
            <IconButton icon="✕" color={ICON_COLORS.danger} label={t('common.delete')} onPress={onRemove} />
          </>
        )}
      </View>
      {e.shared && (
        <Row>
          <Field
            placeholder={t('calendar.publicName')}
            accessibilityLabel={t('calendar.publicName')}
            value={name}
            onChangeText={setName}
            onBlur={saveName}
            onSubmitEditing={saveName}
          />
          {saved && (
            <ThemedText type="small" themeColor="textSecondary">
              {t('calendar.saved')}
            </ThemedText>
          )}
        </Row>
      )}
      <ErrorText text={error} />
    </View>
  );
}

const styles = StyleSheet.create({
  date: { flexBasis: 140, flexGrow: 1 },
  time: { flexBasis: 90, flexGrow: 1 },
  item: { gap: 6, paddingVertical: 6 },
  itemHead: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  itemEditing: { opacity: 0.6 },
});
