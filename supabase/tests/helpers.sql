-- Test helpers: create people, act as one of them, assert on queries run with their rights.
create schema tests;
grant usage on schema tests to anon, authenticated;
create table tests.ids (name text primary key, id uuid not null);
grant select on tests.ids to anon, authenticated;

create function tests.person(email text) returns uuid language plpgsql as $$
declare created uuid;
begin
  insert into auth.users (email) values (email) returning id into created;
  insert into tests.ids values (split_part(email, '@', 1), created);
  -- People in the tests have accepted the terms (terms.test.sql takes that away again).
  insert into public.terms_acceptances (user_id, version) select created, terms_version from public.studio_limits;
  return created;
end $$;

create function tests.id(who text) returns uuid language sql stable as $$ select id from tests.ids where name = who $$;

-- Act as a signed-in person (follow with: set role authenticated) or as a signed-out visitor (claims = null).
create function tests.act_as(who text) returns void language sql as $$
  select set_config('request.jwt.claims', case when who is null then '' else json_build_object('sub', tests.id(who), 'role', 'authenticated')::text end, false)
$$;

-- Runs `query` as the current role and fails unless it raises an error whose message contains `needle`.
create function tests.fails(query text, needle text default '') returns void language plpgsql as $$
begin
  execute query;
  raise exception 'expected an error (%), but it ran: %', needle, query;
exception when others then
  if sqlerrm like 'expected an error%' then raise; end if;
  if position(lower(needle) in lower(sqlerrm)) = 0 then raise exception 'wrong error for %: %', query, sqlerrm; end if;
end $$;

-- Fails unless `query` (a select) returns exactly `expected` rows for the current role.
create function tests.rows(query text, expected int, what text) returns void language plpgsql as $$
declare n int;
begin
  execute 'select count(*) from (' || query || ') q' into n;
  if n <> expected then raise exception '%: expected % rows, got %', what, expected, n; end if;
end $$;

grant execute on all functions in schema tests to anon, authenticated;

-- Invites need a code (20261204100000_invite_codes): tests.invite keeps the code the owner got, tests.code reads it.
create table tests.codes (email text primary key, code text not null);
grant select, insert, update on tests.codes to authenticated;
create function tests.invite(team uuid, email text, role public.team_role) returns void language sql as $$
  insert into tests.codes values (lower(btrim(email)), public.invite_member(team, email, role))
  on conflict (email) do update set code = excluded.code
$$;
create function tests.code(email text) returns text language sql stable as $$ select code from tests.codes where email = lower(btrim($1)) $$;
grant execute on all functions in schema tests to anon, authenticated;
