-- Audit log (2026-11-21): one append-only record of who did what.
--
-- Written by the database itself (triggers on the tables the studio changes, plus audit_publish for publishes to
-- Pega, which happen outside the database), so a browser can neither skip nor forge an entry. Nobody can change or
-- delete an entry through the API; the only change ever made is clearing the email of an erased account.
--
-- What is recorded:
--   item.created / item.renamed / item.edited (at most one per person, item and 10 minutes) / item.trashed /
--   item.restored / item.deleted · team.created / team.renamed / team.deleted · member.added / member.role_changed /
--   member.publisher_changed / member.removed · invite.sent / invite.withdrawn · component.approved /
--   component.rejected · account.signed_in / account.disabled / account.enabled / account.erased ·
--   signup.allowed / signup.removed · pega.server_set / pega.server_removed · ai_key.saved / ai_key.removed ·
--   prototype.shared / prototype.revoked · pega.published (audit_publish).
-- Never recorded: design contents, tokens, keys, passwords, Pega credentials.
--
-- Who reads it: a team owner reads the team's entries (audit_log(team, …)); everyone reads their own entries without a
-- team (audit_log(null, …): sign-ins, account, keys). Admins read everything in the SQL editor (public.audit_events).

create table public.audit_events (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  -- Who: the signed-in person (null = the system or an admin in the SQL editor). The email is copied at the time,
  -- so the entry still reads after the person changes it; it is cleared if the account is erased.
  actor uuid,
  actor_email text,
  team_id uuid,
  action text not null check (action ~ '^[a-z_]+\.[a-z_]+$'),
  target_type text not null default '' check (char_length(target_type) <= 40),
  target_id text not null default '' check (char_length(target_id) <= 200),
  target_name text not null default '' check (char_length(target_name) <= 200),
  details jsonb not null default '{}' check (jsonb_typeof(details) = 'object' and octet_length(details::text) <= 4000)
);
create index audit_events_team on public.audit_events (team_id, at desc);
create index audit_events_actor on public.audit_events (actor, at desc);
create index audit_events_target on public.audit_events (target_id, actor, at desc);
alter table public.audit_events enable row level security;
revoke all on public.audit_events from anon, authenticated;
-- No policies: the API reads only through audit_log() below.

-- Append-only, also for the table owner: updates only to clear an erased account's email, never a delete.
create function public.audit_append_only() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and current_setting('studio.audit_forget', true) = 'on'
     and new.actor_email is null and (new.id, new.at, new.actor, new.team_id, new.action, new.target_type, new.target_id, new.details)
       is not distinct from (old.id, old.at, old.actor, old.team_id, old.action, old.target_type, old.target_id, old.details) then
    return new;
  end if;
  raise exception 'The audit log is append-only.' using errcode = '42501';
end $$;
create trigger audit_events_append_only before update or delete on public.audit_events
  for each row execute function public.audit_append_only();
create trigger audit_events_no_truncate before truncate on public.audit_events
  for each statement execute function public.audit_append_only();

-- One entry, as the person signed in now (auth.uid()), unless an actor is given.
create function public.audit(action text, team uuid, target_type text, target_id text, target_name text,
                             details jsonb default '{}', who uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  person uuid := coalesce(who, auth.uid());
begin
  insert into public.audit_events (actor, actor_email, team_id, action, target_type, target_id, target_name, details)
  values (person, (select email from public.profiles where id = person), team, action, coalesce(target_type, ''),
          left(coalesce(target_id, ''), 200), left(coalesce(target_name, ''), 200), coalesce(details, '{}'));
end $$;
revoke all on function public.audit(text, uuid, text, text, text, jsonb, uuid) from public, anon, authenticated;

-- Items (designs, flows, components, kits, library entries) -------------------------------------------------------
create function public.audit_items() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform public.audit('item.created', new.team_id, new.kind::text, new.id::text, new.name);
  elsif tg_op = 'DELETE' then
    perform public.audit('item.deleted', old.team_id, old.kind::text, old.id::text, old.name);
  elsif old.deleted_at is null and new.deleted_at is not null then
    perform public.audit('item.trashed', new.team_id, new.kind::text, new.id::text, new.name);
  elsif old.deleted_at is not null and new.deleted_at is null then
    perform public.audit('item.restored', new.team_id, new.kind::text, new.id::text, new.name);
  elsif old.name is distinct from new.name then
    perform public.audit('item.renamed', new.team_id, new.kind::text, new.id::text, new.name, jsonb_build_object('from', old.name));
  elsif old.data is distinct from new.data then
    -- Saving happens every few seconds while someone works: one entry per person and item every 10 minutes.
    if not exists (select 1 from public.audit_events
                    where target_id = new.id::text and actor is not distinct from auth.uid() and action = 'item.edited'
                      and at > now() - interval '10 minutes') then
      perform public.audit('item.edited', new.team_id, new.kind::text, new.id::text, new.name, jsonb_build_object('revision', new.revision));
    end if;
  end if;
  return null;
end $$;
create trigger items_audit after insert or update or delete on public.items
  for each row execute function public.audit_items();

-- Teams, members, invites ---------------------------------------------------------------------------------------------
create function public.audit_teams() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if not new.personal then perform public.audit('team.created', new.id, 'team', new.id::text, new.name); end if;
  elsif tg_op = 'DELETE' then
    if not old.personal then perform public.audit('team.deleted', old.id, 'team', old.id::text, old.name); end if;
  elsif old.name is distinct from new.name then
    perform public.audit('team.renamed', new.id, 'team', new.id::text, new.name, jsonb_build_object('from', old.name));
  end if;
  return null;
end $$;
create trigger teams_audit after insert or update or delete on public.teams
  for each row execute function public.audit_teams();

create function public.audit_members() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  member_email text := (select email from public.profiles where id = coalesce(new.user_id, old.user_id));
begin
  if tg_op = 'INSERT' then
    perform public.audit('member.added', new.team_id, 'member', new.user_id::text, member_email, jsonb_build_object('role', new.role));
  elsif tg_op = 'DELETE' then
    perform public.audit('member.removed', old.team_id, 'member', old.user_id::text, member_email, jsonb_build_object('role', old.role));
  else
    if old.role is distinct from new.role then
      perform public.audit('member.role_changed', new.team_id, 'member', new.user_id::text, member_email, jsonb_build_object('from', old.role, 'to', new.role));
    end if;
    if old.publisher is distinct from new.publisher then
      perform public.audit('member.publisher_changed', new.team_id, 'member', new.user_id::text, member_email, jsonb_build_object('publisher', new.publisher));
    end if;
  end if;
  return null;
end $$;
create trigger team_members_audit after insert or update or delete on public.team_members
  for each row execute function public.audit_members();

create function public.audit_invites() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform public.audit('invite.sent', new.team_id, 'invite', new.id::text, new.email, jsonb_build_object('role', new.role));
  else
    -- Accepting deletes the invite too; member.added follows it in that case.
    perform public.audit('invite.withdrawn', old.team_id, 'invite', old.id::text, old.email);
  end if;
  return null;
end $$;
create trigger team_invites_audit after insert or delete on public.team_invites
  for each row execute function public.audit_invites();

-- Approvals -----------------------------------------------------------------------------------------------------------
create function public.audit_approvals() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' or old.decision is distinct from new.decision or old.decision_revision is distinct from new.decision_revision then
    perform public.audit('component.' || new.decision, new.team_id, 'component', new.item_id::text,
                         coalesce((select name from public.items where id = new.item_id), ''), jsonb_build_object('revision', new.decision_revision));
  end if;
  return null;
end $$;
create trigger component_approvals_audit after insert or update on public.component_approvals
  for each row execute function public.audit_approvals();

-- Accounts: disable / enable / erase, sign-ins, the sign-up allow list -----------------------------------------------
create function public.audit_profiles() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    -- Erased: keep the entries (what happened), forget the address.
    perform set_config('studio.audit_forget', 'on', true);
    update public.audit_events set actor_email = null where actor = old.id and actor_email is not null;
    perform set_config('studio.audit_forget', 'off', true);
    perform public.audit('account.erased', null, 'account', old.id::text, '', '{}', auth.uid());
  elsif old.disabled_at is null and new.disabled_at is not null then
    perform public.audit('account.disabled', null, 'account', new.id::text, new.email);
  elsif old.disabled_at is not null and new.disabled_at is null then
    perform public.audit('account.enabled', null, 'account', new.id::text, new.email);
  end if;
  return null;
end $$;
create trigger profiles_audit after update or delete on public.profiles
  for each row execute function public.audit_profiles();

create function public.audit_sign_in() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.last_sign_in_at is distinct from old.last_sign_in_at and new.last_sign_in_at is not null then
    perform public.audit('account.signed_in', null, 'account', new.id::text, '',
                         jsonb_build_object('provider', coalesce(new.raw_app_meta_data ->> 'provider', '')), new.id);
  end if;
  return null;
end $$;
create trigger users_audit_sign_in after update of last_sign_in_at on auth.users
  for each row execute function public.audit_sign_in();

create function public.audit_signup_allowed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then perform public.audit('signup.allowed', null, 'email', new.email, new.email);
  else perform public.audit('signup.removed', null, 'email', old.email, old.email); end if;
  return null;
end $$;
create trigger signup_allowed_audit after insert or delete on public.signup_allowed
  for each row execute function public.audit_signup_allowed();

-- The Pega server relay, AI keys, prototype links --------------------------------------------------------------------
create function public.audit_pega_servers() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    perform public.audit('pega.server_removed', null, 'pega_server', old.origin, old.origin, '{}', old.user_id);
  elsif tg_op = 'INSERT' or old.origin is distinct from new.origin then
    perform public.audit('pega.server_set', null, 'pega_server', new.origin, new.origin, '{}', new.user_id);
  end if;
  return null;
end $$;
create trigger pega_servers_audit after insert or update or delete on public.pega_servers
  for each row execute function public.audit_pega_servers();

create function public.audit_ai_keys() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then perform public.audit('ai_key.removed', null, 'ai_key', '', '', '{}', old.user_id);
  else perform public.audit('ai_key.saved', null, 'ai_key', '', new.hint, '{}', new.user_id); end if;
  return null;
end $$;
create trigger ai_keys_audit after insert or update or delete on public.ai_keys
  for each row execute function public.audit_ai_keys();

create function public.audit_prototypes() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform public.audit('prototype.shared', null, 'prototype', new.id::text, new.name, jsonb_build_object('expires_at', new.expires_at), new.user_id);
  elsif not old.revoked and new.revoked then
    perform public.audit('prototype.revoked', null, 'prototype', new.id::text, new.name, '{}', new.user_id);
  end if;
  return null;
end $$;
create trigger prototypes_audit after insert or update of revoked on public.prototypes
  for each row execute function public.audit_prototypes();

-- Publishes to Pega: called by the publish function (and the local studio) with the person's own session ------------
create function public.audit_publish(team uuid, component text, ruleset text, ruleset_version text, pega_server text,
                                     pega_patch text, design_id text, ok boolean, status int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or public.account_disabled(auth.uid()) then raise exception 'Sign in first.' using errcode = '42501'; end if;
  if team is not null and not public.is_member(team) then raise exception 'Not a member of this space.' using errcode = '42501'; end if;
  if coalesce(component, '') !~ '^[A-Za-z0-9_]{1,120}$' then raise exception 'Unknown component.' using errcode = '22023'; end if;
  if not public.take_rate_limit('audit-publish', 120, 3600) then raise exception 'Too many publishes recorded this hour.' using errcode = '54000'; end if;
  perform public.audit('pega.published', team, 'component', component, component, jsonb_build_object(
    'ruleset', left(coalesce(ruleset, ''), 120), 'version', left(coalesce(ruleset_version, ''), 20),
    'server', left(coalesce(pega_server, ''), 260), 'patch', left(coalesce(pega_patch, ''), 20),
    'design', left(coalesce(design_id, ''), 64), 'ok', coalesce(ok, false), 'status', status));
end $$;
revoke all on function public.audit_publish(uuid, text, text, text, text, text, text, boolean, int) from public, anon;
grant execute on function public.audit_publish(uuid, text, text, text, text, text, text, boolean, int) to authenticated;

-- Reading: a team's entries for its owner, or your own entries without a team -----------------------------------------
create function public.audit_log(team uuid, before timestamptz default null, max_rows int default 200)
returns table (id bigint, at timestamptz, actor_email text, action text, target_type text, target_id text, target_name text, details jsonb)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or public.account_disabled(auth.uid()) then raise exception 'Sign in first.' using errcode = '42501'; end if;
  if team is not null and public.my_role(team) is distinct from 'owner' then
    raise exception 'Only the team owner can read its audit log.' using errcode = '42501';
  end if;
  return query
    select e.id, e.at, e.actor_email, e.action, e.target_type, e.target_id, e.target_name, e.details
      from public.audit_events e
     where (case when team is null then e.team_id is null and (e.actor = auth.uid() or (e.target_type = 'account' and e.target_id = auth.uid()::text))
                 else e.team_id = team end)
       and (before is null or e.at < before)
     order by e.at desc, e.id desc
     limit least(greatest(coalesce(max_rows, 200), 1), 1000);
end $$;
revoke all on function public.audit_log(uuid, timestamptz, int) from public, anon;
grant execute on function public.audit_log(uuid, timestamptz, int) to authenticated;
