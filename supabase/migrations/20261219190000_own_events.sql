-- Vlastné udalosti dospelých priamo v appke a vlastník každej udalosti
-- (kvôli farbe rodiča v kalendári).

alter table public.calendar_events
  alter column source_id drop not null,
  alter column external_event_id drop not null,
  add column owner_id uuid references public.profiles (id) on delete cascade,
  add column updated_at timestamptz not null default now();

-- Doplnenie vlastníka pri udalostiach zo synchronizácie.
update public.calendar_events e
set owner_id = c.profile_id
from public.calendar_sources s
join public.calendar_connections c on c.id = s.connection_id
where s.id = e.source_id and e.owner_id is null;

alter table public.calendar_events
  add constraint calendar_events_origin check (
    (source_id is not null and external_event_id is not null) or source_id is null
  ),
  add constraint calendar_events_range check (ends_at >= starts_at),
  add constraint calendar_events_title_len check (char_length(btrim(title)) between 1 and 200);

-- Vlastník: pri synchronizácii z prepojenia, pri vlastnej udalosti prihlásený používateľ.
create function public.calendar_event_owner()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.source_id is not null then
    select c.profile_id into new.owner_id
    from public.calendar_sources s
    join public.calendar_connections c on c.id = s.connection_id
    where s.id = new.source_id;
  elsif tg_op = 'INSERT' then
    new.owner_id := coalesce(auth.uid(), new.owner_id);
  else
    new.owner_id := old.owner_id;
  end if;
  return new;
end;
$$;

create trigger calendar_events_owner before insert or update on public.calendar_events
  for each row execute function public.calendar_event_owner();
create trigger calendar_events_touch before update on public.calendar_events
  for each row execute function public.touch_updated_at();

-- Vlastné udalosti (bez zdroja) zakladá, upravuje a maže len dospelý, ktorý ich vytvoril.
create policy events_insert on public.calendar_events for insert to authenticated
  with check (source_id is null and owner_id = (select auth.uid()) and public.is_adult(family_id));
create policy events_update on public.calendar_events for update to authenticated
  using (source_id is null and owner_id = (select auth.uid()))
  with check (source_id is null and owner_id = (select auth.uid()) and public.is_adult(family_id));
create policy events_delete on public.calendar_events for delete to authenticated
  using (source_id is null and owner_id = (select auth.uid()));
