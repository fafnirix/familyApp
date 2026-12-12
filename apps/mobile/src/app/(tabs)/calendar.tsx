import { can, type CalendarEvent } from '@family/shared';

import { CalendarConnect } from '@/components/calendar-connect';
import { ThemedText } from '@/components/themed-text';
import { Card, Empty, ErrorText, Screen } from '@/components/ui';
import { useCurrentFamily } from '@/lib/family';
import { useI18n } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import { useLiveQuery } from '@/lib/use-live-query';

const DAY = 24 * 60 * 60 * 1000;

export default function CalendarScreen() {
  const { family, role } = useCurrentFamily();
  const { t, intl } = useI18n();
  const { rows, error, loading, refresh } = useLiveQuery<CalendarEvent>('calendar_events', family.id, () => {
    const from = new Date();
    from.setHours(0, 0, 0, 0);
    return supabase
      .from('calendar_events')
      .select('*, source:calendar_sources!inner(visible)')
      .eq('family_id', family.id)
      .eq('source.visible', true)
      .gte('ends_at', from.toISOString())
      .lt('starts_at', new Date(from.getTime() + 14 * DAY).toISOString())
      .order('starts_at');
  });

  return (
    <Screen title={t('calendar.title')}>
      <ThemedText type="small" themeColor="textSecondary">
        {t('calendar.hint')}
      </ThemedText>
      <ErrorText text={error} />
      {!loading && rows.length === 0 && <Empty text={t('calendar.empty')} />}
      {rows.map((e) => (
        <Card key={e.id}>
          <ThemedText type="small" themeColor="textSecondary">
            {e.all_day
              ? new Date(e.starts_at).toLocaleDateString(intl)
              : `${new Date(e.starts_at).toLocaleString(intl)} – ${new Date(e.ends_at).toLocaleTimeString(intl)}`}
          </ThemedText>
          <ThemedText>{e.title}</ThemedText>
        </Card>
      ))}
      {can(role, 'calendar.connect') && <CalendarConnect familyId={family.id} onSynced={refresh} />}
    </Screen>
  );
}
