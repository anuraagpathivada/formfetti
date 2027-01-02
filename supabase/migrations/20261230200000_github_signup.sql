-- Sign-up without an invite, through GitHub (owner, 2026-12-30). GitHub vouches for the address, so nobody can take an
-- account in someone else's name, and the studio still sends no emails.
--   * GitHub: anyone, but only with an address GitHub itself has verified.
--   * Email and password: only an address the owner put on public.signup_allowed (30 days). A team invite no longer opens
--     this door: once anyone may create a team, anyone could invite any address and then register it with a password.
--     Invited people continue with GitHub (or the owner lists them) and still need the team's code to join.
-- Goes together with [auth.email] enable_confirmations = true (config.toml): with confirmations off, Supabase Auth links
-- a GitHub sign-in to an existing account even when GitHub has NOT verified the address (supabase/auth v2.197.0,
-- internal/models/linking.go: `email.Verified || config.Mailer.Autoconfirm`). This hook runs only for new accounts and
-- cannot stop that. Never switch GitHub on while confirmations are off.
-- Limits that matter once anyone can have an account. One row, kept by the owner in SQL; nothing in the API reads it.
--   sign_ups_open   false = no new accounts (existing ones keep working)
--   database_bytes  no new accounts once the whole database is larger than this (the free plan stops at 500 MB)
--   person_bytes    what one person's designs, their versions and their shared prototypes may take together
--   terms_version   the oldest terms a person must have accepted before the database does work for them; the same date as
--                   LEGAL_VERSION in src/cloud.ts (src/cloud.test.ts compares them)
create table public.studio_limits (
  one boolean primary key default true check (one),
  sign_ups_open boolean not null default true,
  database_bytes bigint not null default 350000000,
  person_bytes bigint not null default 50000000,
  terms_version text not null check (terms_version ~ '^\d{4}-\d{2}-\d{2}$')
);
insert into public.studio_limits (terms_version) values ('2026-12-30');
alter table public.studio_limits enable row level security;
revoke all on public.studio_limits from anon, authenticated;

create or replace function public.hook_before_user_created(event jsonb) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  room bigint := (select database_bytes from public.studio_limits);
  address text := lower(btrim(coalesce(event #>> '{user,email}', '')));
  provider text := coalesce(event #>> '{user,app_metadata,provider}', '');
begin
  if not coalesce((select sign_ups_open from public.studio_limits), true) or pg_database_size(current_database()) > coalesce(room, 9223372036854775807) then
    return jsonb_build_object('error', jsonb_build_object('http_code', 403,
      'message', 'Formfetti is not taking new accounts at the moment. You can run it yourself, free: see the documentation.'));
  end if;
  if address <> '' and provider = 'github' then
    if event #> '{user,user_metadata,email_verified}' = 'true'::jsonb then return '{}'::jsonb; end if;
    return jsonb_build_object('error', jsonb_build_object('http_code', 403,
      'message', 'GitHub has not verified your email address yet. Verify it in GitHub (Settings, Emails), then try again.'));
  end if;
  if address <> '' and exists (select 1 from public.signup_allowed where email = address and added_at > now() - interval '30 days') then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object('error', jsonb_build_object('http_code', 403,
    'message', 'New accounts are created with GitHub. This email address is not on the studio''s sign-up list (or its place on the list expired after 30 days).'));
end $$;
revoke execute on function public.hook_before_user_created(jsonb) from public, anon, authenticated;
do $$
begin
  if exists (select from pg_roles where rolname = 'supabase_auth_admin') then
    grant execute on function public.hook_before_user_created(jsonb) to supabase_auth_admin;
  end if;
end $$;
comment on table public.signup_allowed is 'Addresses that may create an account with an email and a password. Kept by the owner in SQL; nothing in the API reads it.';

-- Terms are checked here too, not only in the page: teams, sharing, publishing, the Pega relay's registration, AI and the
-- runner all go through require_active().
create or replace function public.terms_current(person uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.terms_acceptances where user_id = person and version >= (select terms_version from public.studio_limits));
$$;
revoke execute on function public.terms_current(uuid) from public, anon, authenticated;

create or replace function public.require_active() returns uuid language plpgsql stable security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  if exists (select 1 from public.profiles where id = me and disabled_at is not null) then
    raise exception 'This account is disabled. Ask the studio administrator to enable it again.' using errcode = '42501';
  end if;
  if not public.terms_current(me) then
    raise exception 'Accept the current terms of use first: reload the studio.' using errcode = '42501';
  end if;
  return me;
end $$;

-- Runs at sign-in, before the terms are accepted, so it only asks for a live account.
create or replace function public.note_activity() returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  if exists (select 1 from public.profiles where id = auth.uid() and disabled_at is not null) then
    raise exception 'This account is disabled. Ask the studio administrator to enable it again.' using errcode = '42501';
  end if;
  update public.profiles set last_active_at = now(), inactive_since = null
   where id = auth.uid() and (inactive_since is not null or last_active_at < now() - interval '1 hour');
end $$;

-- Only a version that exists: not older than the one in force, not a date to come.
create or replace function public.accept_terms(version text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  if version is null or version !~ '^\d{4}-\d{2}-\d{2}$' or version > to_char(now() + interval '1 day', 'YYYY-MM-DD') then
    raise exception 'Unknown terms version.' using errcode = '22023';
  end if;
  if version < (select terms_version from public.studio_limits) then
    raise exception 'These terms were replaced by newer ones: reload the studio to read and accept them.' using errcode = '22023';
  end if;
  insert into public.terms_acceptances (user_id, version, accepted_at) values (auth.uid(), version, now())
  on conflict (user_id) do update set version = excluded.version, accepted_at = excluded.accepted_at;
  insert into public.terms_acceptance_history (user_id, version, accepted_at) values (auth.uid(), version, now());
end $$;

-- What a person stores (as stored, compressed). Checked before each save that adds something: an edit that does not grow
-- the design still goes through, and so does moving it to the trash.
create or replace function public.stored_bytes(person uuid) returns bigint language sql stable security definer set search_path = '' as $$
  select coalesce((select sum(pg_column_size(data)) from public.items where created_by = person), 0)
       + coalesce((select sum(pg_column_size(data)) from public.item_versions where created_by = person), 0)
       + coalesce((select sum(pg_column_size(data)) from public.prototypes where user_id = person), 0);
$$;
revoke execute on function public.stored_bytes(uuid) from public, anon, authenticated;
create index if not exists items_created_by on public.items (created_by);
create index if not exists item_versions_created_by on public.item_versions (created_by);

create or replace function public.person_budget() returns trigger language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then return new; end if; -- the owner's own maintenance
  if not public.terms_current(me) then
    raise exception 'Accept the current terms of use first: reload the studio.' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and octet_length(new.data::text) <= octet_length(old.data::text) then return new; end if;
  if public.stored_bytes(me) >= (select person_bytes from public.studio_limits) then
    raise exception 'Your designs and their versions fill the space your account has. Delete designs you no longer need and empty the trash first.' using errcode = '54000';
  end if;
  return new;
end $$;
revoke execute on function public.person_budget() from public, anon, authenticated;
create trigger items_budget before insert or update of data on public.items for each row execute function public.person_budget();
create trigger prototypes_budget before insert on public.prototypes for each row execute function public.person_budget();
