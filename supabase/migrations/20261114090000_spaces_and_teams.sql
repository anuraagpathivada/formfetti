-- Step 1 of the hosted studio: people, personal spaces, teams, roles and invites.
-- Isolation rule: a signed-in person sees only the spaces they belong to. Every table has row-level security,
-- and every change to membership goes through the functions below (direct inserts/updates are not granted),
-- so the rules hold even for someone calling the database API without the studio.
-- Roles: owner (manages the team), developer (builds), viewer (reads).

create type public.team_role as enum ('owner', 'developer', 'viewer');

-- People ---------------------------------------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  display_name text check (display_name is null or char_length(display_name) <= 80),
  created_at timestamptz not null default now()
);

-- Spaces: every person has one personal space; teams are shared spaces -------------------------------------------
create table public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80 and name = btrim(name)),
  personal boolean not null default false,
  created_by uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
create unique index teams_one_personal_space on public.teams (created_by) where personal;
-- No two teams may share a name (case-insensitive), so invites and lists are never ambiguous.
create unique index teams_unique_name on public.teams (lower(name)) where not personal;

create table public.team_members (
  team_id uuid not null references public.teams (id) on delete cascade,
  -- References profiles (which follow auth.users) so the API can join a member to their name and email.
  user_id uuid not null references public.profiles (id) on delete cascade,
  role public.team_role not null,
  added_at timestamptz not null default now(),
  primary key (team_id, user_id)
);
create index team_members_user on public.team_members (user_id);

create table public.team_invites (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  email text not null check (email = lower(btrim(email)) and email like '%_@_%'),
  role public.team_role not null,
  invited_by uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  unique (team_id, email)
);

-- Helpers (security definer so policies can read membership without recursing into team_members' own policy) ------
create function public.my_role(team uuid) returns public.team_role
language sql stable security definer set search_path = '' as $$
  select m.role from public.team_members m where m.team_id = team and m.user_id = (select auth.uid())
$$;

create function public.is_member(team uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.team_members m where m.team_id = team and m.user_id = (select auth.uid()))
$$;

-- The signed-in person's email as Supabase Auth knows it (confirmed by the magic link).
create function public.my_email() returns text
language sql stable security definer set search_path = '' as $$
  select lower(u.email) from auth.users u where u.id = (select auth.uid())
$$;

-- New account: profile + personal space (owner) ----------------------------------------------------------------
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare space uuid;
begin
  insert into public.profiles (id, email) values (new.id, lower(coalesce(new.email, '')));
  insert into public.teams (name, personal, created_by) values ('Personal', true, new.id) returning id into space;
  insert into public.team_members (team_id, user_id, role) values (space, new.id, 'owner');
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Team management (the only way to change membership) ------------------------------------------------------------
create function public.create_team(team_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); created uuid;
begin
  if me is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  insert into public.teams (name, created_by) values (btrim(team_name), me) returning id into created;
  insert into public.team_members (team_id, user_id, role) values (created, me, 'owner');
  return created;
exception when unique_violation then
  raise exception 'A team called "%" already exists. Pick another name.', btrim(team_name) using errcode = '23505';
end $$;

create function public.rename_team(team uuid, team_name text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if public.my_role(team) is distinct from 'owner' then raise exception 'Only team owners can rename the team.' using errcode = '42501'; end if;
  if (select personal from public.teams where id = team) then raise exception 'Your personal space cannot be renamed.' using errcode = '42501'; end if;
  update public.teams set name = btrim(team_name) where id = team;
exception when unique_violation then
  raise exception 'A team called "%" already exists. Pick another name.', btrim(team_name) using errcode = '23505';
end $$;

create function public.delete_team(team uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if public.my_role(team) is distinct from 'owner' then raise exception 'Only team owners can delete the team.' using errcode = '42501'; end if;
  if (select personal from public.teams where id = team) then raise exception 'Your personal space cannot be deleted.' using errcode = '42501'; end if;
  delete from public.teams where id = team;
end $$;

create function public.invite_member(team uuid, invitee_email text, invitee_role public.team_role) returns uuid
language plpgsql security definer set search_path = '' as $$
declare created uuid; address text := lower(btrim(invitee_email));
begin
  if public.my_role(team) is distinct from 'owner' then raise exception 'Only team owners can invite people.' using errcode = '42501'; end if;
  if (select personal from public.teams where id = team) then raise exception 'Personal spaces cannot be shared; create a team.' using errcode = '42501'; end if;
  if exists (select 1 from public.team_members m join public.profiles p on p.id = m.user_id where m.team_id = team and p.email = address) then
    raise exception '% is already in this team.', address using errcode = '23505';
  end if;
  insert into public.team_invites (team_id, email, role, invited_by) values (team, address, invitee_role, auth.uid())
    on conflict (team_id, email) do update set role = excluded.role, invited_by = excluded.invited_by,
      created_at = now(), expires_at = now() + interval '7 days'
    returning id into created;
  return created;
end $$;

create function public.accept_invite(invite uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare inv public.team_invites;
begin
  select * into inv from public.team_invites where id = invite;
  if inv.id is null or inv.email is distinct from public.my_email() then raise exception 'Invite not found.' using errcode = 'P0002'; end if;
  if inv.expires_at < now() then raise exception 'This invite has expired; ask the team owner for a new one.' using errcode = '42501'; end if;
  insert into public.team_members (team_id, user_id, role) values (inv.team_id, auth.uid(), inv.role)
    on conflict (team_id, user_id) do nothing;
  delete from public.team_invites where id = invite;
  return inv.team_id;
end $$;

create function public.decline_invite(invite uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.team_invites
   where id = invite and (email = public.my_email() or public.my_role(team_id) = 'owner');
end $$;

create function public.set_member_role(team uuid, member uuid, new_role public.team_role) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if public.my_role(team) is distinct from 'owner' then raise exception 'Only team owners can change roles.' using errcode = '42501'; end if;
  if (select personal from public.teams where id = team) then raise exception 'Personal spaces have one owner.' using errcode = '42501'; end if;
  if new_role <> 'owner' and (select role from public.team_members where team_id = team and user_id = member) = 'owner'
     and (select count(*) from public.team_members where team_id = team and role = 'owner') = 1 then
    raise exception 'A team needs at least one owner.' using errcode = '42501';
  end if;
  update public.team_members set role = new_role where team_id = team and user_id = member;
end $$;

-- Owners remove anyone; everyone may leave. The last owner cannot leave a team that still has members.
create function public.remove_member(team uuid, member uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if member is distinct from auth.uid() and public.my_role(team) is distinct from 'owner' then
    raise exception 'Only team owners can remove people.' using errcode = '42501';
  end if;
  if (select personal from public.teams where id = team) then raise exception 'You cannot leave your personal space.' using errcode = '42501'; end if;
  if (select role from public.team_members where team_id = team and user_id = member) = 'owner'
     and (select count(*) from public.team_members where team_id = team and role = 'owner') = 1 then
    raise exception 'A team needs at least one owner. Make someone else owner first, or delete the team.' using errcode = '42501';
  end if;
  delete from public.team_members where team_id = team and user_id = member;
end $$;

-- Row-level security -----------------------------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.teams enable row level security;
alter table public.team_members enable row level security;
alter table public.team_invites enable row level security;

-- You see your own profile and the people in your teams.
create policy profiles_read on public.profiles for select to authenticated using (
  id = (select auth.uid())
  or exists (select 1 from public.team_members theirs where theirs.user_id = profiles.id and public.is_member(theirs.team_id))
);
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy teams_read on public.teams for select to authenticated using (public.is_member(id));
create policy members_read on public.team_members for select to authenticated using (public.is_member(team_id));
-- Owners see their team's invites; invitees see invites addressed to them.
create policy invites_read on public.team_invites for select to authenticated using (
  public.my_role(team_id) = 'owner' or email = public.my_email()
);

-- Privileges: nothing for signed-out visitors; signed-in people read (filtered by the policies above) and may only
-- change their own display name. Everything else goes through the functions.
revoke all on public.profiles, public.teams, public.team_members, public.team_invites from anon, authenticated;
grant select on public.profiles, public.teams, public.team_members, public.team_invites to authenticated;
grant update (display_name) on public.profiles to authenticated;

revoke execute on all functions in schema public from public, anon;
grant execute on function public.create_team(text), public.rename_team(uuid, text), public.delete_team(uuid),
  public.invite_member(uuid, text, public.team_role), public.accept_invite(uuid), public.decline_invite(uuid),
  public.set_member_role(uuid, uuid, public.team_role), public.remove_member(uuid, uuid),
  public.my_role(uuid), public.is_member(uuid), public.my_email() to authenticated;
-- Only the auth trigger runs this one.
revoke execute on function public.handle_new_user() from authenticated;

-- Functions created later in this schema are not callable by anyone until granted explicitly.
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
