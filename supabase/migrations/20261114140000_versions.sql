-- Step 4 of the hosted studio: version history of every design, case flow and component, with rollback.
-- The database records versions itself on every change (so nothing a person does is ever unrecorded):
-- edits by the same person within 10 minutes are folded into one automatic version, so the history reads as
-- "sessions of work" rather than keystrokes. People can also save named versions ("Before review"). Automatic
-- versions beyond the newest 200 of an item are pruned; named versions are kept until the item is deleted for good.
-- Rolling back = the studio opens a version's content as a normal (undoable) edit, which is itself recorded.

create table public.item_versions (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.items (id) on delete cascade,
  team_id uuid not null references public.teams (id) on delete cascade,
  revision integer not null,
  name text not null,
  data jsonb not null,
  message text check (message is null or char_length(message) between 1 and 200),
  named boolean not null default false,
  -- References profiles (which follow auth.users) so the history can show who made each version.
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index item_versions_item on public.item_versions (item_id, updated_at desc);

create function public.items_record_version() returns trigger
language plpgsql security definer set search_path = '' as $$
declare recent uuid;
begin
  if tg_op = 'UPDATE' and new.revision = old.revision then return null; end if;
  select v.id into recent from public.item_versions v
   where v.item_id = new.id and not v.named and v.created_by is not distinct from auth.uid()
     and v.updated_at > now() - interval '10 minutes'
     and v.updated_at = (select max(w.updated_at) from public.item_versions w where w.item_id = new.id)
   limit 1;
  if recent is not null then
    update public.item_versions set revision = new.revision, name = new.name, data = new.data, updated_at = now() where id = recent;
  else
    insert into public.item_versions (item_id, team_id, revision, name, data, created_by)
      values (new.id, new.team_id, new.revision, new.name, new.data, auth.uid());
    delete from public.item_versions where id in (
      select v.id from public.item_versions v where v.item_id = new.id and not v.named
       order by v.updated_at desc offset 200);
  end if;
  return null;
end $$;
create trigger items_record_version after insert or update on public.items
  for each row execute function public.items_record_version();

-- A named version of the item as it is now in the space.
create function public.name_version(item uuid, label text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare target public.items; created uuid;
begin
  select * into target from public.items where id = item;
  if target.id is null or not public.is_member(target.team_id) then raise exception 'Item not found.' using errcode = 'P0002'; end if;
  if not public.can_edit(target.team_id) then raise exception 'Viewers cannot save versions.' using errcode = '42501'; end if;
  if nullif(btrim(label), '') is null then raise exception 'Describe the version.' using errcode = '22023'; end if;
  insert into public.item_versions (item_id, team_id, revision, name, data, message, named, created_by)
    values (target.id, target.team_id, target.revision, target.name, target.data, left(btrim(label), 200), true, auth.uid())
    returning id into created;
  return created;
end $$;

-- Named versions can be removed by whoever saved them or a team owner; automatic ones are managed by the database.
create function public.delete_version(version uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare target public.item_versions;
begin
  select * into target from public.item_versions where id = version;
  if target.id is null or not public.is_member(target.team_id) then raise exception 'Version not found.' using errcode = 'P0002'; end if;
  if not target.named then raise exception 'Automatic versions cannot be deleted.' using errcode = '42501'; end if;
  if target.created_by is distinct from auth.uid() and public.my_role(target.team_id) is distinct from 'owner' then
    raise exception 'Only the person who saved it or a team owner can delete a named version.' using errcode = '42501';
  end if;
  delete from public.item_versions where id = version;
end $$;

alter table public.item_versions enable row level security;
create policy versions_read on public.item_versions for select to authenticated using (public.is_member(team_id));
revoke all on public.item_versions from anon, authenticated;
grant select on public.item_versions to authenticated;
grant execute on function public.name_version(uuid, text), public.delete_version(uuid) to authenticated;
