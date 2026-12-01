-- Overlap: live scores from the sideline. A coach starts the match, taps goals as they happen, half-time and full
-- time; families get each one as a notification and see a live score that updates itself. Full time saves the
-- result (goals and assists included), so the proud moments appear straight away. Needs update 58.
-- Safe to run more than once.

alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'session_new', 'session_changed', 'session_cancelled', 'announcement', 'reply_reminder', 'evaluation', 'goal',
  'match_new', 'match_changed', 'match_cancelled', 'squad', 'result', 'self_review', 'self_review_done', 'message',
  'injury', 'trial', 'match_report', 'week', 'moment', 'season', 'wet', 'duty', 'live'));

alter table public.matches add column if not exists live_state text check (live_state in ('live', 'ht'));
alter table public.matches add column if not exists live_started_at timestamptz;
grant select (live_state, live_started_at) on public.matches to authenticated;

create table if not exists public.live_events (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches (id) on delete cascade,
  club_id uuid not null references public.clubs (id) on delete cascade,
  kind text not null check (kind in ('start', 'goal', 'their_goal', 'ht', 'second_half', 'ft')),
  minute int check (minute between 0 and 150),
  player_id uuid references public.players (id) on delete set null,
  assist_id uuid references public.players (id) on delete set null,
  our_score int not null default 0,
  their_score int not null default 0,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default clock_timestamp()
);
alter table public.live_events alter column created_at set default clock_timestamp();
create index if not exists live_events_match on public.live_events (match_id, created_at);
alter table public.live_events enable row level security;
revoke all on public.live_events from anon, authenticated;
-- Anyone in the team (staff, players, parents) can follow the match.
drop policy if exists live_events_read on public.live_events;
create policy live_events_read on public.live_events for select to authenticated using (
  exists (select 1 from public.matches m where m.id = match_id and (
    public.can_view_team(m.team_id)
    or exists (select 1 from public.member_players mp join public.memberships ms on ms.id = mp.membership_id
               where ms.user_id = auth.uid() and public.player_in_team(mp.player_id, m.team_id))))
);
grant select on public.live_events to authenticated;

-- One call for every button on the coach's live screen. p_kind: start, goal, their_goal, ht, second_half, ft, undo.
create or replace function public.live_event(p_match uuid, p_kind text, p_player uuid default null, p_assist uuid default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.matches; team text; mins int; ev public.live_events; last public.live_events; ttl text; bdy text; who text; ast text; score text;
begin
  select * into m from public.matches where id = p_match for update;
  if m.id is null or not public.can_do(m.team_id, 'matches.edit') then raise exception 'Only this team''s coaches can run the live score.'; end if;
  if m.status <> 'scheduled' and p_kind <> 'undo' then raise exception 'This match has already finished.'; end if;
  select name into team from public.teams where id = m.team_id;
  -- Football minutes: the first minute is 1'.
  mins := case when m.live_started_at is null then null else least(150, greatest(1, floor(extract(epoch from now() - m.live_started_at) / 60)::int + 1)) end;

  if p_kind = 'undo' then
    select * into last from public.live_events where match_id = p_match order by created_at desc limit 1;
    if last.id is null then return jsonb_build_object('ok', true); end if;
    if last.kind = 'goal' then
      update public.match_players set goals = greatest(goals - 1, 0) where match_id = p_match and player_id = last.player_id;
      update public.match_players set assists = greatest(assists - 1, 0) where match_id = p_match and player_id = last.assist_id;
    end if;
    -- A goal that's taken back disappears from everyone's notifications too.
    delete from public.notifications where dedupe = 'live:' || last.id;
    delete from public.live_events where id = last.id;
    -- Undoing full time puts the match back in play.
    if last.kind = 'ft' then update public.matches set status = 'scheduled' where id = p_match; end if;
    select * into last from public.live_events where match_id = p_match order by created_at desc limit 1;
    update public.matches set
      our_score = case when last.id is null then null else last.our_score end,
      their_score = case when last.id is null then null else last.their_score end,
      live_state = case when last.id is null or last.kind = 'ft' then null when last.kind = 'ht' then 'ht' else 'live' end,
      live_started_at = case when last.id is null then null else live_started_at end
    where id = p_match;
    return jsonb_build_object('ok', true);
  end if;

  if p_kind = 'start' then
    if m.live_state is not null then raise exception 'The match has already started.'; end if;
    update public.matches set live_state = 'live', live_started_at = now(), our_score = 0, their_score = 0 where id = p_match returning * into m;
    mins := 1;
    ttl := '🟢 Kick-off: ' || team || ' vs ' || m.opponent;
    bdy := 'Follow the score live in Overlap.';
  elsif m.live_state is null then
    raise exception 'Start the match first.';
  elsif p_kind = 'goal' then
    if p_player is not null and not public.player_in_team(p_player, m.team_id) and not exists (select 1 from public.match_players where match_id = p_match and player_id = p_player) then
      raise exception 'That player isn''t in this team.';
    end if;
    update public.matches set our_score = coalesce(our_score, 0) + 1 where id = p_match returning * into m;
    if p_player is not null then
      insert into public.match_players (match_id, player_id, club_id, role, goals) values (p_match, p_player, m.club_id, 'bench', 1)
      on conflict (match_id, player_id) do update set goals = least(public.match_players.goals + 1, 20);
    end if;
    if p_assist is not null and p_assist is distinct from p_player then
      insert into public.match_players (match_id, player_id, club_id, role, assists) values (p_match, p_assist, m.club_id, 'bench', 1)
      on conflict (match_id, player_id) do update set assists = least(public.match_players.assists + 1, 20);
    end if;
    select split_part(full_name, ' ', 1) into who from public.players where id = p_player;
    select split_part(full_name, ' ', 1) into ast from public.players where id = p_assist;
    ttl := '⚽ GOAL! ' || coalesce(who || ' scores', team || ' score');
    bdy := team || ' ' || m.our_score || '–' || m.their_score || ' ' || m.opponent || coalesce(' · set up by ' || ast, '') || coalesce(' · ' || mins || '''', '');
  elsif p_kind = 'their_goal' then
    update public.matches set their_score = coalesce(their_score, 0) + 1 where id = p_match returning * into m;
    ttl := m.opponent || ' score';
    bdy := team || ' ' || m.our_score || '–' || m.their_score || ' ' || m.opponent || coalesce(' · ' || mins || '''', '');
  elsif p_kind = 'ht' then
    update public.matches set live_state = 'ht' where id = p_match returning * into m;
    ttl := 'Half-time: ' || team || ' ' || m.our_score || '–' || m.their_score || ' ' || m.opponent;
    bdy := '';
  elsif p_kind = 'second_half' then
    update public.matches set live_state = 'live' where id = p_match returning * into m;
    ttl := null; -- no message for the restart
  elsif p_kind = 'ft' then
    -- Saving the result sends the usual "Result" message and creates the moments.
    update public.matches set live_state = null, status = 'played' where id = p_match returning * into m;
    ttl := null;
  else
    raise exception 'Unknown action';
  end if;

  insert into public.live_events (match_id, club_id, kind, minute, player_id, assist_id, our_score, their_score)
  values (p_match, m.club_id, case when p_kind = 'start' then 'start' else p_kind end, mins,
          case when p_kind = 'goal' then p_player end, case when p_kind = 'goal' then p_assist end,
          coalesce(m.our_score, 0), coalesce(m.their_score, 0))
  returning * into ev;

  if ttl is not null then
    insert into public.notifications (user_id, club_id, kind, title, body, url, dedupe)
    select a.user_id, m.club_id, 'live', left(ttl, 200), left(bdy, 300), '/home', 'live:' || ev.id
    from public.team_audience(m.team_id) a
    where a.user_id is distinct from auth.uid()
    on conflict (user_id, dedupe) do nothing;
  end if;
  return jsonb_build_object('ok', true, 'our', m.our_score, 'their', m.their_score, 'state', m.live_state);
end $$;
revoke execute on function public.live_event(uuid, text, uuid, uuid) from public, anon;
grant execute on function public.live_event(uuid, text, uuid, uuid) to authenticated;

-- The live score for anyone following: state, score, minute and what's happened.
create or replace function public.live_feed(p_match uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when not (public.can_view_team(m.team_id) or exists (
      select 1 from public.member_players mp join public.memberships ms on ms.id = mp.membership_id
      where ms.user_id = auth.uid() and public.player_in_team(mp.player_id, m.team_id))) then null
  else jsonb_build_object(
    'state', m.live_state, 'status', m.status, 'our', m.our_score, 'their', m.their_score,
    'minute', case when m.live_state = 'live' and m.live_started_at is not null then least(150, floor(extract(epoch from now() - m.live_started_at) / 60)::int + 1) end,
    'events', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'kind', e.kind, 'minute', e.minute, 'our', e.our_score, 'their', e.their_score,
        'scorer', (select split_part(full_name, ' ', 1) from public.players where id = e.player_id),
        'assist', (select split_part(full_name, ' ', 1) from public.players where id = e.assist_id)) order by e.created_at desc)
      from public.live_events e where e.match_id = m.id), '[]'::jsonb))
  end
  from public.matches m where m.id = p_match
$$;
revoke execute on function public.live_feed(uuid) from public, anon;
grant execute on function public.live_feed(uuid) to authenticated;

notify pgrst, 'reload schema';
