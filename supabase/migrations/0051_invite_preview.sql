-- Overlap: what an invite link shows before signing in (and in the link preview in WhatsApp or Messages):
-- the club's name, colours and badge, and which team. Only for a valid, unexpired code; nothing about anyone.
-- Safe to run more than once.

create or replace function public.invite_preview(p_code text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'club', c.name, 'logo', c.logo_url, 'primary', c.brand_primary, 'accent', c.brand_accent,
    'team', t.name, 'role', i.role::text)
  from public.invites i
  join public.clubs c on c.id = i.club_id
  left join public.teams t on t.id = i.team_id
  where i.code = upper(trim(left(p_code, 32))) and i.expires_at > now() and i.uses < i.max_uses
$$;
revoke execute on function public.invite_preview(text) from public;
grant execute on function public.invite_preview(text) to anon, authenticated;

notify pgrst, 'reload schema';
