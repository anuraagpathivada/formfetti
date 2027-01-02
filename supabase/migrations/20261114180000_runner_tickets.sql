-- The online Pega runner (Run in Pega, recording as the signed-in user) lives on its own address, apart from the
-- studio, so it has no studio session. The studio gives it a runner ticket instead:
--  * issue_runner_ticket(): a random 256-bit ticket for the signed-in person, valid 12 hours. Only its SHA-256 is
--    stored. The studio passes it to the runner page it opens; the runner's server keeps it in an HttpOnly cookie.
--  * runner_ticket_server(ticket): for the runner's relay. The ticket holder's registered Pega server (null if the
--    ticket is unknown, expired, or the person has no server). Like the studio relay, it reaches only that server.
--  * put_runner_payload / runner_payload(ticket): the design Run in Pega hands to the runner. One per person, readable
--    only with one of that person's tickets.
-- Retiring an inactive person (retire_inactive_users) also drops their tickets and runner design.

create table public.runner_tickets (
  hash bytea primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  expires_at timestamptz not null default now() + interval '12 hours'
);
create index runner_tickets_user on public.runner_tickets (user_id);
alter table public.runner_tickets enable row level security;
revoke all on public.runner_tickets from anon, authenticated;

create table public.runner_payloads (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  at bigint not null,
  payload jsonb not null
);
alter table public.runner_payloads enable row level security;
revoke all on public.runner_payloads from anon, authenticated;

create function public.issue_runner_ticket() returns text language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  ticket text;
begin
  if me is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  if not exists (select 1 from public.pega_servers where user_id = me) then
    raise exception 'Connect to Pega first: Run in Pega uses the Pega server registered for your account.' using errcode = '42501';
  end if;
  delete from public.runner_tickets where user_id = me and expires_at < now();
  -- At most 20 live tickets per person: the oldest go first.
  delete from public.runner_tickets where hash in (
    select hash from public.runner_tickets where user_id = me order by expires_at desc offset 19);
  ticket := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into public.runner_tickets (hash, user_id) values (sha256(convert_to(ticket, 'UTF8')), me);
  update public.profiles set last_active_at = now(), inactive_since = null where id = me and last_active_at < now() - interval '1 hour';
  return ticket;
end $$;

-- The person behind a live ticket (internal).
create function public.runner_ticket_owner(ticket text) returns uuid language sql stable security definer set search_path = '' as $$
  select user_id from public.runner_tickets
   where ticket ~ '^[0-9a-f]{64}$' and hash = sha256(convert_to(ticket, 'UTF8')) and expires_at > now();
$$;

create function public.runner_ticket_server(ticket text) returns text language plpgsql security definer set search_path = '' as $$
declare
  owner uuid := public.runner_ticket_owner(ticket);
  found text;
begin
  if owner is null then return null; end if;
  select origin into found from public.pega_servers where user_id = owner;
  if found is null then return null; end if;
  update public.pega_servers set last_used_at = now() where user_id = owner and last_used_at < now() - interval '1 hour';
  update public.profiles set last_active_at = now(), inactive_since = null where id = owner and last_active_at < now() - interval '1 hour';
  return found;
end $$;

create function public.put_runner_payload(payload jsonb) returns bigint language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  stamp bigint := (extract(epoch from clock_timestamp()) * 1000)::bigint;
begin
  if me is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  if payload is null or jsonb_typeof(payload) <> 'object' then raise exception 'The design must be an object.' using errcode = '22023'; end if;
  if octet_length(payload::text) > 8000000 then raise exception 'This design is too large to send to the runner (8 MB maximum).' using errcode = '22023'; end if;
  insert into public.runner_payloads (user_id, at, payload) values (me, stamp, payload)
    on conflict (user_id) do update set at = excluded.at, payload = excluded.payload;
  return stamp;
end $$;

create function public.runner_payload(ticket text) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('at', p.at, 'payload', p.payload) from public.runner_payloads p
   where p.user_id = public.runner_ticket_owner(ticket);
$$;

-- Nightly job: also drop expired tickets, and the tickets and runner designs of people retired for inactivity.
create or replace function public.retire_inactive_users(days int default 30) returns int language plpgsql security definer set search_path = '' as $$
declare
  retired uuid[];
begin
  if days < 1 then raise exception 'days must be at least 1'; end if;
  delete from public.runner_tickets where expires_at < now();
  select coalesce(array_agg(id), '{}') into retired from public.profiles
   where inactive_since is null and last_active_at < now() - make_interval(days => days);
  if cardinality(retired) = 0 then return 0; end if;
  delete from public.pega_servers where user_id = any (retired);
  delete from public.runner_tickets where user_id = any (retired);
  delete from public.runner_payloads where user_id = any (retired);
  if to_regclass('auth.sessions') is not null then
    execute 'delete from auth.sessions where user_id = any ($1)' using retired; -- refresh tokens go with their sessions
  end if;
  update public.profiles set inactive_since = now() where id = any (retired);
  return cardinality(retired);
end $$;

revoke execute on all functions in schema public from public, anon;
grant execute on function public.issue_runner_ticket(), public.put_runner_payload(jsonb) to authenticated;
grant execute on function public.runner_ticket_server(text), public.runner_payload(text) to anon, authenticated;
revoke execute on function public.runner_ticket_owner(text), public.retire_inactive_users(int) from authenticated;
-- The earlier migrations' grants for signed-in people stay (the blanket revoke above covers public and anon only).
