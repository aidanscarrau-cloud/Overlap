-- Overlap: clean sheets. When the team doesn't concede, the keeper's family gets "Ben kept a clean sheet" and each
-- defender who played gets "Zoe helped keep a clean sheet" (proud moments, with a notification). Keepers' and
-- defenders' season recap and player card count their clean sheets. Results already saved this season get their
-- clean-sheet moments quietly (no notifications). Needs update 64. Safe to run more than once.

create or replace function public.refresh_match_moments(p_match uuid, p_notify boolean default true) returns void
language plpgsql security definer set search_path = '' as $$
declare x public.matches; team text; r record; head text; gp text; ap text; cs text; mo public.moments;
begin
  select * into x from public.matches where id = p_match;
  if x.id is null then return; end if;
  if x.status <> 'played' then
    delete from public.moments where match_id = p_match;
    return;
  end if;
  select name into team from public.teams where id = x.team_id;
  for r in
    select p.id as pid, split_part(p.full_name, ' ', 1) as first, coalesce(mp.goals, 0) as g, coalesce(mp.assists, 0) as a, (x.potm_player_id = p.id) as potm,
      -- A clean sheet: nothing conceded, and they played in goal or defence.
      (x.their_score = 0 and mp.player_id is not null and coalesce(mp.minutes, 1) > 0 and p.position::text in ('GK', 'DEF')) as clean,
      p.position::text as pos
    from public.players p
    left join public.match_players mp on mp.match_id = p_match and mp.player_id = p.id
    where p.club_id = x.club_id and (coalesce(mp.goals, 0) > 0 or coalesce(mp.assists, 0) > 0 or x.potm_player_id = p.id
      or (x.their_score = 0 and mp.player_id is not null and coalesce(mp.minutes, 1) > 0 and p.position::text in ('GK', 'DEF')))
  loop
    gp := case r.g when 0 then null when 1 then 'scored' when 2 then 'scored twice' when 3 then 'scored a hat-trick' else 'scored ' || r.g end;
    ap := case r.a when 0 then null when 1 then 'set one up' else 'set up ' || r.a end;
    cs := case when not r.clean then null when r.pos = 'GK' then 'kept a clean sheet' else 'helped keep a clean sheet' end;
    head := r.first || ' ' || case
      when r.potm then 'was player of the match' || coalesce(' and ' || gp, coalesce(' and ' || cs, coalesce(' and ' || ap, '')))
      when gp is not null then gp || coalesce(' and ' || ap, '') || coalesce(' and ' || cs, '')
      when r.a > 0 then (case r.a when 1 then 'set up a goal' else 'set up ' || r.a || ' goals' end) || coalesce(' and ' || cs, '')
      else cs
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
    select 1 from public.match_players mp join public.players p on p.id = mp.player_id
    where mp.match_id = p_match and mp.player_id = mo2.player_id
      and (mp.goals > 0 or mp.assists > 0 or (x.their_score = 0 and coalesce(mp.minutes, 1) > 0 and p.position::text in ('GK', 'DEF')))
  ) and mo2.player_id is distinct from x.potm_player_id;
end $$;
revoke execute on function public.refresh_match_moments(uuid, boolean) from public, anon, authenticated;

create or replace function public.season_recap(p_player uuid, p_year int default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare pl public.players; yr int; d1 date; d2 date; tz text; today date; r jsonb;
begin
  select * into pl from public.players where id = p_player;
  if pl.id is null then return null; end if;
  if not (public.is_linked_player(p_player) or (public.is_staff(pl.club_id) and public.can_view_player(p_player, pl.team_id))) then
    return null;
  end if;
  select timezone into tz from public.clubs where id = pl.club_id;
  today := (now() at time zone coalesce(tz, 'Australia/Sydney'))::date;
  yr := coalesce(p_year, extract(year from today)::int);
  d1 := make_date(yr, 1, 1);
  d2 := least(make_date(yr, 12, 31), today);
  with teams as (
    select pl.team_id as team_id union select pt.team_id from public.player_teams pt where pt.player_id = p_player
  ),
  games as (
    select mp.*, m.potm_player_id, m.our_score, m.their_score, m.date
    from public.match_players mp join public.matches m on m.id = mp.match_id
    where mp.player_id = p_player and m.status = 'played' and m.date between d1 and d2
      and coalesce(mp.minutes, 1) > 0
  ),
  sess as (
    select s.id from public.sessions s
    where s.team_id in (select team_id from teams) and s.date between d1 and d2 and s.date < today
  )
  select jsonb_build_object(
    'year', yr,
    'first_name', split_part(pl.full_name, ' ', 1),
    'full_name', pl.full_name,
    'shirt', pl.shirt_number,
    'team', (select name from public.teams where id = pl.team_id),
    'matches', (select count(*) from games),
    'starts', (select count(*) from games where role = 'start'),
    'minutes', (select coalesce(sum(minutes), 0) from games),
    'goals', (select coalesce(sum(goals), 0) from games),
    'assists', (select coalesce(sum(assists), 0) from games),
    'potm', (select count(*) from games where potm_player_id = p_player),
    'wins', (select count(*) from games where our_score > their_score),
    -- Games with nothing conceded, for keepers and defenders.
    'clean_sheets', case when pl.position::text in ('GK', 'DEF') then (select count(*) from games where their_score = 0) else 0 end,
    'position', pl.position::text,
    'sessions', (select count(*) from sess),
    'attended', (select count(*) from public.attendance a where a.player_id = p_player and a.session_id in (select id from sess)),
    'goals_reached', (select count(*) from public.player_goals g where g.player_id = p_player and g.status = 'achieved'
                       and coalesce(g.achieved_on, g.updated_at::date) between d1 and d2),
    'best', (select headline from public.moments mo where mo.player_id = p_player and mo.kind = 'match'
               and mo.created_at::date between d1 and d2
             order by (mo.headline like '%player of the match%') desc, length(mo.headline) desc, mo.created_at desc limit 1)
  ) into r;
  return r;
end $$;
revoke execute on function public.season_recap(uuid, int) from public, anon;
grant execute on function public.season_recap(uuid, int) to authenticated;

-- This season's results get their clean-sheet moments, without notifying anyone about old games.
do $$
declare r record;
begin
  for r in select id from public.matches where status = 'played' and their_score = 0 and date >= date_trunc('year', now())::date loop
    perform public.refresh_match_moments(r.id, false);
  end loop;
end $$;

notify pgrst, 'reload schema';
