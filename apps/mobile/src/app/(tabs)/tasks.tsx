import {
  can,
  isAdult,
  NOTE_COLORS,
  NOTE_PALETTE,
  NOTE_TEXT,
  randomNoteColor,
  taskInputSchema,
  type NoteColor,
  type Task,
} from '@family/shared';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Attachment, ImageChooser } from '@/components/images';
import { Avatar } from '@/components/avatar';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Empty, ErrorText, Field, DONE_TEXT, ICON_COLORS, IconButton, Row, Screen, Swatch } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useCurrentFamily } from '@/lib/family';
import { useI18n } from '@/lib/i18n';
import { removeImage, uploadImage, type PickedImage } from '@/lib/images';
import { deleteById } from '@/lib/mutations';
import { supabase } from '@/lib/supabase';
import { useMembers } from '@/lib/members';
import { useLiveQuery } from '@/lib/use-live-query';

type TaskRow = Task & { assignee: { display_name: string; avatar_emoji: string | null; avatar_color: string | null } | null };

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

function ColorPicker({ value, onChange }: { value: NoteColor; onChange: (c: NoteColor) => void }) {
  const { t } = useI18n();
  return (
    <Row wrap>
      {NOTE_COLORS.map((c) => (
        <Swatch key={c} color={NOTE_PALETTE[c].bg} selected={c === value} onPress={() => onChange(c)} label={`${t('board.color')} ${c}`} />
      ))}
    </Row>
  );
}

type Member = ReturnType<typeof useMembers>['rows'][number];

/** Úprava existujúcej úlohy priamo v karte. Dieťa (vlastná úloha) mení len názov, poznámku a termín. */
function TaskEditor({
  task,
  members,
  full,
  onDone,
}: {
  task: TaskRow;
  members: Member[];
  /** Dospelý: smie meniť aj priradenie a schvaľovanie. */
  full: boolean;
  onDone: () => void;
}) {
  const { t, intl } = useI18n();
  const [title, setTitle] = useState(task.title);
  const [notes, setNotes] = useState(task.notes ?? '');
  const [assignee, setAssignee] = useState<string | null>(task.assignee_id);
  const [due, setDue] = useState<DueChoice | 'keep'>(task.due_at ? 'keep' : 'none');
  const [needsApproval, setNeedsApproval] = useState(task.needs_approval);
  const [color, setColor] = useState<NoteColor>(task.color ?? 'yellow');
  const [image, setImage] = useState<PickedImage | null>(null);
  const [dropImage, setDropImage] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const assigneeRole = members.find((m) => m.profile_id === assignee)?.role;

  async function save() {
    const parsed = taskInputSchema.safeParse({
      title,
      notes: notes.trim() || null,
      assignee_id: assignee,
      due_at: due === 'keep' ? task.due_at : dueDate(due),
      needs_approval: assigneeRole === 'child' && needsApproval,
      color,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? null);
      return;
    }
    const { assignee_id, needs_approval, ...basic } = parsed.data;
    setBusy(true);
    try {
      // Nový obrázok nahradí starý; "Odstrániť obrázok" ho zmaže.
      const image_path = image ? await uploadImage(task.family_id, image) : dropImage ? null : task.image_path;
      const { error } = await supabase
        .from('tasks')
        .update(full ? { ...basic, assignee_id, needs_approval, image_path } : { ...basic, image_path })
        .eq('id', task.id);
      setError(error?.message ?? null);
      if (!error) {
        if (image_path !== task.image_path) await removeImage(task.image_path);
        onDone();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Field value={title} onChangeText={setTitle} placeholder={t('tasks.placeholder')} />
      <Field value={notes} onChangeText={setNotes} placeholder={t('tasks.notesPlaceholder')} multiline />
      <ColorPicker value={color} onChange={setColor} />
      {task.image_path && !dropImage && !image && <Attachment path={task.image_path} height={120} />}
      <Row wrap>
        <ImageChooser value={image} onChange={setImage} hasExisting={!!task.image_path && !dropImage} />
        {task.image_path && !dropImage && (
          <IconButton icon="✕" color={ICON_COLORS.danger} label={t('common.removeImage')} onPress={() => setDropImage(true)} />
        )}
      </Row>
      {full && (
        <Row wrap>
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
      <Row wrap>
        {task.due_at && (
          <Button
            variant={due === 'keep' ? 'primary' : 'quiet'}
            label={t('tasks.dueKeep', { date: new Date(task.due_at).toLocaleDateString(intl) })}
            onPress={() => setDue('keep')}
          />
        )}
        {DUE_CHOICES.map((c) => (
          <Button key={c} variant={due === c ? 'primary' : 'quiet'} label={t(`tasks.dueChoice.${c}`)} onPress={() => setDue(c)} />
        ))}
      </Row>
      {full && assigneeRole === 'child' && (
        <Button
          variant={needsApproval ? 'primary' : 'quiet'}
          label={t('tasks.requireApproval')}
          onPress={() => setNeedsApproval(!needsApproval)}
        />
      )}
      <ErrorText text={error} />
      <Row>
        <Button label={busy ? t('common.uploading') : t('tasks.save')} onPress={save} disabled={!title.trim() || busy} />
        <Button variant="quiet" label={t('tasks.cancel')} onPress={onDone} />
      </Row>
    </>
  );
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
  const [color, setColor] = useState<NoteColor>(randomNoteColor);
  const [image, setImage] = useState<PickedImage | null>(null);
  const [busy, setBusy] = useState(false);
  const members = useMembers(family.id).rows.filter((m) => m.status === 'active');
  const canAssignOthers = can(role, 'task.create.any');
  const assigneeRole = members.find((m) => m.profile_id === assignee)?.role;
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const { rows, error: loadError, loading, refresh } = useLiveQuery<TaskRow>('tasks', family.id, () =>
    supabase
      .from('tasks')
      .select('*, assignee:profiles!tasks_assignee_id_fkey(display_name, avatar_emoji, avatar_color)')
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
      color,
    });
    if (!parsed.success || busy) return;
    setBusy(true);
    try {
      const image_path = image ? await uploadImage(family.id, image) : null;
      const { error } = await supabase.from('tasks').insert({ family_id: family.id, ...parsed.data, image_path });
      setError(error?.message ?? null);
      if (!error) {
        setTitle('');
        setDue('none');
        setColor(randomNoteColor());
        setImage(null);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
    refresh();
  }

  async function setStatus(task: TaskRow, status: Task['status']) {
    const { error } = await supabase.from('tasks').update({ status }).eq('id', task.id);
    setError(error?.message ?? null);
    refresh();
  }

  async function remove(task: TaskRow) {
    const err = await deleteById('tasks', task.id, t('common.notAllowed'));
    setError(err);
    if (!err) await removeImage(task.image_path);
    refresh();
  }

  return (
    <Screen title={t('tasks.title')}>
      {(can(role, 'task.create.any') || can(role, 'task.create.self')) && (
        <Row>
          <Field placeholder={t('tasks.placeholder')} value={title} onChangeText={setTitle} onSubmitEditing={add} />
          <Button label={busy ? t('common.uploading') : t('common.add')} onPress={add} disabled={!title.trim() || busy} />
        </Row>
      )}
      {canAssignOthers && (
        <Row wrap>
          <ThemedText type="smallBold">{t('tasks.assignTo')}</ThemedText>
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
      <Row wrap>
        {DUE_CHOICES.map((c) => (
          <Button key={c} variant={due === c ? 'primary' : 'quiet'} label={t(`tasks.dueChoice.${c}`)} onPress={() => setDue(c)} />
        ))}
      </Row>
      <ColorPicker value={color} onChange={setColor} />
      <ImageChooser value={image} onChange={setImage} />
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
        // Rovnaké pravidlá ako v databáze: dospelý všetko, dieťa len úlohu, ktorú si samo dalo.
        const ownSelfTask = task.created_by === me && task.assignee_id === me;
        const canEdit = isAdult(role) || ownSelfTask;
        if (editingId === task.id) {
          return (
            <Card key={task.id}>
              <TaskEditor
                task={task}
                members={members}
                full={isAdult(role)}
                onDone={() => {
                  setEditingId(null);
                  refresh();
                }}
              />
            </Card>
          );
        }
        const palette = NOTE_PALETTE[task.color] ?? NOTE_PALETTE.yellow;
        return (
          <Card key={task.id} color={palette.bg}>
            <View style={styles.line}>
              {editable && task.status === 'open' && (
                <IconButton icon="✓" color={ICON_COLORS.ok} label={t('tasks.markDone')} onPress={() => setStatus(task, 'done')} />
              )}
              {editable && task.status === 'done' && (
                <IconButton icon="✓" color={ICON_COLORS.done} label={t('tasks.reopen')} onPress={() => setStatus(task, 'open')} />
              )}
              <Text style={[styles.title, styles.grow, task.status !== 'open' && DONE_TEXT]}>{task.title}</Text>
              {can(role, 'task.approve') && task.status === 'done' && task.needs_approval && (
                <IconButton icon="👍" label={t('tasks.approve')} onPress={() => setStatus(task, 'approved')} />
              )}
              {canEdit && <IconButton icon="✏️" label={t('tasks.edit')} onPress={() => setEditingId(task.id)} />}
              {canEdit && <IconButton icon="✕" color={ICON_COLORS.danger} label={t('common.delete')} onPress={() => remove(task)} />}
            </View>
            {task.notes ? <Text style={styles.notes}>{task.notes}</Text> : null}
            <Attachment path={task.image_path} />
            <View style={styles.by}>
              {task.assignee && <Avatar profile={task.assignee} size={22} />}
              <Text style={[styles.meta, styles.grow]}>{meta.join(' · ')}</Text>
            </View>
          </Card>
        );
      })}
    </Screen>
  );
}

const styles = StyleSheet.create({
  by: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { color: NOTE_TEXT, fontSize: 17, lineHeight: 24, fontWeight: 600 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  grow: { flex: 1 },
  notes: { color: NOTE_TEXT, fontSize: 15, lineHeight: 21 },
  meta: { color: NOTE_TEXT, opacity: 0.65, fontSize: 13, fontWeight: 500 },
});
