-- Step 3 of the hosted studio: one editor at a time, and no two items of a kind with the same name in a space.
-- Edit locks: opening a design or case flow claims it for two minutes; the studio renews the claim while it is
-- open and gives it back when it closes. While someone else holds a live claim, the database refuses changes to
-- the item from anyone else (so the rule holds even for API calls that skip the studio). A claim nobody renews
-- expires on its own (closed laptop, lost connection).

-- Unique names per space and kind (case- and space-insensitive), ignoring the trash. Names already used twice
-- (from before this rule) get " (2)", " (3)"… on all but the oldest, so the rule can be added without losing anything.
with ranked as (
  select id, name, row_number() over (partition by team_id, kind, lower(btrim(name)) order by created_at, id) as n
  from public.items where deleted_at is null
)
update public.items i
   set name = left(r.name, 110) || ' (' || r.n || ')',
       data = case when jsonb_typeof(i.data -> 'name') = 'string' then jsonb_set(i.data, '{name}', to_jsonb(left(r.name, 110) || ' (' || r.n || ')')) else i.data end
  from ranked r where r.id = i.id and r.n > 1;
create unique index items_unique_name on public.items (team_id, kind, lower(btrim(name))) where deleted_at is null;

alter table public.items
  add column locked_by uuid references auth.users (id) on delete set null,
  add column lock_expires timestamptz;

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
  if new.id <> old.id or new.kind <> old.kind or new.team_id <> old.team_id or new.created_by is distinct from old.created_by
     or new.created_at <> old.created_at then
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

-- Claim (or renew) the edit lock. Returns who holds it: { ok, holder, until }.
create function public.claim_item(item uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare target public.items; holder text;
begin
  select * into target from public.items where id = item for update;
  if target.id is null or not public.is_member(target.team_id) then return jsonb_build_object('ok', true, 'missing', true); end if;
  if not public.can_edit(target.team_id) then return jsonb_build_object('ok', false, 'viewer', true); end if;
  if target.locked_by is null or target.lock_expires <= now() or target.locked_by = auth.uid() then
    update public.items set locked_by = auth.uid(), lock_expires = now() + interval '2 minutes' where id = item;
    return jsonb_build_object('ok', true, 'until', now() + interval '2 minutes');
  end if;
  select coalesce(nullif(p.display_name, ''), p.email) into holder from public.profiles p where p.id = target.locked_by;
  return jsonb_build_object('ok', false, 'holder', coalesce(holder, 'Someone'), 'until', target.lock_expires);
end $$;

create function public.release_item(item uuid) returns void
language sql security definer set search_path = '' as $$
  update public.items set locked_by = null, lock_expires = null where id = item and locked_by = (select auth.uid())
$$;

-- Restoring from the trash never collides: a name taken meanwhile gets " (restored)", then a number.
create or replace function public.restore_item(item uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare target public.items; candidate text; n int := 1;
begin
  select * into target from public.items where id = item;
  if target.id is null or not public.is_member(target.team_id) then raise exception 'Item not found.' using errcode = 'P0002'; end if;
  if not public.can_edit(target.team_id) then raise exception 'Viewers cannot restore.' using errcode = '42501'; end if;
  candidate := target.name;
  while exists (select 1 from public.items o where o.team_id = target.team_id and o.kind = target.kind and o.deleted_at is null
                 and o.id <> target.id and lower(btrim(o.name)) = lower(btrim(candidate))) loop
    n := n + 1;
    candidate := left(target.name, 100) || case when n = 2 then ' (restored)' else ' (restored ' || n || ')' end;
  end loop;
  update public.items set deleted_at = null, deleted_by = null, name = candidate,
    data = case when jsonb_typeof(data -> 'name') = 'string' then jsonb_set(data, '{name}', to_jsonb(candidate)) else data end
    where id = item;
  return candidate;
end $$;

grant execute on function public.claim_item(uuid), public.release_item(uuid), public.restore_item(uuid) to authenticated;
