-- Plánovače a webhooky pre Edge Functions. Spusti RAZ v SQL editore Supabase
-- (nie je to migrácia, lebo potrebuje tajomstvá konkrétneho projektu).
--
-- Predtým:
--   1. Database → Extensions: zapni pg_cron a pg_net.
--   2. Doplň hodnoty nižšie: adresu projektu a CRON_SECRET (rovnaký ako v secrets funkcií).

select vault.create_secret('https://<project-ref>.supabase.co', 'project_url');
select vault.create_secret('<CRON_SECRET>', 'cron_secret');

create or replace function public.call_edge_function(fn text)
returns bigint
language sql security definer set search_path = ''
as $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/' || fn,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')
    ),
    body := '{}'::jsonb
  );
$$;
revoke execute on function public.call_edge_function(text) from public, anon, authenticated;

-- Synchronizácia kalendárov každých 15 minút.
select cron.schedule('calendar-sync', '*/15 * * * *', $$ select public.call_edge_function('calendar-sync') $$);

-- Notifikácie: okamžite po zápise do fronty a každú minútu pre istotu (opakovanie po chybe).
create or replace function public.outbox_webhook()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform public.call_edge_function('notify');
  return null;
end;
$$;

create trigger notification_outbox_webhook after insert on public.notification_outbox
  for each statement execute function public.outbox_webhook();

select cron.schedule('notify-retry', '* * * * *', $$
  select public.call_edge_function('notify')
  where exists (select 1 from public.notification_outbox where sent_at is null)
$$);
