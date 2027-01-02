-- A minimal stand-in for what Supabase provides, so the migrations and their isolation tests run on plain Postgres
-- (locally and in CI) without Docker. Mirrors Supabase: the anon/authenticated/service_role roles, auth.users,
-- auth.uid() / auth.jwt() reading the request.jwt.claims setting that PostgREST sets per request.
do $$ begin
  if not exists (select from pg_roles where rolname = 'anon') then create role anon nologin noinherit; end if;
  if not exists (select from pg_roles where rolname = 'authenticated') then create role authenticated nologin noinherit; end if;
  if not exists (select from pg_roles where rolname = 'service_role') then create role service_role nologin noinherit bypassrls; end if;
end $$;
create schema auth;
grant usage on schema auth to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;
create table auth.users (
  id uuid primary key default gen_random_uuid(),
  email text unique,
  email_confirmed_at timestamptz default now(),
  created_at timestamptz default now(),
  banned_until timestamptz,
  last_sign_in_at timestamptz,
  raw_app_meta_data jsonb default '{}'
);
create function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
$$;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(auth.jwt() ->> 'sub', '')::uuid
$$;
-- Supabase's default: API roles get table privileges in public (row-level security does the filtering).
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
-- Sign-in sessions (Supabase keeps refresh tokens per session; deleting a session signs that device out).
create table auth.sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz default now()
);
