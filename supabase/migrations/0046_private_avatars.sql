-- Overlap: profile pictures become private. Before, anyone with a picture's exact web address could open it.
-- Now only people who share a club with the person (and the person themselves) can, through short-lived
-- signed links the app makes. Uploading, changing and removing your own picture work as before.
-- Needs update 32. Safe to run more than once.

update storage.buckets set public = false where id = 'avatars';

-- Do I share a club with this person? (Runs with the database's rights, so it works whatever I may read myself.)
create or replace function public.shares_club_with(p_user text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.memberships me join public.memberships them on them.club_id = me.club_id
    where me.user_id = auth.uid() and them.user_id::text = p_user
  )
$$;
revoke execute on function public.shares_club_with(text) from public, anon;
grant execute on function public.shares_club_with(text) to authenticated;

drop policy if exists avatars_club_read on storage.objects;
create policy avatars_club_read on storage.objects for select to authenticated
  using (
    bucket_id = 'avatars' and (
      split_part(name, '/', 1) = auth.uid()::text
      or public.shares_club_with(split_part(name, '/', 1))
    )
  );

notify pgrst, 'reload schema';
