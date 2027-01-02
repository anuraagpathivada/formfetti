-- Open sign-up (user, 2026-11-20): anyone may create an account with an email address and a password; the address is
-- confirmed by emailed link before the first sign-in (config.toml [auth.email] enable_confirmations). The hook stays as the
-- one place to refuse addresses later (for example a blocked domain); signup_allowed is kept but no longer consulted.
create or replace function public.hook_before_user_created(event jsonb) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  address text := lower(btrim(coalesce(event #>> '{user,email}', '')));
begin
  if address ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object('error', jsonb_build_object('http_code', 400, 'message', 'Enter a valid email address.'));
end $$;
revoke execute on function public.hook_before_user_created(jsonb) from public, anon, authenticated;
do $$
begin
  if exists (select from pg_roles where rolname = 'supabase_auth_admin') then
    grant execute on function public.hook_before_user_created(jsonb) to supabase_auth_admin;
  end if;
end $$;
comment on table public.signup_allowed is 'Unused since 20261120100000_open_signup (sign-up is open). Kept for history.';
