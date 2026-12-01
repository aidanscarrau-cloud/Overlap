-- Overlap: the Sunday "your week" message (with Yes to all), and the club's ground location for weather on
-- training cards. Needs update 52. Safe to run more than once.

-- ---------- Ground location (for the weather forecast) ----------
alter table public.clubs add column if not exists ground_name text check (ground_name is null or char_length(ground_name) <= 120);
alter table public.clubs add column if not exists ground_lat double precision check (ground_lat is null or ground_lat between -90 and 90);
alter table public.clubs add column if not exists ground_lon double precision check (ground_lon is null or ground_lon between -180 and 180);

-- ---------- "Your week" ----------
alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'session_new', 'session_changed', 'session_cancelled', 'announcement', 'reply_reminder', 'evaluation', 'goal',
  'match_new', 'match_changed', 'match_cancelled', 'squad', 'result', 'self_review', 'self_review_done', 'message',
  'injury', 'trial', 'match_report', 'week'));

-- Everything a family's children have on next week (Monday to Sunday), for clubs where it's Sunday now.
create or replace function public.week_events(p_user uuid, p_monday date)
returns table (event_kind text, event_id uuid, player_id uuid, first_name text, day date, at time, label text, answered boolean)
language sql stable security definer set search_path = '' as $$
  select 'session', s.id, p.id, split_part(p.full_name, ' ', 1), s.date, s.start_time, 'training',
    exists (select 1 from public.session_replies r where r.session_id = s.id and r.player_id = p.id)
  from public.memberships m
  join public.member_players mp on mp.membership_id = m.id
  join public.players p on p.id = mp.player_id and p.status = 'available'
  join public.sessions s on s.club_id = p.club_id and public.player_in_team(p.id, s.team_id)
  where m.user_id = p_user and s.date between p_monday and p_monday + 6
  union all
  select 'match', x.id, p.id, split_part(p.full_name, ' ', 1), x.date, x.kickoff, 'match vs ' || x.opponent,
    exists (select 1 from public.match_replies r where r.match_id = x.id and r.player_id = p.id)
  from public.memberships m
  join public.member_players mp on mp.membership_id = m.id
  join public.players p on p.id = mp.player_id and p.status = 'available'
  join public.matches x on x.club_id = p.club_id and public.player_in_team(p.id, x.team_id) and x.status = 'scheduled'
  where m.user_id = p_user and x.date between p_monday and p_monday + 6
$$;
revoke execute on function public.week_events(uuid, date) from public, anon, authenticated;
grant execute on function public.week_events(uuid, date) to service_role;

-- Run daily by the scheduled job; only does anything where it's Sunday (in the club's own time zone).
drop function if exists public.queue_week_summaries();
create or replace function public.queue_week_summaries(p_force_monday date default null) returns int
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  with ev as (
    select m.user_id, c.id as club_id, coalesce(p_force_monday, (now() at time zone c.timezone)::date + 1) as monday, e.*
    from public.clubs c
    join public.memberships m on m.club_id = c.id and m.role::text in ('parent', 'player')
    cross join lateral public.week_events(m.user_id, coalesce(p_force_monday, (now() at time zone c.timezone)::date + 1)) e
    where p_force_monday is not null or extract(isodow from now() at time zone c.timezone) = 7
  ),
  kids as (select user_id, club_id, count(distinct player_id) as n, min(first_name) as first_kid from ev group by 1, 2)
  insert into public.notifications (user_id, club_id, kind, title, body, url, dedupe)
  select ev.user_id, ev.club_id, 'week',
    case when k.n = 1 then k.first_kid || '''s week' else 'Your family''s week' end,
    left(string_agg(
      trim(to_char(ev.day, 'Dy')) || ' ' || lower(trim(to_char(ev.at, 'FMHH12:MIam'))) || ' ' || ev.label
        || case when k.n > 1 then ' (' || ev.first_name || ')' else '' end,
      ' · ' order by ev.day, ev.at), 300),
    '/home', 'week:' || ev.monday
  from ev join kids k on k.user_id = ev.user_id and k.club_id = ev.club_id
  group by ev.user_id, ev.club_id, ev.monday, k.n, k.first_kid
  on conflict (user_id, dedupe) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.queue_week_summaries(date) from public, anon, authenticated;
grant execute on function public.queue_week_summaries(date) to service_role;

-- "Yes to all": every event next week that hasn't been answered yet, through the app's own reply rules.
-- Never changes an answer already given. Returns how many it answered.
create or replace function public.reply_week_as(p_user uuid, p_monday date) returns int
language plpgsql security definer set search_path = '' as $$
declare e record; n int := 0;
begin
  if p_user is null then raise exception 'Sign in first.'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  for e in select * from public.week_events(p_user, p_monday) where not answered and day >= current_date loop
    if e.event_kind = 'match' then perform public.reply_to_match(e.event_id, e.player_id, true, '');
    else perform public.reply_to_session(e.event_id, e.player_id, true, ''); end if;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function public.reply_week_as(uuid, date) from public, anon, authenticated;
grant execute on function public.reply_week_as(uuid, date) to service_role;

notify pgrst, 'reload schema';
