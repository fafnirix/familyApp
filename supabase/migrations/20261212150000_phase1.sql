-- Fáza 1: schvaľovanie nových členov, detské účty s prihlásením cez QR kód
-- a fronta push notifikácií.

-- ---------------------------------------------------------------------------
-- Schvaľovanie členov: nový člen (pozvánka alebo dieťa založené dospelým)
-- je 'pending', kým ho admin rodiny neschváli. Práva má len 'active' člen.
-- ---------------------------------------------------------------------------

create type public.member_status as enum ('pending', 'active');

alter table public.family_members
  add column status public.member_status not null default 'active',
  add column approved_by uuid references public.profiles (id) on delete set null,
  add column approved_at timestamptz;

create or replace function public.my_role(fid uuid)
returns public.family_role
language sql stable security definer set search_path = ''
as $$
  select role from public.family_members
  where family_id = fid and profile_id = (select auth.uid()) and status = 'active';
$$;

create or replace function public.shares_family(other uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.family_members a
    join public.family_members b on a.family_id = b.family_id
    where a.profile_id = (select auth.uid()) and a.status = 'active' and b.profile_id = other
  );
$$;

-- Čakajúci člen vidí svoje členstvo a názov rodiny, nič viac.
create function public.has_membership(fid uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.family_members where family_id = fid and profile_id = (select auth.uid()));
$$;

drop policy members_select on public.family_members;
create policy members_select on public.family_members for select to authenticated
  using (public.is_member(family_id) or profile_id = (select auth.uid()));

drop policy families_select on public.families;
create policy families_select on public.families for select to authenticated
  using (public.has_membership(id));

-- Schválenie zapíše, kto a kedy schválil; stav smie meniť len admin (pravidlo members_update).
create function public.stamp_member_approval()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.status = 'active' and old.status = 'pending' then
    new.approved_by := auth.uid();
    new.approved_at := now();
  elsif new.status = 'pending' and old.status = 'active' then
    raise exception 'Schváleného člena nejde vrátiť do čakania' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger family_members_approval before update on public.family_members
  for each row execute function public.stamp_member_approval();

-- Pozvánka už člena nepridá rovno: čaká na schválenie adminom.
create or replace function public.accept_invitation(invite_code text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  inv public.invitations;
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Neprihlásený používateľ' using errcode = '42501';
  end if;
  select * into inv from public.invitations
  where code = upper(trim(invite_code)) and used_by is null and expires_at > now()
  for update;
  if not found then
    raise exception 'Pozvánka neplatí alebo vypršala' using errcode = 'P0002';
  end if;
  insert into public.family_members (family_id, profile_id, role, status)
  values (inv.family_id, uid, inv.role, 'pending')
  on conflict (family_id, profile_id) do nothing;
  update public.invitations set used_by = uid, used_at = now() where id = inv.id;
  insert into public.activity_log (family_id, actor_id, action, entity, entity_id)
  values (inv.family_id, uid, 'request_join', 'family', inv.family_id);
  return inv.family_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Detské účty
-- ---------------------------------------------------------------------------

-- Detský účet nemá skutočný e-mail; vytvára ho Edge Function create-child.
alter table public.profiles add column is_child_account boolean not null default false;

-- Jednorazové kódy, ktorými dospelý prihlási dieťa na jeho telefóne (QR kód).
-- Ukladá sa len SHA-256 hash kódu; pracujú s tým len Edge Functions (service role).
create table public.child_login_codes (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  child_id uuid not null references public.profiles (id) on delete cascade,
  code_hash text not null unique,
  created_by uuid not null references public.profiles (id) on delete cascade,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index child_login_codes_child_idx on public.child_login_codes (child_id);

alter table public.child_login_codes enable row level security;
revoke all on public.child_login_codes from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Push notifikácie: triggery zapisujú do fronty, Edge Function notify ju odosiela
-- (spúšťa ju Database Webhook na INSERT do notification_outbox).
-- ---------------------------------------------------------------------------

create table public.notification_outbox (
  id bigint generated always as identity primary key,
  family_id uuid not null references public.families (id) on delete cascade,
  recipient_ids uuid[] not null,
  kind text not null check (kind in ('message', 'task_assigned', 'task_done', 'member_pending')),
  -- Texty skladá klient podľa jazyka príjemcu; tu sú len údaje.
  payload jsonb not null default '{}',
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index notification_outbox_pending_idx on public.notification_outbox (created_at) where sent_at is null;

alter table public.notification_outbox enable row level security;
revoke all on public.notification_outbox from anon, authenticated;

create function public.enqueue_message_notification()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  recipients uuid[];
begin
  select coalesce(array_agg(profile_id), '{}') into recipients
  from public.family_members
  where family_id = new.family_id and profile_id <> new.author_id and status = 'active';
  if cardinality(recipients) > 0 then
    insert into public.notification_outbox (family_id, recipient_ids, kind, payload)
    values (
      new.family_id, recipients, 'message',
      jsonb_build_object(
        'message_id', new.id,
        'author', (select display_name from public.profiles where id = new.author_id),
        'body', left(new.body, 140)
      )
    );
  end if;
  return new;
end;
$$;

create trigger messages_notify after insert on public.messages
  for each row execute function public.enqueue_message_notification();

create function public.enqueue_task_notification()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := coalesce(auth.uid(), new.created_by);
begin
  -- Úloha pridelená niekomu inému než tomu, kto ju priradil.
  if new.assignee_id is not null and new.assignee_id <> actor
     and (tg_op = 'INSERT' or new.assignee_id is distinct from old.assignee_id) then
    insert into public.notification_outbox (family_id, recipient_ids, kind, payload)
    values (
      new.family_id, array[new.assignee_id], 'task_assigned',
      jsonb_build_object(
        'task_id', new.id, 'title', new.title, 'due_at', new.due_at,
        'by', (select display_name from public.profiles where id = actor)
      )
    );
  end if;
  -- Dieťa splnilo úlohu, ktorú treba schváliť: dať vedieť autorovi úlohy.
  if tg_op = 'UPDATE' and new.status = 'done' and old.status = 'open'
     and new.needs_approval and new.created_by <> actor then
    insert into public.notification_outbox (family_id, recipient_ids, kind, payload)
    values (
      new.family_id, array[new.created_by], 'task_done',
      jsonb_build_object(
        'task_id', new.id, 'title', new.title,
        'by', (select display_name from public.profiles where id = actor)
      )
    );
  end if;
  return new;
end;
$$;

create trigger tasks_notify after insert or update on public.tasks
  for each row execute function public.enqueue_task_notification();

-- Klient smie aktualizovať svoj push token (upsert).
create policy push_update on public.push_tokens for update to authenticated
  using (profile_id = (select auth.uid())) with check (profile_id = (select auth.uid()));

-- Adminom rodiny dať vedieť o člene, ktorý čaká na schválenie.
create function public.enqueue_member_notification()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  admins uuid[];
begin
  if new.status <> 'pending' then
    return new;
  end if;
  select coalesce(array_agg(profile_id), '{}') into admins
  from public.family_members
  where family_id = new.family_id and role = 'admin' and status = 'active';
  if cardinality(admins) > 0 then
    insert into public.notification_outbox (family_id, recipient_ids, kind, payload)
    values (
      new.family_id, admins, 'member_pending',
      jsonb_build_object(
        'profile_id', new.profile_id, 'role', new.role,
        'name', (select display_name from public.profiles where id = new.profile_id)
      )
    );
  end if;
  return new;
end;
$$;

create trigger family_members_notify after insert on public.family_members
  for each row execute function public.enqueue_member_notification();

-- ---------------------------------------------------------------------------
-- Explicitné práva pre Data API (nespolieha sa na automatické sprístupnenie tabuliek).
-- Prístup k riadkom aj tak určujú RLS pravidlá.
-- ---------------------------------------------------------------------------

grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on
  public.profiles, public.families, public.family_members, public.invitations,
  public.messages, public.message_reads, public.shopping_lists, public.shopping_items,
  public.tasks, public.calendar_sources, public.calendar_events, public.push_tokens,
  public.activity_log
to authenticated;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;

-- Funkcie používané v RLS pravidlách a RPC (projekt bez automatického sprístupnenia).
grant execute on function
  public.my_role(uuid), public.is_member(uuid), public.is_adult(uuid), public.is_admin(uuid),
  public.shares_family(uuid), public.has_membership(uuid),
  public.create_family(text, text), public.accept_invitation(text)
to authenticated;
grant execute on all functions in schema public to service_role;
