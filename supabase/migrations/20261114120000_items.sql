-- Step 2 of the hosted studio: designs, case flows and saved components live in a space (personal space or team).
-- One table for all three kinds, so isolation, trash, edit locks and versions are written (and tested) once.
-- Isolation rule: members of the space read; owners and developers write; viewers only read. Nothing is ever
-- visible outside the space, and an item can never move to another space (copy it instead).
-- Deleting moves an item to the space's trash for 30 days; owners can delete it for good before that.

create type public.item_kind as enum ('design', 'flow', 'component');

create table public.items (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  kind public.item_kind not null,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  -- The design / flow / component itself, validated again by the studio when it is opened.
  data jsonb not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 2000000),
  -- Small facts shown in lists without downloading the data (e.g. number of components).
  summary jsonb not null default '{}' check (jsonb_typeof(summary) = 'object' and octet_length(summary::text) <= 2000),
  revision integer not null default 1,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  deleted_by uuid references auth.users (id) on delete set null
);
create index items_space on public.items (team_id, kind) where deleted_at is null;
create index items_trash on public.items (team_id, deleted_at) where deleted_at is not null;

create function public.can_edit(team uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(public.my_role(team) in ('owner', 'developer'), false)
$$;

-- Who did what is set by the database, never by the client; revision counts every change (optimistic concurrency).
create function public.items_stamp() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := auth.uid(); new.updated_by := auth.uid();
    new.created_at := now(); new.updated_at := now(); new.revision := 1;
    new.deleted_at := null; new.deleted_by := null;
    return new;
  end if;
  if new.id <> old.id or new.kind <> old.kind or new.team_id <> old.team_id or new.created_by is distinct from old.created_by
     or new.created_at <> old.created_at then
    raise exception 'An item cannot move to another space or change kind; make a copy instead.' using errcode = '42501';
  end if;
  if old.deleted_at is not null and new.deleted_at is not null then
    raise exception '"%" is in the trash. Restore it first.', old.name using errcode = '42501';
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
create trigger items_stamp before insert or update on public.items for each row execute function public.items_stamp();

alter table public.items enable row level security;
create policy items_read on public.items for select to authenticated using (public.is_member(team_id));
create policy items_insert on public.items for insert to authenticated with check (public.can_edit(team_id));
create policy items_update on public.items for update to authenticated
  using (public.can_edit(team_id) and deleted_at is null) with check (public.can_edit(team_id));

revoke all on public.items from anon, authenticated;
grant select on public.items to authenticated;
grant insert (id, team_id, kind, name, data, summary) on public.items to authenticated;
grant update (name, data, summary) on public.items to authenticated;

-- Trash ---------------------------------------------------------------------------------------------------------
create function public.purge_trash(team uuid) returns void
language sql security definer set search_path = '' as $$
  delete from public.items where team_id = team and deleted_at < now() - interval '30 days'
$$;

create function public.trash_item(item uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare target public.items;
begin
  select * into target from public.items where id = item;
  if target.id is null or not public.is_member(target.team_id) then raise exception 'Item not found.' using errcode = 'P0002'; end if;
  if not public.can_edit(target.team_id) then raise exception 'Viewers cannot delete.' using errcode = '42501'; end if;
  if target.deleted_at is null then
    update public.items set deleted_at = now(), deleted_by = auth.uid() where id = item;
  end if;
  perform public.purge_trash(target.team_id);
end $$;

create function public.restore_item(item uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare target public.items;
begin
  select * into target from public.items where id = item;
  if target.id is null or not public.is_member(target.team_id) then raise exception 'Item not found.' using errcode = 'P0002'; end if;
  if not public.can_edit(target.team_id) then raise exception 'Viewers cannot restore.' using errcode = '42501'; end if;
  update public.items set deleted_at = null, deleted_by = null where id = item;
  return target.name;
end $$;

create function public.delete_item_forever(item uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare target public.items;
begin
  select * into target from public.items where id = item;
  if target.id is null or not public.is_member(target.team_id) then raise exception 'Item not found.' using errcode = 'P0002'; end if;
  if public.my_role(target.team_id) is distinct from 'owner' then raise exception 'Only owners can delete for good.' using errcode = '42501'; end if;
  if target.deleted_at is null then raise exception 'Move it to the trash first.' using errcode = '42501'; end if;
  delete from public.items where id = item;
end $$;

grant execute on function public.can_edit(uuid), public.trash_item(uuid), public.restore_item(uuid),
  public.delete_item_forever(uuid) to authenticated;
revoke execute on function public.purge_trash(uuid) from authenticated;

-- Postgres grants EXECUTE on new functions to PUBLIC by default, and a schema-level default cannot take that away
-- (step 1's "alter default privileges in schema public" did not). Close it for every function in the schema and
-- for functions created later by the migration role; each migration grants what signed-in people may call.
revoke execute on all functions in schema public from public, anon;
alter default privileges revoke execute on functions from public;
grant execute on function public.can_edit(uuid), public.trash_item(uuid), public.restore_item(uuid),
  public.delete_item_forever(uuid), public.create_team(text), public.rename_team(uuid, text), public.delete_team(uuid),
  public.invite_member(uuid, text, public.team_role), public.accept_invite(uuid), public.decline_invite(uuid),
  public.set_member_role(uuid, uuid, public.team_role), public.remove_member(uuid, uuid),
  public.my_role(uuid), public.is_member(uuid), public.my_email() to authenticated;
