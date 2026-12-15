-- Overlap: notifications go out straight away. Until now the app's page had to "ping" the server after saving
-- (no ping if the app was closed or the signal dropped), otherwise they waited for the once-a-day run.
-- Now the database itself calls the website the moment notifications are created, using Supabase's built-in
-- pg_net. The call carries a random key the database made for itself, so nobody has to copy a secret.
-- Also: each notification is "claimed" before sending, so two sends at once can't send it twice.
-- Needs update 61. Safe to run more than once.

-- Supabase's web-request extension. Skipped quietly where it isn't available (the daily run still sends).
do $$ begin
  create extension if not exists pg_net with schema extensions;
exception when others then
  raise notice 'pg_net is not available here: notifications are sent by the app and the daily run instead';
end $$;

-- Where to call, and the key the website checks. Only the database and the server can read it.
create table if not exists public.push_hook (
  id int primary key default 1 check (id = 1),
  url text not null,
  token text not null default replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
  updated_at timestamptz not null default now()
);
alter table public.push_hook enable row level security;
revoke all on public.push_hook from anon, authenticated;
insert into public.push_hook (id, url) values (1, 'https://overlap-three-pi.vercel.app/api/push/hook') on conflict (id) do nothing;

-- After any notifications are added: one call to the website, however many were added together.
-- It never stops the save: if the call can't be made, the app's own ping and the daily run still send them.
create or replace function public.push_hook_call() returns trigger
language plpgsql security definer set search_path = '' as $$
declare h public.push_hook;
begin
  if to_regproc('net.http_post') is null then return null; end if;
  select * into h from public.push_hook where id = 1;
  if h.url is null or h.url = '' then return null; end if;
  execute 'select net.http_post(url := $1, body := $2, headers := $3, timeout_milliseconds := 5000)'
    using h.url, '{}'::jsonb, jsonb_build_object('content-type', 'application/json', 'x-hook-token', h.token);
  return null;
exception when others then
  return null;
end $$;
revoke execute on function public.push_hook_call() from public, anon, authenticated;
drop trigger if exists notifications_push_hook on public.notifications;
create trigger notifications_push_hook after insert on public.notifications
  for each statement execute function public.push_hook_call();

-- The server takes the waiting notifications and marks them as taken in one step, so a second send running
-- at the same moment skips them instead of sending them again.
create or replace function public.claim_notifications(p_limit int default 500)
returns setof public.notifications
language sql security definer set search_path = '' as $$
  update public.notifications n set pushed_at = now()
  where n.id in (
    select id from public.notifications
    where pushed_at is null and created_at > now() - interval '24 hours'
    order by created_at
    limit least(greatest(p_limit, 1), 1000)
    for update skip locked
  )
  returning n.*
$$;
revoke execute on function public.claim_notifications(int) from public, anon, authenticated;
grant execute on function public.claim_notifications(int) to service_role;

-- The server checks the key against this (service only).
create or replace function public.push_hook_token() returns text
language sql stable security definer set search_path = '' as $$ select token from public.push_hook where id = 1 $$;
revoke execute on function public.push_hook_token() from public, anon, authenticated;
grant execute on function public.push_hook_token() to service_role;

notify pgrst, 'reload schema';
