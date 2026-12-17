-- Overlap: release the starting line-up. Once the coach announces the squad, players and parents see who's in it
-- (names only). The starting line-up (who starts, positions, the bench) stays with the coaches until it's released:
-- automatically at 6pm the day before the match (club time), or straight away with "Release now". Everyone in the
-- team is told when it goes out, and after that only the players whose spot changes get a notice.
-- Each team has a switch (Club > Teams): left empty, Pro / NPL teams release the line-up and junior teams only show
-- the squad. Needs update 66. Safe to run more than once.
--
-- Also: adult teams. Senior players don't need parents: invites for an adult team go to the player themselves and
-- the app talks to players, not families. Left empty it follows the age group (Senior, Open, Men's, Women's,
-- Reserves, Over 35s... are adult; anything "Under ..." isn't); an admin can set it on the team.
alter table public.teams add column if not exists adult boolean;
grant select (adult), update (adult) on public.teams to authenticated;

-- ---------- The team's switch ----------
alter table public.teams add column if not exists lineup_reveal boolean;
grant select (lineup_reveal), update (lineup_reveal) on public.teams to authenticated;

create or replace function public.team_lineup_reveal(p_team uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select t.lineup_reveal from public.teams t where t.id = p_team), public.team_style(p_team) = 'pro', false)
$$;
revoke execute on function public.team_lineup_reveal(uuid) from public, anon;
grant execute on function public.team_lineup_reveal(uuid) to authenticated;

-- ---------- When the line-up goes out ----------
-- lineup_release_at: empty = automatic (6pm the day before); a time = the coach released it then;
-- 'infinity' = the coach is holding it back. lineup_sent_at: when the team was told.
alter table public.matches add column if not exists lineup_release_at timestamptz;
alter table public.matches add column if not exists lineup_sent_at timestamptz;

-- When the line-up goes (or went) out; empty if this team doesn't release line-ups.
create or replace function public.lineup_out_at(m public.matches) returns timestamptz
language sql stable security definer set search_path = '' as $$
  select case when public.team_lineup_reveal(m.team_id) then
    coalesce(m.lineup_release_at,
      ((m.date - 1) + time '18:00') at time zone coalesce((select c.timezone from public.clubs c where c.id = m.club_id), 'Australia/Sydney'))
  end
$$;
grant execute on function public.lineup_out_at(public.matches) to authenticated;

-- Can players and parents see the starting line-up now?
create or replace function public.lineup_is_out(m public.matches) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(public.team_lineup_reveal(m.team_id) and (
    m.status = 'played' or (m.squad_published and now() >= public.lineup_out_at(m))
  ), false)
$$;
grant execute on function public.lineup_is_out(public.matches) to authenticated;

-- ---------- Who can see what ----------
-- Coaching staff: everything. Players and parents: their own child's row (position and stats) only once the
-- line-up is out or the match is played. The whole squad comes from match_squads() below.
drop policy if exists match_players_read on public.match_players;
create policy match_players_read on public.match_players for select to authenticated using (
  exists (
    select 1 from public.matches m where m.id = match_id and public.can_view_team(m.team_id) and public.is_coaching_staff(m.club_id)
  ) or (public.is_linked_player(player_id) and exists (
    select 1 from public.matches m where m.id = match_id and (m.status = 'played' or public.lineup_is_out(m))
  ))
);

-- The announced squads of the club's matches, for players and parents: names for everyone in the squad, who
-- starts and where only once the line-up is out (their own child's too once played), goals once played, and the
-- rest of the stats only for their own.
create or replace function public.match_squads(p_club uuid)
returns table (match_id uuid, player_id uuid, full_name text, shirt_number int, role text, slot int,
               minutes int, goals int, assists int, yellow int, red int)
language sql stable security definer set search_path = '' as $$
  select mp.match_id, mp.player_id, p.full_name, p.shirt_number,
    case when x.out or (x.mine and m.status = 'played') then mp.role end,
    case when x.out or (x.mine and m.status = 'played') then mp.slot end,
    case when x.mine then mp.minutes end,
    case when x.mine or m.status = 'played' then mp.goals else 0 end,
    case when x.mine then mp.assists else 0 end,
    case when x.mine then mp.yellow else 0 end,
    case when x.mine then mp.red else 0 end
  from public.match_players mp
  join public.matches m on m.id = mp.match_id
  join public.players p on p.id = mp.player_id
  cross join lateral (select public.lineup_is_out(m) as out, public.is_linked_player(mp.player_id) as mine) x
  where m.club_id = p_club and (m.squad_published or m.status = 'played') and public.can_view_team(m.team_id)
$$;
revoke execute on function public.match_squads(uuid) from public, anon;
grant execute on function public.match_squads(uuid) to authenticated;

-- ---------- Telling the team ----------
-- One notice per person: "Finn is starting" for families of a starter, "Finn is on the bench", or a general one.
create or replace function public.send_lineup(m public.matches) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.matches set lineup_sent_at = now() where id = m.id;
  insert into public.notifications (user_id, club_id, kind, title, body, url, dedupe)
  select a.user_id, m.club_id, 'squad',
    left('Starting line-up is out: ' || public.match_label(m), 200),
    left(coalesce((
      select string_agg(split_part(p.full_name, ' ', 1) || case when x.role = 'start' then ' is starting' else ' is on the bench' end, ', ' order by p.full_name)
      from public.member_players mpl
      join public.memberships mem on mem.id = mpl.membership_id
      join public.match_players x on x.player_id = mpl.player_id and x.match_id = m.id
      join public.players p on p.id = x.player_id
      where mem.user_id = a.user_id
    ) || '. ', '') || public.session_when(m.date, m.kickoff) || coalesce(' at ' || nullif(m.venue, ''), '') || '. See the team.', 300),
    '/matches?m=' || m.id, 'lineup:' || m.id
  from public.team_audience(m.team_id) a
  where a.user_id is distinct from auth.uid()
  on conflict (user_id, dedupe) do nothing;
end $$;
revoke execute on function public.send_lineup(public.matches) from public, anon, authenticated;

-- Send every line-up whose time has come (run every 10 minutes, and by the website's daily run).
create or replace function public.send_due_lineups() returns int
language plpgsql security definer set search_path = '' as $$
declare m public.matches; n int := 0;
begin
  for m in
    select * from public.matches x
    where x.lineup_sent_at is null and x.squad_published and x.status = 'scheduled' and x.date >= current_date - 1
      and public.lineup_is_out(x)
      and exists (select 1 from public.match_players s where s.match_id = x.id and s.role = 'start')
    for update skip locked
  loop
    perform public.send_lineup(m);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function public.send_due_lineups() from public, anon, authenticated;
grant execute on function public.send_due_lineups() to service_role;

-- The coach: 'now' releases it (and announces the squad), 'hold' keeps it back, 'auto' goes back to 6pm the day before.
create or replace function public.set_lineup_release(p_match uuid, p_mode text) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.matches;
begin
  select * into m from public.matches where id = p_match;
  if not found or not public.can_do(m.team_id, 'matches.edit') then raise exception 'Only the team''s coaches can release the line-up.'; end if;
  if p_mode not in ('now', 'hold', 'auto') then raise exception 'Unknown choice.'; end if;
  if p_mode = 'now' then
    if not public.team_lineup_reveal(m.team_id) then raise exception 'This team only shows the squad. An admin can change that on the team.'; end if;
    if not exists (select 1 from public.match_players s where s.match_id = m.id and s.role = 'start') then
      raise exception 'Pick the starting line-up first.';
    end if;
    update public.matches set lineup_release_at = now(), squad_published = true where id = m.id;
    perform public.send_due_lineups();
  else
    update public.matches set lineup_release_at = case when p_mode = 'hold' then 'infinity'::timestamptz end where id = m.id;
  end if;
end $$;
revoke execute on function public.set_lineup_release(uuid, text) from public, anon;
grant execute on function public.set_lineup_release(uuid, text) to authenticated;

-- ---------- Changes after it's out: only the players whose spot changed ----------
create or replace function public.notify_lineup_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare m public.matches; r public.match_players; what text;
begin
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  select * into m from public.matches where id = r.match_id;
  if not found or m.lineup_sent_at is null or m.status <> 'scheduled' or m.date < current_date or not public.lineup_is_out(m)
     or m.live_state is not null then  -- not during the game (a scorer added from the live score)
    return null;
  end if;
  if tg_op = 'INSERT' then what := case when new.role = 'start' then 'is now starting' else 'has been added to the squad (bench)' end;
  elsif tg_op = 'DELETE' then what := 'is no longer in the squad';
  elsif new.role is distinct from old.role then what := case when new.role = 'start' then 'is now starting' else 'has moved to the bench' end;
  else return null;
  end if;
  -- Replace any earlier change notice for this player and match, so a coach's tinkering ends in one message.
  delete from public.notifications n using public.member_players mpl join public.memberships mem on mem.id = mpl.membership_id
  where mpl.player_id = r.player_id and n.user_id = mem.user_id and n.dedupe = 'lineupchg:' || m.id || ':' || r.player_id;
  insert into public.notifications (user_id, club_id, kind, title, body, url, dedupe)
  select distinct mem.user_id, m.club_id, 'squad',
    left('Line-up change: ' || public.match_label(m), 200),
    left(split_part(p.full_name, ' ', 1) || ' ' || what || '. ' || public.session_when(m.date, m.kickoff) || '.', 300),
    '/matches?m=' || m.id, 'lineupchg:' || m.id || ':' || r.player_id
  from public.member_players mpl
  join public.memberships mem on mem.id = mpl.membership_id
  join public.players p on p.id = mpl.player_id
  where mpl.player_id = r.player_id and mem.user_id is distinct from auth.uid()
  on conflict (user_id, dedupe) do nothing;
  return null;
end $$;
revoke execute on function public.notify_lineup_change() from public, anon, authenticated;
drop trigger if exists match_players_lineup_change on public.match_players;
create trigger match_players_lineup_change after insert or update or delete on public.match_players
  for each row execute function public.notify_lineup_change();

-- ---------- Match notices: when the squad is announced after the line-up's time, send one notice, not two ----------
create or replace function public.notify_match_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare m public.matches; k text; ttl text; bdy text; url text;
begin
  if coalesce(current_setting('overlap.bulk', true), '') = 'on' then return null; end if;
  if tg_op = 'DELETE' then m := old; else m := new; end if;
  url := '/matches?m=' || m.id;
  if tg_op = 'INSERT' then
    if m.date < current_date or m.status <> 'scheduled' then return null; end if;
    k := 'match_new'; ttl := 'New match: ' || public.match_label(m);
    bdy := public.session_when(m.date, m.kickoff) || coalesce(' at ' || nullif(m.venue, ''), '') || ' (' || m.home_away || ')';
  elsif tg_op = 'DELETE' then
    if m.date < current_date or m.status in ('played', 'cancelled') then return null; end if;
    k := 'match_cancelled'; ttl := 'Match cancelled: ' || public.match_label(m);
    bdy := 'It was ' || public.session_when(m.date, m.kickoff); url := '/matches';
  elsif new.status = 'played' and old.status <> 'played' and new.our_score is not null and new.their_score is not null then
    k := 'result';
    ttl := 'Result: ' || public.match_label(m) || ' ' || new.our_score || '–' || new.their_score;
    bdy := case when new.our_score > new.their_score then 'A win!' when new.our_score = new.their_score then 'A draw.' else 'A loss this time.' end
      || case when new.report <> '' then ' ' || left(new.report, 200) else '' end;
  elsif new.status in ('cancelled', 'postponed') and old.status is distinct from new.status then
    if new.date < current_date then return null; end if;
    k := 'match_cancelled'; ttl := 'Match ' || new.status || ': ' || public.match_label(m);
    bdy := 'It was ' || public.session_when(m.date, m.kickoff);
  elsif new.squad_published and not old.squad_published and new.date >= current_date then
    -- The line-up is due already: the line-up notice (sent straight after) says it all.
    if public.lineup_is_out(new) and exists (select 1 from public.match_players s where s.match_id = new.id and s.role = 'start') then
      return null;
    end if;
    k := 'squad'; ttl := 'Squad announced: ' || public.match_label(m);
    bdy := public.session_when(m.date, m.kickoff) || coalesce(' at ' || nullif(m.venue, ''), '') || '. See who''s in the squad.';
  elsif new.date >= current_date and new.status = 'scheduled'
        and (new.date <> old.date or new.kickoff <> old.kickoff or new.venue <> old.venue or old.status <> 'scheduled') then
    k := 'match_changed'; ttl := 'Match changed: ' || public.match_label(m);
    bdy := 'Now ' || public.session_when(m.date, m.kickoff) || coalesce(' at ' || nullif(m.venue, ''), '');
  else
    return null;
  end if;
  insert into public.notifications (user_id, club_id, kind, title, body, url)
  select a.user_id, m.club_id, k, left(ttl, 200), left(bdy, 300), url
  from public.team_audience(m.team_id) a
  where a.user_id is distinct from auth.uid();
  return null;
end $$;

-- A squad announced after the line-up's time goes out with it, straight away.
create or replace function public.lineup_on_announce() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.squad_published and not old.squad_published then perform public.send_due_lineups(); end if;
  return null;
end $$;
revoke execute on function public.lineup_on_announce() from public, anon, authenticated;
drop trigger if exists matches_lineup_announce on public.matches;
create trigger matches_lineup_announce after update of squad_published on public.matches
  for each row execute function public.lineup_on_announce();

-- ---------- Every 10 minutes (Supabase's pg_cron), so 6pm line-ups go out on time ----------
do $$ begin
  create extension if not exists pg_cron;
  perform cron.schedule('overlap-lineups', '*/10 * * * *', 'select public.send_due_lineups()');
exception when others then
  raise notice 'pg_cron is not available here: line-ups go out with the website''s daily run instead';
end $$;

-- ---------- Adult teams: no parents ----------
-- Is this an adult team? The same rule as the app: the team's setting, else its age group.
create or replace function public.team_is_adult(p_team uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select coalesce(t.adult, case
      when t.age_group ~* '(\mu\s?\d|under)' then false
      when t.age_group ~* '(senior|open|men|women|adult|over|reserve|first|master|veteran|amateur|social|\mo\s?\d{2}\M|\d{2}\s?\+)' then true
      else false end)
    from public.teams t where t.id = p_team), false)
$$;
revoke execute on function public.team_is_adult(uuid) from public, anon;
grant execute on function public.team_is_adult(uuid) to authenticated;

-- Volunteer jobs (canteen, linesman...): in an adult team the players take them, not parents.
create or replace function public.is_team_parent(t uuid, u uuid default auth.uid()) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.member_players mp
    join public.memberships m on m.id = mp.membership_id
    where m.user_id = u and public.player_in_team(mp.player_id, t)
      and (m.role::text = 'parent' or (m.role::text = 'player' and public.team_is_adult(t)))
  )
$$;

create or replace function public.team_parents(t uuid) returns table (user_id uuid)
language sql stable security definer set search_path = '' as $$
  select distinct m.user_id from public.member_players mp
  join public.memberships m on m.id = mp.membership_id
  join public.players p on p.id = mp.player_id
  where m.club_id = p.club_id and public.player_in_team(p.id, t)
    and (m.role::text = 'parent' or (m.role::text = 'player' and public.team_is_adult(t)))
$$;
revoke execute on function public.team_parents(uuid) from public, anon, authenticated;

create or replace function public.duty_fair_share(p_team uuid) returns table (player text, parents text, done int)
language sql stable security definer set search_path = '' as $$
  select p.full_name,
    coalesce(string_agg(distinct coalesce(nullif(pr.full_name, ''), 'A parent'), ', ') filter (where m.id is not null), ''),
    (select count(*)::int from public.duty_signups d join public.duty_slots s on s.id = d.slot_id
      where s.team_id = p_team and s.date >= date_trunc('year', now())::date
        and d.user_id in (select m2.user_id from public.member_players mp2 join public.memberships m2 on m2.id = mp2.membership_id
                          where mp2.player_id = p.id
                            and (m2.role::text = 'parent' or (m2.role::text = 'player' and public.team_is_adult(p_team)))))
  from public.players p
  left join public.member_players mp on mp.player_id = p.id
  left join public.memberships m on m.id = mp.membership_id
    and (m.role::text = 'parent' or (m.role::text = 'player' and public.team_is_adult(p_team)))
  left join public.profiles pr on pr.id = m.user_id
  where public.can_run_duties(p_team) and public.player_in_team(p.id, p_team)
  group by p.id, p.full_name
  order by 3, 1
$$;

notify pgrst, 'reload schema';
