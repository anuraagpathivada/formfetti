-- Permanent erasure of an account, for the studio's administrator only (SQL editor; not callable through the API).
-- Account deletion in the studio stays a soft delete (disable_my_account). This is the separate, deliberate step that
-- removes a person for good, for example on a data-erasure request:
--   select public.erase_account('person@example.com', 'person@example.com');
-- Rules:
--  - only a disabled account can be erased (disable first; it can still be enabled again until it is erased);
--  - the address must be given twice, as a typed confirmation;
--  - shared teams the person created are handed to another member first (an owner, else the longest-standing member,
--    who becomes owner), so teammates keep the team, its designs and versions; a team with no other member goes;
--  - the person's personal space and its items, their memberships, invites, Pega server, runner tickets and AI key are
--    removed; items and versions in shared teams stay, with their author fields emptied (they pointed at the person).
-- Returns what was done, for the administrator's record.

-- Items: the author column empties itself when the author's account is deleted (on delete set null). The stamp trigger
-- refused that as "moving" the item, so deleting any account that authored items in a shared team failed (also from the
-- Supabase dashboard). It now allows exactly that: the author becoming empty because the account no longer exists.
create or replace function public.items_stamp() returns trigger
language plpgsql set search_path = '' as $$
declare holder text;
begin
  if tg_op = 'INSERT' then
    new.created_by := auth.uid(); new.updated_by := auth.uid();
    new.created_at := now(); new.updated_at := now(); new.revision := 1;
    new.deleted_at := null; new.deleted_by := null; new.locked_by := null; new.lock_expires := null;
    return new;
  end if;
  if new.id <> old.id or new.kind <> old.kind or new.team_id <> old.team_id or new.created_at <> old.created_at
     -- The author changes only when that account was deleted (the foreign key empties it): see below.
     or (new.created_by is distinct from old.created_by
         and not (new.created_by is null and not exists (select 1 from auth.users u where u.id = old.created_by))) then
    raise exception 'An item cannot move to another space or change kind; make a copy instead.' using errcode = '42501';
  end if;
  if old.deleted_at is not null and new.deleted_at is not null then
    raise exception '"%" is in the trash. Restore it first.', old.name using errcode = '42501';
  end if;
  if new.name is distinct from old.name or new.data is distinct from old.data or new.summary is distinct from old.summary
     or new.deleted_at is distinct from old.deleted_at then
    if old.locked_by is not null and old.lock_expires > now() and old.locked_by is distinct from auth.uid() then
      select coalesce(nullif(p.display_name, ''), p.email) into holder from public.profiles p where p.id = old.locked_by;
      raise exception '% is editing "%" right now. Your change was not saved.', coalesce(holder, 'Someone'), old.name using errcode = '55P03';
    end if;
  end if;
  if new.name is distinct from old.name or new.data is distinct from old.data or new.summary is distinct from old.summary then
    new.revision := old.revision + 1;
    new.updated_at := now();
    new.updated_by := auth.uid();
  else
    new.revision := old.revision;
  end if;
  return new;
end $$;

create function public.erase_account(address text, confirm text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  person uuid;
  heir uuid;
  team record;
  handed jsonb := '[]'::jsonb;
  removed_teams int := 0;
  personal_items int := 0;
begin
  if lower(btrim(coalesce(address, ''))) <> lower(btrim(coalesce(confirm, ''))) or btrim(coalesce(address, '')) = '' then
    raise exception 'Type the address twice to confirm.' using errcode = '22023';
  end if;
  select id into person from public.profiles where lower(email) = lower(btrim(address));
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
      update public.team_members set role = 'owner' where team_id = team.id and user_id = heir;
      update public.teams set created_by = heir where id = team.id;
      handed := handed || jsonb_build_object('team', team.name, 'owner', (select email from public.profiles where id = heir));
    end if;
  end loop;

  -- Invites the person sent to shared teams stay valid under the new owner of each team.
  update public.team_invites i set invited_by = t.created_by from public.teams t
   where i.team_id = t.id and i.invited_by = person and t.created_by <> person;

  -- The account itself: profiles, personal space, memberships, Pega server, tickets and AI key follow by cascade;
  -- author columns on shared items and versions become empty (on delete set null).
  delete from auth.users where id = person;

  return jsonb_build_object('erased', lower(btrim(address)), 'personalItems', personal_items, 'teamsHandedOver', handed, 'teamsRemoved', removed_teams);
end $$;

revoke execute on function public.erase_account(text, text) from public, anon, authenticated;
