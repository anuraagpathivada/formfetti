-- Redesign holds on case types (journey redesign, 2026-12-22; Fable reviews 9cbca80…3927c68).
-- A case type (kind 'flow') lists the designs that are, or were, redesigns of its steps: steps[].redesignId,
-- steps[].versions[] and heldRedesigns[]. The studio lets such a design reach Pega only through its guarded run, and
-- every device learns which designs those are from the case type. So the database keeps that list from shrinking and
-- keeps a case type that has one out of the trash, whatever studio build (old or new) is writing.

create function public.flow_redesign_ids(data jsonb) returns text[]
language sql immutable set search_path = '' as $$
  -- The same ids the studio's parser keeps (src/flow.ts parseFlow): strings only, and a version equal to the step's
  -- recorded screen (designId) is not a redesign.
  with steps as (select jsonb_path_query(data, 'lax $.stages[*].steps[*] ? (@.type() == "object")') as s)
  select coalesce(array_agg(distinct id), '{}') from (
    select s->>'redesignId' as id from steps where jsonb_typeof(s->'redesignId') = 'string'
    union all
    select v #>> '{}' from steps, jsonb_array_elements(case when jsonb_typeof(s->'versions') = 'array' then s->'versions' else '[]'::jsonb end) v
      where jsonb_typeof(v) = 'string' and v #>> '{}' is distinct from s->>'designId'
    union all
    select v #>> '{}' from jsonb_array_elements(case when jsonb_typeof(data->'heldRedesigns') = 'array' then data->'heldRedesigns' else '[]'::jsonb end) v
      where jsonb_typeof(v) = 'string'
  ) ids where id <> ''
$$;

create function public.items_keep_redesign_holds() returns trigger
language plpgsql security definer set search_path = '' as $$
declare lost text[];
begin
  if new.kind <> 'flow' then return new; end if;
  if old.deleted_at is null and new.deleted_at is not null and cardinality(public.flow_redesign_ids(old.data)) > 0 then
    raise exception '"%" has redesigned screens, so it stays in the space: it is what keeps them going into Pega only through Publish to Pega. Rename it instead.', old.name using errcode = 'P0001';
  end if;
  if new.data is distinct from old.data then
    select coalesce(array_agg(id), '{}') into lost from unnest(public.flow_redesign_ids(old.data)) id
      where not id = any(public.flow_redesign_ids(new.data));
    if cardinality(lost) > 0 then
      raise exception '"%" would no longer hold % redesigned screen(s). Update the studio (reload the page) and try again.', old.name, cardinality(lost) using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;

create trigger items_keep_redesign_holds before update of data, deleted_at on public.items
  for each row execute function public.items_keep_redesign_holds();

revoke all on function public.flow_redesign_ids(jsonb) from public, anon, authenticated;
revoke all on function public.items_keep_redesign_holds() from public, anon, authenticated;

-- A case type with redesigns already in the trash when this guard arrives comes back, so a purge never removes it.
-- It gets a name of its own (names are unique among items not in the trash).
update public.items set deleted_at = null, deleted_by = null, name = left(btrim(name), 100) || ' (restored ' || left(id::text, 8) || ')'
  where kind = 'flow' and deleted_at is not null and cardinality(public.flow_redesign_ids(data)) > 0;
