-- Overlap: the live score says how long ago each goal was ("ago" in seconds), so a family opening the app from a
-- "GOAL!" notification gets the goal celebration on their screen. Needs update 63. Safe to run more than once.

create or replace function public.live_feed(p_match uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when not (public.can_view_team(m.team_id) or exists (
      select 1 from public.member_players mp join public.memberships ms on ms.id = mp.membership_id
      where ms.user_id = auth.uid() and public.player_in_team(mp.player_id, m.team_id))) then null
  else jsonb_build_object(
    'state', m.live_state, 'status', m.status, 'our', m.our_score, 'their', m.their_score,
    'minute', case when m.live_state = 'live' and m.live_started_at is not null then least(150, floor(extract(epoch from now() - m.live_started_at) / 60)::int + 1) end,
    'events', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'kind', e.kind, 'minute', e.minute, 'our', e.our_score, 'their', e.their_score,
        'ago', floor(extract(epoch from now() - e.created_at))::int,
        'scorer', (select split_part(full_name, ' ', 1) from public.players where id = e.player_id),
        'assist', (select split_part(full_name, ' ', 1) from public.players where id = e.assist_id)) order by e.created_at desc)
      from public.live_events e where e.match_id = m.id), '[]'::jsonb))
  end
  from public.matches m where m.id = p_match
$$;
revoke execute on function public.live_feed(uuid) from public, anon;
grant execute on function public.live_feed(uuid) to authenticated;

notify pgrst, 'reload schema';
