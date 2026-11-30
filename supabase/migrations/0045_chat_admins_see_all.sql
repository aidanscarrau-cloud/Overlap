-- Overlap: club admins can see every chat in their club (team chats, the coaches & staff chat, groups and
-- direct messages), for oversight. Everyone else still only sees the chats they're in (update 44).
-- Admins can only post in groups and direct messages they're part of; in others they read only.
-- Needs update 44. Safe to run more than once.

create or replace function public.chat_is_member(cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.chat_channels c where c.id = cid and (
      (c.kind = 'team' and public.in_my_teams(c.team_id))
      or (c.kind = 'staff' and public.is_staff(c.club_id))
      or (c.kind in ('direct', 'group') and exists (select 1 from public.chat_direct_members d where d.channel_id = c.id and d.user_id = auth.uid()))
    )
  )
$$;

create or replace function public.chat_can_read(cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.chat_channels c where c.id = cid and public.chat_allowed(c.club_id) and public.is_member(c.club_id)
      and (public.is_admin(c.club_id) or public.chat_is_member(c.id))
  )
$$;

-- Posting: as before, but an admin can't post into a group or direct message they're not in.
create or replace function public.chat_can_post(cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.chat_can_read(cid) and exists (
    select 1 from public.chat_channels c where c.id = cid
      and (c.posting = 'all' or public.chat_is_moderator(cid))
      and (c.kind not in ('direct', 'group') or public.chat_is_member(cid))
      and public.chat_access_for(c.club_id, auth.uid()) = 'write'
  )
$$;

-- The chat list gains "member" (false when an admin is looking in on someone else's chat). Admins see other
-- people's team chats, groups and direct messages once they have messages, so empty ones don't clutter the list.
drop function if exists public.chat_overview(uuid);
create function public.chat_overview(p_club uuid)
returns table (id uuid, kind text, team_id uuid, posting text, name text, last_at timestamptz, last_body text, last_author text, unread int, muted boolean, other_user uuid, member boolean)
language sql stable security definer set search_path = '' as $$
  select c.id, c.kind, c.team_id, c.posting,
    case c.kind
      when 'team' then (select t.name from public.teams t where t.id = c.team_id)
      when 'staff' then 'Coaches & staff'
      when 'group' then coalesce(c.name, 'Group')
      else case when public.chat_is_member(c.id)
        then (select coalesce(nullif(p.full_name, ''), 'Member') from public.chat_direct_members d join public.profiles p on p.id = d.user_id
              where d.channel_id = c.id and d.user_id <> auth.uid() limit 1)
        else (select string_agg(coalesce(nullif(p.full_name, ''), 'Member'), ' & ' order by p.full_name) from public.chat_direct_members d
              join public.profiles p on p.id = d.user_id where d.channel_id = c.id)
      end
    end,
    lm.created_at, lm.body, lm.author_name,
    case when public.chat_is_member(c.id) then
      (select count(*)::int from public.chat_messages m where m.channel_id = c.id and m.deleted_at is null
         and m.author_id is distinct from auth.uid() and m.created_at > coalesce(r.last_read_at, '-infinity'::timestamptz))
    else 0 end,
    coalesce(r.muted, false),
    case when c.kind = 'direct' and public.chat_is_member(c.id) then (select d.user_id from public.chat_direct_members d where d.channel_id = c.id and d.user_id <> auth.uid() limit 1) end,
    public.chat_is_member(c.id)
  from public.chat_channels c
  left join public.chat_reads r on r.channel_id = c.id and r.user_id = auth.uid()
  left join lateral (
    select m.created_at, case when m.body = '' and m.image_path is not null then '📷 Photo' else m.body end as body, m.author_name
    from public.chat_messages m where m.channel_id = c.id and m.deleted_at is null order by m.created_at desc limit 1
  ) lm on true
  where c.club_id = p_club and public.chat_can_read(c.id)
    and (public.chat_is_member(c.id) or lm.created_at is not null)
  order by lm.created_at desc nulls last, c.kind, 5
$$;
do $$ begin
  revoke execute on function public.chat_overview(uuid) from public, anon;
  grant execute on function public.chat_overview(uuid) to authenticated;
end $$;

notify pgrst, 'reload schema';
