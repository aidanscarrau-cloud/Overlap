-- Overlap: who the club can reach, for the members health check. For each member: whether they have phone
-- notifications on any device, and whether they get emails. Admins see everyone; coaches see their teams'
-- families. Needs update 60. Safe to run more than once.

create or replace function public.club_reach(p_club uuid)
returns table (user_id uuid, has_push boolean, email text)
language sql stable security definer set search_path = '' as $$
  select m.user_id,
    exists (select 1 from public.push_subscriptions s where s.user_id = m.user_id),
    coalesce((select np.email from public.notification_prefs np where np.user_id = m.user_id), 'always')
  from public.memberships m
  where m.club_id = p_club
    and (public.is_admin(p_club)
      or (public.is_staff(p_club) and exists (
        select 1 from public.member_players mp join public.players p on p.id = mp.player_id
        where mp.membership_id = m.id and exists (
          select 1 from public.member_teams mt join public.memberships me on me.id = mt.membership_id
          where me.user_id = auth.uid() and me.club_id = p_club and public.player_in_team(p.id, mt.team_id)))))
$$;
revoke execute on function public.club_reach(uuid) from public, anon;
grant execute on function public.club_reach(uuid) to authenticated;

notify pgrst, 'reload schema';
