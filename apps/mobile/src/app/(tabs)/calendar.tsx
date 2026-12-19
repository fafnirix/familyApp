import {
  addDays,
  formatTime,
  monthGrid,
  NOTE_PALETTE,
  NOTE_TEXT,
  onDay,
  parentColors,
  sameDay,
  startOfDay,
  weekDays,
  type CalendarEvent,
  type NoteColor,
} from '@family/shared';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { ThemedText } from '@/components/themed-text';
import { Button, Empty, ErrorText, Row, Screen } from '@/components/ui';
import { useTheme } from '@/hooks/use-theme';
import { useCurrentFamily } from '@/lib/family';
import { useI18n } from '@/lib/i18n';
import { useMembers } from '@/lib/members';
import { supabase } from '@/lib/supabase';
import { useLiveQuery } from '@/lib/use-live-query';

type Mode = 'week' | 'month';
type EventRow = Pick<CalendarEvent, 'id' | 'title' | 'starts_at' | 'ends_at' | 'all_day' | 'owner_id'>;

const MONTH_PREVIEW = 3;

export default function CalendarScreen() {
  const { family } = useCurrentFamily();
  const { t, intl } = useI18n();
  const theme = useTheme();
  const [mode, setMode] = useState<Mode>('week');
  const [anchor, setAnchor] = useState(() => startOfDay(new Date()));
  const today = startOfDay(new Date());

  const days = useMemo(() => (mode === 'week' ? [weekDays(anchor)] : monthGrid(anchor)), [mode, anchor]);
  const from = days[0]![0]!;
  const to = addDays(days.at(-1)!.at(-1)!, 1);

  const members = useMembers(family.id);
  const parents = members.rows.filter((m) => m.status === 'active' && (m.role === 'admin' || m.role === 'adult'));
  const colors = useMemo(
    () => parentColors(parents.map((p) => ({ id: p.profile_id, display_name: p.profile?.display_name, avatar_color: p.profile?.avatar_color }))),
    [parents],
  );

  // Rodina vidí len zverejnené termíny pod zverejneným názvom (funkcia family_calendar).
  const events = useLiveQuery<EventRow>('calendar_events', family.id, () =>
    supabase
      .rpc('family_calendar', { fid: family.id, from_ts: from.toISOString(), to_ts: to.toISOString() })
      .then(({ data, error }) => ({ data: data as EventRow[] | null, error })),
  );
  const { refresh } = events;
  const rangeKey = from.getTime();
  useEffect(() => {
    refresh();
  }, [rangeKey, refresh]);

  // Len termíny rodičov.
  const visible = events.rows.filter((e) => e.owner_id && colors[e.owner_id]);

  function shift(dir: -1 | 1) {
    setAnchor((a) => (mode === 'week' ? addDays(a, 7 * dir) : new Date(a.getFullYear(), a.getMonth() + dir, 1)));
  }

  const label =
    mode === 'week'
      ? `${from.toLocaleDateString(intl, { day: 'numeric', month: 'numeric' })} – ${addDays(to, -1).toLocaleDateString(intl)}`
      : anchor.toLocaleDateString(intl, { month: 'long', year: 'numeric' });

  const color = (e: EventRow): NoteColor => colors[e.owner_id!] ?? 'blue';
  const time = (e: EventRow) => (e.all_day ? t('calendar.allDay') : `${formatTime(new Date(e.starts_at))}–${formatTime(new Date(e.ends_at))}`);

  return (
    <Screen title={t('calendar.title')}>
      <Row wrap>
        <Button variant={mode === 'week' ? 'primary' : 'quiet'} label={t('calendar.week')} onPress={() => setMode('week')} />
        <Button variant={mode === 'month' ? 'primary' : 'quiet'} label={t('calendar.month')} onPress={() => setMode('month')} />
        <View style={{ flex: 1 }} />
        <Arrow icon="‹" label={t('calendar.prev')} onPress={() => shift(-1)} />
        <Button variant="quiet" label={t('calendar.today')} onPress={() => setAnchor(today)} />
        <Arrow icon="›" label={t('calendar.next')} onPress={() => shift(1)} />
      </Row>
      <ThemedText type="smallBold">{label}</ThemedText>
      <Row wrap>
        {parents.map((p) => (
          <View key={p.profile_id} style={styles.legend}>
            <Avatar profile={p.profile} size={20} />
            <View style={[styles.dot, { backgroundColor: NOTE_PALETTE[colors[p.profile_id] ?? 'blue'].accent }]} />
            <ThemedText type="small">{p.profile?.display_name}</ThemedText>
          </View>
        ))}
      </Row>
      <ErrorText text={events.error ?? members.error} />

      {mode === 'week' ? (
        <View style={[styles.table, { borderColor: theme.backgroundSelected }]}>
          {days[0]!.map((d) => {
            const list = visible.filter((e) => onDay(e, d));
            const isToday = sameDay(d, today);
            return (
              <View key={d.getTime()} style={[styles.weekRow, { borderColor: theme.backgroundSelected }, isToday && { backgroundColor: theme.backgroundElement }]}>
                <View style={styles.dayCell}>
                  <ThemedText type="smallBold" style={isToday ? styles.todayText : undefined}>
                    {d.toLocaleDateString(intl, { weekday: 'short' })}
                  </ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    {d.toLocaleDateString(intl, { day: 'numeric', month: 'numeric' })}
                  </ThemedText>
                </View>
                <View style={styles.eventsCell}>
                  {list.map((e) => {
                    const p = NOTE_PALETTE[color(e)];
                    return (
                      <View key={e.id} style={[styles.chip, { backgroundColor: p.bg, borderLeftColor: p.accent }]}>
                        <Text style={styles.chipTime}>{time(e)}</Text>
                        <Text style={styles.chipTitle}>{e.title}</Text>
                      </View>
                    );
                  })}
                </View>
              </View>
            );
          })}
        </View>
      ) : (
        <View style={[styles.table, { borderColor: theme.backgroundSelected }]}>
          <View style={styles.monthRow}>
            {days[0]!.map((d) => (
              <ThemedText key={d.getDay()} type="small" themeColor="textSecondary" style={styles.weekday}>
                {d.toLocaleDateString(intl, { weekday: 'short' })}
              </ThemedText>
            ))}
          </View>
          {days.map((week) => (
            <View key={week[0]!.getTime()} style={styles.monthRow}>
              {week.map((d) => {
                const list = visible.filter((e) => onDay(e, d));
                const other = d.getMonth() !== anchor.getMonth();
                const isToday = sameDay(d, today);
                return (
                  <Pressable
                    key={d.getTime()}
                    accessibilityRole="button"
                    accessibilityLabel={d.toLocaleDateString(intl)}
                    onPress={() => {
                      setAnchor(d);
                      setMode('week');
                    }}
                    style={[
                      styles.monthCell,
                      { borderColor: theme.backgroundSelected, opacity: other ? 0.45 : 1 },
                      isToday && { backgroundColor: theme.backgroundElement },
                    ]}>
                    <ThemedText type="small" style={isToday ? styles.todayText : undefined}>
                      {d.getDate()}
                    </ThemedText>
                    {list.slice(0, MONTH_PREVIEW).map((e) => {
                      const p = NOTE_PALETTE[color(e)];
                      return (
                        <Text key={e.id} numberOfLines={1} style={[styles.bar, { backgroundColor: p.bg, borderLeftColor: p.accent }]}>
                          {e.all_day ? '' : `${formatTime(new Date(e.starts_at))} `}
                          {e.title}
                        </Text>
                      );
                    })}
                    {list.length > MONTH_PREVIEW && (
                      <ThemedText type="small" themeColor="textSecondary" style={styles.more}>
                        {t('calendar.more', { n: String(list.length - MONTH_PREVIEW) })}
                      </ThemedText>
                    )}
                  </Pressable>
                );
              })}
            </View>
          ))}
        </View>
      )}
      {!events.loading && visible.length === 0 && <Empty text={t('calendar.empty')} />}
      <ThemedText type="small" themeColor="textSecondary">
        {t('calendar.hint')}
      </ThemedText>
    </Screen>
  );
}

/** Výrazná šípka na posun o týždeň alebo mesiac. */
function Arrow({ icon, label, onPress }: { icon: string; label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      onPress={onPress}
      style={({ pressed }) => [styles.arrow, pressed && { opacity: 0.7 }]}>
      <Text style={styles.arrowText}>{icon}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  arrow: { width: 44, height: 40, borderRadius: 20, backgroundColor: '#208AEF', alignItems: 'center', justifyContent: 'center' },
  arrowText: { color: '#ffffff', fontSize: 28, lineHeight: 30, fontWeight: 700 },
  legend: { flexDirection: 'row', alignItems: 'center', gap: 6, marginRight: 8 },
  dot: { width: 12, height: 12, borderRadius: 6 },
  table: { borderWidth: 1, borderRadius: 12, overflow: 'hidden' },
  weekRow: { flexDirection: 'row', borderTopWidth: 1, minHeight: 52 },
  dayCell: { width: 64, padding: 8 },
  eventsCell: { flex: 1, padding: 6, gap: 4 },
  todayText: { color: '#208AEF', fontWeight: 700 },
  chip: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, borderLeftWidth: 4, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 4 },
  chipTime: { color: NOTE_TEXT, fontSize: 13, fontWeight: 700 },
  chipTitle: { color: NOTE_TEXT, fontSize: 13, flexShrink: 1 },
  monthRow: { flexDirection: 'row' },
  weekday: { flex: 1, textAlign: 'center', paddingVertical: 4 },
  monthCell: { flex: 1, minHeight: 72, borderTopWidth: 1, borderLeftWidth: StyleSheet.hairlineWidth, padding: 3, gap: 2, overflow: 'hidden' },
  bar: { color: NOTE_TEXT, fontSize: 10, borderLeftWidth: 3, borderRadius: 3, paddingHorizontal: 3, overflow: 'hidden' },
  more: { fontSize: 10 },
});
