-- Overlap: wet weather. When the grounds close, cancel a day's training (and postpone home games) for every
-- team in one go, and tell each family once, with a list of just their own child's sessions.
-- Needs update 55. Safe to run more than once.

alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'session_new', 'session_changed', 'session_cancelled', 'announcement', 'reply_reminder', 'evaluation', 'goal',
  'match_new', 'match_changed', 'match_cancelled', 'squad', 'result', 'self_review', 'self_review_done', 'message',
  'injury', 'trial', 'match_report', 'week', 'moment', 'season', 'wet'));

-- Cancels the chosen sessions and postpones the chosen matches. Everything must be in one club, on dates
-- that haven't passed, in teams this person may change. All or nothing. Returns how many people were told.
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

  if exists (select 1 from public.sessions s where s.id = any(p_sessions) and (s.date < today or not public.can_do(s.team_id, 'sessions.edit'))) then
    raise exception 'You can only cancel upcoming sessions for teams you look after.';
  end if;
  if exists (select 1 from public.matches m where m.id = any(p_matches) and (m.date < today or m.status <> 'scheduled' or not public.can_do(m.team_id, 'matches.edit'))) then
    raise exception 'You can only postpone upcoming matches for teams you look after.';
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
revoke execute on function public.wet_weather_cancel(uuid[], uuid[], text) from public, anon;
grant execute on function public.wet_weather_cancel(uuid[], uuid[], text) to authenticated;

notify pgrst, 'reload schema';
