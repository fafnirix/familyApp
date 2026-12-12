-- Farebné lístočky aj pre úlohy a adresát odkazu na nástenke.
-- Odkaz vidí celá rodina; adresát (ak je zadaný) je len zvýraznený. NULL = pre všetkých.

alter table public.tasks
  add column color text not null default 'yellow'
  check (color in ('yellow', 'pink', 'green', 'blue', 'orange', 'purple'));

alter table public.messages
  add column recipient_id uuid references public.profiles (id) on delete set null;

-- Adresát musí byť aktívny člen tej istej rodiny.
create function public.check_message_recipient()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.recipient_id is not null and not exists (
    select 1 from public.family_members
    where family_id = new.family_id and profile_id = new.recipient_id and status = 'active'
  ) then
    raise exception 'Adresát nie je členom rodiny' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger messages_recipient before insert or update of recipient_id on public.messages
  for each row execute function public.check_message_recipient();

-- ---------------------------------------------------------------------------
-- Notifikácie: nová úloha (pre všetkých, ak nie je pridelená inému),
-- nová položka na nákup a adresát odkazu.
-- ---------------------------------------------------------------------------

alter table public.notification_outbox drop constraint notification_outbox_kind_check;
alter table public.notification_outbox add constraint notification_outbox_kind_check
  check (kind in ('message', 'task_assigned', 'task_done', 'member_pending', 'task_new', 'shopping_item'));

-- Aktívni členovia rodiny okrem jedného (autora zmeny).
create function public.family_recipients(fam uuid, except_id uuid)
returns uuid[]
language sql stable security definer set search_path = ''
as $$
  select coalesce(array_agg(profile_id), '{}')
  from public.family_members
  where family_id = fam and status = 'active' and profile_id is distinct from except_id;
$$;
revoke execute on function public.family_recipients(uuid, uuid) from public, anon, authenticated;

create or replace function public.enqueue_message_notification()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  recipients uuid[] := public.family_recipients(new.family_id, new.author_id);
begin
  if cardinality(recipients) > 0 then
    insert into public.notification_outbox (family_id, recipient_ids, kind, payload)
    values (
      new.family_id, recipients, 'message',
      jsonb_build_object(
        'message_id', new.id,
        'author', (select display_name from public.profiles where id = new.author_id),
        'body', left(new.body, 140),
        'recipient_id', new.recipient_id,
        'recipient', (select display_name from public.profiles where id = new.recipient_id)
      )
    );
  end if;
  return new;
end;
$$;

create or replace function public.enqueue_task_notification()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := coalesce(auth.uid(), new.created_by);
  actor_name text := (select display_name from public.profiles where id = actor);
  recipients uuid[];
begin
  -- Úloha pridelená niekomu inému než tomu, kto ju priradil.
  if new.assignee_id is not null and new.assignee_id <> actor
     and (tg_op = 'INSERT' or new.assignee_id is distinct from old.assignee_id) then
    insert into public.notification_outbox (family_id, recipient_ids, kind, payload)
    values (
      new.family_id, array[new.assignee_id], 'task_assigned',
      jsonb_build_object('task_id', new.id, 'title', new.title, 'due_at', new.due_at, 'by', actor_name)
    );
  elsif tg_op = 'INSERT' then
    -- Nepridelená (alebo vlastná) nová úloha: dať vedieť ostatným.
    recipients := public.family_recipients(new.family_id, actor);
    if cardinality(recipients) > 0 then
      insert into public.notification_outbox (family_id, recipient_ids, kind, payload)
      values (
        new.family_id, recipients, 'task_new',
        jsonb_build_object('task_id', new.id, 'title', new.title, 'due_at', new.due_at, 'by', actor_name)
      );
    end if;
  end if;
  -- Dieťa splnilo úlohu, ktorú treba schváliť: dať vedieť autorovi úlohy.
  if tg_op = 'UPDATE' and new.status = 'done' and old.status = 'open'
     and new.needs_approval and new.created_by <> actor then
    insert into public.notification_outbox (family_id, recipient_ids, kind, payload)
    values (
      new.family_id, array[new.created_by], 'task_done',
      jsonb_build_object('task_id', new.id, 'title', new.title, 'by', actor_name)
    );
  end if;
  return new;
end;
$$;

create function public.enqueue_shopping_notification()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  recipients uuid[] := public.family_recipients(new.family_id, new.added_by);
begin
  if cardinality(recipients) > 0 then
    insert into public.notification_outbox (family_id, recipient_ids, kind, payload)
    values (
      new.family_id, recipients, 'shopping_item',
      jsonb_build_object(
        'item_id', new.id, 'name', new.name,
        'list', (select name from public.shopping_lists where id = new.list_id),
        'by', (select display_name from public.profiles where id = new.added_by)
      )
    );
  end if;
  return new;
end;
$$;

create trigger shopping_items_notify after insert on public.shopping_items
  for each row execute function public.enqueue_shopping_notification();
