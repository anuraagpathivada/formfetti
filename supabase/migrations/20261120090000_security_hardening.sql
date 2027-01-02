-- Security hardening after the 2026-11-20 review of the database. In one place:
--  1. Storage limits, so one account cannot fill the database: live items per space (2000, plus 2000 in the trash),
--     named versions per item (100), prototype links per person (100 rows counting revoked and expired ones; still at
--     most 50 live), teams a person creates (20), pending invites per team (50). The nightly job also clears revoked
--     and expired prototype links, trash older than 30 days, reports older than 12 months and old rate-limit rows.
--  2. Team names are unique per creator, not across the whole studio (a global index told anyone which names exist).
--  3. profiles.email follows auth.users.email and is unique; the administrator's functions find people in auth.users.
--  4. my_email() only answers for a confirmed address, so only confirmed addresses can accept invites.
--  5. require_active(): every function a signed-in person calls refuses a disabled account first.
--  6. Teammates read only id, email and display name of each other's profiles (not activity or disabled dates).
--  7. Invites sent by an owner who is removed, leaves or stops being owner are withdrawn, and accepting checks that the
--     person who sent the invite is still an active owner.
--  8. The Pega relay address can change at most 10 times a day per person.
--  9. take_rate_limit(bucket, max_hits, window_seconds): a database rate limit for the server functions, per person.

-- 5. One check for "signed in and not disabled" ------------------------------------------------------------------
create function public.require_active() returns uuid language plpgsql stable security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  if exists (select 1 from public.profiles where id = me and disabled_at is not null) then
    raise exception 'This account is disabled. Ask the studio administrator to enable it again.' using errcode = '42501';
  end if;
  return me;
end $$;

-- 9. Rate limits kept in the database (serverless memory forgets them between instances) --------------------------
-- One row per person, bucket and fixed time window. Buckets starting with "db:" are reserved for this database's own
-- limits (a person cannot reset or fill them through take_rate_limit).
create table public.rate_limits (
  user_id uuid not null references public.profiles (id) on delete cascade,
  bucket text not null check (bucket ~ '^[a-z0-9][a-z0-9:._-]{0,63}$'),
  window_seconds int not null check (window_seconds between 1 and 604800),
  window_start timestamptz not null,
  hits int not null default 0,
  primary key (user_id, bucket, window_seconds, window_start)
);
create index rate_limits_expiry on public.rate_limits (user_id, window_start);
alter table public.rate_limits enable row level security; -- no policies: only the functions below touch it
revoke all on public.rate_limits from anon, authenticated;

-- Internal: counts one hit for `person` and answers whether it is within `max_hits` for the current window.
create function public.rate_limit_hit(person uuid, bucket text, max_hits int, window_seconds int) returns boolean
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  start timestamptz := to_timestamp(floor(extract(epoch from now()) / window_seconds) * window_seconds);
  n int;
begin
  -- Old windows of this person go first; a person keeps at most 100 live windows (buckets are chosen by the caller).
  delete from public.rate_limits r where r.user_id = person and r.window_start + make_interval(secs => r.window_seconds) <= now();
  if not exists (select 1 from public.rate_limits r where r.user_id = person and r.bucket = rate_limit_hit.bucket
                   and r.window_seconds = rate_limit_hit.window_seconds and r.window_start = start)
     and (select count(*) from public.rate_limits r where r.user_id = person) >= 100 then
    return false;
  end if;
  insert into public.rate_limits as r (user_id, bucket, window_seconds, window_start, hits)
  values (person, bucket, window_seconds, start, 1)
  on conflict (user_id, bucket, window_seconds, window_start) do update set hits = r.hits + 1
  returning r.hits into n;
  return n <= max_hits;
end $$;

-- For the server functions (publish, AI), called with the person's own session: true = go ahead, false = too many.
create function public.take_rate_limit(bucket text, max_hits int, window_seconds int) returns boolean
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.require_active();
begin
  if bucket is null or bucket !~ '^[a-z0-9][a-z0-9:._-]{0,63}$' or bucket like 'db:%' then
    raise exception 'Unknown rate limit.' using errcode = '22023';
  end if;
  if max_hits is null or max_hits not between 1 and 100000 or window_seconds is null or window_seconds not between 1 and 604800 then
    raise exception 'A rate limit allows 1 to 100000 hits in 1 second to 7 days.' using errcode = '22023';
  end if;
  return public.rate_limit_hit(me, bucket, max_hits, window_seconds);
end $$;

-- 4. Only a confirmed address counts (invites are matched by it) ---------------------------------------------------
create or replace function public.my_email() returns text
language sql stable security definer set search_path = '' as $$
  select lower(u.email) from auth.users u where u.id = (select auth.uid()) and u.email_confirmed_at is not null
$$;

-- 3. profiles.email follows the sign-in address and is unique ------------------------------------------------------
-- Bring every copy up to date first, then clear the copy on any later account that shares an address (only possible
-- with accounts from different sign-in providers), so the unique index can be added without failing.
update public.profiles p set email = lower(coalesce(u.email, '')) from auth.users u
 where u.id = p.id and p.email is distinct from lower(coalesce(u.email, ''));
do $$
declare cleared int;
begin
  with ranked as (
    select id, row_number() over (partition by lower(email) order by created_at, id) as n from public.profiles where email <> ''
  )
  update public.profiles p set email = '' from ranked r where r.id = p.id and r.n > 1;
  get diagnostics cleared = row_count;
  if cleared > 0 then raise notice 'Cleared the profile email of % account(s) sharing an address with an older account.', cleared; end if;
end $$;
create unique index profiles_unique_email on public.profiles (lower(email)) where email <> '';

create function public.handle_user_email_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set email = lower(coalesce(new.email, '')) where id = new.id;
  return null;
exception when unique_violation then
  raise exception 'Another account already uses this email address.' using errcode = '23505';
end $$;
create trigger on_auth_user_email_changed after update of email on auth.users
  for each row when (old.email is distinct from new.email) execute function public.handle_user_email_change();
revoke execute on function public.handle_user_email_change() from public, anon, authenticated;

-- The administrator's functions find the person by their sign-in address.
create or replace function public.enable_account(address text) returns boolean language plpgsql security definer set search_path = '' as $$
declare person uuid;
begin
  if (select count(*) from auth.users where lower(email) = lower(btrim(address))) > 1 then
    raise exception 'More than one account uses that address: enable it by id in profiles.' using errcode = '21000';
  end if;
  select id into person from auth.users where lower(email) = lower(btrim(address));
  if person is null then return false; end if;
  update public.profiles set disabled_at = null, last_active_at = now(), inactive_since = null where id = person;
  if exists (select 1 from information_schema.columns where table_schema = 'auth' and table_name = 'users' and column_name = 'banned_until') then
    execute 'update auth.users set banned_until = null where id = $1' using person;
  end if;
  return true;
end $$;

create or replace function public.erase_account(address text, confirm text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  person uuid;
  heir uuid;
  team record;
  handed jsonb := '[]'::jsonb;
  removed_teams int := 0;
  personal_items int := 0;
  new_name text;
  n int;
begin
  if lower(btrim(coalesce(address, ''))) <> lower(btrim(coalesce(confirm, ''))) or btrim(coalesce(address, '')) = '' then
    raise exception 'Type the address twice to confirm.' using errcode = '22023';
  end if;
  if (select count(*) from auth.users where lower(email) = lower(btrim(address))) > 1 then
    raise exception 'More than one account uses that address: erase by id instead.' using errcode = '21000';
  end if;
  select id into person from auth.users where lower(email) = lower(btrim(address));
  if person is null then raise exception 'No account with that address.' using errcode = 'P0002'; end if;
  if not exists (select 1 from public.profiles where id = person and disabled_at is not null) then
    raise exception 'Disable the account first (Account → Disable my account, or set profiles.disabled_at): erasing is only for disabled accounts.' using errcode = '55000';
  end if;

  select count(*) into personal_items from public.items i join public.teams t on t.id = i.team_id where t.personal and t.created_by = person;

  -- Shared teams the person created: hand them over, so the cascade from auth.users does not take them along.
  for team in select id, name from public.teams where created_by = person and not personal loop
    select m.user_id into heir from public.team_members m join public.profiles p on p.id = m.user_id
     where m.team_id = team.id and m.user_id <> person and p.disabled_at is null
     order by (m.role = 'owner') desc, m.added_at asc limit 1;
    if heir is null then
      delete from public.teams where id = team.id;
      removed_teams := removed_teams + 1;
    else
      -- Names are unique per creator: the heir may already have a team with this name.
      new_name := team.name; n := 1;
      while exists (select 1 from public.teams o where o.created_by = heir and not o.personal and lower(o.name) = lower(new_name)) loop
        n := n + 1;
        new_name := left(team.name, 72) || ' (' || n || ')';
      end loop;
      update public.team_members set role = 'owner' where team_id = team.id and user_id = heir;
      update public.teams set created_by = heir, name = new_name where id = team.id;
      handed := handed || jsonb_build_object('team', new_name, 'owner', (select email from public.profiles where id = heir));
    end if;
  end loop;

  -- Invites the person sent to shared teams stay valid under the new owner of each team.
  update public.team_invites i set invited_by = t.created_by from public.teams t
   where i.team_id = t.id and i.invited_by = person and t.created_by <> person;

  delete from auth.users where id = person;

  return jsonb_build_object('erased', lower(btrim(address)), 'personalItems', personal_items, 'teamsHandedOver', handed, 'teamsRemoved', removed_teams);
end $$;

-- 6. Teammates see each other's name and address only -------------------------------------------------------------
-- Activity and disabled dates stay with the database (the studio asks my_account() for its own state).
revoke select on public.profiles from authenticated;
grant select (id, email, display_name) on public.profiles to authenticated;
-- A disabled person cannot change their display name either.
drop policy profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = (select auth.uid()) and disabled_at is null) with check (id = (select auth.uid()));

-- 2. Team names: unique among the teams one person created -------------------------------------------------------
drop index public.teams_unique_name;
create unique index teams_unique_name_per_creator on public.teams (created_by, lower(name)) where not personal;

-- 1 + 2 + 5. Teams ---------------------------------------------------------------------------------------------------
create or replace function public.create_team(team_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.require_active(); created uuid;
begin
  if (select count(*) from public.teams where created_by = me and not personal) >= 20 then
    raise exception 'You have created 20 teams, the most one person can. Delete a team you no longer use first.' using errcode = '54000';
  end if;
  insert into public.teams (name, created_by) values (btrim(team_name), me) returning id into created;
  insert into public.team_members (team_id, user_id, role) values (created, me, 'owner');
  return created;
exception when unique_violation then
  raise exception 'You already have a team called "%". Pick another name.', btrim(team_name) using errcode = '23505';
end $$;

create or replace function public.rename_team(team uuid, team_name text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.require_active();
begin
  if public.my_role(team) is distinct from 'owner' then raise exception 'Only team owners can rename the team.' using errcode = '42501'; end if;
  if (select personal from public.teams where id = team) then raise exception 'Your personal space cannot be renamed.' using errcode = '42501'; end if;
  update public.teams set name = btrim(team_name) where id = team;
exception when unique_violation then
  if (select created_by from public.teams where id = team) = me then
    raise exception 'You already have a team called "%". Pick another name.', btrim(team_name) using errcode = '23505';
  end if;
  raise exception 'The person who created this team already has a team called "%". Pick another name.', btrim(team_name) using errcode = '23505';
end $$;

create or replace function public.invite_member(team uuid, invitee_email text, invitee_role public.team_role) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.require_active(); created uuid; address text := lower(btrim(invitee_email));
begin
  if public.my_role(team) is distinct from 'owner' then raise exception 'Only team owners can invite people.' using errcode = '42501'; end if;
  if (select personal from public.teams where id = team) then raise exception 'Personal spaces cannot be shared; create a team.' using errcode = '42501'; end if;
  if exists (select 1 from public.team_members m join public.profiles p on p.id = m.user_id where m.team_id = team and p.email = address) then
    raise exception '% is already in this team.', address using errcode = '23505';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('invites:' || team::text, 0));
  delete from public.team_invites where team_id = team and expires_at < now();
  if (select count(*) from public.team_invites where team_id = team and email <> address) >= 50 then
    raise exception 'This team has 50 open invites, the most it can have. Withdraw some or wait until they are accepted.' using errcode = '54000';
  end if;
  insert into public.team_invites (team_id, email, role, invited_by) values (team, address, invitee_role, me)
    on conflict (team_id, email) do update set role = excluded.role, invited_by = excluded.invited_by,
      created_at = now(), expires_at = now() + interval '7 days'
    returning id into created;
  return created;
end $$;

-- 7. An invite only works while the person who sent it is still an active owner of the team.
create or replace function public.accept_invite(invite uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.require_active(); inv public.team_invites;
begin
  select * into inv from public.team_invites where id = invite;
  if inv.id is null or inv.email is distinct from public.my_email() then raise exception 'Invite not found.' using errcode = 'P0002'; end if;
  if inv.expires_at < now() then raise exception 'This invite has expired; ask the team owner for a new one.' using errcode = '42501'; end if;
  if not exists (select 1 from public.team_members m join public.profiles p on p.id = m.user_id
                  where m.team_id = inv.team_id and m.user_id = inv.invited_by and m.role = 'owner' and p.disabled_at is null) then
    raise exception 'This invite is no longer valid: the person who sent it is no longer an owner of the team. Ask a team owner for a new one.' using errcode = '42501';
  end if;
  insert into public.team_members (team_id, user_id, role) values (inv.team_id, me, inv.role)
    on conflict (team_id, user_id) do nothing;
  delete from public.team_invites where id = invite;
  return inv.team_id;
end $$;

create or replace function public.decline_invite(invite uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_active();
  delete from public.team_invites
   where id = invite and (email = public.my_email() or public.my_role(team_id) = 'owner');
end $$;

create or replace function public.set_member_role(team uuid, member uuid, new_role public.team_role) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_active();
  if public.my_role(team) is distinct from 'owner' then raise exception 'Only team owners can change roles.' using errcode = '42501'; end if;
  if (select personal from public.teams where id = team) then raise exception 'Personal spaces have one owner.' using errcode = '42501'; end if;
  if new_role <> 'owner' and (select role from public.team_members where team_id = team and user_id = member) = 'owner'
     and (select count(*) from public.team_members where team_id = team and role = 'owner') = 1 then
    raise exception 'A team needs at least one owner.' using errcode = '42501';
  end if;
  update public.team_members set role = new_role where team_id = team and user_id = member;
  -- No longer an owner: the invites they sent are withdrawn.
  if new_role <> 'owner' then delete from public.team_invites where team_id = team and invited_by = member; end if;
end $$;

create or replace function public.remove_member(team uuid, member uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.require_active();
begin
  if member is distinct from me and public.my_role(team) is distinct from 'owner' then
    raise exception 'Only team owners can remove people.' using errcode = '42501';
  end if;
  if (select personal from public.teams where id = team) then raise exception 'You cannot leave your personal space.' using errcode = '42501'; end if;
  if (select role from public.team_members where team_id = team and user_id = member) = 'owner'
     and (select count(*) from public.team_members where team_id = team and role = 'owner') = 1 then
    raise exception 'A team needs at least one owner. Make someone else owner first, or delete the team.' using errcode = '42501';
  end if;
  delete from public.team_members where team_id = team and user_id = member;
  delete from public.team_invites where team_id = team and invited_by = member;
end $$;

-- Invites of people no longer owners when this migration runs are withdrawn too.
delete from public.team_invites i where not exists (
  select 1 from public.team_members m where m.team_id = i.team_id and m.user_id = i.invited_by and m.role = 'owner');

-- 1. Items: at most 2000 live items per space, and 4000 counting the trash -----------------------------------------
create function public.items_quota() returns trigger
language plpgsql security definer set search_path = '' as $$
declare live int; total int;
begin
  if tg_op = 'UPDATE' and not (old.deleted_at is not null and new.deleted_at is null) then return new; end if;
  perform pg_advisory_xact_lock(hashtextextended('items:' || new.team_id::text, 0));
  select count(*) filter (where deleted_at is null), count(*) into live, total from public.items where team_id = new.team_id;
  if live >= 2000 then
    raise exception 'This space holds 2000 designs, flows and components, the most it can. Delete some you no longer need first.' using errcode = '54000';
  end if;
  if tg_op = 'INSERT' and total >= 4000 then
    raise exception 'This space is full: 4000 items counting the trash. Empty the trash first.' using errcode = '54000';
  end if;
  return new;
end $$;
create trigger items_quota before insert or update of deleted_at on public.items for each row execute function public.items_quota();

-- 1. Named versions: at most 100 per item ---------------------------------------------------------------------------
create function public.versions_quota() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not new.named then return new; end if;
  perform pg_advisory_xact_lock(hashtextextended('versions:' || new.item_id::text, 0));
  if (select count(*) from public.item_versions where item_id = new.item_id and named) >= 100 then
    raise exception 'This item has 100 named versions, the most it keeps. Delete an older named version first.' using errcode = '54000';
  end if;
  return new;
end $$;
create trigger versions_quota before insert on public.item_versions for each row execute function public.versions_quota();

-- 1 + 5. Prototypes: 50 live links and 100 rows in all per person; a disabled author's links stop ------------------
create or replace function public.prototype_by_token(token text) returns public.prototypes language sql stable security definer set search_path = '' as $$
  select p.* from public.prototypes p join public.profiles o on o.id = p.user_id
   where token ~ '^[0-9a-f]{64}$' and p.hash = sha256(convert_to(token, 'UTF8')) and not p.revoked and p.expires_at > now()
     and o.disabled_at is null;
$$;

create or replace function public.share_prototype(name text, data jsonb, days int default 30, comments boolean default true)
returns table (id uuid, token text) language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public.require_active();
  secret text;
  made uuid;
begin
  if days is null or days not between 7 and 90 then raise exception 'A link lasts 7 to 90 days.' using errcode = '22023'; end if;
  if data is null or jsonb_typeof(data) <> 'object' or (data ->> 'version') is distinct from '1' or jsonb_typeof(data -> 'screens') <> 'array'
     or jsonb_array_length(data -> 'screens') not between 1 and 60 then
    raise exception 'This is not a prototype from the studio.' using errcode = '22023';
  end if;
  if octet_length(data::text) > 4000000 then raise exception 'This prototype is too large to share.' using errcode = '54000'; end if;
  perform pg_advisory_xact_lock(hashtextextended('prototypes:' || me::text, 0));
  if (select count(*) from public.prototypes p where p.user_id = me and not p.revoked and p.expires_at > now()) >= 50 then
    raise exception 'You have 50 live prototype links: revoke one first.' using errcode = '54000';
  end if;
  if (select count(*) from public.prototypes p where p.user_id = me) >= 100 then
    raise exception 'You have 100 prototype links, counting revoked and expired ones. Those are cleared every night: try again tomorrow.' using errcode = '54000';
  end if;
  secret := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into public.prototypes (user_id, hash, name, data, allow_comments, expires_at)
  values (me, sha256(convert_to(secret, 'UTF8')), left(btrim(coalesce(name, '')), 120), data, coalesce(comments, true), now() + make_interval(days => days))
  returning prototypes.id into made;
  return query select made, secret;
end $$;

create or replace function public.my_prototypes() returns table (id uuid, name text, created_at timestamptz, expires_at timestamptz, revoked boolean, allow_comments boolean, views int, screens int, comments bigint)
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := public.require_active();
begin
  return query select p.id, p.name, p.created_at, p.expires_at, p.revoked, p.allow_comments, p.views, jsonb_array_length(p.data -> 'screens'),
         (select count(*) from public.prototype_comments c where c.prototype_id = p.id)
    from public.prototypes p where p.user_id = me order by p.created_at desc limit 200;
end $$;

create or replace function public.revoke_prototype(link uuid) returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := public.require_active();
begin
  update public.prototypes set revoked = true where id = link and user_id = me;
  if not found then raise exception 'No such prototype link.' using errcode = '22023'; end if;
end $$;

create or replace function public.prototype_comments_for(link uuid) returns table (id uuid, screen text, author text, body text, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := public.require_active();
begin
  return query select c.id, c.screen, c.author, c.body, c.created_at from public.prototype_comments c
   join public.prototypes p on p.id = c.prototype_id
   where p.id = link and p.user_id = me order by c.created_at;
end $$;

-- 5 + 8. Pega relay: active accounts only, and at most 10 address changes a day ------------------------------------
create or replace function public.register_pega_server(url text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public.require_active();
  wanted text := public.pega_origin(url);
  previous text;
begin
  if wanted is null then
    raise exception 'Use the https address of your Pega server, like https://pega.example.com (no IP addresses, ports or internal names).' using errcode = '22023';
  end if;
  select origin into previous from public.pega_servers where user_id = me;
  if previous is distinct from wanted and not public.rate_limit_hit(me, 'db:pega-server-change', 10, 86400) then
    raise exception 'You changed your Pega server address 10 times today, the most allowed. Try again tomorrow.' using errcode = '54000';
  end if;
  insert into public.pega_servers (user_id, origin) values (me, wanted)
    on conflict (user_id) do update set origin = excluded.origin, added_at = case when public.pega_servers.origin = excluded.origin then public.pega_servers.added_at else now() end, last_used_at = now();
  update public.profiles set last_active_at = now(), inactive_since = null where id = me;
  return jsonb_build_object('origin', wanted, 'replaced', case when previous is distinct from wanted then previous end);
end $$;

create or replace function public.forget_pega_server() returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := public.require_active();
begin
  delete from public.pega_servers where user_id = me;
end $$;

create or replace function public.note_activity() returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := public.require_active();
begin
  update public.profiles set last_active_at = now(), inactive_since = null
   where id = me and (inactive_since is not null or last_active_at < now() - interval '1 hour');
end $$;

-- 5. Runner, AI key, publishing, edit locks ------------------------------------------------------------------------
create or replace function public.issue_runner_ticket() returns text language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public.require_active();
  ticket text;
begin
  if not exists (select 1 from public.pega_servers where user_id = me) then
    raise exception 'Connect to Pega first: Run in Pega uses the Pega server registered for your account.' using errcode = '42501';
  end if;
  delete from public.runner_tickets where user_id = me and expires_at < now();
  delete from public.runner_tickets where hash in (
    select hash from public.runner_tickets where user_id = me order by expires_at desc offset 19);
  ticket := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into public.runner_tickets (hash, user_id) values (sha256(convert_to(ticket, 'UTF8')), me);
  update public.profiles set last_active_at = now(), inactive_since = null where id = me and last_active_at < now() - interval '1 hour';
  return ticket;
end $$;

create or replace function public.put_runner_payload(payload jsonb) returns bigint language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public.require_active();
  stamp bigint := (extract(epoch from clock_timestamp()) * 1000)::bigint;
begin
  if payload is null or jsonb_typeof(payload) <> 'object' then raise exception 'The design must be an object.' using errcode = '22023'; end if;
  if octet_length(payload::text) > 8000000 then raise exception 'This design is too large to send to the runner (8 MB maximum).' using errcode = '22023'; end if;
  insert into public.runner_payloads (user_id, at, payload) values (me, stamp, payload)
    on conflict (user_id) do update set at = excluded.at, payload = excluded.payload;
  return stamp;
end $$;

create or replace function public.save_ai_key(ciphertext text, hint text) returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := public.require_active();
begin
  insert into public.ai_keys (user_id, ciphertext, hint) values (me, ciphertext, hint)
    on conflict (user_id) do update set ciphertext = excluded.ciphertext, hint = excluded.hint, saved_at = now();
end $$;

create or replace function public.forget_ai_key() returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := public.require_active();
begin
  delete from public.ai_keys where user_id = me;
end $$;

create or replace function public.can_publish(team uuid) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := public.require_active();
begin
  return coalesce((select role = 'owner' or publisher from public.team_members where team_id = team and user_id = me), false);
end $$;

create or replace function public.release_item(item uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.require_active();
begin
  update public.items set locked_by = null, lock_expires = null where id = item and locked_by = me;
end $$;

-- 5. Reports from a disabled account are refused too (the 20-a-day limit stays).
create or replace function public.feedback_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public.account_disabled(new.user_id) then
    raise exception 'This account is disabled. Ask the studio administrator to enable it again.' using errcode = '42501';
  end if;
  if (select count(*) from public.feedback where user_id = new.user_id and created_at > now() - interval '1 day') >= 20 then
    raise exception 'You have sent 20 reports today. Thank you! Try again tomorrow.' using errcode = '54000';
  end if;
  return new;
end $$;

-- 1. Nightly job (pg_cron 'retire-inactive-users', 03:17 UTC): also clears what nobody can use any more ------------
create or replace function public.retire_inactive_users(days int default 30) returns int language plpgsql security definer set search_path = '' as $$
declare
  retired uuid[];
begin
  if days < 1 then raise exception 'days must be at least 1'; end if;
  delete from public.runner_tickets where expires_at < now();
  delete from public.prototypes where revoked or expires_at < now();           -- their comments go with them
  delete from public.items where deleted_at < now() - interval '30 days';      -- trash older than 30 days
  delete from public.feedback where created_at < now() - interval '12 months';
  delete from public.team_invites where expires_at < now();
  delete from public.rate_limits where window_start + make_interval(secs => window_seconds) <= now();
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

-- Privileges: only take_rate_limit is new for signed-in people; the helpers stay internal. Redefined functions keep
-- their grants (create or replace keeps them), restated here for the plpgsql rewrites.
revoke execute on function public.require_active(), public.rate_limit_hit(uuid, text, int, int), public.take_rate_limit(text, int, int),
  public.items_quota(), public.versions_quota() from public, anon, authenticated;
grant execute on function public.take_rate_limit(text, int, int) to authenticated;
grant execute on function public.create_team(text), public.rename_team(uuid, text), public.invite_member(uuid, text, public.team_role),
  public.accept_invite(uuid), public.decline_invite(uuid), public.set_member_role(uuid, uuid, public.team_role), public.remove_member(uuid, uuid),
  public.my_email(), public.share_prototype(text, jsonb, int, boolean), public.my_prototypes(), public.revoke_prototype(uuid),
  public.prototype_comments_for(uuid), public.register_pega_server(text), public.forget_pega_server(), public.note_activity(),
  public.issue_runner_ticket(), public.put_runner_payload(jsonb), public.save_ai_key(text, text), public.forget_ai_key(),
  public.can_publish(uuid), public.release_item(uuid) to authenticated;
revoke execute on function public.enable_account(text), public.erase_account(text, text), public.retire_inactive_users(int),
  public.prototype_by_token(text) from public, anon, authenticated;
