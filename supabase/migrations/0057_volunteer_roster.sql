-- Overlap: volunteer roster. Coaches add duties to games (canteen, oranges, linesman...), parents claim them
-- with one tap, and get a reminder the day before. Only parents see and take duties (not players' own
-- accounts); coaches and admins run it. Needs update 56. Safe to run more than once.

alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'session_new', 'session_changed', 'session_cancelled', 'announcement', 'reply_reminder', 'evaluation', 'goal',
  'match_new', 'match_changed', 'match_cancelled', 'squad', 'result', 'self_review', 'self_review_done', 'message',
  'injury', 'trial', 'match_report', 'week', 'moment', 'season', 'wet', 'duty'));

create table if not exists public.duty_slots (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs (id) on delete cascade,
  team_id uuid not null references public.teams (id) on delete cascade,
  match_id uuid references public.matches (id) on delete cascade,
  date date not null,
  start_time time,
  role text not null check (char_length(trim(role)) between 1 and 40),
  needed int not null default 1 check (needed between 1 and 10),
  note text not null default '' check (char_length(note) <= 200),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists duty_slots_team_date on public.duty_slots (team_id, date);
create unique index if not exists duty_slots_one_role_per_match on public.duty_slots (match_id, lower(role)) where match_id is not null;

create table if not exists public.duty_signups (
  slot_id uuid not null references public.duty_slots (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  club_id uuid not null references public.clubs (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (slot_id, user_id)
);
create index if not exists duty_signups_user on public.duty_signups (user_id);

alter table public.duty_slots enable row level security;
alter table public.duty_signups enable row level security;
revoke all on public.duty_slots, public.duty_signups from anon, authenticated;

-- Coaching staff manage the slots for teams they look after; everyone else goes through the functions below.
create or replace function public.can_run_duties(t uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.teams tt where tt.id = t and (public.is_admin(tt.club_id) or public.can_do(t, 'matches.edit')))
$$;
drop policy if exists duty_slots_staff on public.duty_slots;
create policy duty_slots_staff on public.duty_slots for all to authenticated
  using (public.can_run_duties(team_id)) with check (public.can_run_duties(team_id));
grant select, insert, update, delete on public.duty_slots to authenticated;
drop policy if exists duty_signups_staff on public.duty_signups;
create policy duty_signups_staff on public.duty_signups for select to authenticated
  using (exists (select 1 from public.duty_slots s where s.id = slot_id and public.can_run_duties(s.team_id)));
grant select on public.duty_signups to authenticated;

-- A parent (not a player account) of a child in this team.
create or replace function public.is_team_parent(t uuid, u uuid default auth.uid()) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.member_players mp
    join public.memberships m on m.id = mp.membership_id
    where m.user_id = u and m.role::text = 'parent' and public.player_in_team(mp.player_id, t)
  )
$$;

-- Everyone a team's duties are for: the parents of its players.
create or replace function public.team_parents(t uuid) returns table (user_id uuid)
language sql stable security definer set search_path = '' as $$
  select distinct m.user_id from public.member_players mp
  join public.memberships m on m.id = mp.membership_id
  join public.players p on p.id = mp.player_id
  where m.role::text = 'parent' and m.club_id = p.club_id and public.player_in_team(p.id, t)
$$;
revoke execute on function public.team_parents(uuid) from public, anon, authenticated;

-- The roster: upcoming duties this person can see (parents: their children's teams; staff: teams they run).
create or replace function public.duty_board(p_club uuid, p_days int default 56)
returns table (id uuid, team_id uuid, match_id uuid, date date, start_time time, role text, needed int, note text,
  label text, venue text, home_away text, volunteers jsonb, mine boolean, can_manage boolean)
language sql stable security definer set search_path = '' as $$
  with tz as (select (now() at time zone coalesce(c.timezone, 'Australia/Sydney'))::date as today from public.clubs c where c.id = p_club)
  select s.id, s.team_id, s.match_id, s.date, coalesce(s.start_time, m.kickoff), s.role, s.needed, s.note,
    coalesce('vs ' || m.opponent, ''), coalesce(m.venue, ''), coalesce(m.home_away::text, ''),
    coalesce((select jsonb_agg(jsonb_build_object('user_id', d.user_id,
        'name', case when public.can_run_duties(s.team_id) then coalesce(nullif(pr.full_name, ''), 'A parent')
                     else split_part(coalesce(nullif(pr.full_name, ''), 'A parent'), ' ', 1) end) order by d.created_at)
      from public.duty_signups d left join public.profiles pr on pr.id = d.user_id where d.slot_id = s.id), '[]'::jsonb),
    exists (select 1 from public.duty_signups d where d.slot_id = s.id and d.user_id = auth.uid()),
    public.can_run_duties(s.team_id)
  from public.duty_slots s
  left join public.matches m on m.id = s.match_id
  cross join tz
  where s.club_id = p_club and s.date between tz.today and tz.today + least(greatest(p_days, 1), 180)
    and coalesce(m.status, 'scheduled') = 'scheduled'
    and (public.can_run_duties(s.team_id) or public.is_team_parent(s.team_id))
  order by s.date, coalesce(s.start_time, m.kickoff), s.role
$$;
revoke execute on function public.duty_board(uuid, int) from public, anon;
grant execute on function public.duty_board(uuid, int) to authenticated;

-- "I'll do it". Parents of the team only, while there's room and it hasn't happened yet.
create or replace function public.claim_duty(p_slot uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.duty_slots; taken int; tz text;
begin
  select * into s from public.duty_slots where id = p_slot for update;
  if s.id is null or not public.is_team_parent(s.team_id) then raise exception 'Only parents in this team can take this.'; end if;
  select timezone into tz from public.clubs where id = s.club_id;
  if s.date < (now() at time zone coalesce(tz, 'Australia/Sydney'))::date then raise exception 'That has already happened.'; end if;
  if exists (select 1 from public.duty_signups where slot_id = p_slot and user_id = auth.uid()) then return; end if;
  select count(*) into taken from public.duty_signups where slot_id = p_slot;
  if taken >= s.needed then raise exception 'Someone has just taken that one. Thank you anyway!'; end if;
  insert into public.duty_signups (slot_id, user_id, club_id) values (p_slot, auth.uid(), s.club_id);
end $$;

-- "I can't do it any more". If it's within two days, the team's coaches are told so they can find someone.
create or replace function public.leave_duty(p_slot uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.duty_slots; tz text; who text; tname text;
begin
  select * into s from public.duty_slots where id = p_slot;
  delete from public.duty_signups where slot_id = p_slot and user_id = auth.uid();
  if not found or s.id is null then return; end if;
  select timezone into tz from public.clubs where id = s.club_id;
  if s.date <= (now() at time zone coalesce(tz, 'Australia/Sydney'))::date + 2 then
    select coalesce(nullif(full_name, ''), 'A parent') into who from public.profiles where id = auth.uid();
    select name into tname from public.teams where id = s.team_id;
    insert into public.notifications (user_id, club_id, kind, title, body, url)
    select distinct m.user_id, s.club_id, 'duty', left('Volunteer needed: ' || s.role, 200),
      left(coalesce(who, 'A parent') || ' can''t do ' || s.role || ' for ' || tname || ' on ' || trim(to_char(s.date, 'Dy FMDD Mon')) || ' any more.', 300),
      '/roster'
    from public.member_teams mt join public.memberships m on m.id = mt.membership_id
    where mt.team_id = s.team_id and m.role::text in ('coach', 'assistant');
  end if;
end $$;

-- Staff put a parent on a duty (e.g. someone who said yes in person), or take them off.
create or replace function public.assign_duty(p_slot uuid, p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.duty_slots;
begin
  select * into s from public.duty_slots where id = p_slot;
  if s.id is null or not public.can_run_duties(s.team_id) then raise exception 'Only this team''s coaches can do that.'; end if;
  if not public.is_team_parent(s.team_id, p_user) then raise exception 'They''re not a parent in this team.'; end if;
  insert into public.duty_signups (slot_id, user_id, club_id) values (p_slot, p_user, s.club_id) on conflict do nothing;
end $$;
create or replace function public.unassign_duty(p_slot uuid, p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.duty_slots;
begin
  select * into s from public.duty_slots where id = p_slot;
  if s.id is null or not public.can_run_duties(s.team_id) then raise exception 'Only this team''s coaches can do that.'; end if;
  delete from public.duty_signups where slot_id = p_slot and user_id = p_user;
end $$;

-- Add the same duties to several games at once. Duties a game already has are skipped. Returns how many were added.
create or replace function public.add_duties(p_matches uuid[], p_roles text[], p_needed int default 1, p_note text default '') returns int
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if exists (select 1 from public.matches m where m.id = any(p_matches) and not public.can_run_duties(m.team_id)) then
    raise exception 'Only this team''s coaches can add duties.';
  end if;
  insert into public.duty_slots (club_id, team_id, match_id, date, start_time, role, needed, note)
  select m.club_id, m.team_id, m.id, m.date, null, trim(r), greatest(1, least(coalesce(p_needed, 1), 10)), left(coalesce(p_note, ''), 200)
  from public.matches m cross join unnest(p_roles) r
  where m.id = any(p_matches) and char_length(trim(r)) between 1 and 40
  on conflict (match_id, lower(role)) where match_id is not null do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

-- "Ask for help": tell the team's parents who aren't already on it that a duty is still free. Once a day per duty.
create or replace function public.ask_for_duty(p_slot uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare s public.duty_slots; lbl text; tname text; n int;
begin
  select * into s from public.duty_slots where id = p_slot;
  if s.id is null or not public.can_run_duties(s.team_id) then raise exception 'Only this team''s coaches can do that.'; end if;
  select name into tname from public.teams where id = s.team_id;
  select coalesce(' vs ' || opponent, '') into lbl from public.matches where id = s.match_id;
  insert into public.notifications (user_id, club_id, kind, title, body, url, dedupe)
  select a.user_id, s.club_id, 'duty', left('🙋 Can you help? ' || s.role || ' ' || trim(to_char(s.date, 'Dy FMDD Mon')), 200),
    left(tname || coalesce(lbl, '') || '. Tap to put your name down.', 300), '/roster',
    'dutyask:' || s.id || ':' || current_date
  from public.team_parents(s.team_id) a
  where not exists (select 1 from public.duty_signups d where d.slot_id = s.id and d.user_id = a.user_id)
  on conflict (user_id, dedupe) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

-- Families in a team and how many duties each has done this year (most helpful last, so gaps show first).
create or replace function public.duty_fair_share(p_team uuid) returns table (player text, parents text, done int)
language sql stable security definer set search_path = '' as $$
  select p.full_name,
    coalesce(string_agg(distinct coalesce(nullif(pr.full_name, ''), 'A parent'), ', ') filter (where m.id is not null), ''),
    (select count(*)::int from public.duty_signups d join public.duty_slots s on s.id = d.slot_id
      where s.team_id = p_team and s.date >= date_trunc('year', now())::date
        and d.user_id in (select m2.user_id from public.member_players mp2 join public.memberships m2 on m2.id = mp2.membership_id
                          where mp2.player_id = p.id and m2.role::text = 'parent'))
  from public.players p
  left join public.member_players mp on mp.player_id = p.id
  left join public.memberships m on m.id = mp.membership_id and m.role::text = 'parent'
  left join public.profiles pr on pr.id = m.user_id
  where public.can_run_duties(p_team) and public.player_in_team(p.id, p_team)
  group by p.id, p.full_name
  order by 3, 1
$$;

-- The day before: remind everyone on a duty. Run by the daily job.
create or replace function public.queue_duty_reminders() returns int
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  insert into public.notifications (user_id, club_id, kind, title, body, url, dedupe)
  select d.user_id, s.club_id, 'duty', left('Tomorrow: you''re on ' || s.role, 200),
    left(t.name || coalesce(' vs ' || m.opponent, '') || ', ' || trim(to_char(s.date, 'Dy FMDD Mon'))
      || coalesce(' at ' || nullif(m.venue, ''), '') || coalesce(', ' || lower(trim(to_char(coalesce(s.start_time, m.kickoff), 'FMHH12:MIam'))), '')
      || '. Thank you!', 300),
    '/roster', 'duty:' || s.id || ':' || d.user_id
  from public.duty_signups d
  join public.duty_slots s on s.id = d.slot_id
  join public.teams t on t.id = s.team_id
  join public.clubs c on c.id = s.club_id
  left join public.matches m on m.id = s.match_id
  where s.date = (now() at time zone coalesce(c.timezone, 'Australia/Sydney'))::date + 1
    and coalesce(m.status, 'scheduled') = 'scheduled'
  on conflict (user_id, dedupe) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

revoke execute on function public.claim_duty(uuid), public.leave_duty(uuid), public.assign_duty(uuid, uuid), public.unassign_duty(uuid, uuid),
  public.add_duties(uuid[], text[], int, text), public.ask_for_duty(uuid), public.duty_fair_share(uuid), public.queue_duty_reminders(),
  public.is_team_parent(uuid, uuid), public.can_run_duties(uuid) from public, anon;
grant execute on function public.claim_duty(uuid), public.leave_duty(uuid), public.assign_duty(uuid, uuid), public.unassign_duty(uuid, uuid),
  public.add_duties(uuid[], text[], int, text), public.ask_for_duty(uuid), public.duty_fair_share(uuid),
  public.can_run_duties(uuid) to authenticated;
-- Only used inside the functions above: it can't be used to look up other people.
revoke execute on function public.is_team_parent(uuid, uuid), public.queue_duty_reminders() from authenticated;
grant execute on function public.queue_duty_reminders() to service_role;

notify pgrst, 'reload schema';
