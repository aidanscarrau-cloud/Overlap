-- Overlap: when someone is removed from a club (or leaves), they're also taken out of every group chat and
-- private conversation in that club, so nobody keeps seeing them in member lists or their chat list.
-- Their private conversations in the club are deleted (the other person can't reply to someone who's gone).
-- Messages they sent in team and group chats stay, as the club's record. Safe to run more than once.

create or replace function public.cleanup_removed_member() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Private conversations (in this club) that included them.
  delete from public.chat_channels c
  where c.club_id = old.club_id and c.kind = 'direct'
    and exists (select 1 from public.chat_direct_members d where d.channel_id = c.id and d.user_id = old.user_id);
  -- Group chats (in this club): out of the member list.
  delete from public.chat_direct_members d
  using public.chat_channels c
  where c.id = d.channel_id and c.club_id = old.club_id and d.user_id = old.user_id;
  -- Their notifications from this club.
  delete from public.notifications n where n.user_id = old.user_id and n.club_id = old.club_id;
  return old;
end $$;

drop trigger if exists memberships_cleanup on public.memberships;
create trigger memberships_cleanup after delete on public.memberships
  for each row execute function public.cleanup_removed_member();

-- People already removed before this update: tidy them out of chats now.
delete from public.chat_channels c
where c.kind = 'direct'
  and exists (
    select 1 from public.chat_direct_members d
    where d.channel_id = c.id
      and not exists (select 1 from public.memberships m where m.club_id = c.club_id and m.user_id = d.user_id)
  );
delete from public.chat_direct_members d
using public.chat_channels c
where c.id = d.channel_id
  and not exists (select 1 from public.memberships m where m.club_id = c.club_id and m.user_id = d.user_id);

notify pgrst, 'reload schema';
