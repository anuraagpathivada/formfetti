-- Step 2: designs, flows and components in spaces. Isolation between people and teams, roles, trash.
\set ON_ERROR_STOP on
select tests.person('dana@example.com'), tests.person('erin@example.com'), tests.person('vic@example.com'), tests.person('eve@example.com');

-- Dana makes a team with Erin (developer) and Vic (viewer).
select tests.act_as('dana'); set role authenticated;
select public.create_team('Design Guild');
reset role;
insert into tests.ids select 'guild', id from public.teams where name = 'Design Guild';
insert into tests.ids select 'dana-space', id from public.teams where personal and created_by = tests.id('dana');
insert into tests.ids select 'eve-space', id from public.teams where personal and created_by = tests.id('eve');
insert into public.team_members (team_id, user_id, role) values (tests.id('guild'), tests.id('erin'), 'developer'), (tests.id('guild'), tests.id('vic'), 'viewer');

-- Dana saves one design in her personal space and one in the team.
select tests.act_as('dana'); set role authenticated;
insert into public.items (id, team_id, kind, name, data) values
  ('00000000-0000-4000-8000-000000000001', tests.id('dana-space'), 'design', 'Private draft', '{"name":"Private draft"}'),
  ('00000000-0000-4000-8000-000000000002', tests.id('guild'), 'design', 'Claims intake', '{"name":"Claims intake"}');
select tests.rows('select * from public.items', 2, 'dana sees both of her items');
-- The database, not the client, says who created it and when.
select tests.fails($$insert into public.items (team_id, kind, name, data, created_by) values (tests.id('dana-space'), 'design', 'Forged', '{}', tests.id('eve'))$$, 'permission denied');
select tests.fails($$insert into public.items (team_id, kind, name, data, revision) values (tests.id('dana-space'), 'design', 'Forged', '{}', 99)$$, 'permission denied');
select tests.rows($$select * from public.items where created_by = auth.uid() and revision = 1$$, 2, 'created_by and revision are stamped');
-- Data must be a JSON object of sane size.
select tests.fails($$insert into public.items (team_id, kind, name, data) values (tests.id('dana-space'), 'design', 'Bad', '[1,2]')$$, 'check');
select tests.fails($$insert into public.items (team_id, kind, name, data) values (tests.id('dana-space'), 'design', '  ', '{}')$$, 'check');

-- Eve: in no team with Dana. Sees nothing, cannot write into Dana's spaces, cannot guess ids.
select tests.act_as('eve'); set role authenticated;
select tests.rows('select * from public.items', 0, 'eve sees no items');
select tests.fails($$insert into public.items (team_id, kind, name, data) values (tests.id('guild'), 'design', 'Planted', '{}')$$, 'row-level security');
select tests.fails($$insert into public.items (team_id, kind, name, data) values (tests.id('dana-space'), 'design', 'Planted', '{}')$$, 'row-level security');
update public.items set name = 'Hijacked' where id = '00000000-0000-4000-8000-000000000002';
select tests.fails($$select public.trash_item('00000000-0000-4000-8000-000000000002')$$, 'not found');
select tests.fails($$select public.restore_item('00000000-0000-4000-8000-000000000002')$$, 'not found');
-- Eve cannot move her own item into Dana's team either.
insert into public.items (id, team_id, kind, name, data) values ('00000000-0000-4000-8000-000000000009', tests.id('eve-space'), 'design', 'Eve work', '{}');
select tests.fails($$update public.items set team_id = tests.id('guild') where id = '00000000-0000-4000-8000-000000000009'$$, 'permission denied');
reset role;
select tests.rows($$select * from public.items where name = 'Hijacked'$$, 0, 'eve''s update changed nothing');

-- Erin (developer) sees and edits the team design, but not Dana's personal draft.
select tests.act_as('erin'); set role authenticated;
select tests.rows('select * from public.items', 1, 'erin sees only the team item');
update public.items set data = '{"name":"Claims intake","v":2}' where id = '00000000-0000-4000-8000-000000000002';
select tests.rows($$select * from public.items where revision = 2 and updated_by = auth.uid()$$, 1, 'an edit bumps the revision and records erin');
-- A rename-free, data-free update does not count as a change.
update public.items set name = name where id = '00000000-0000-4000-8000-000000000002';
select tests.rows($$select * from public.items where revision = 2$$, 1, 'a no-op update keeps the revision');
update public.items set data = '{"x":1}' where id = '00000000-0000-4000-8000-000000000001';
-- After a few runs Postgres switches the stamp trigger's checks to a generic plan, which checks every table the plan
-- names at start (auth.users included) even when the branch never runs: edits then failed now and then with
-- "permission denied for table users" (seen live on 2026-11-15). Forcing the generic plan reproduces that every time.
set plan_cache_mode = force_generic_plan;
update public.items set data = '{"name":"Claims intake","v":3}' where id = '00000000-0000-4000-8000-000000000002';
update public.items set data = '{"name":"Claims intake","v":4}' where id = '00000000-0000-4000-8000-000000000002';
select tests.rows($$select * from public.items where revision = 4$$, 1, 'edits keep working once Postgres uses a generic plan');
reset plan_cache_mode;
reset role;
select tests.rows($$select * from public.items where id = '00000000-0000-4000-8000-000000000001' and data = '{"name":"Private draft"}'$$, 1, 'erin could not touch dana''s personal draft');

-- Vic (viewer) reads the team design and cannot change, trash or add anything.
select tests.act_as('vic'); set role authenticated;
select tests.rows('select * from public.items', 1, 'vic sees the team item');
update public.items set data = '{}' where id = '00000000-0000-4000-8000-000000000002';
select tests.fails($$insert into public.items (team_id, kind, name, data) values (tests.id('guild'), 'design', 'Viewer item', '{}')$$, 'row-level security');
select tests.fails($$select public.trash_item('00000000-0000-4000-8000-000000000002')$$, 'Viewers cannot delete');
reset role;
select tests.rows($$select * from public.items where id = '00000000-0000-4000-8000-000000000002' and revision = 4$$, 1, 'vic changed nothing');

-- Trash: developers move items to the trash and back; items in the trash cannot be edited; only owners purge.
select tests.act_as('erin'); set role authenticated;
select public.trash_item('00000000-0000-4000-8000-000000000002');
update public.items set data = '{"in":"trash"}' where id = '00000000-0000-4000-8000-000000000002';
select tests.fails($$select public.delete_item_forever('00000000-0000-4000-8000-000000000002')$$, 'Only owners');
select public.restore_item('00000000-0000-4000-8000-000000000002');
select tests.rows($$select * from public.items where deleted_at is null and data ? 'v'$$, 1, 'restored unchanged');
select public.trash_item('00000000-0000-4000-8000-000000000002');
reset role;
select tests.act_as('dana'); set role authenticated;
select public.delete_item_forever('00000000-0000-4000-8000-000000000002');
select tests.fails($$select public.delete_item_forever('00000000-0000-4000-8000-000000000001')$$, 'trash first');
reset role;
select tests.rows($$select * from public.items where id = '00000000-0000-4000-8000-000000000002'$$, 0, 'deleted for good');

-- Items in the trash for more than 30 days are purged the next time anything in that space is trashed.
insert into public.items (id, team_id, kind, name, data, deleted_at) values ('00000000-0000-4000-8000-000000000003', tests.id('dana-space'), 'flow', 'Old flow', '{}', now() - interval '31 days');
update public.items set deleted_at = now() - interval '31 days' where id = '00000000-0000-4000-8000-000000000003';
select tests.act_as('dana'); set role authenticated;
insert into public.items (id, team_id, kind, name, data) values ('00000000-0000-4000-8000-000000000004', tests.id('dana-space'), 'component', 'Card', '{}');
select public.trash_item('00000000-0000-4000-8000-000000000004');
reset role;
select tests.rows($$select * from public.items where id = '00000000-0000-4000-8000-000000000003'$$, 0, 'old trash purged');
select tests.rows($$select * from public.items where id = '00000000-0000-4000-8000-000000000004'$$, 1, 'fresh trash kept');

-- Signed-out visitors: nothing.
select tests.act_as(null); set role anon;
select tests.fails('select * from public.items', 'permission denied');
select tests.fails($$select public.trash_item('00000000-0000-4000-8000-000000000001')$$, 'permission denied');
reset role;
select 'items: all checks passed';

-- Redesign holds (2026-12-22): a case type that lists redesigns keeps that list and stays out of the trash.
select tests.act_as('erin'); set role authenticated;
insert into public.items (id, team_id, kind, name, data) values ('00000000-0000-4000-8000-000000000010', tests.id('guild'), 'flow', 'Held flow',
  '{"stages":[{"steps":[{"redesignId":"r1","versions":["r1","r2"]}]}]}');
update public.items set data = '{"stages":[{"steps":[{"redesignId":"r2","versions":["r2"]}]}],"heldRedesigns":["r1"]}' where id = '00000000-0000-4000-8000-000000000010';
select tests.fails($$update public.items set data = '{"stages":[{"steps":[{}]}]}' where id = '00000000-0000-4000-8000-000000000010'$$, 'would no longer hold');
select tests.fails($$select public.trash_item('00000000-0000-4000-8000-000000000010')$$, 'stays in the space');
insert into public.items (id, team_id, kind, name, data) values ('00000000-0000-4000-8000-000000000011', tests.id('guild'), 'flow', 'Plain flow', '{"stages":[]}');
select public.trash_item('00000000-0000-4000-8000-000000000011');
reset role;
select tests.rows($$select * from public.items where id = '00000000-0000-4000-8000-000000000010' and deleted_at is null and data->'heldRedesigns' = '["r1"]'$$, 1, 'the hold moved to heldRedesigns and the case type stayed');
select tests.rows($$select * from public.items where id = '00000000-0000-4000-8000-000000000011' and deleted_at is not null$$, 1, 'a case type without redesigns can be trashed');
-- The id list matches the studio's parser: strings only, and a version equal to the recorded screen is not a redesign.
select tests.rows($$select 1 where public.flow_redesign_ids('{"stages":[{"steps":[{"designId":"d","redesignId":5,"versions":["d","v",7]}]}],"heldRedesigns":"x"}') = array['v']$$, 1, 'only string ids that are redesigns');
