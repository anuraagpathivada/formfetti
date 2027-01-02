-- Deleting an account is a soft delete: nothing is removed. disable_my_account() marks the profile disabled, bans the
-- sign-in (Supabase refuses sign-in for auth.users.banned_until in the future) and signs the person out everywhere.
-- From then on the access helpers treat the person as a member of nothing, so even a sign-in token that has not
-- expired yet reads and writes nothing; the Pega relay, runner tickets and AI keys stop working for them too.
-- Their designs, flows, versions, teams and Pega/AI settings all stay. The administrator can enable the account again:
--   select public.enable_account('person@example.com');   -- SQL editor only (not callable through the API)

alter table public.profiles add column disabled_at timestamptz;

-- Access helpers used by every row-level security policy and team function: a disabled person belongs to no team.
create or replace function public.my_role(team uuid) returns public.team_role
language sql stable security definer set search_path = '' as $$
  select m.role from public.team_members m join public.profiles p on p.id = m.user_id
   where m.team_id = team and m.user_id = (select auth.uid()) and p.disabled_at is null
$$;
create or replace function public.is_member(team uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.team_members m join public.profiles p on p.id = m.user_id
                  where m.team_id = team and m.user_id = (select auth.uid()) and p.disabled_at is null)
$$;

create function public.account_disabled(person uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select disabled_at is not null from public.profiles where id = person), false)
$$;

-- The Pega relay, the runner and AI assist refuse disabled accounts.
create or replace function public.pega_server_for_proxy() returns text language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  found text;
begin
  if me is null or public.account_disabled(me) then return null; end if;
  select origin into found from public.pega_servers where user_id = me;
  if found is null then return null; end if;
  update public.pega_servers set last_used_at = now() where user_id = me and last_used_at < now() - interval '1 hour';
  update public.profiles set last_active_at = now(), inactive_since = null where id = me and last_active_at < now() - interval '1 hour';
  return found;
end $$;

create or replace function public.runner_ticket_owner(ticket text) returns uuid language sql stable security definer set search_path = '' as $$
  select t.user_id from public.runner_tickets t join public.profiles p on p.id = t.user_id
   where ticket ~ '^[0-9a-f]{64}$' and t.hash = sha256(convert_to(ticket, 'UTF8')) and t.expires_at > now() and p.disabled_at is null;
$$;

create or replace function public.my_ai_key() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('ciphertext', k.ciphertext, 'hint', k.hint, 'savedAt', k.saved_at)
    from public.ai_keys k join public.profiles p on p.id = k.user_id
   where k.user_id = auth.uid() and p.disabled_at is null;
$$;

-- What the studio asks after sign-in.
create function public.my_account() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('disabled', disabled_at is not null, 'disabledAt', disabled_at) from public.profiles where id = auth.uid();
$$;

create function public.disable_my_account() returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  update public.profiles set disabled_at = coalesce(disabled_at, now()) where id = me;
  delete from public.runner_tickets where user_id = me;                 -- open runner windows stop at once
  if to_regclass('auth.users') is not null and exists (select 1 from information_schema.columns where table_schema = 'auth' and table_name = 'users' and column_name = 'banned_until') then
    execute 'update auth.users set banned_until = now() + interval ''100 years'' where id = $1' using me;  -- Supabase refuses sign-in (a date: Supabase's sign-in cannot read 'infinity')
  end if;
  if to_regclass('auth.sessions') is not null then
    execute 'delete from auth.sessions where user_id = $1' using me;  -- signed out everywhere (refresh tokens go too)
  end if;
end $$;

-- Administrator only (SQL editor): enable a disabled account again. Its data was never touched.
create function public.enable_account(address text) returns boolean language plpgsql security definer set search_path = '' as $$
declare person uuid;
begin
  select id into person from public.profiles where lower(email) = lower(btrim(address));
  if person is null then return false; end if;
  update public.profiles set disabled_at = null, last_active_at = now(), inactive_since = null where id = person;
  if exists (select 1 from information_schema.columns where table_schema = 'auth' and table_name = 'users' and column_name = 'banned_until') then
    execute 'update auth.users set banned_until = null where id = $1' using person;
  end if;
  return true;
end $$;

revoke execute on function public.account_disabled(uuid), public.enable_account(text), public.my_account(), public.disable_my_account() from public, anon;
revoke execute on function public.account_disabled(uuid), public.enable_account(text) from authenticated;
grant execute on function public.my_account(), public.disable_my_account() to authenticated;
