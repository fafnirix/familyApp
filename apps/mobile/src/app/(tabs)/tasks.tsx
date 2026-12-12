import { can, isAdult, taskInputSchema, type Task } from '@family/shared';
import { useState } from 'react';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, Empty, ErrorText, Field, Row, Screen } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useCurrentFamily } from '@/lib/family';
import { useI18n } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import { useMembers } from '@/lib/members';
import { useLiveQuery } from '@/lib/use-live-query';

type TaskRow = Task & { assignee: { display_name: string } | null };

const DUE_CHOICES = ['none', 'today', 'tomorrow', 'week'] as const;
type DueChoice = (typeof DUE_CHOICES)[number];

/** Termín ako koniec dňa (dnes, zajtra, nedeľa tohto týždňa) v miestnom čase. */
function dueDate(choice: DueChoice): string | null {
  if (choice === 'none') return null;
  const d = new Date();
  if (choice === 'tomorrow') d.setDate(d.getDate() + 1);
  if (choice === 'week') d.setDate(d.getDate() + ((7 - d.getDay()) % 7));
  d.setHours(23, 59, 0, 0);
  return d.toISOString();
}

export default function TasksScreen() {
  const { family, role } = useCurrentFamily();
  const { session } = useAuth();
  const { t, intl } = useI18n();
  const me = session?.user.id ?? null;
  const [title, setTitle] = useState('');
  const [assignee, setAssignee] = useState<string | null>(me);
  const [due, setDue] = useState<DueChoice>('none');
  const [needsApproval, setNeedsApproval] = useState(false);
  const members = useMembers(family.id).rows.filter((m) => m.status === 'active');
  const canAssignOthers = can(role, 'task.create.any');
  const assigneeRole = members.find((m) => m.profile_id === assignee)?.role;
  const [error, setError] = useState<string | null>(null);
  const { rows, error: loadError, loading, refresh } = useLiveQuery<TaskRow>('tasks', family.id, () =>
    supabase
      .from('tasks')
      .select('*, assignee:profiles!tasks_assignee_id_fkey(display_name)')
      .eq('family_id', family.id)
      .order('status')
      .order('due_at', { ascending: true, nullsFirst: false })
      .overrideTypes<TaskRow[], { merge: false }>(),
  );

  async function add() {
    const parsed = taskInputSchema.safeParse({
      title,
      // Dieťa si môže vytvoriť úlohu len pre seba.
      assignee_id: canAssignOthers ? assignee : me,
      due_at: dueDate(due),
      needs_approval: canAssignOthers && assigneeRole === 'child' && needsApproval,
    });
    if (!parsed.success) return;
    const { error } = await supabase.from('tasks').insert({ family_id: family.id, ...parsed.data });
    setError(error?.message ?? null);
    if (!error) {
      setTitle('');
      setDue('none');
    }
    refresh();
  }

  async function setStatus(task: TaskRow, status: Task['status']) {
    const { error } = await supabase.from('tasks').update({ status }).eq('id', task.id);
    setError(error?.message ?? null);
    refresh();
  }

  return (
    <Screen title={t('tasks.title')}>
      {(can(role, 'task.create.any') || can(role, 'task.create.self')) && (
        <Row>
          <Field placeholder={t('tasks.placeholder')} value={title} onChangeText={setTitle} onSubmitEditing={add} />
          <Button label={t('common.add')} onPress={add} disabled={!title.trim()} />
        </Row>
      )}
      {canAssignOthers && (
        <Row>
          <Button variant={assignee === null ? 'primary' : 'quiet'} label={t('tasks.unassigned')} onPress={() => setAssignee(null)} />
          {members.map((m) => (
            <Button
              key={m.profile_id}
              variant={assignee === m.profile_id ? 'primary' : 'quiet'}
              label={m.profile?.display_name ?? '?'}
              onPress={() => setAssignee(m.profile_id)}
            />
          ))}
        </Row>
      )}
      <Row>
        {DUE_CHOICES.map((c) => (
          <Button key={c} variant={due === c ? 'primary' : 'quiet'} label={t(`tasks.dueChoice.${c}`)} onPress={() => setDue(c)} />
        ))}
      </Row>
      {canAssignOthers && assigneeRole === 'child' && (
        <Button
          variant={needsApproval ? 'primary' : 'quiet'}
          label={t('tasks.requireApproval')}
          onPress={() => setNeedsApproval(!needsApproval)}
        />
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
