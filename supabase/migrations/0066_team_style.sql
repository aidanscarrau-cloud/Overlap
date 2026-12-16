-- Overlap: a style per team. "junior" keeps the celebrations, sparks and friendly wording; "pro" (NPL, seniors) is
-- a professional match-centre feel: no confetti, broadcast-style goal banners, ratings on player cards, and
-- "Highlight" instead of a star. Left empty, it follows the age group: U13 and younger are junior; U14 and older,
-- and senior/open/NPL teams, are pro. Needs update 65. Safe to run more than once.

alter table public.teams add column if not exists style text check (style is null or style in ('junior', 'pro'));
grant select (style), update (style) on public.teams to authenticated;

create or replace function public.team_style(p_team uuid) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(t.style,
    case
      when t.age_group ~* '(senior|open|men|women|first|reserve|npl|premier|adult|over)' then 'pro'
      when substring(t.age_group from '(\d+)') is not null and substring(t.age_group from '(\d+)')::int >= 14 then 'pro'
      else 'junior'
    end)
  from public.teams t where t.id = p_team
$$;
grant execute on function public.team_style(uuid) to authenticated;

-- Pro teams' highlights: "Highlight: Smith scored twice" (no star).
create or replace function public.notify_moment(m public.moments) returns void
language sql security definer set search_path = '' as $$
  insert into public.notifications (user_id, club_id, kind, title, body, url, dedupe)
  select distinct mem.user_id, m.club_id, 'moment',
    left(case when public.team_style((select team_id from public.players where id = m.player_id)) = 'pro' then 'Highlight: ' else '⭐ ' end || m.headline, 200),
    left(m.detail, 300), '/home?moment=' || m.id, 'moment:' || m.id
  from public.member_players mp join public.memberships mem on mem.id = mp.membership_id
  where mp.player_id = m.player_id
  on conflict (user_id, dedupe) do update set title = excluded.title, body = excluded.body
$$;
revoke execute on function public.notify_moment(public.moments) from public, anon, authenticated;

notify pgrst, 'reload schema';
