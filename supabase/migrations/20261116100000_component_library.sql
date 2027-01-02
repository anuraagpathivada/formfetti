-- Your own components. Drafts are items of kind 'library' (same isolation as designs:
-- members read, owners and developers write). Approval lives apart, written only by the space's owner through
-- approve_component / reject_component: a developer editing a draft can never mark it approved. The approved version is
-- a frozen copy and stays in use while a newer draft is reviewed. The owner can make a member a Publisher, who may
-- publish designs with these components to Pega (the online publisher asks can_publish / approved_markups).

alter type public.item_kind add value if not exists 'library';

alter table public.team_members add column if not exists publisher boolean not null default false;

create table public.component_approvals (
  item_id uuid primary key references public.items (id) on delete cascade,
  team_id uuid not null references public.teams (id) on delete cascade,
  -- The version in use (null until first approved).
  approved_data jsonb check (approved_data is null or (jsonb_typeof(approved_data) = 'object' and octet_length(approved_data::text) <= 200000)),
  approved_revision integer,
  approved_by uuid references auth.users (id) on delete set null,
  approved_at timestamptz,
  -- The owner's latest decision on the current draft.
  decision text not null check (decision in ('approved', 'rejected')),
  decision_revision integer not null,
  note text check (note is null or char_length(note) <= 1000),
  decided_by uuid references auth.users (id) on delete set null,
  decided_at timestamptz not null default now()
);
create index component_approvals_team on public.component_approvals (team_id);
alter table public.component_approvals enable row level security;
create policy approvals_read on public.component_approvals for select to authenticated using (public.is_member(team_id));
revoke all on public.component_approvals from anon, authenticated;
grant select on public.component_approvals to authenticated;

create function public.approve_component(item uuid, expected_revision integer, note text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare row public.items;
begin
  select * into row from public.items where id = item and deleted_at is null;
  if row.id is null or row.kind::text <> 'library' then raise exception 'That component does not exist.' using errcode = '42501'; end if;
  if public.my_role(row.team_id) is distinct from 'owner' then raise exception 'Only the owner can approve components.' using errcode = '42501'; end if;
  if row.revision <> expected_revision then raise exception 'The component changed since you looked at it. Open it again.' using errcode = '40001'; end if;
  insert into public.component_approvals (item_id, team_id, approved_data, approved_revision, approved_by, approved_at, decision, decision_revision, note, decided_by)
  values (row.id, row.team_id, jsonb_set(row.data, '{status}', '"approved"'), row.revision, auth.uid(), now(), 'approved', row.revision, nullif(btrim(left(note, 1000)), ''), auth.uid())
  on conflict (item_id) do update set approved_data = excluded.approved_data, approved_revision = excluded.approved_revision, approved_by = excluded.approved_by,
    approved_at = excluded.approved_at, decision = 'approved', decision_revision = excluded.decision_revision, note = excluded.note, decided_by = excluded.decided_by, decided_at = now();
end $$;

create function public.reject_component(item uuid, note text) returns void
language plpgsql security definer set search_path = '' as $$
declare row public.items;
begin
  select * into row from public.items where id = item and deleted_at is null;
  if row.id is null or row.kind::text <> 'library' then raise exception 'That component does not exist.' using errcode = '42501'; end if;
  if public.my_role(row.team_id) is distinct from 'owner' then raise exception 'Only the owner can ask for changes.' using errcode = '42501'; end if;
  if note is null or char_length(btrim(note)) = 0 then raise exception 'Say what needs to change.' using errcode = '22023'; end if;
  insert into public.component_approvals (item_id, team_id, decision, decision_revision, note, decided_by)
  values (row.id, row.team_id, 'rejected', row.revision, left(btrim(note), 1000), auth.uid())
  on conflict (item_id) do update set decision = 'rejected', decision_revision = excluded.decision_revision, note = excluded.note, decided_by = excluded.decided_by, decided_at = now();
end $$;

create function public.set_publisher(team uuid, member uuid, allowed boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if public.my_role(team) is distinct from 'owner' then raise exception 'Only the owner can choose Publishers.' using errcode = '42501'; end if;
  update public.team_members set publisher = coalesce(allowed, false) where team_id = team and user_id = member and role <> 'viewer';
  if not found then raise exception 'That person is not a developer or owner of this team.' using errcode = '22023'; end if;
end $$;

create function public.can_publish(team uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select role = 'owner' or publisher from public.team_members where team_id = team and user_id = auth.uid()), false)
$$;

-- The approved markup of every component in a space, for the online publisher to compare with what it bundles.
create function public.approved_markups(team uuid) returns setof text
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_member(team) then raise exception 'Not a member of this space.' using errcode = '42501'; end if;
  -- Templates: their markup; React components: their code.
  return query select coalesce(nullif(a.approved_data ->> 'markup', ''), a.approved_data ->> 'code') from public.component_approvals a join public.items i on i.id = a.item_id
    where a.team_id = team and a.approved_data is not null and i.deleted_at is null;
end $$;

revoke all on function public.approve_component(uuid, integer, text), public.reject_component(uuid, text), public.set_publisher(uuid, uuid, boolean), public.can_publish(uuid), public.approved_markups(uuid) from public, anon;
grant execute on function public.approve_component(uuid, integer, text), public.reject_component(uuid, text), public.set_publisher(uuid, uuid, boolean), public.can_publish(uuid), public.approved_markups(uuid) to authenticated;
