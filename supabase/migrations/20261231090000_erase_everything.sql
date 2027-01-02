-- Erasing an account left traces (found by scripts/drill-accounts.mjs, 2026-12-30): the address stayed in the audit log's
-- names (member added, invited, disabled, put on the sign-up list), on the sign-up list, in other teams' invites and in
-- Supabase's own sign-in log; the names of private designs, prototype links and the Pega server stayed in the audit log;
-- error reports stayed. The privacy notice says the address goes. Now everything of the person goes; the audit log keeps
-- that something happened, when, and the account's random id.

-- The log stays append-only. While an account is erased, an entry's address, name and details may be emptied, nothing else.
create or replace function public.audit_append_only() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and current_setting('studio.audit_forget', true) = 'on'
     and (new.actor_email is null or new.actor_email is not distinct from old.actor_email)
     and (new.target_name = '' or new.target_name is not distinct from old.target_name)
     and (new.target_id = '' or new.target_id is not distinct from old.target_id)
     and (new.details = '{}' or new.details is not distinct from old.details)
     and (new.id, new.at, new.actor, new.team_id, new.action, new.target_type)
       is not distinct from (old.id, old.at, old.actor, old.team_id, old.action, old.target_type) then
    return new;
  end if;
  raise exception 'The audit log is append-only.' using errcode = '42501';
end $$;

-- erase_account as it was does the checks, hands over shared teams and deletes the account; the new one goes around it.
alter function public.erase_account(text, text) rename to erase_account_rows;

create function public.erase_account(address text, confirm text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  mail text := lower(btrim(coalesce(address, '')));
  person uuid;
  space uuid;
  result jsonb;
begin
  select id into person from auth.users where lower(email) = mail;
  select id into space from public.teams where personal and created_by = person;
  -- Refuses (and so undoes everything) unless the account is disabled and the address was typed twice.
  result := public.erase_account_rows(address, confirm);

  delete from public.signup_allowed where lower(email) = mail;
  delete from public.team_invites where lower(email) = mail;
  delete from public.client_errors where user_id = person;
  -- Supabase's own tables (not on a plain Postgres): the sign-in log and half-finished sign-ins.
  if to_regclass('auth.audit_log_entries') is not null then
    execute 'delete from auth.audit_log_entries where position($1 in lower(payload::text)) > 0 or position($2 in payload::text) > 0' using mail, person::text;
  end if;
  if to_regclass('auth.flow_state') is not null then
    execute 'delete from auth.flow_state where user_id = $1' using person;
  end if;

  -- Last, so that the entries the deletions above wrote are covered too.
  perform set_config('studio.audit_forget', 'on', true);
  update public.audit_events e set
      actor_email = case when e.actor = person then null else e.actor_email end,
      target_name = '',
      target_id = case when e.target_type in ('email', 'pega_server') then '' else e.target_id end,
      details = case when e.target_type = 'member' or e.target_type = 'invite' then e.details else '{}' end
   where lower(e.target_name) = mail or lower(e.target_id) = mail
      or (e.target_type = 'member' and e.target_id = person::text)
      or e.team_id = space
      or (e.team_id is null and (e.actor = person or (e.target_type = 'account' and e.target_id = person::text)));
  perform set_config('studio.audit_forget', 'off', true);
  return result;
end $$;
revoke execute on function public.erase_account(text, text), public.erase_account_rows(text, text) from public, anon, authenticated;

-- What earlier erasures left: addresses in the log that belong to no account, no open invite and no one on the sign-up list.
do $$ begin
  perform set_config('studio.audit_forget', 'on', true);
  update public.audit_events e set target_name = '', target_id = case when e.target_type = 'email' then '' else e.target_id end
   where e.target_type in ('member', 'invite', 'account', 'email') and e.target_name like '%@%'
     and not exists (select 1 from public.profiles p where lower(p.email) = lower(e.target_name))
     and not exists (select 1 from public.team_invites i where lower(i.email) = lower(e.target_name))
     and not exists (select 1 from public.signup_allowed s where lower(s.email) = lower(e.target_name));
  perform set_config('studio.audit_forget', 'off', true);
end $$;
