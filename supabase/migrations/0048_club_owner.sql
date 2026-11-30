-- Overlap: a club owner. Each club has one owner (the person who set it up, or for existing clubs the
-- earliest admin). The owner is always an admin, nobody else can remove or demote them, and only the owner
-- can hand ownership to someone else in the club (who becomes an admin). Safe to run more than once.

alter table public.clubs add column if not exists owner_id uuid references public.profiles (id) on delete set null;

-- Existing clubs: the earliest admin owns it.
update public.clubs c set owner_id = (
  select m.user_id from public.memberships m where m.club_id = c.id and m.role = 'admin' order by m.created_at, m.id limit 1
) where c.owner_id is null;

-- New clubs: the first admin (the person who creates it) becomes the owner.
create or replace function public.set_first_owner() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.role = 'admin' then
    update public.clubs set owner_id = new.user_id where id = new.club_id and owner_id is null;
  end if;
  return new;
end $$;
drop trigger if exists memberships_first_owner on public.memberships;
create trigger memberships_first_owner after insert on public.memberships for each row execute function public.set_first_owner();

-- The owner can't be demoted or removed (except by the system, e.g. when a whole club is deleted).
create or replace function public.protect_club_owner() returns trigger
language plpgsql security definer set search_path = '' as $$
declare owner uuid;
begin
  if auth.uid() is null then return coalesce(new, old); end if;
  select c.owner_id into owner from public.clubs c where c.id = old.club_id;
  if owner is not null and old.user_id = owner then
    if tg_op = 'DELETE' then
      raise exception 'The club owner can''t be removed. The owner can hand ownership to someone else first (Club page).';
    elsif new.role is distinct from old.role then
      raise exception 'The club owner must stay an admin. The owner can hand ownership to someone else first (Club page).';
    end if;
  end if;
  return coalesce(new, old);
end $$;
drop trigger if exists memberships_protect_owner on public.memberships;
create trigger memberships_protect_owner before update or delete on public.memberships for each row execute function public.protect_club_owner();

-- Only the owner can change who owns the club, and only through transfer_club_ownership().
create or replace function public.keep_club_owner() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- (Setting the first owner of a new club is fine; changing an existing owner needs the hand-over.)
  if old.owner_id is not null and new.owner_id is distinct from old.owner_id and auth.uid() is not null and current_setting('overlap.transfer', true) is distinct from 'on' then
    raise exception 'Use "Hand over ownership" on the Club page to change the club owner.';
  end if;
  return new;
end $$;
drop trigger if exists clubs_keep_owner on public.clubs;
create trigger clubs_keep_owner before update on public.clubs for each row execute function public.keep_club_owner();

create or replace function public.transfer_club_ownership(p_club uuid, p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.clubs; m public.memberships; who text;
begin
  select * into c from public.clubs where id = p_club;
  if c.id is null then raise exception 'Club not found'; end if;
  if c.owner_id is distinct from auth.uid() or not public.is_admin(p_club) then
    raise exception 'Only the club owner can hand over ownership.';
  end if;
  if p_user = auth.uid() then raise exception 'You already own this club.'; end if;
  select * into m from public.memberships where club_id = p_club and user_id = p_user;
  if m.id is null then raise exception 'That person isn''t in this club.'; end if;
  if m.role = 'player' then raise exception 'Ownership can only go to an adult (an admin, coach, assistant or parent).'; end if;
  -- The new owner is always an admin.
  if m.role <> 'admin' then update public.memberships set role = 'admin' where id = m.id; end if;
  perform set_config('overlap.transfer', 'on', true);
  update public.clubs set owner_id = p_user where id = p_club;
  perform set_config('overlap.transfer', 'off', true);
  select coalesce(nullif(full_name, ''), 'The club owner') into who from public.profiles where id = auth.uid();
  insert into public.notifications (user_id, club_id, kind, title, body, url, dedupe)
  values (p_user, p_club, 'announcement', 'You now own ' || c.name, who || ' has handed ownership of ' || c.name || ' on Overlap to you. You''re an admin, and only you can hand it on again.', '/club', 'owner:' || p_club || ':' || now())
  on conflict do nothing;
end $$;
do $$ begin
  revoke execute on function public.transfer_club_ownership(uuid, uuid) from public, anon;
  grant execute on function public.transfer_club_ownership(uuid, uuid) to authenticated;
end $$;

notify pgrst, 'reload schema';
