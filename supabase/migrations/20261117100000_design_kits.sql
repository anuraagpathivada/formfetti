-- Design kits (src/design-kits.ts): drafts are items of kind 'kit', with the same isolation as designs. Approval works
-- like your own components: only the space's owner approves (component_approvals), the approved copy is frozen and stays
-- in use while a newer draft is reviewed. Kits hold no code, so the publisher's approved_markups ignores them.

alter type public.item_kind add value if not exists 'kit';

create or replace function public.approve_component(item uuid, expected_revision integer, note text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare row public.items;
begin
  select * into row from public.items where id = item and deleted_at is null;
  if row.id is null or row.kind::text not in ('library', 'kit') then raise exception 'That component does not exist.' using errcode = '42501'; end if;
  if public.my_role(row.team_id) is distinct from 'owner' then raise exception 'Only the owner can approve components and kits.' using errcode = '42501'; end if;
  if row.revision <> expected_revision then raise exception 'It changed since you looked at it. Open it again.' using errcode = '40001'; end if;
  insert into public.component_approvals (item_id, team_id, approved_data, approved_revision, approved_by, approved_at, decision, decision_revision, note, decided_by)
  values (row.id, row.team_id, jsonb_set(row.data, '{status}', '"approved"'), row.revision, auth.uid(), now(), 'approved', row.revision, nullif(btrim(left(note, 1000)), ''), auth.uid())
  on conflict (item_id) do update set approved_data = excluded.approved_data, approved_revision = excluded.approved_revision, approved_by = excluded.approved_by,
    approved_at = excluded.approved_at, decision = 'approved', decision_revision = excluded.decision_revision, note = excluded.note, decided_by = excluded.decided_by, decided_at = now();
end $$;

create or replace function public.reject_component(item uuid, note text) returns void
language plpgsql security definer set search_path = '' as $$
declare row public.items;
begin
  select * into row from public.items where id = item and deleted_at is null;
  if row.id is null or row.kind::text not in ('library', 'kit') then raise exception 'That component does not exist.' using errcode = '42501'; end if;
  if public.my_role(row.team_id) is distinct from 'owner' then raise exception 'Only the owner can ask for changes.' using errcode = '42501'; end if;
  if note is null or char_length(btrim(note)) = 0 then raise exception 'Say what needs to change.' using errcode = '22023'; end if;
  insert into public.component_approvals (item_id, team_id, decision, decision_revision, note, decided_by)
  values (row.id, row.team_id, 'rejected', row.revision, left(btrim(note), 1000), auth.uid())
  on conflict (item_id) do update set decision = 'rejected', decision_revision = excluded.decision_revision, note = excluded.note, decided_by = excluded.decided_by, decided_at = now();
end $$;

create or replace function public.approved_markups(team uuid) returns setof text
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_member(team) then raise exception 'Not a member of this space.' using errcode = '42501'; end if;
  return query select coalesce(nullif(a.approved_data ->> 'markup', ''), a.approved_data ->> 'code') from public.component_approvals a join public.items i on i.id = a.item_id
    where a.team_id = team and a.approved_data is not null and i.deleted_at is null and i.kind::text = 'library';
end $$;
