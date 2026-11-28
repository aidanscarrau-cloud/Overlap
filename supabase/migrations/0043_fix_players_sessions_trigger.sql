-- Overlap: fix for update 38. Update 38 changed set_club_from_team() to also set updated_at, but players and
-- sessions use that function too and have no updated_at column, so adding or editing a player (including a
-- family accepting a trial offer) and saving a training session failed with
-- 'record "new" has no field "updated_at"'. This puts the shared function back as it was and gives the
-- analysis tables their own. Safe to run more than once.

create or replace function public.set_club_from_team() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  select t.club_id into new.club_id from public.teams t where t.id = new.team_id;
  if new.club_id is null then raise exception 'Team not found'; end if;
  return new;
end $$;

create or replace function public.set_club_from_team_touch() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  select t.club_id into new.club_id from public.teams t where t.id = new.team_id;
  if new.club_id is null then raise exception 'Team not found'; end if;
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists clip_playlists_club on public.clip_playlists;
create trigger clip_playlists_club before insert or update on public.clip_playlists
  for each row execute function public.set_club_from_team_touch();
drop trigger if exists scouting_reports_club on public.scouting_reports;
create trigger scouting_reports_club before insert or update on public.scouting_reports
  for each row execute function public.set_club_from_team_touch();
drop trigger if exists code_windows_club on public.code_windows;
create trigger code_windows_club before insert or update on public.code_windows
  for each row execute function public.set_club_from_team_touch();

notify pgrst, 'reload schema';
