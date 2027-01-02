-- Invites need a one-time code (review F3, 2026-12-04). Sign-up sends no confirmation email, so nobody proves an address
-- is theirs: until now anyone who created an account with an invited address (or changed their address to one) could
-- join that team. The owner now gets a code when inviting and passes it on with the invitation (email, chat); only its
-- SHA-256 is stored. Joining needs the invited address AND the code. Inviting the same address again makes a new code
-- (the old one stops working) and restarts the 7 days. Invites made before this change have no code: ask for a new one.
-- Also: an address on the sign-up list may create an account for 30 days after it was added (then the owner adds it
-- again), so a forgotten entry does not stay open for anyone who knows the address.
alter table public.team_invites add column if not exists code_hash bytea;

-- 12 hex characters from a random UUID (48 random bits), shown as XXXX-XXXX-XXXX.
create or replace function public.invite_code() returns text language sql volatile set search_path = '' as $$
  select upper(substr(c, 1, 4) || '-' || substr(c, 5, 4) || '-' || substr(c, 9, 4)) from (select replace(gen_random_uuid()::text, '-', '') as c) r
$$;
revoke execute on function public.invite_code() from public, anon, authenticated;

drop function if exists public.invite_member(uuid, text, public.team_role);
create function public.invite_member(team uuid, invitee_email text, invitee_role public.team_role) returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.require_active(); address text := lower(btrim(invitee_email)); code text := public.invite_code();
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
  insert into public.team_invites (team_id, email, role, invited_by, code_hash) values (team, address, invitee_role, me, sha256(convert_to(code, 'UTF8')))
    on conflict (team_id, email) do update set role = excluded.role, invited_by = excluded.invited_by, code_hash = excluded.code_hash,
      created_at = now(), expires_at = now() + interval '7 days';
  return code;
end $$;
revoke execute on function public.invite_member(uuid, text, public.team_role) from public, anon;
grant execute on function public.invite_member(uuid, text, public.team_role) to authenticated;

drop function if exists public.accept_invite(uuid);
create function public.accept_invite(invite uuid, code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.require_active(); inv public.team_invites; given text := upper(btrim(coalesce(code, '')));
begin
  select * into inv from public.team_invites where id = invite;
  if inv.id is null or inv.email is distinct from public.my_email() then raise exception 'Invite not found.' using errcode = 'P0002'; end if;
  if inv.expires_at < now() then raise exception 'This invite has expired; ask the team owner for a new one.' using errcode = '42501'; end if;
  if inv.code_hash is null then raise exception 'This invite has no code (it was made before codes were needed); ask the team owner to invite you again.' using errcode = '42501'; end if;
  if given !~ '^[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$' or sha256(convert_to(given, 'UTF8')) <> inv.code_hash then
    raise exception 'That invite code is not right. Use the code from the invitation the team owner sent you.' using errcode = '28000';
  end if;
  if not exists (select 1 from public.team_members m join public.profiles p on p.id = m.user_id
                  where m.team_id = inv.team_id and m.user_id = inv.invited_by and m.role = 'owner' and p.disabled_at is null) then
    raise exception 'This invite is no longer valid: the person who sent it is no longer an owner of the team. Ask a team owner for a new one.' using errcode = '42501';
  end if;
  insert into public.team_members (team_id, user_id, role) values (inv.team_id, me, inv.role)
    on conflict (team_id, user_id) do nothing;
  delete from public.team_invites where id = invite;
  return inv.team_id;
end $$;
revoke execute on function public.accept_invite(uuid, text) from public, anon;
grant execute on function public.accept_invite(uuid, text) to authenticated;

-- The code's hash never leaves the database (the invites list reads the other columns).
revoke select on public.team_invites from anon, authenticated;
grant select (id, team_id, email, role, invited_by, created_at, expires_at) on public.team_invites to authenticated;

create or replace function public.hook_before_user_created(event jsonb) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  address text := lower(btrim(coalesce(event #>> '{user,email}', '')));
begin
  if address <> '' and (
       exists (select 1 from public.team_invites where email = address and expires_at > now())
    or exists (select 1 from public.signup_allowed where email = address and added_at > now() - interval '30 days')) then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object('error', jsonb_build_object('http_code', 403,
    'message', 'This studio is invite-only and this email address is not on its sign-up list (or its place on the list expired after 30 days). Ask the studio''s owner to add it, then create the account again.'));
end $$;
revoke execute on function public.hook_before_user_created(jsonb) from public, anon, authenticated;
do $$
begin
  if exists (select from pg_roles where rolname = 'supabase_auth_admin') then
    grant execute on function public.hook_before_user_created(jsonb) to supabase_auth_admin;
  end if;
end $$;
