-- Rodič sám určí, ktoré termíny a pod akým názvom uvidí rodina.
-- Rodina číta kalendár len cez family_calendar(); surové udalosti vidí iba ich vlastník.

alter table public.calendar_events
  add column shared boolean not null default false,
  add column shared_title text check (shared_title is null or char_length(btrim(shared_title)) between 1 and 200);

-- Termíny zadané priamo v appke boli doteraz pre rodinu, nechajme ich zverejnené.
update public.calendar_events set shared = true where source_id is null;

drop policy events_select on public.calendar_events;
create policy events_select on public.calendar_events for select to authenticated
  using (owner_id = (select auth.uid()));

-- Vlastník mení zverejnenie aj pri synchronizovaných udalostiach; ostatné stĺpce
-- synchronizovanej udalosti chráni trigger nižšie.
drop policy events_update on public.calendar_events;
create policy events_update on public.calendar_events for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()) and public.is_adult(family_id));

create function public.guard_synced_event()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is not null and old.source_id is not null and (
    new.title is distinct from old.title or new.starts_at is distinct from old.starts_at
    or new.ends_at is distinct from old.ends_at or new.all_day is distinct from old.all_day
    or new.source_id is distinct from old.source_id or new.external_event_id is distinct from old.external_event_id
    or new.family_id is distinct from old.family_id
  ) then
    raise exception 'Udalosť z pripojeného kalendára sa upravuje v pôvodnom kalendári' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger calendar_events_guard before update on public.calendar_events
  for each row execute function public.guard_synced_event();

-- Rodinný kalendár: len zverejnené termíny zo zobrazených zdrojov, so zverejneným názvom.
create function public.family_calendar(fid uuid, from_ts timestamptz, to_ts timestamptz)
returns table (id uuid, owner_id uuid, title text, starts_at timestamptz, ends_at timestamptz, all_day boolean)
language sql stable security definer set search_path = ''
as $$
  select e.id, e.owner_id, coalesce(e.shared_title, e.title), e.starts_at, e.ends_at, e.all_day
  from public.calendar_events e
  left join public.calendar_sources s on s.id = e.source_id
  where public.is_member(fid)
    and e.family_id = fid
    and e.shared
    and (s.id is null or s.visible)
    and e.ends_at >= from_ts
    and e.starts_at < to_ts
  order by e.all_day desc, e.starts_at;
$$;

revoke all on function public.family_calendar(uuid, timestamptz, timestamptz) from public, anon;
grant execute on function public.family_calendar(uuid, timestamptz, timestamptz) to authenticated;
