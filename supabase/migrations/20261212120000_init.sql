-- Rodinná aplikácia: základná schéma, pomocné funkcie a RLS pravidlá.
-- Každý záznam patrí jednej rodine (family_id). Prístup vynucujú RLS pravidlá
-- podľa roly člena: admin, adult (dospelý), child (dieťa).
-- Matica oprávnení je zrkadlená v packages/shared/src/permissions.ts.

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- Typy
-- ---------------------------------------------------------------------------

create type public.family_role as enum ('admin', 'adult', 'child');
create type public.task_status as enum ('open', 'done', 'approved');

-- ---------------------------------------------------------------------------
-- Tabuľky
-- ---------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 60),
  avatar_url text,
  birth_year int check (birth_year between 1900 and 2100),
  locale text not null default 'sk',
  created_at timestamptz not null default now()
);

create table public.families (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  timezone text not null default 'Europe/Bratislava',
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now()
);

create table public.family_members (
  family_id uuid not null references public.families (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  role public.family_role not null,
  color text,
  joined_at timestamptz not null default now(),
  primary key (family_id, profile_id)
);
create index family_members_profile_idx on public.family_members (profile_id);

create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  code text not null unique default upper(encode(extensions.gen_random_bytes(5), 'hex')),
  role public.family_role not null default 'adult',
  email text,
  expires_at timestamptz not null default now() + interval '7 days',
  used_by uuid references public.profiles (id),
  used_at timestamptz,
  created_by uuid not null default auth.uid() references public.profiles (id),
  created_at timestamptz not null default now()
);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  author_id uuid not null default auth.uid() references public.profiles (id),
  body text not null check (char_length(body) between 1 and 2000),
  pinned boolean not null default false,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index messages_family_idx on public.messages (family_id, created_at desc);

create table public.message_reads (
  message_id uuid not null references public.messages (id) on delete cascade,
  profile_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (message_id, profile_id)
);

create table public.shopping_lists (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  archived boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.shopping_items (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null references public.shopping_lists (id) on delete cascade,
  -- Odvodené zo zoznamu triggerom, aby RLS nemuselo robiť join.
  family_id uuid not null references public.families (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  quantity text,
  category text,
  checked boolean not null default false,
  checked_by uuid references public.profiles (id),
  added_by uuid not null default auth.uid() references public.profiles (id),
  created_at timestamptz not null default now()
);
create index shopping_items_list_idx on public.shopping_items (list_id);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  notes text,
  assignee_id uuid references public.profiles (id) on delete set null,
  due_at timestamptz,
  recurrence text, -- RRULE, využije sa vo fáze 2
  status public.task_status not null default 'open',
  needs_approval boolean not null default false,
  created_by uuid not null default auth.uid() references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index tasks_family_idx on public.tasks (family_id, status, due_at);

-- Prepojenie s externým kalendárom: google (OAuth), ics (súkromný odkaz z iCloudu,
-- Outlooku alebo Googlu, len čítanie), neskôr microsoft (Graph) a caldav.
-- Tajomstvo (refresh token alebo ICS odkaz) klient nikdy nečíta; pracujú s ním
-- len Edge Functions so service role kľúčom.
create table public.calendar_connections (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  provider text not null check (provider in ('google', 'ics', 'microsoft', 'caldav')),
  account_label text not null, -- e-mail účtu alebo názov kalendára
  secret_encrypted text not null,
  scopes text[] not null default '{}',
  created_at timestamptz not null default now(),
  unique (profile_id, provider, account_label)
);

create table public.calendar_sources (
  id uuid primary key default gen_random_uuid(),
  connection_id uuid not null references public.calendar_connections (id) on delete cascade,
  family_id uuid not null references public.families (id) on delete cascade,
  external_calendar_id text not null,
  name text not null,
  visible boolean not null default true,
  color text,
  sync_token text,
  last_synced_at timestamptz,
  unique (connection_id, family_id, external_calendar_id)
);

create table public.calendar_events (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references public.calendar_sources (id) on delete cascade,
  family_id uuid not null references public.families (id) on delete cascade,
  external_event_id text not null,
  title text not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  all_day boolean not null default false,
  etag text,
  unique (source_id, external_event_id)
);
create index calendar_events_family_idx on public.calendar_events (family_id, starts_at);

create table public.push_tokens (
  profile_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  expo_token text not null,
  platform text not null check (platform in ('ios', 'android', 'web')),
  created_at timestamptz not null default now(),
  primary key (profile_id, expo_token)
);

create table public.activity_log (
  id bigint generated always as identity primary key,
  family_id uuid not null references public.families (id) on delete cascade,
  actor_id uuid references public.profiles (id) on delete set null,
  action text not null,
  entity text not null,
  entity_id uuid,
  at timestamptz not null default now()
);
create index activity_log_family_idx on public.activity_log (family_id, at desc);

-- ---------------------------------------------------------------------------
-- Pomocné funkcie pre RLS (security definer, aby sa vyhli rekurzii v RLS)
-- ---------------------------------------------------------------------------

create function public.my_role(fid uuid)
returns public.family_role
language sql stable security definer set search_path = ''
as $$
  select role from public.family_members
  where family_id = fid and profile_id = (select auth.uid());
$$;

create function public.is_member(fid uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select public.my_role(fid) is not null;
$$;

create function public.is_adult(fid uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce(public.my_role(fid) in ('admin', 'adult'), false);
$$;

create function public.is_admin(fid uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce(public.my_role(fid) = 'admin', false);
$$;

-- Či dvaja používatelia zdieľajú aspoň jednu rodinu (pre čítanie profilov).
create function public.shares_family(other uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.family_members a
    join public.family_members b on a.family_id = b.family_id
    where a.profile_id = (select auth.uid()) and b.profile_id = other
  );
$$;

-- ---------------------------------------------------------------------------
-- Triggery
-- ---------------------------------------------------------------------------

-- Profil sa vytvorí automaticky pri registrácii.
create function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'display_name', ''), split_part(coalesce(new.email, 'člen'), '@', 1))
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger messages_touch before update on public.messages
  for each row execute function public.touch_updated_at();
create trigger tasks_touch before update on public.tasks
  for each row execute function public.touch_updated_at();

-- family_id položky nákupu sa vždy berie zo zoznamu.
create function public.shopping_item_family()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  select family_id into new.family_id from public.shopping_lists where id = new.list_id;
  if new.checked and (tg_op = 'INSERT' or not old.checked) then
    new.checked_by := auth.uid();
  elsif not new.checked then
    new.checked_by := null;
  end if;
  return new;
end;
$$;

create trigger shopping_items_family before insert or update on public.shopping_items
  for each row execute function public.shopping_item_family();

-- Dieťa nesmie pripnúť odkaz.
create function public.guard_message()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is not null and new.pinned and not public.is_adult(new.family_id)
     and (tg_op = 'INSERT' or not old.pinned) then
    raise exception 'Len dospelý môže pripnúť odkaz' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger messages_guard before insert or update on public.messages
  for each row execute function public.guard_message();

-- Dieťa smie pri úlohe meniť len stav medzi open a done.
create function public.guard_task()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null or public.is_adult(new.family_id) then
    return new;
  end if;
  if new.status = 'approved' then
    raise exception 'Úlohu schvaľuje dospelý' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and (
       new.title is distinct from old.title or new.notes is distinct from old.notes
    or new.assignee_id is distinct from old.assignee_id or new.due_at is distinct from old.due_at
    or new.needs_approval is distinct from old.needs_approval or new.family_id is distinct from old.family_id
    or new.recurrence is distinct from old.recurrence or new.created_by is distinct from old.created_by
  ) then
    raise exception 'Dieťa môže meniť len stav úlohy' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger tasks_guard before insert or update on public.tasks
  for each row execute function public.guard_task();

-- Rodina nesmie zostať bez admina.
create function public.guard_last_admin()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if old.role = 'admin' and (tg_op = 'DELETE' or new.role <> 'admin') then
    if not exists (
      select 1 from public.family_members
      where family_id = old.family_id and role = 'admin' and profile_id <> old.profile_id
    ) and exists (select 1 from public.families where id = old.family_id) then
      raise exception 'Rodina musí mať aspoň jedného admina' using errcode = '42501';
    end if;
  end if;
  return coalesce(new, old);
end;
$$;

create trigger family_members_last_admin before update or delete on public.family_members
  for each row execute function public.guard_last_admin();

-- ---------------------------------------------------------------------------
-- RPC funkcie
-- ---------------------------------------------------------------------------

-- Založí rodinu a zakladateľa pridá ako admina.
create function public.create_family(family_name text, family_timezone text default 'Europe/Bratislava')
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  fid uuid;
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Neprihlásený používateľ' using errcode = '42501';
  end if;
  insert into public.families (name, timezone, created_by)
  values (family_name, family_timezone, uid)
  returning id into fid;
  insert into public.family_members (family_id, profile_id, role) values (fid, uid, 'admin');
  insert into public.activity_log (family_id, actor_id, action, entity, entity_id)
  values (fid, uid, 'create', 'family', fid);
  return fid;
end;
$$;

-- Prijme pozvánku podľa kódu a vráti id rodiny.
create function public.accept_invitation(invite_code text)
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
  where code = invite_code and used_by is null and expires_at > now()
  for update;
  if not found then
    raise exception 'Pozvánka neplatí alebo vypršala' using errcode = 'P0002';
  end if;
  insert into public.family_members (family_id, profile_id, role)
  values (inv.family_id, uid, inv.role)
  on conflict (family_id, profile_id) do nothing;
  update public.invitations set used_by = uid, used_at = now() where id = inv.id;
  insert into public.activity_log (family_id, actor_id, action, entity, entity_id)
  values (inv.family_id, uid, 'join', 'family', inv.family_id);
  return inv.family_id;
end;
$$;

revoke execute on function public.create_family(text, text) from public, anon;
revoke execute on function public.accept_invitation(text) from public, anon;
grant execute on function public.create_family(text, text) to authenticated;
grant execute on function public.accept_invitation(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.families enable row level security;
alter table public.family_members enable row level security;
alter table public.invitations enable row level security;
alter table public.messages enable row level security;
alter table public.message_reads enable row level security;
alter table public.shopping_lists enable row level security;
alter table public.shopping_items enable row level security;
alter table public.tasks enable row level security;
alter table public.calendar_connections enable row level security;
alter table public.calendar_sources enable row level security;
alter table public.calendar_events enable row level security;
alter table public.push_tokens enable row level security;
alter table public.activity_log enable row level security;

-- profiles
create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.uid()) or public.shares_family(id));
create policy profiles_update on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- families
create policy families_select on public.families for select to authenticated
  using (public.is_member(id));
create policy families_update on public.families for update to authenticated
  using (public.is_admin(id)) with check (public.is_admin(id));
create policy families_delete on public.families for delete to authenticated
  using (public.is_admin(id));

-- family_members: vkladá sa len cez RPC alebo Edge Function
create policy members_select on public.family_members for select to authenticated
  using (public.is_member(family_id));
create policy members_update on public.family_members for update to authenticated
  using (public.is_admin(family_id)) with check (public.is_admin(family_id));
create policy members_delete on public.family_members for delete to authenticated
  using (public.is_admin(family_id) or profile_id = (select auth.uid()));

-- invitations
create policy invitations_select on public.invitations for select to authenticated
  using (public.is_admin(family_id));
create policy invitations_insert on public.invitations for insert to authenticated
  with check (public.is_admin(family_id) and created_by = (select auth.uid()));
create policy invitations_delete on public.invitations for delete to authenticated
  using (public.is_admin(family_id));

-- messages
create policy messages_select on public.messages for select to authenticated
  using (public.is_member(family_id));
create policy messages_insert on public.messages for insert to authenticated
  with check (public.is_member(family_id) and author_id = (select auth.uid()));
create policy messages_update on public.messages for update to authenticated
  using (author_id = (select auth.uid()) or public.is_adult(family_id))
  with check (public.is_member(family_id));
create policy messages_delete on public.messages for delete to authenticated
  using (author_id = (select auth.uid()) or public.is_adult(family_id));

-- message_reads
create policy reads_select on public.message_reads for select to authenticated
  using (exists (select 1 from public.messages m where m.id = message_id and public.is_member(m.family_id)));
create policy reads_insert on public.message_reads for insert to authenticated
  with check (
    profile_id = (select auth.uid())
    and exists (select 1 from public.messages m where m.id = message_id and public.is_member(m.family_id))
  );

-- shopping_lists
create policy lists_select on public.shopping_lists for select to authenticated
  using (public.is_member(family_id));
create policy lists_insert on public.shopping_lists for insert to authenticated
  with check (public.is_adult(family_id));
create policy lists_update on public.shopping_lists for update to authenticated
  using (public.is_adult(family_id)) with check (public.is_adult(family_id));
create policy lists_delete on public.shopping_lists for delete to authenticated
  using (public.is_adult(family_id));

-- shopping_items (family_id dopĺňa trigger pred kontrolou WITH CHECK)
create policy items_select on public.shopping_items for select to authenticated
  using (public.is_member(family_id));
create policy items_insert on public.shopping_items for insert to authenticated
  with check (public.is_member(family_id) and added_by = (select auth.uid()));
create policy items_update on public.shopping_items for update to authenticated
  using (public.is_member(family_id)) with check (public.is_member(family_id));
create policy items_delete on public.shopping_items for delete to authenticated
  using (public.is_adult(family_id) or added_by = (select auth.uid()));

-- tasks
create policy tasks_select on public.tasks for select to authenticated
  using (public.is_member(family_id));
create policy tasks_insert on public.tasks for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and (
      public.is_adult(family_id)
      or (public.is_member(family_id) and assignee_id = (select auth.uid()))
    )
  );
create policy tasks_update on public.tasks for update to authenticated
  using (
    public.is_adult(family_id)
    or (public.is_member(family_id) and assignee_id = (select auth.uid()))
  )
  with check (public.is_member(family_id));
create policy tasks_delete on public.tasks for delete to authenticated
  using (public.is_adult(family_id) or (created_by = (select auth.uid()) and assignee_id = (select auth.uid())));

-- calendar_connections: klient vidí a smie zrušiť len svoje prepojenie (bez tokenu)
create policy connections_select on public.calendar_connections for select to authenticated
  using (profile_id = (select auth.uid()));
create policy connections_delete on public.calendar_connections for delete to authenticated
  using (profile_id = (select auth.uid()));

-- calendar_sources: rodina vidí zdroje, vlastník prepojenia ich zapína a vypína
create policy sources_select on public.calendar_sources for select to authenticated
  using (public.is_member(family_id));
create policy sources_update on public.calendar_sources for update to authenticated
  using (exists (
    select 1 from public.calendar_connections c
    where c.id = connection_id and c.profile_id = (select auth.uid())
  ))
  with check (public.is_member(family_id));

-- calendar_events: len čítanie, zapisuje synchronizácia
create policy events_select on public.calendar_events for select to authenticated
  using (public.is_member(family_id));

-- push_tokens
create policy push_select on public.push_tokens for select to authenticated
  using (profile_id = (select auth.uid()));
create policy push_insert on public.push_tokens for insert to authenticated
  with check (profile_id = (select auth.uid()));
create policy push_delete on public.push_tokens for delete to authenticated
  using (profile_id = (select auth.uid()));

-- activity_log: čítajú dospelí (admin web), zapisujú RPC a Edge Functions
create policy activity_select on public.activity_log for select to authenticated
  using (public.is_adult(family_id));

-- Stĺpec s tajomstvom nesmie čítať nikto okrem service role.
revoke all on public.calendar_connections from anon, authenticated;
grant select (id, profile_id, provider, account_label, scopes, created_at) on public.calendar_connections to authenticated;
grant delete on public.calendar_connections to authenticated;

-- ---------------------------------------------------------------------------
-- Realtime
-- ---------------------------------------------------------------------------

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.messages, public.shopping_items, public.tasks;
  end if;
end;
$$;
