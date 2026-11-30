-- Overlap: two-step sign-in. Anyone can add an authenticator app (Google Authenticator, Microsoft
-- Authenticator, 1Password...) to their account; club admins are encouraged to. Once someone has, their
-- account can't see or change any club information until they've entered a code from the app in this
-- sign-in, so a stolen password alone isn't enough. The app asks for the code; this makes the database insist.
-- Safe to run more than once.

-- True unless this person has an authenticator app set up and hasn't entered a code this sign-in.
create or replace function public.mfa_ok() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
    or not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified')
$$;

-- Every club permission check goes through these, so they all require the code once it's set up.
create or replace function public.is_member(c uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.memberships where club_id = c and user_id = auth.uid()) and public.mfa_ok()
$$;

create or replace function public.is_admin(c uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.memberships where club_id = c and user_id = auth.uid() and role = 'admin') and public.mfa_ok()
$$;

create or replace function public.is_staff(c uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.memberships where club_id = c and user_id = auth.uid() and role::text in ('admin', 'coach', 'assistant')) and public.mfa_ok()
$$;

create or replace function public.has_perm(c uuid, p text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.mfa_ok() and coalesce((
    select case
      when m.role = 'admin' then true
      else coalesce(
        (select rp.allowed from public.role_permissions rp where rp.club_id = c and rp.role = m.role and rp.perm = p),
        public.default_perm(m.role, p))
    end
    from public.memberships m where m.club_id = c and m.user_id = auth.uid()
  ), false)
$$;

create or replace function public.in_my_teams(t uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.mfa_ok() and (exists (
    select 1 from public.member_teams mt join public.memberships m on m.id = mt.membership_id
    where m.user_id = auth.uid() and mt.team_id = t
  ) or exists (
    select 1 from public.member_players mp
      join public.memberships m on m.id = mp.membership_id
      join public.players p on p.id = mp.player_id
    where m.user_id = auth.uid() and p.team_id = t
  ) or exists (
    select 1 from public.member_players mp
      join public.memberships m on m.id = mp.membership_id
      join public.player_teams pt on pt.player_id = mp.player_id
    where m.user_id = auth.uid() and pt.team_id = t
  ))
$$;

notify pgrst, 'reload schema';
