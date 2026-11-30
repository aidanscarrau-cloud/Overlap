-- Overlap: limits against spam and code-guessing, kept in the database so they work however many servers run
-- the website. The website's server counts each try first (saved on its own, so failed tries count too), then
-- does the work. Public trial sign-ups and joining with an invite code now only go through the server, so the
-- limits can't be skipped by calling the database directly. Needs updates 29 and 11. Safe to run more than once.

create table if not exists public.rate_limits (
  key text not null check (char_length(key) <= 200),
  window_start timestamptz not null,
  hits int not null default 0,
  primary key (key, window_start)
);
alter table public.rate_limits enable row level security;  -- no policies: only rate_limit_hit() touches it
revoke all on public.rate_limits from anon, authenticated;

-- Count one try for `key`; true while it's within `p_max` per `p_seconds`.
create or replace function public.rate_limit_hit(p_key text, p_max int, p_seconds int) returns boolean
language plpgsql security definer set search_path = '' as $$
declare w timestamptz := to_timestamp(floor(extract(epoch from now()) / p_seconds) * p_seconds); n int;
begin
  insert into public.rate_limits (key, window_start, hits) values (left(p_key, 200), w, 1)
  on conflict (key, window_start) do update set hits = public.rate_limits.hits + 1
  returning hits into n;
  if random() < 0.02 then delete from public.rate_limits where window_start < now() - interval '2 days'; end if;
  return n <= p_max;
end $$;
revoke execute on function public.rate_limit_hit(text, int, int) from public, anon, authenticated;
grant execute on function public.rate_limit_hit(text, int, int) to service_role;

-- Public trial sign-up: server only.
revoke execute on function public.submit_trial_eoi(text, jsonb) from public, anon, authenticated;
grant execute on function public.submit_trial_eoi(text, jsonb) to service_role;

-- Joining with a code: the server checks who's signed in, counts the try, then joins them as that person.
create or replace function public.join_club_as(p_user uuid, invite_code text, your_name text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  if p_user is null then raise exception 'Sign in first.'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  return public.join_club(invite_code, your_name);
end $$;
revoke execute on function public.join_club_as(uuid, text, text) from public, anon, authenticated;
grant execute on function public.join_club_as(uuid, text, text) to service_role;
revoke execute on function public.join_club(text, text) from public, anon, authenticated;

notify pgrst, 'reload schema';
