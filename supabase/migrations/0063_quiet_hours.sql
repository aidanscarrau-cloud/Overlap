-- Overlap: quiet hours. Now that notifications are instant, a coach posting at 11pm would wake every family.
-- Phone notifications (and emails) are held overnight (9pm to 7am club time, changeable on the Club page) and
-- go out in the morning. Urgent ones still go straight away: wet weather, live scores and cancellations.
-- Messages still appear in the app's inbox at once; only the phone buzz waits.
-- A check every 10 minutes sends held messages in the morning and catches any send that went missing.
-- Needs update 62. Safe to run more than once.

alter table public.clubs add column if not exists quiet_hours boolean not null default true;
alter table public.clubs add column if not exists quiet_from int not null default 21 check (quiet_from between 0 and 23);
alter table public.clubs add column if not exists quiet_to int not null default 7 check (quiet_to between 0 and 23);
grant select (quiet_hours, quiet_from, quiet_to), update (quiet_hours, quiet_from, quiet_to) on public.clubs to authenticated;

-- May this notification buzz phones right now?
create or replace function public.can_send_now(p_kind text, p_club uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when p_kind in ('wet', 'live', 'session_cancelled', 'match_cancelled') then true
    when p_club is null then true
    else coalesce((
      select not c.quiet_hours or c.quiet_from = c.quiet_to or not (
        case when c.quiet_from > c.quiet_to
          then extract(hour from now() at time zone coalesce(c.timezone, 'Australia/Sydney')) >= c.quiet_from
            or extract(hour from now() at time zone coalesce(c.timezone, 'Australia/Sydney')) < c.quiet_to
          else extract(hour from now() at time zone coalesce(c.timezone, 'Australia/Sydney')) >= c.quiet_from
            and extract(hour from now() at time zone coalesce(c.timezone, 'Australia/Sydney')) < c.quiet_to
        end)
      from public.clubs c where c.id = p_club), true)
  end
$$;
revoke execute on function public.can_send_now(text, uuid) from public, anon, authenticated;

-- Take only what may go out now; held ones wait (up to a day) for the morning.
create or replace function public.claim_notifications(p_limit int default 500)
returns setof public.notifications
language sql security definer set search_path = '' as $$
  update public.notifications n set pushed_at = now()
  where n.id in (
    select id from public.notifications
    where pushed_at is null and created_at > now() - interval '24 hours'
      and public.can_send_now(kind, club_id)
    order by created_at
    limit least(greatest(p_limit, 1), 1000)
    for update skip locked
  )
  returning n.*
$$;
revoke execute on function public.claim_notifications(int) from public, anon, authenticated;
grant execute on function public.claim_notifications(int) to service_role;

-- Call the website to send, if anything is waiting that may go out now (morning, or a missed send).
create or replace function public.push_hook_kick() returns void
language plpgsql security definer set search_path = '' as $$
declare h public.push_hook;
begin
  if to_regproc('net.http_post') is null then return; end if;
  if not exists (select 1 from public.notifications where pushed_at is null and created_at > now() - interval '24 hours'
                 and public.can_send_now(kind, club_id)) then return; end if;
  select * into h from public.push_hook where id = 1;
  if h.url is null or h.url = '' then return; end if;
  execute 'select net.http_post(url := $1, body := $2, headers := $3, timeout_milliseconds := 5000)'
    using h.url, '{}'::jsonb, jsonb_build_object('content-type', 'application/json', 'x-hook-token', h.token);
exception when others then
  return;
end $$;
revoke execute on function public.push_hook_kick() from public, anon, authenticated;

-- Every 10 minutes (Supabase's pg_cron). Skipped quietly where it isn't available.
do $$ begin
  create extension if not exists pg_cron;
  perform cron.schedule('overlap-send-waiting', '*/10 * * * *', 'select public.push_hook_kick()');
exception when others then
  raise notice 'pg_cron is not available here: held notifications go out when someone next opens the app';
end $$;

notify pgrst, 'reload schema';
