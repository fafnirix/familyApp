-- Úpravy úloh: dieťa smie upraviť aj názov, poznámku a termín úlohy,
-- ktorú si samo vytvorilo pre seba. Inak dieťa naďalej mení len stav.
create or replace function public.guard_task()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  own boolean;
begin
  if auth.uid() is null or public.is_adult(new.family_id) then
    return new;
  end if;
  if new.status = 'approved' then
    raise exception 'Úlohu schvaľuje dospelý' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' then
    own := old.created_by = auth.uid() and old.assignee_id = auth.uid();
    if new.assignee_id is distinct from old.assignee_id
       or new.needs_approval is distinct from old.needs_approval
       or new.family_id is distinct from old.family_id
       or new.recurrence is distinct from old.recurrence
       or new.created_by is distinct from old.created_by
       or (not own and (
            new.title is distinct from old.title or new.notes is distinct from old.notes
         or new.due_at is distinct from old.due_at))
    then
      raise exception 'Dieťa môže meniť len stav úlohy (a upraviť vlastnú úlohu)' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;
