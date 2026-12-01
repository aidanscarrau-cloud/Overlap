-- Overlap: season recap cards, and "who hasn't joined yet". Needs update 54. Safe to run more than once.
--  * season_recap(): one player's season in numbers (matches, goals, assists, player of the match, training).
--    Only the player's own family and their coaches can get it. Coaches can send every family in a team
--    their child's season card.
--  * Invites remember which email they were sent to and when, so coaches can see who's been invited and
--    send a reminder without retyping the address.

-- ---------- Season recap ----------
alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'session_new', 'session_changed', 'session_cancelled', 'announcement', 'reply_reminder', 'evaluation', 'goal',
  'match_new', 'match_changed', 'match_cancelled', 'squad', 'result', 'self_review', 'self_review_done', 'message',
  'injury', 'trial', 'match_report', 'week', 'moment', 'season'));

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

-- A coach sends every family in a team their child's season card. Once per player per season.
create or replace function public.send_season_cards(p_team uuid, p_year int default null) returns int
language plpgsql security definer set search_path = '' as $$
declare club uuid; tz text; yr int; n int;
begin
  select t.club_id, c.timezone into club, tz from public.teams t join public.clubs c on c.id = t.club_id where t.id = p_team;
  if club is null then raise exception 'Team not found'; end if;
  if not (public.is_admin(club) or (public.is_staff(club) and public.can_manage_team(p_team))) then
    raise exception 'Only this team''s coaches can send these.';
  end if;
  yr := coalesce(p_year, extract(year from (now() at time zone coalesce(tz, 'Australia/Sydney')))::int);
  insert into public.notifications (user_id, club_id, kind, title, body, url, dedupe)
  select distinct m.user_id, club, 'season',
    left('🏆 ' || split_part(p.full_name, ' ', 1) || '''s ' || yr || ' season', 200),
    'Their season card is ready to keep and share.',
    '/players/' || p.id || '?season=' || yr,
    'season:' || yr || ':' || p.id
  from public.players p
  join public.member_players mp on mp.player_id = p.id
  join public.memberships m on m.id = mp.membership_id and m.club_id = club and m.role::text in ('parent', 'player')
  where p.club_id = club and public.player_in_team(p.id, p_team)
  on conflict (user_id, dedupe) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.send_season_cards(uuid, int) from public, anon;
grant execute on function public.send_season_cards(uuid, int) to authenticated;

-- ---------- Who hasn't joined ----------
alter table public.invites add column if not exists sent_to text check (sent_to is null or char_length(sent_to) <= 254);
alter table public.invites add column if not exists sent_at timestamptz;
alter table public.invites add column if not exists sent_count int not null default 0;

-- Record that an invite was emailed. Only someone who may manage that invite can, and only these columns change.
create or replace function public.mark_invite_sent(p_code text, p_email text) returns void
language plpgsql security definer set search_path = '' as $$
declare i public.invites;
begin
  select * into i from public.invites where code = upper(p_code);
  if i.code is null or not public.can_invite(i.club_id, i.role, i.team_id) then raise exception 'Invite not found'; end if;
  update public.invites set sent_to = left(lower(trim(p_email)), 254), sent_at = now(), sent_count = sent_count + 1 where code = i.code;
end $$;
revoke execute on function public.mark_invite_sent(text, text) from public, anon;
grant execute on function public.mark_invite_sent(text, text) to authenticated;

notify pgrst, 'reload schema';
