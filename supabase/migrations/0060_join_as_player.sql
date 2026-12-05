-- Overlap: a family invite can be used by the player themselves. Invites made by the player import are
-- parent invites, so a player who opened their family's link joined as a "parent of" themselves. Now the join
-- form asks "I'm Cody's parent or guardian / I'm Cody" and the player gets the player role.
-- Needs update 59. Safe to run more than once.

-- Who a family invite is for (first name only), so the join form can ask. Signed-in people only.
create or replace function public.invite_player_name(p_code text) returns text
language sql stable security definer set search_path = '' as $$
  select split_part(p.full_name, ' ', 1)
  from public.invites i join public.players p on p.id = i.player_id
  where i.code = upper(trim(left(p_code, 32))) and i.role::text = 'parent' and i.expires_at > now() and i.uses < i.max_uses
$$;
revoke execute on function public.invite_player_name(text) from public, anon;
grant execute on function public.invite_player_name(text) to authenticated;

-- join_club gains "as": 'player' turns a family invite into the player's own account.
drop function if exists public.join_club_as(uuid, text, text);
drop function if exists public.join_club(text, text);
create or replace function public.join_club(invite_code text, your_name text default null, join_as text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare inv public.invites; mid uuid; mrole public.member_role; pid uuid; pname text; newrole public.member_role;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into inv from public.invites where code = upper(trim(invite_code)) for update;
  if not found then raise exception 'That invite code does not exist. Check it and try again.'; end if;
  if inv.expires_at < now() then raise exception 'That invite code has expired. Ask your club for a new one.'; end if;
  if inv.uses >= inv.max_uses then raise exception 'That invite code has already been used. Ask your club for a new one.'; end if;

  newrole := inv.role;
  if join_as = 'player' and inv.role::text = 'parent' and inv.player_id is not null then
    -- Only one account can be the player.
    if exists (select 1 from public.member_players mp join public.memberships m on m.id = mp.membership_id
               where mp.player_id = inv.player_id and m.role::text = 'player') then
      raise exception 'Someone has already joined as this player. If that''s you, sign in with that account instead.';
    end if;
    newrole := 'player';
  end if;

  select id, role into mid, mrole from public.memberships where club_id = inv.club_id and user_id = auth.uid();
  if mid is not null then
    -- Already in the club: a player or parent can use another player's invite to add that player.
    if (inv.player_id is null and not inv.create_player) or mrole not in ('player', 'parent') then
      raise exception 'You are already a member of this club.';
    end if;
    if inv.player_id is not null and exists (select 1 from public.member_players where membership_id = mid and player_id = inv.player_id) then
      raise exception 'That player is already linked to your account.';
    end if;
  else
    insert into public.profiles (id, full_name) values (auth.uid(), left(coalesce(your_name, ''), 80))
      on conflict (id) do update set full_name = case when excluded.full_name <> '' then excluded.full_name else public.profiles.full_name end;
    insert into public.memberships (club_id, user_id, role) values (inv.club_id, auth.uid(), newrole) returning id into mid;
  end if;

  pid := inv.player_id;
  if pid is null and inv.create_player then
    -- A player is added under their own name; a parent's invite carries the child's name.
    pname := coalesce(
      nullif(trim(inv.new_player_name), ''),
      nullif(trim(your_name), ''),
      (select nullif(full_name, '') from public.profiles where id = auth.uid()),
      'New player'
    );
    insert into public.players (club_id, team_id, full_name) values (inv.club_id, inv.team_id, left(pname, 80)) returning id into pid;
  end if;

  if pid is not null then
    insert into public.member_players (membership_id, player_id, club_id) values (mid, pid, inv.club_id) on conflict do nothing;
  end if;
  if inv.team_id is not null then
    insert into public.member_teams (membership_id, team_id, club_id) values (mid, inv.team_id, inv.club_id) on conflict do nothing;
  end if;
  update public.invites set uses = uses + 1 where code = inv.code;
  return inv.club_id;
end $$;

create or replace function public.join_club_as(p_user uuid, invite_code text, your_name text default null, join_as text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  if p_user is null then raise exception 'Sign in first.'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  return public.join_club(invite_code, your_name, join_as);
end $$;
-- Joining goes through the server (tries are counted there, update 49).
revoke execute on function public.join_club(text, text, text) from public, anon, authenticated;
revoke execute on function public.join_club_as(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.join_club_as(uuid, text, text, text) to service_role;

notify pgrst, 'reload schema';
