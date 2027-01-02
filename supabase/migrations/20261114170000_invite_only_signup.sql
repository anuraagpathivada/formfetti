-- Invite-only sign-up: a new account can be created only for an email address with a pending team invite, or one on
-- signup_allowed (kept by the project owner in SQL; nothing in the API can read or change it). Existing accounts sign
-- in as before. Supabase calls hook_before_user_created before creating any user (config.toml [auth.hook.before_user_created]).

create table public.signup_allowed (
  email text primary key check (email = lower(btrim(email)) and email like '%_@_%'),
  note text,
  added_at timestamptz not null default now()
);
alter table public.signup_allowed enable row level security; -- no policies: the API sees nothing
revoke all on public.signup_allowed from anon, authenticated;

create function public.hook_before_user_created(event jsonb) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  address text := lower(btrim(coalesce(event #>> '{user,email}', '')));
begin
  if address <> '' and (
       exists (select 1 from public.team_invites where email = address and expires_at > now())
    or exists (select 1 from public.signup_allowed where email = address)) then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object('error', jsonb_build_object('http_code', 403,
    'message', 'This studio is invite-only. Ask a team owner to invite your email address, then request a sign-in link again.'));
end $$;

revoke execute on function public.hook_before_user_created(jsonb) from public, anon, authenticated;
do $$
begin
  if exists (select from pg_roles where rolname = 'supabase_auth_admin') then
    grant execute on function public.hook_before_user_created(jsonb) to supabase_auth_admin;
  end if;
end $$;
