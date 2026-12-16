-- Update 67: a public live link for a match. A coach makes a link anyone can open without signing in
-- (grandparents, the opposition, the club's socials) to follow the score live. It shows the score, the goal
-- times and the scorers only. Junior teams show first name and initial ("Ryan R."), pro teams full names.
-- The coach can turn the link off at any time. Safe to run twice.

-- One link per match, in its own table that nobody reads directly: only the functions below.
create table if not exists public.match_shares (
  match_id uuid primary key references public.matches (id) on delete cascade,
  token text not null unique check (char_length(token) >= 20),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
alter table public.match_shares enable row level security;
revoke all on public.match_shares from public, anon, authenticated;

-- Make (or get) the link's token. Coaches who can run the live score only.
create or replace function public.share_live(p_match uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare m public.matches; t text;
begin
  select * into m from public.matches where id = p_match;
  if m.id is null or not public.can_do(m.team_id, 'matches.edit') then raise exception 'Only this team''s coaches can share the live score.'; end if;
  select token into t from public.match_shares where match_id = p_match;
  if t is not null then return t; end if;
  t := translate(encode(extensions.gen_random_bytes(18), 'base64'), '+/=', '-_');
  insert into public.match_shares (match_id, token) values (p_match, t) on conflict (match_id) do nothing;
  return (select token from public.match_shares where match_id = p_match);
end $$;
revoke execute on function public.share_live(uuid) from public, anon;
grant execute on function public.share_live(uuid) to authenticated;

-- Turn the link off: anyone with the old link sees "not found".
create or replace function public.unshare_live(p_match uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.matches;
begin
  select * into m from public.matches where id = p_match;
  if m.id is null or not public.can_do(m.team_id, 'matches.edit') then raise exception 'Only this team''s coaches can change the live link.'; end if;
  delete from public.match_shares where match_id = p_match;
end $$;
revoke execute on function public.unshare_live(uuid) from public, anon;
grant execute on function public.unshare_live(uuid) to authenticated;

-- Is there a link already (for the coach's screen)?
create or replace function public.live_share_token(p_match uuid) returns text
language sql stable security definer set search_path = '' as $$
  select s.token from public.match_shares s join public.matches m on m.id = s.match_id
  where s.match_id = p_match and public.can_do(m.team_id, 'matches.edit')
$$;
revoke execute on function public.live_share_token(uuid) from public, anon;
grant execute on function public.live_share_token(uuid) to authenticated;

-- What the public page shows. No ids, no line-ups, no photos.
create or replace function public.public_live(p_token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  with m as (
    select m.*, t.name as team_name, public.team_style(m.team_id) = 'pro' as pro
    from public.match_shares s join public.matches m on m.id = s.match_id join public.teams t on t.id = m.team_id
    where p_token is not null and char_length(p_token) >= 20 and s.token = p_token
  ),
  nm as (
    select p.id, case when (select pro from m) then trim(p.full_name)
      else split_part(trim(p.full_name), ' ', 1) || coalesce(' ' || nullif(left(split_part(trim(p.full_name), ' ', 2), 1), '') || '.', '') end as name
    from public.players p
    where p.id in (select e.player_id from public.live_events e where e.match_id = (select id from m)
                   union select e.assist_id from public.live_events e where e.match_id = (select id from m))
  )
  select jsonb_build_object(
    'club', c.name, 'logo', c.logo_url, 'primary', c.brand_primary, 'accent', c.brand_accent,
    'team', m.team_name, 'pro', m.pro, 'opponent', m.opponent, 'home_away', m.home_away, 'venue', m.venue,
    'competition', m.competition, 'round', m.round, 'date', m.date, 'kickoff', m.kickoff,
    'state', m.live_state, 'status', m.status,
    'our', coalesce(m.our_score, (select e.our_score from public.live_events e where e.match_id = m.id order by e.created_at desc limit 1), 0),
    'their', coalesce(m.their_score, (select e.their_score from public.live_events e where e.match_id = m.id order by e.created_at desc limit 1), 0),
    'minute', case when m.live_state = 'live' and m.live_started_at is not null then least(150, floor(extract(epoch from now() - m.live_started_at) / 60)::int + 1) end,
    'events', coalesce((select jsonb_agg(jsonb_build_object('id', md5(e.id::text), 'kind', e.kind, 'minute', e.minute, 'our', e.our_score, 'their', e.their_score,
        'ago', floor(extract(epoch from now() - e.created_at))::int,
        'scorer', (select name from nm where nm.id = e.player_id),
        'assist', (select name from nm where nm.id = e.assist_id)) order by e.created_at desc)
      from public.live_events e where e.match_id = m.id), '[]'::jsonb))
  from m join public.clubs c on c.id = m.club_id
$$;
revoke execute on function public.public_live(text) from public;
grant execute on function public.public_live(text) to anon, authenticated;

-- Tidy-up: a team's style setting (update 66) is for signed-in people only.
revoke execute on function public.team_style(uuid) from public, anon;
grant execute on function public.team_style(uuid) to authenticated;

notify pgrst, 'reload schema';
