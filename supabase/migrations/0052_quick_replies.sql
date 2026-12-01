-- Overlap: reply to training and matches straight from a notification or email, and the coach's
-- "Remind them" button. Needs updates 12, 15 and 17. Safe to run more than once.

-- New and changed sessions say which session they're about (the link and the Yes/No buttons need it).
create or replace function public.notify_session_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare s public.sessions; k text; ttl text; bdy text; u text;
begin
  if coalesce(current_setting('overlap.bulk', true), '') = 'on' then return null; end if;
  if tg_op = 'DELETE' then s := old; else s := new; end if;
  if s.date < current_date then return null; end if;
  u := '/home?s=' || s.id;
  if tg_op = 'INSERT' then
    k := 'session_new'; ttl := 'New session: ' || s.title;
    bdy := public.session_when(s.date, s.start_time) || coalesce(' at ' || nullif(s.location, ''), '');
  elsif tg_op = 'UPDATE' then
    if new.date = old.date and new.start_time = old.start_time and new.location = old.location then return null; end if;
    k := 'session_changed'; ttl := 'Session changed: ' || s.title;
    bdy := 'Now ' || public.session_when(s.date, s.start_time) || coalesce(' at ' || nullif(s.location, ''), '');
  else
    k := 'session_cancelled'; ttl := 'Session cancelled: ' || s.title;
    bdy := 'It was ' || public.session_when(s.date, s.start_time); u := '/home';
  end if;
  insert into public.notifications (user_id, club_id, kind, title, body, url)
  select a.user_id, s.club_id, k, left(ttl, 200), left(bdy, 300), u
  from public.team_audience(s.team_id) a
  where a.user_id is distinct from auth.uid();
  return null;
end $$;

-- Which child (or the player themselves) each notification is asking about, so it can carry Yes/No buttons.
-- Server only.
create or replace function public.reply_targets(p_ids uuid[])
returns table (notification_id uuid, user_id uuid, event_kind text, event_id uuid, player_id uuid, first_name text)
language sql stable security definer set search_path = '' as $$
  with n as (
    select n.id, n.user_id, n.club_id, n.kind, n.url, n.dedupe from public.notifications n where n.id = any(p_ids)
  ),
  -- Reminders name the session (or match) and the player in their key: reply:<session>:<player>,
  -- mreply:<match>:<player>, nudge:<session>:<player>:<day>, mnudge:<match>:<player>:<day>.
  keyed as (
    select n.id, n.user_id,
      case when split_part(n.dedupe, ':', 1) in ('mreply', 'mnudge') then 'match' else 'session' end as ek,
      split_part(n.dedupe, ':', 2)::uuid as eid, split_part(n.dedupe, ':', 3)::uuid as pid
    from n
    where split_part(n.dedupe, ':', 1) in ('reply', 'mreply', 'nudge', 'mnudge')
      and split_part(n.dedupe, ':', 2) ~ '^[0-9a-f-]{36}$' and split_part(n.dedupe, ':', 3) ~ '^[0-9a-f-]{36}$'
  ),
  -- New or changed sessions and matches name the event in their link: every child of this person in that team.
  linked as (
    select n.id, n.user_id, case when n.kind like 'match%' then 'match' else 'session' end as ek,
      substring(n.url from '[?&][sm]=([0-9a-f-]{36})')::uuid as eid, p.id as pid
    from n
    join public.memberships m on m.user_id = n.user_id and m.club_id = n.club_id
    join public.member_players mp on mp.membership_id = m.id
    join public.players p on p.id = mp.player_id
    where n.kind in ('session_new', 'session_changed', 'match_new', 'match_changed')
      and n.url ~ '[?&][sm]=[0-9a-f-]{36}'
  ),
  t as (select * from keyed union select * from linked)
  select t.id, t.user_id, t.ek, t.eid, t.pid, split_part(p.full_name, ' ', 1)
  from t
  join public.players p on p.id = t.pid
  where (t.ek = 'session' and exists (select 1 from public.sessions s where s.id = t.eid and s.date >= current_date and public.player_in_team(p.id, s.team_id)))
     or (t.ek = 'match' and exists (select 1 from public.matches x where x.id = t.eid and x.date >= current_date and x.status = 'scheduled' and public.player_in_team(p.id, x.team_id)))
$$;
revoke execute on function public.reply_targets(uuid[]) from public, anon, authenticated;
grant execute on function public.reply_targets(uuid[]) to service_role;

-- Reply as a person, from a signed link the server has already checked. Runs the app's own reply functions
-- as that person, so the usual rules apply (only their own child, only their team's events).
create or replace function public.reply_as(p_user uuid, p_kind text, p_event uuid, p_player uuid, p_going boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_user is null then raise exception 'Sign in first.'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  if p_kind = 'match' then
    perform public.reply_to_match(p_event, p_player, p_going, '');
  else
    perform public.reply_to_session(p_event, p_player, p_going, '');
  end if;
end $$;
revoke execute on function public.reply_as(uuid, text, uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.reply_as(uuid, text, uuid, uuid, boolean) to service_role;

-- "Remind them": a coach of the team nudges everyone who hasn't replied to a session or match. Each family
-- gets at most one nudge a day per event. Returns how many people were reminded.
create or replace function public.remind_non_repliers(p_session uuid default null, p_match uuid default null) returns int
language plpgsql security definer set search_path = '' as $$
declare team uuid; club uuid; d date; t time; ttl text; place text; n int; is_match boolean := p_match is not null; label text;
begin
  if is_match then
    select x.team_id, x.club_id, x.date, x.kickoff, coalesce(nullif(x.venue, ''), ''), public.match_label(x) into team, club, d, t, place, label from public.matches x where x.id = p_match;
  else
    select s.team_id, s.club_id, s.date, s.start_time, coalesce(nullif(s.location, ''), ''), s.title into team, club, d, t, place, label from public.sessions s where s.id = p_session;
  end if;
  if team is null then raise exception 'Not found'; end if;
  if not (public.is_admin(club) or (public.is_staff(club) and public.can_manage_team(team))) then
    raise exception 'Only this team''s coaches can send reminders.';
  end if;
  if d < current_date then raise exception 'That has already happened.'; end if;

  insert into public.notifications (user_id, club_id, kind, title, body, url, dedupe)
  select distinct on (m.user_id, p.id)
    m.user_id, club, 'reply_reminder',
    case when is_match then
      case when m.role = 'parent' then 'Can ' || split_part(p.full_name, ' ', 1) || ' play?' else 'Can you play?' end
    else
      case when m.role = 'parent' then 'Is ' || split_part(p.full_name, ' ', 1) || ' coming?' else 'Are you coming?' end
    end,
    left(label || ', ' || public.session_when(d, t) || coalesce(' at ' || nullif(place, ''), ''), 300),
    case when is_match then '/home?m=' || p_match else '/home?s=' || p_session end,
    case when is_match then 'mnudge:' || p_match else 'nudge:' || p_session end || ':' || p.id || ':' || current_date
  from public.players p
  join public.member_players mp on mp.player_id = p.id
  join public.memberships m on m.id = mp.membership_id and m.club_id = club
  where p.club_id = club and public.player_in_team(p.id, team) and p.status = 'available'
    and (
      (is_match and not exists (select 1 from public.match_replies r where r.match_id = p_match and r.player_id = p.id))
      or (not is_match and not exists (select 1 from public.session_replies r where r.session_id = p_session and r.player_id = p.id))
    )
  on conflict (user_id, dedupe) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.remind_non_repliers(uuid, uuid) from public, anon;
grant execute on function public.remind_non_repliers(uuid, uuid) to authenticated;

notify pgrst, 'reload schema';
