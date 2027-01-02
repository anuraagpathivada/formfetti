-- 1. How much one person can keep (owner, 2026-12-30). Off unless the owner of a studio sets the numbers: a self-hosted studio
--    has no limit. Counted over all spaces, by who made the item; the trash does not count. On the public studio:
--      update public.studio_limits set max_case_types = 1, max_designs = 30;
--    (30 designs = 15 forms with their recorded original and their redesign.)
alter table public.studio_limits
  add column max_case_types int check (max_case_types > 0),
  add column max_designs int check (max_designs > 0),
  add column unlimited text[] not null default '{}'; -- email addresses, lower case, that the two numbers do not apply to

create or replace function public.limited(person uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.studio_limits l join public.profiles p on lower(p.email) = any (l.unlimited) where p.id = person);
$$;
revoke execute on function public.limited(uuid) from public, anon, authenticated;

create or replace function public.person_count() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  most int;
begin
  if me is null or new.kind::text not in ('design', 'flow') then return new; end if;
  if tg_op = 'UPDATE' then
    if not (old.deleted_at is not null and new.deleted_at is null) then return new; end if;
    me := coalesce(old.created_by, me); -- taking something out of the trash counts for the person who made it
  end if;
  select case when new.kind::text = 'flow' then max_case_types else max_designs end into most from public.studio_limits;
  if most is null or not public.limited(me) then return new; end if;
  perform pg_advisory_xact_lock(hashtextextended('person:' || me::text, 0));
  -- Only in spaces the person is still in: what they left behind in a team is no longer theirs to delete.
  if (select count(*) from public.items i join public.team_members m on m.team_id = i.team_id and m.user_id = me
      where i.created_by = me and i.kind = new.kind and i.deleted_at is null) >= most then
    if me is distinct from auth.uid() then raise exception 'The person who made this already has as many as this studio keeps per person.' using errcode = '54000'; end if;
    raise exception '%', case when new.kind::text = 'flow'
      then format('This studio keeps %s case type%s per person. Delete it or start it over first (Manage case types), or run Formfetti yourself: there is no limit there.', most, case when most = 1 then '' else 's' end)
      else format('This studio keeps %s designs per person. Delete some first, or run Formfetti yourself: there is no limit there.', most) end using errcode = '54000';
  end if;
  return new;
end $$;
revoke execute on function public.person_count() from public, anon, authenticated;
create trigger items_person_count before insert or update of deleted_at on public.items for each row execute function public.person_count();

-- What the studio shows ("12 of 30 designs"). Empty numbers = no limit.
create or replace function public.my_limits() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'designs', (select count(*) from public.items i join public.team_members m on m.team_id = i.team_id and m.user_id = auth.uid() where i.created_by = auth.uid() and i.kind::text = 'design' and i.deleted_at is null),
    'flows', (select count(*) from public.items i join public.team_members m on m.team_id = i.team_id and m.user_id = auth.uid() where i.created_by = auth.uid() and i.kind::text = 'flow' and i.deleted_at is null),
    'maxDesigns', case when public.limited(auth.uid()) then l.max_designs end,
    'maxFlows', case when public.limited(auth.uid()) then l.max_case_types end)
  from public.studio_limits l;
$$;
revoke execute on function public.my_limits() from public, anon;
grant execute on function public.my_limits() to authenticated;

-- 2. Anthropic keys are no longer kept here: they stay in each person's own browser (src/ai-key-browser.ts).
drop function public.save_ai_key(text, text);
drop function public.my_ai_key();
drop function public.forget_ai_key();
drop table public.ai_keys;
drop function public.audit_ai_keys();

-- 3. An account with something in the trash could not be erased ("… is in the trash. Restore it first."): found 2026-12-30.
create or replace function public.items_stamp() returns trigger
language plpgsql security definer set search_path = '' as $$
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
  if old.deleted_at is not null and new.deleted_at is not null
     -- Deleting an account empties the names of the people on its trashed items: that is not an edit.
     and (new.name is distinct from old.name or new.data is distinct from old.data or new.summary is distinct from old.summary) then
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
