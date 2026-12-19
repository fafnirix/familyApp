-- Admin rodiny môže premenovať člena (zobrazované meno v profile).
-- Profil smie inak meniť len jeho vlastník, preto to ide cez funkciu, ktorá overí admina.
create function public.rename_member(fid uuid, member uuid, new_name text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  clean text := btrim(coalesce(new_name, ''));
begin
  if not public.is_admin(fid) then
    raise exception 'Premenovať člena môže iba admin rodiny' using errcode = '42501';
  end if;
  if not exists (select 1 from public.family_members where family_id = fid and profile_id = member) then
    raise exception 'Člen nepatrí do tejto rodiny' using errcode = '42501';
  end if;
  if char_length(clean) not between 1 and 60 then
    raise exception 'Meno musí mať 1 až 60 znakov' using errcode = '22023';
  end if;
  update public.profiles set display_name = clean where id = member;
end;
$$;

revoke execute on function public.rename_member(uuid, uuid, text) from public, anon;
grant execute on function public.rename_member(uuid, uuid, text) to authenticated;
