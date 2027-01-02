-- Each person's own Pega server for the hosted /pega proxy, and retiring accounts nobody has used for 30 days.
--  * pega_servers: one https server per person. Connecting from the hosted studio registers it (replacing the previous
--    one). The proxy forwards a person's calls only to their own server (server/pega-function.ts asks
--    pega_server_for_proxy with that person's session), so nobody can use the proxy to reach anything else.
--  * profiles.last_active_at: noted when the studio opens (note_activity) and when the proxy is used, at most hourly.
--  * retire_inactive_users(days): for people inactive that long, removes their Pega server, signs them out everywhere
--    and marks them inactive. Their designs stay. Signing in again with an email link makes them active again, and
--    connecting to Pega registers the server again. Runs nightly with pg_cron where available.

alter table public.profiles
  add column last_active_at timestamptz not null default now(),
  add column inactive_since timestamptz;

create table public.pega_servers (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  origin text not null check (length(origin) <= 260 and origin ~ '^https://[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$'),
  added_at timestamptz not null default now(),
  last_used_at timestamptz not null default now()
);
alter table public.pega_servers enable row level security;
create policy pega_servers_read_own on public.pega_servers for select to authenticated using (user_id = auth.uid());
revoke all on public.pega_servers from anon, authenticated;
grant select on public.pega_servers to authenticated;

-- The origin of a Pega server URL: https, a public host name (no IP addresses, no internal names), no user, port,
-- query or path other than "/". Returns null when the URL is not acceptable.
create function public.pega_origin(url text) returns text language plpgsql immutable set search_path = '' as $$
declare
  parts text[];
  host text;
begin
  parts := regexp_match(lower(btrim(coalesce(url, ''))), '^https://([a-z0-9.-]+)(:443)?/?$');
  if parts is null then return null; end if;
  host := rtrim(parts[1], '.');
  if host !~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$' or length(host) > 253 then return null; end if;
  if host ~ '^[0-9.]+$' then return null; end if;                                   -- IP addresses
  if host ~ '(^|\.)(localhost|local|internal|intranet|lan|home|corp|localdomain|test|invalid|example)$' then return null; end if;
  if host ~ '(^|\.)(nip\.io|sslip\.io|xip\.io|localtest\.me|lvh\.me)$' then return null; end if; -- names that point at private addresses
  return 'https://' || host;
end $$;

-- Registers (or replaces) the caller's Pega server and marks them active. Returns {origin, replaced}.
create function public.register_pega_server(url text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  wanted text := public.pega_origin(url);
  previous text;
begin
  if me is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  if wanted is null then
    raise exception 'Use the https address of your Pega server, like https://pega.example.com (no IP addresses, ports or internal names).' using errcode = '22023';
  end if;
  select origin into previous from public.pega_servers where user_id = me;
  insert into public.pega_servers (user_id, origin) values (me, wanted)
    on conflict (user_id) do update set origin = excluded.origin, added_at = case when public.pega_servers.origin = excluded.origin then public.pega_servers.added_at else now() end, last_used_at = now();
  update public.profiles set last_active_at = now(), inactive_since = null where id = me;
  return jsonb_build_object('origin', wanted, 'replaced', case when previous is distinct from wanted then previous end);
end $$;

-- Removes the caller's Pega server (the proxy then refuses their calls until they connect again).
create function public.forget_pega_server() returns void language sql security definer set search_path = '' as $$
  delete from public.pega_servers where user_id = auth.uid();
$$;

-- The studio calls this when it opens: the caller is active (written at most once an hour).
create function public.note_activity() returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return; end if;
  update public.profiles set last_active_at = now(), inactive_since = null
   where id = auth.uid() and (inactive_since is not null or last_active_at < now() - interval '1 hour');
end $$;

-- For the hosted proxy, called with the person's own session: their registered server (null if none), noting use.
create function public.pega_server_for_proxy() returns text language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  found text;
begin
  if me is null then return null; end if;
  select origin into found from public.pega_servers where user_id = me;
  if found is null then return null; end if;
  update public.pega_servers set last_used_at = now() where user_id = me and last_used_at < now() - interval '1 hour';
  update public.profiles set last_active_at = now(), inactive_since = null where id = me and last_active_at < now() - interval '1 hour';
  return found;
end $$;

-- Nightly: people inactive for `days` lose their Pega server and every sign-in session. Not callable through the API.
create function public.retire_inactive_users(days int default 30) returns int language plpgsql security definer set search_path = '' as $$
declare
  retired uuid[];
begin
  if days < 1 then raise exception 'days must be at least 1'; end if;
  select coalesce(array_agg(id), '{}') into retired from public.profiles
   where inactive_since is null and last_active_at < now() - make_interval(days => days);
  if cardinality(retired) = 0 then return 0; end if;
  delete from public.pega_servers where user_id = any (retired);
  if to_regclass('auth.sessions') is not null then
    execute 'delete from auth.sessions where user_id = any ($1)' using retired; -- refresh tokens go with their sessions
  end if;
  update public.profiles set inactive_since = now() where id = any (retired);
  return cardinality(retired);
end $$;

revoke execute on all functions in schema public from public, anon;
grant execute on function public.register_pega_server(text), public.forget_pega_server(), public.note_activity(),
  public.pega_server_for_proxy() to authenticated;
revoke execute on function public.retire_inactive_users(int), public.pega_origin(text) from authenticated;

-- Nightly at 03:17 UTC where pg_cron exists (Supabase); plain Postgres (tests, CI) has no scheduler.
do $$
begin
  if exists (select from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('retire-inactive-users', '17 3 * * *', 'select public.retire_inactive_users(30)');
  end if;
end $$;
