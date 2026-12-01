-- Overlap: away dates. A family marks their child away for a stretch (holidays), and every session and game in
-- those dates is answered "No (away)", including ones added later. Removing the dates removes those answers
-- (but not any the family changed by hand). Also clearer wet-weather messages. Needs update 57. Safe to run more than once.

create table if not exists public.player_away (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs (id) on delete cascade,
  player_id uuid not null references public.players (id) on delete cascade,
  from_date date not null,
  to_date date not null,
  note text not null default '' check (char_length(note) <= 80),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check (to_date >= from_date and to_date - from_date <= 180)
);
create index if not exists player_away_player on public.player_away (player_id, to_date);
alter table public.player_away enable row level security;
revoke all on public.player_away from anon, authenticated;
drop policy if exists player_away_read on public.player_away;
create policy player_away_read on public.player_away for select to authenticated using (
  public.is_linked_player(player_id)
  or exists (select 1 from public.players p where p.id = player_id and public.is_staff(p.club_id) and public.can_view_player(p.id, p.team_id))
);
grant select on public.player_away to authenticated;

-- Answers made because of away dates point at them, so removing the dates removes just those answers.
alter table public.session_replies add column if not exists away_id uuid references public.player_away (id) on delete cascade;
alter table public.match_replies add column if not exists away_id uuid references public.player_away (id) on delete cascade;
grant select (away_id) on public.session_replies, public.match_replies to authenticated;

-- If the family changes an away answer by hand, it's theirs now: removing the away dates won't touch it.
create or replace function public.reply_keep_manual() returns trigger
language plpgsql set search_path = '' as $$
begin
  if coalesce(current_setting('overlap.away', true), '') <> 'on' and new.away_id is not distinct from old.away_id
     and (new.going is distinct from old.going or new.note is distinct from old.note) then
    new.away_id := null;
  end if;
  return new;
end $$;
drop trigger if exists session_replies_manual on public.session_replies;
create trigger session_replies_manual before update on public.session_replies for each row execute function public.reply_keep_manual();
drop trigger if exists match_replies_manual on public.match_replies;
create trigger match_replies_manual before update on public.match_replies for each row execute function public.reply_keep_manual();

-- Answer "No (away)" for everything in an away period that hasn't happened yet.
create or replace function public.apply_away(p_away uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare a public.player_away; tz text; today date; why text; n1 int; n2 int;
begin
  select * into a from public.player_away where id = p_away;
  if a.id is null then return 0; end if;
  select timezone into tz from public.clubs where id = a.club_id;
  today := (now() at time zone coalesce(tz, 'Australia/Sydney'))::date;
  why := left('Away' || coalesce(': ' || nullif(trim(a.note), ''), ''), 120);
  perform set_config('overlap.away', 'on', true);
  insert into public.session_replies (session_id, player_id, club_id, going, note, replied_by, updated_at, away_id)
  select s.id, a.player_id, a.club_id, false, why, a.created_by, now(), a.id
  from public.sessions s
  where s.club_id = a.club_id and s.date between greatest(a.from_date, today) and a.to_date and public.player_in_team(a.player_id, s.team_id)
  on conflict (session_id, player_id) do update set going = false, note = excluded.note, away_id = excluded.away_id, updated_at = now();
  get diagnostics n1 = row_count;
  insert into public.match_replies (match_id, player_id, club_id, going, note, replied_by, updated_at, away_id)
  select m.id, a.player_id, a.club_id, false, why, a.created_by, now(), a.id
  from public.matches m
  where m.club_id = a.club_id and m.status = 'scheduled' and m.date between greatest(a.from_date, today) and a.to_date
    and public.player_in_team(a.player_id, m.team_id)
  on conflict (match_id, player_id) do update set going = false, note = excluded.note, away_id = excluded.away_id, updated_at = now();
  get diagnostics n2 = row_count;
  perform set_config('overlap.away', 'off', true);
  return n1 + n2;
end $$;
revoke execute on function public.apply_away(uuid) from public, anon, authenticated;

-- Sessions and games added later are answered too.
create or replace function public.away_on_new_session() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform set_config('overlap.away', 'on', true);
  insert into public.session_replies (session_id, player_id, club_id, going, note, replied_by, updated_at, away_id)
  select new.id, a.player_id, a.club_id, false, left('Away' || coalesce(': ' || nullif(trim(a.note), ''), ''), 120), a.created_by, now(), a.id
  from public.player_away a
  where a.club_id = new.club_id and new.date between a.from_date and a.to_date and public.player_in_team(a.player_id, new.team_id)
  on conflict do nothing;
  perform set_config('overlap.away', 'off', true);
  return null;
end $$;
drop trigger if exists sessions_away on public.sessions;
create trigger sessions_away after insert on public.sessions for each row execute function public.away_on_new_session();

create or replace function public.away_on_new_match() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status <> 'scheduled' then return null; end if;
  perform set_config('overlap.away', 'on', true);
  insert into public.match_replies (match_id, player_id, club_id, going, note, replied_by, updated_at, away_id)
  select new.id, a.player_id, a.club_id, false, left('Away' || coalesce(': ' || nullif(trim(a.note), ''), ''), 120), a.created_by, now(), a.id
  from public.player_away a
  where a.club_id = new.club_id and new.date between a.from_date and a.to_date and public.player_in_team(a.player_id, new.team_id)
  on conflict do nothing;
  perform set_config('overlap.away', 'off', true);
  return null;
end $$;
drop trigger if exists matches_away on public.matches;
create trigger matches_away after insert on public.matches for each row execute function public.away_on_new_match();

-- Families mark their own children away; coaches who take the register can do it for any player in their teams.
create or replace function public.add_away(p_player uuid, p_from date, p_to date, p_note text default '') returns int
language plpgsql security definer set search_path = '' as $$
declare pl public.players; aid uuid; tz text;
begin
  select * into pl from public.players where id = p_player;
  if pl.id is null then raise exception 'Player not found'; end if;
  if not (public.is_linked_player(p_player) or public.can_do_player(p_player, 'attendance.edit')) then
    raise exception 'You can only do this for your own children.';
  end if;
  if p_to < p_from then raise exception 'The last day is before the first day.'; end if;
  if p_to - p_from > 180 then raise exception 'That''s more than six months. Add a shorter stretch.'; end if;
  select timezone into tz from public.clubs where id = pl.club_id;
  if p_to < (now() at time zone coalesce(tz, 'Australia/Sydney'))::date then raise exception 'Those dates have already passed.'; end if;
  insert into public.player_away (club_id, player_id, from_date, to_date, note)
  values (pl.club_id, p_player, p_from, p_to, left(coalesce(trim(p_note), ''), 80))
  returning id into aid;
  return public.apply_away(aid);
end $$;

create or replace function public.remove_away(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.player_away;
begin
  select * into a from public.player_away where id = p_id;
  if a.id is null then return; end if;
  if not (public.is_linked_player(a.player_id) or public.can_do_player(a.player_id, 'attendance.edit')) then
    raise exception 'You can only do this for your own children.';
  end if;
  delete from public.player_away where id = p_id; -- its automatic answers go with it
end $$;
revoke execute on function public.add_away(uuid, date, date, text), public.remove_away(uuid) from public, anon;
grant execute on function public.add_away(uuid, date, date, text), public.remove_away(uuid) to authenticated;

-- ---------- Wet weather: clearer messages ----------
-- Says which problem it is (not your team / already happened / game already decided) instead of one vague message.
create or replace function public.wet_weather_cancel(p_sessions uuid[], p_matches uuid[], p_reason text default '')
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare club uuid; tz text; today date; n_s int; n_m int; told int; why text;
begin
  p_sessions := coalesce(p_sessions, '{}');
  p_matches := coalesce(p_matches, '{}');
  if cardinality(p_sessions) + cardinality(p_matches) = 0 then raise exception 'Choose something to cancel.'; end if;
  if cardinality(p_sessions) + cardinality(p_matches) > 300 then raise exception 'That''s too many at once.'; end if;

  select distinct x.club_id into club from (
    select club_id from public.sessions where id = any(p_sessions)
    union select club_id from public.matches where id = any(p_matches)
  ) x;
  if club is null then raise exception 'Nothing to cancel.'; end if;
  if (select count(distinct x.club_id) from (
        select club_id from public.sessions where id = any(p_sessions)
        union all select club_id from public.matches where id = any(p_matches)) x) > 1 then
    raise exception 'Those belong to different clubs.';
  end if;
  select timezone into tz from public.clubs where id = club;
  today := (now() at time zone coalesce(tz, 'Australia/Sydney'))::date;

  if exists (select 1 from public.sessions s where s.id = any(p_sessions) and not public.can_do(s.team_id, 'sessions.edit'))
     or exists (select 1 from public.matches m where m.id = any(p_matches) and not public.can_do(m.team_id, 'matches.edit')) then
    raise exception 'You can only call off sessions and games for teams you look after.';
  end if;
  if exists (select 1 from public.sessions s where s.id = any(p_sessions) and s.date < today)
     or exists (select 1 from public.matches m where m.id = any(p_matches) and m.date < today) then
    raise exception 'Some of those have already happened. Refresh the page and try again.';
  end if;
  if exists (select 1 from public.matches m where m.id = any(p_matches) and m.status <> 'scheduled') then
    raise exception 'One of those games has already been played, postponed or cancelled. Refresh the page and try again.';
  end if;

  why := left(coalesce(nullif(trim(p_reason), ''), 'Wet weather: the grounds are closed.'), 200);

  -- One message per person, listing only what affects them.
  with ev as (
    select s.team_id, s.date as d, s.start_time as t, t.name || ' training' as label, 0 as kind
    from public.sessions s join public.teams t on t.id = s.team_id where s.id = any(p_sessions)
    union all
    select m.team_id, m.date, m.kickoff, t.name || ' vs ' || m.opponent, 1
    from public.matches m join public.teams t on t.id = m.team_id where m.id = any(p_matches)
  ),
  who as (
    select distinct a.user_id, ev.d, ev.t, ev.label, ev.kind
    from ev cross join lateral public.team_audience(ev.team_id) a
    where a.user_id is distinct from auth.uid()
  ),
  per as (
    select user_id, min(d) as first_d, max(d) as last_d, bool_or(kind = 0) as any_s, bool_or(kind = 1) as any_m,
      string_agg(trim(to_char(d, 'Dy')) || ' ' || lower(trim(to_char(t, 'FMHH12:MIam'))) || ' ' || label, ' · ' order by d, t) as list
    from who group by user_id
  )
  insert into public.notifications (user_id, club_id, kind, title, body, url, dedupe)
  select user_id, club, 'wet',
    left('🌧️ ' ||
      case when any_s and any_m then 'Training and games off' when any_m then 'Games postponed' else 'Training cancelled' end ||
      case when first_d <> last_d then ' (wet weather)'
           when first_d = today then ' today'
           when first_d = today + 1 then ' tomorrow'
           else ' ' || trim(to_char(first_d, 'Dy FMDD Mon')) end, 200),
    left(why || ' ' || list, 300),
    '/home', 'wet:' || gen_random_uuid()
  from per;
  get diagnostics told = row_count;

  -- The usual one-message-per-session notifications are skipped: everyone has just been told above.
  perform set_config('overlap.bulk', 'on', true);
  delete from public.sessions where id = any(p_sessions);
  get diagnostics n_s = row_count;
  update public.matches set status = 'postponed' where id = any(p_matches);
  get diagnostics n_m = row_count;
  perform set_config('overlap.bulk', 'off', true);

  return jsonb_build_object('sessions', n_s, 'matches', n_m, 'told', told);
end $$;
notify pgrst, 'reload schema';
