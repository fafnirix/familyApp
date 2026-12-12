import { can, isAdult, taskInputSchema, type Task } from '@family/shared';
import { useState } from 'react';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, Empty, ErrorText, Field, Row, Screen } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useCurrentFamily } from '@/lib/family';
import { useI18n } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import { useLiveQuery } from '@/lib/use-live-query';

type TaskRow = Task & { assignee: { display_name: string } | null };

export default function TasksScreen() {
  const { family, role } = useCurrentFamily();
  const { session } = useAuth();
  const { t, intl } = useI18n();
  const me = session?.user.id ?? null;
  const [title, setTitle] = useState('');
  const [error, setError] = useState<string | null>(null);
  const { rows, error: loadError, loading } = useLiveQuery<TaskRow>('tasks', family.id, () =>
    supabase
      .from('tasks')
      .select('*, assignee:profiles!tasks_assignee_id_fkey(display_name)')
      .eq('family_id', family.id)
      .order('status')
      .order('due_at', { ascending: true, nullsFirst: false })
      .overrideTypes<TaskRow[], { merge: false }>(),
  );

  async function add() {
    // Zatiaľ sa úloha priradí autorovi; výber člena a termínu príde s detailom úlohy vo fáze 1.
    const parsed = taskInputSchema.safeParse({ title, assignee_id: me });
    if (!parsed.success) return;
    const { error } = await supabase.from('tasks').insert({ family_id: family.id, ...parsed.data });
    setError(error?.message ?? null);
    if (!error) setTitle('');
  }

  async function setStatus(task: TaskRow, status: Task['status']) {
    const { error } = await supabase.from('tasks').update({ status }).eq('id', task.id);
    setError(error?.message ?? null);
  }

  return (
    <Screen title={t('tasks.title')}>
      {(can(role, 'task.create.any') || can(role, 'task.create.self')) && (
        <Row>
          <Field placeholder={t('tasks.placeholder')} value={title} onChangeText={setTitle} onSubmitEditing={add} />
          <Button label={t('common.add')} onPress={add} disabled={!title.trim()} />
        </Row>
      )}
      <ErrorText text={error ?? loadError} />
      {!loading && rows.length === 0 && <Empty text={t('tasks.empty')} />}
      {rows.map((task) => {
        const editable = isAdult(role) || task.assignee_id === me;
        const meta = [
          t(`tasks.status.${task.status}`),
          task.assignee?.display_name ?? t('tasks.unassigned'),
          task.due_at ? t('tasks.due', { date: new Date(task.due_at).toLocaleDateString(intl) }) : null,
          task.needs_approval ? t('tasks.needsApproval') : null,
        ].filter(Boolean);
        return (
          <Card key={task.id}>
            <ThemedText style={task.status !== 'open' ? { textDecorationLine: 'line-through' } : undefined}>{task.title}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {meta.join(' · ')}
            </ThemedText>
            <Row>
              {editable && task.status === 'open' && (
                <Button variant="quiet" label={t('tasks.markDone')} onPress={() => setStatus(task, 'done')} />
              )}
              {editable && task.status === 'done' && (
                <Button variant="quiet" label={t('tasks.reopen')} onPress={() => setStatus(task, 'open')} />
              )}
              {can(role, 'task.approve') && task.status === 'done' && task.needs_approval && (
                <Button variant="quiet" label={t('tasks.approve')} onPress={() => setStatus(task, 'approved')} />
              )}
            </Row>
          </Card>
        );
      })}
    </Screen>
  );
}
