-- Sign-up without emails (user, 2026-11-23): accounts are created with an email address and a password and are ready at
-- once (config.toml [auth.email] enable_confirmations = false). With no confirmation email nobody proves the address is
-- theirs, so sign-up is invite-only again: only addresses on public.signup_allowed (added by the owner in SQL) or invited
-- to a team may create an account. Replaces 20261120100000_open_signup's open hook.
create or replace function public.hook_before_user_created(event jsonb) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  address text := lower(btrim(coalesce(event #>> '{user,email}', '')));
begin
  if address <> '' and (
       exists (select 1 from public.team_invites where email = address and expires_at > now())
    or exists (select 1 from public.signup_allowed where email = address)) then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object('error', jsonb_build_object('http_code', 403,
    'message', 'This studio is invite-only and this email address is not on its sign-up list. Ask the studio''s owner to add it, then create the account again.'));
end $$;
revoke execute on function public.hook_before_user_created(jsonb) from public, anon, authenticated;
do $$
begin
  if exists (select from pg_roles where rolname = 'supabase_auth_admin') then
    grant execute on function public.hook_before_user_created(jsonb) to supabase_auth_admin;
  end if;
end $$;
comment on table public.signup_allowed is 'Addresses that may create an account (with team invites). Kept by the owner in SQL; nothing in the API reads it.';
