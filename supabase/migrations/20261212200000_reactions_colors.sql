-- Farebné lístočky na nástenke, farebné nákupné zoznamy, "kúpené" s časom
-- a reakcie (emoji alebo krátky text) na odkazy a položky nákupu.

-- Farby sú kľúče palety z @family/shared (POSTIT_COLORS).
alter table public.messages
  add column color text not null default 'yellow'
  check (color in ('yellow', 'pink', 'green', 'blue', 'orange', 'purple'));

alter table public.shopping_lists
  add column color text not null default 'blue'
  check (color in ('yellow', 'pink', 'green', 'blue', 'orange', 'purple'));

alter table public.shopping_items add column checked_at timestamptz;

-- Kto a kedy položku kúpil: vždy nastaví server, klient to nepodvrhne.
create or replace function public.shopping_item_family()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  select family_id into new.family_id from public.shopping_lists where id = new.list_id;
  if new.checked and (tg_op = 'INSERT' or not old.checked) then
    new.checked_by := auth.uid();
    new.checked_at := now();
  elsif new.checked then
    new.checked_by := old.checked_by;
    new.checked_at := old.checked_at;
  else
    new.checked_by := null;
    new.checked_at := null;
  end if;
  return new;
end;
$$;

-- Reakcia patrí presne k jednému odkazu alebo jednej položke nákupu.
create table public.reactions (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  message_id uuid references public.messages (id) on delete cascade,
  item_id uuid references public.shopping_items (id) on delete cascade,
  author_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  emoji text check (char_length(emoji) between 1 and 16),
  body text check (char_length(body) between 1 and 500),
  created_at timestamptz not null default now(),
  check (num_nonnulls(message_id, item_id) = 1),
  check (num_nonnulls(emoji, body) = 1)
);
create index reactions_message_idx on public.reactions (message_id) where message_id is not null;
create index reactions_item_idx on public.reactions (item_id) where item_id is not null;
create index reactions_family_idx on public.reactions (family_id);
-- To isté emoji dá jeden človek k jednému záznamu len raz.
create unique index reactions_emoji_once on public.reactions (coalesce(message_id, item_id), author_id, emoji)
  where emoji is not null;

-- family_id sa berie z odkazu alebo položky, nie od klienta.
create function public.reaction_family()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.message_id is not null then
    select family_id into new.family_id from public.messages where id = new.message_id;
  else
    select family_id into new.family_id from public.shopping_items where id = new.item_id;
  end if;
  return new;
end;
$$;

create trigger reactions_family before insert on public.reactions
  for each row execute function public.reaction_family();

alter table public.reactions enable row level security;

create policy reactions_select on public.reactions for select to authenticated
  using (public.is_member(family_id));
create policy reactions_insert on public.reactions for insert to authenticated
  with check (public.is_member(family_id) and author_id = (select auth.uid()));
create policy reactions_delete on public.reactions for delete to authenticated
  using (author_id = (select auth.uid()) or public.is_adult(family_id));

grant select, insert, delete on public.reactions to authenticated;
grant all on public.reactions to service_role;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.shopping_lists, public.reactions;
  end if;
end;
$$;
