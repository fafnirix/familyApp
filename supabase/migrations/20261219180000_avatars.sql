-- Avatar člena: emoji a farba pozadia, ktoré si každý zvolí sám (profil mení len vlastník).
alter table public.profiles
  add column avatar_emoji text check (avatar_emoji is null or char_length(avatar_emoji) between 1 and 16),
  add column avatar_color text check (avatar_color is null or avatar_color in ('yellow', 'pink', 'green', 'blue', 'orange', 'purple'));
