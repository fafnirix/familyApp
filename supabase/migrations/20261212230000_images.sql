-- Obrázky k odkazom, úlohám a položkám nákupu.
-- Súbory sú v súkromnom buckete "attachments" pod cestou <family_id>/<súbor>;
-- prístup majú len aktívni členovia tej rodiny (klient číta cez podpísané URL).

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('attachments', 'attachments', false, 10485760,
        array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic'])
on conflict (id) do nothing;

alter table public.messages add column image_path text
  check (image_path is null or image_path like family_id::text || '/%');
alter table public.tasks add column image_path text
  check (image_path is null or image_path like family_id::text || '/%');
alter table public.shopping_items add column image_path text
  check (image_path is null or image_path like family_id::text || '/%');

-- Je prihlásený používateľ aktívnym členom rodiny, ktorej priečinok je prvá časť cesty?
create function public.can_access_family_file(path text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.family_members
    where profile_id = auth.uid() and status = 'active'
      and family_id::text = split_part(path, '/', 1)
  );
$$;

-- Dospelý v rodine danej cesty (smie mazať cudzie súbory).
create function public.is_adult_for_file(path text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.family_members
    where profile_id = auth.uid() and status = 'active' and role in ('admin', 'adult')
      and family_id::text = split_part(path, '/', 1)
  );
$$;

grant execute on function public.can_access_family_file(text), public.is_adult_for_file(text) to authenticated;

create policy attachments_select on storage.objects for select to authenticated
  using (bucket_id = 'attachments' and public.can_access_family_file(name));
create policy attachments_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'attachments' and public.can_access_family_file(name));
create policy attachments_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'attachments' and public.can_access_family_file(name)
    and (owner_id = (select auth.uid())::text or public.is_adult_for_file(name))
  );
