-- Overlap: people only see the chats they're in.
-- * Team chat: only the people in that team (its coaches and assistants, and the families and players linked
--   to its players). Club admins and the "see all teams" permission no longer open every team's chat.
-- * Coaches & staff chat: club admins, head coaches and assistant coaches only (unchanged; never families or players).
-- * Direct messages and group chats: only the people added to them. Club admins no longer read groups
--   they aren't in. (The rule of two still applies: any group with a player must have two adults in it.)
-- Needs update 21. Safe to run more than once.

create or replace function public.chat_can_read(cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.chat_channels c where c.id = cid and public.chat_allowed(c.club_id) and (
      (c.kind = 'team' and public.is_member(c.club_id) and public.in_my_teams(c.team_id))
      or (c.kind = 'staff' and public.is_staff(c.club_id))
      or (c.kind in ('direct', 'group') and exists (select 1 from public.chat_direct_members d where d.channel_id = c.id and d.user_id = auth.uid()))
    )
  )
$$;

-- The chat list: just the chats you can read (which are now only the ones you're in).
-- (Dropped first so this can run again after update 45, which adds a column.)
drop function if exists public.chat_overview(uuid);
create function public.chat_overview(p_club uuid)
returns table (id uuid, kind text, team_id uuid, posting text, name text, last_at timestamptz, last_body text, last_author text, unread int, muted boolean, other_user uuid)
language sql stable security definer set search_path = '' as $$
  select c.id, c.kind, c.team_id, c.posting,
    case c.kind
      when 'team' then (select t.name from public.teams t where t.id = c.team_id)
      when 'staff' then 'Coaches & staff'
      when 'group' then coalesce(c.name, 'Group')
      else (select coalesce(nullif(p.full_name, ''), 'Member') from public.chat_direct_members d join public.profiles p on p.id = d.user_id
            where d.channel_id = c.id and d.user_id <> auth.uid() limit 1)
    end,
    lm.created_at, lm.body, lm.author_name,
    (select count(*)::int from public.chat_messages m where m.channel_id = c.id and m.deleted_at is null
       and m.author_id is distinct from auth.uid() and m.created_at > coalesce(r.last_read_at, '-infinity'::timestamptz)),
    coalesce(r.muted, false),
    case when c.kind = 'direct' then (select d.user_id from public.chat_direct_members d where d.channel_id = c.id and d.user_id <> auth.uid() limit 1) end
  from public.chat_channels c
  left join public.chat_reads r on r.channel_id = c.id and r.user_id = auth.uid()
  left join lateral (
    select m.created_at, case when m.body = '' and m.image_path is not null then '📷 Photo' else m.body end as body, m.author_name
    from public.chat_messages m where m.channel_id = c.id and m.deleted_at is null order by m.created_at desc limit 1
  ) lm on true
  where c.club_id = p_club and public.chat_can_read(c.id)
  order by lm.created_at desc nulls last, c.kind, 5
$$;

do $$ begin
  revoke execute on function public.chat_overview(uuid) from public, anon;
  grant execute on function public.chat_overview(uuid) to authenticated;
end $$;

notify pgrst, 'reload schema';
