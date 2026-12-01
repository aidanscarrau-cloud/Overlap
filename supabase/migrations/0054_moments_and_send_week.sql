-- Overlap: moments of pride, and coaches sending "your week" by hand. Needs update 53. Safe to run more than once.
--  * When a match result is saved, every player who scored, set up a goal or was player of the match gets a
--    moment ("Leo scored twice"), and their family is told. Achieving a development goal is a moment too.
--    Moments are only visible to the player's own family and the club's coaching staff.
--  * "Your week" is now sent by a coach pressing a button (useful in the off-season), not every Sunday.

-- ---------- Player of the match ----------
alter table public.matches add column if not exists potm_player_id uuid references public.players (id) on delete set null;
grant select (potm_player_id), update (potm_player_id) on public.matches to authenticated;

-- ---------- Moments ----------
alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'session_new', 'session_changed', 'session_cancelled', 'announcement', 'reply_reminder', 'evaluation', 'goal',
  'match_new', 'match_changed', 'match_cancelled', 'squad', 'result', 'self_review', 'self_review_done', 'message',
  'injury', 'trial', 'match_report', 'week', 'moment'));

create table if not exists public.moments (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs (id) on delete cascade,
  player_id uuid not null references public.players (id) on delete cascade,
  kind text not null check (kind in ('match', 'goal')),
  match_id uuid references public.matches (id) on delete cascade,
  goal_id uuid references public.player_goals (id) on delete cascade,
  headline text not null check (char_length(headline) <= 160),
  detail text not null default '' check (char_length(detail) <= 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists moments_one_per_thing on public.moments (player_id, kind, coalesce(match_id, goal_id));
create index if not exists moments_player_idx on public.moments (player_id, created_at desc);
alter table public.moments enable row level security;
drop policy if exists moments_read on public.moments;
create policy moments_read on public.moments for select to authenticated
  using (public.is_linked_player(player_id) or exists (
    select 1 from public.players p where p.id = moments.player_id and public.is_staff(p.club_id) and public.can_view_player(p.id, p.team_id)));
revoke all on public.moments from anon, authenticated;
grant select on public.moments to authenticated;

-- Tell a player's family (and the player, if they have an account) about a new moment.
create or replace function public.notify_moment(m public.moments) returns void
language sql security definer set search_path = '' as $$
  insert into public.notifications (user_id, club_id, kind, title, body, url, dedupe)
  select distinct mem.user_id, m.club_id, 'moment', left('⭐ ' || m.headline, 200), left(m.detail, 300), '/home?moment=' || m.id, 'moment:' || m.id
  from public.member_players mp join public.memberships mem on mem.id = mp.membership_id
  where mp.player_id = m.player_id
  on conflict (user_id, dedupe) do update set title = excluded.title, body = excluded.body
$$;
revoke execute on function public.notify_moment(public.moments) from public, anon, authenticated;

-- Work out the moments for a played match (called whenever its result, stats or player of the match change).
drop function if exists public.refresh_match_moments(uuid);
create or replace function public.refresh_match_moments(p_match uuid, p_notify boolean default true) returns void
language plpgsql security definer set search_path = '' as $$
declare x public.matches; team text; r record; head text; gp text; ap text; mo public.moments;
begin
  select * into x from public.matches where id = p_match;
  if x.id is null then return; end if;
  if x.status <> 'played' then
    delete from public.moments where match_id = p_match;
    return;
  end if;
  select name into team from public.teams where id = x.team_id;
  for r in
    select p.id as pid, split_part(p.full_name, ' ', 1) as first, coalesce(mp.goals, 0) as g, coalesce(mp.assists, 0) as a, (x.potm_player_id = p.id) as potm
    from public.players p
    left join public.match_players mp on mp.match_id = p_match and mp.player_id = p.id
    where p.club_id = x.club_id and (coalesce(mp.goals, 0) > 0 or coalesce(mp.assists, 0) > 0 or x.potm_player_id = p.id)
  loop
    gp := case r.g when 0 then null when 1 then 'scored' when 2 then 'scored twice' when 3 then 'scored a hat-trick' else 'scored ' || r.g end;
    ap := case r.a when 0 then null when 1 then 'set one up' else 'set up ' || r.a end;
    head := r.first || ' ' || case
      when r.potm then 'was player of the match' || coalesce(' and ' || gp, coalesce(' and ' || ap, ''))
      when gp is not null then gp || coalesce(' and ' || ap, '')
      else case r.a when 1 then 'set up a goal' else 'set up ' || r.a || ' goals' end
    end;
    insert into public.moments (club_id, player_id, kind, match_id, headline, detail)
    values (x.club_id, r.pid, 'match', p_match, head,
      left(coalesce(team, 'Match') || ' ' || coalesce(x.our_score::text, '') || '–' || coalesce(x.their_score::text, '') || ' vs ' || x.opponent || ' · ' || trim(to_char(x.date, 'FMDD Mon')), 200))
    on conflict (player_id, kind, coalesce(match_id, goal_id)) do update set headline = excluded.headline, detail = excluded.detail, updated_at = now()
    returning * into mo;
    if p_notify then perform public.notify_moment(mo); end if;
  end loop;
  -- Corrected stats: anyone who no longer qualifies loses the moment.
  delete from public.moments mo2 where mo2.match_id = p_match and not exists (
    select 1 from public.match_players mp where mp.match_id = p_match and mp.player_id = mo2.player_id and (mp.goals > 0 or mp.assists > 0)
  ) and mo2.player_id is distinct from x.potm_player_id;
end $$;
revoke execute on function public.refresh_match_moments(uuid, boolean) from public, anon, authenticated;

create or replace function public.match_moments_trigger() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.refresh_match_moments(coalesce(new.match_id, old.match_id));
  return null;
end $$;
create or replace function public.match_moments_on_match() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status is distinct from old.status or new.potm_player_id is distinct from old.potm_player_id
     or new.our_score is distinct from old.our_score or new.their_score is distinct from old.their_score then
    perform public.refresh_match_moments(new.id);
  end if;
  return null;
end $$;
drop trigger if exists match_players_moments on public.match_players;
create trigger match_players_moments after insert or update of goals, assists or delete on public.match_players
  for each row execute function public.match_moments_trigger();
drop trigger if exists matches_moments on public.matches;
create trigger matches_moments after update on public.matches
  for each row execute function public.match_moments_on_match();

-- Results from the last 90 days get their moments too, quietly (no notifications for old matches).
do $$
declare r record;
begin
  for r in select id from public.matches where status = 'played' and date >= current_date - 90 loop
    perform public.refresh_match_moments(r.id, false);
  end loop;
  -- Date them by the match, so they sort in the order they happened.
  update public.moments mo set created_at = (x.date + coalesce(x.kickoff, time '12:00'))::timestamptz
  from public.matches x where x.id = mo.match_id and mo.created_at > (x.date + interval '3 days');
end $$;

-- A development goal achieved.
create or replace function public.goal_moment() returns trigger
language plpgsql security definer set search_path = '' as $$
declare mo public.moments; first text;
begin
  if new.status = 'achieved' and old.status is distinct from 'achieved' then
    select split_part(full_name, ' ', 1) into first from public.players where id = new.player_id;
    insert into public.moments (club_id, player_id, kind, goal_id, headline, detail)
    values (new.club_id, new.player_id, 'goal', new.id, left(first || ' reached a personal goal', 160), left(new.title, 200))
    on conflict (player_id, kind, coalesce(match_id, goal_id)) do update set updated_at = now()
    returning * into mo;
    perform public.notify_moment(mo);
  elsif new.status <> 'achieved' and old.status = 'achieved' then
    delete from public.moments where goal_id = new.id;
  end if;
  return null;
end $$;
drop trigger if exists player_goals_moment on public.player_goals;
create trigger player_goals_moment after update of status on public.player_goals
  for each row execute function public.goal_moment();

-- A moment that's taken away (corrected stats) takes its notification with it.
create or replace function public.moment_removed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.notifications where dedupe = 'moment:' || old.id;
  return null;
end $$;
drop trigger if exists moments_removed on public.moments;
create trigger moments_removed after delete on public.moments for each row execute function public.moment_removed();

-- ---------- "Your week", sent by a coach ----------
-- The next 7 days for every family in the team, with Yes to all. Once a day per family.
create or replace function public.send_team_week(p_team uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare club uuid; tz text; start_day date; n int;
begin
  select t.club_id, c.timezone into club, tz from public.teams t join public.clubs c on c.id = t.club_id where t.id = p_team;
  if club is null then raise exception 'Team not found'; end if;
  if not (public.is_admin(club) or (public.is_staff(club) and public.can_manage_team(p_team))) then
    raise exception 'Only this team''s coaches can send this.';
  end if;
  start_day := (now() at time zone tz)::date;
  with fam as (
    select distinct m.user_id
    from public.players p
    join public.member_players mp on mp.player_id = p.id
    join public.memberships m on m.id = mp.membership_id and m.club_id = club and m.role::text in ('parent', 'player')
    where p.club_id = club and public.player_in_team(p.id, p_team)
  ),
  ev as (
    select f.user_id, e.* from fam f cross join lateral public.week_events(f.user_id, start_day) e where e.day >= start_day
  ),
  kids as (select user_id, count(distinct player_id) as k, min(first_name) as first_kid from ev group by 1)
  insert into public.notifications (user_id, club_id, kind, title, body, url, dedupe)
  select ev.user_id, club, 'week',
    case when kids.k = 1 then kids.first_kid || '''s week' else 'Your family''s week' end,
    left(string_agg(
      trim(to_char(ev.day, 'Dy')) || ' ' || lower(trim(to_char(ev.at, 'FMHH12:MIam'))) || ' ' || ev.label
        || case when kids.k > 1 then ' (' || ev.first_name || ')' else '' end,
      ' · ' order by ev.day, ev.at), 300),
    '/home', 'week:' || start_day
  from ev join kids on kids.user_id = ev.user_id
  group by ev.user_id, kids.k, kids.first_kid
  on conflict (user_id, dedupe) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.send_team_week(uuid) from public, anon;
grant execute on function public.send_team_week(uuid) to authenticated;

notify pgrst, 'reload schema';
