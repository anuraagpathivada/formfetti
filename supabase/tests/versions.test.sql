-- Step 4: every change is recorded; same-person edits within 10 minutes fold into one automatic version; named
-- versions; history is visible to the space only; nobody can forge or edit history.
\set ON_ERROR_STOP on
select tests.person('hana@example.com'), tests.person('ivan@example.com'), tests.person('wes@example.com'), tests.person('zed@example.com');
select tests.act_as('hana'); set role authenticated;
select public.create_team('History Team');
reset role;
insert into tests.ids select 'history', id from public.teams where name = 'History Team';
insert into public.team_members (team_id, user_id, role) values (tests.id('history'), tests.id('ivan'), 'developer'), (tests.id('history'), tests.id('wes'), 'viewer');

select tests.act_as('hana'); set role authenticated;
insert into public.items (id, team_id, kind, name, data) values ('20000000-0000-4000-8000-000000000001', tests.id('history'), 'design', 'Report', '{"v":1}');
select tests.rows($$select * from public.item_versions where revision = 1$$, 1, 'creating records the first version');
update public.items set data = '{"v":2}' where id = '20000000-0000-4000-8000-000000000001';
update public.items set data = '{"v":3}' where id = '20000000-0000-4000-8000-000000000001';
select tests.rows($$select * from public.item_versions$$, 1, 'hana''s quick edits fold into one automatic version');
select tests.rows($$select * from public.item_versions where revision = 3 and data = '{"v":3}'$$, 1, 'the folded version holds the latest content');
select public.name_version('20000000-0000-4000-8000-000000000001', 'Before review');
select tests.fails($$select public.name_version('20000000-0000-4000-8000-000000000001', '   ')$$, 'Describe');
-- History cannot be written or changed directly.
select tests.fails($$insert into public.item_versions (item_id, team_id, revision, name, data) values ('20000000-0000-4000-8000-000000000001', tests.id('history'), 9, 'x', '{}')$$, 'permission denied');
select tests.fails($$update public.item_versions set data = '{}'$$, 'permission denied');
select tests.fails($$delete from public.item_versions$$, 'permission denied');
reset role;
-- Ten minutes later, another edit by hana starts a new automatic version.
update public.item_versions set updated_at = now() - interval '11 minutes' where not named;
select tests.act_as('hana'); set role authenticated;
update public.items set data = '{"v":4}' where id = '20000000-0000-4000-8000-000000000001';
select tests.rows($$select * from public.item_versions where not named$$, 2, 'a later session is a new version');
reset role;

-- Ivan's edit right after hana's is his own version (who changed what stays visible).
select tests.act_as('ivan'); set role authenticated;
update public.items set data = '{"v":5}' where id = '20000000-0000-4000-8000-000000000001';
select tests.rows($$select * from public.item_versions where created_by = auth.uid()$$, 1, 'ivan''s edit is recorded as his');
select tests.fails($$select public.delete_version((select id from public.item_versions where named))$$, 'Only the person who saved it');
select tests.fails($$select public.delete_version((select id from public.item_versions where not named limit 1))$$, 'Automatic versions');
reset role;

-- Wes (viewer) reads the history but cannot name versions; Zed (outsider) sees nothing.
select tests.act_as('wes'); set role authenticated;
select tests.rows($$select * from public.item_versions$$, 4, 'wes reads the history');
select tests.fails($$select public.name_version('20000000-0000-4000-8000-000000000001', 'Mine')$$, 'Viewers');
reset role;
select tests.act_as('zed'); set role authenticated;
select tests.rows($$select * from public.item_versions$$, 0, 'zed sees no history');
select tests.fails($$select public.name_version('20000000-0000-4000-8000-000000000001', 'Mine')$$, 'not found');
reset role;

-- The owner deletes the named version; deleting the item for good removes its history.
select tests.act_as('hana'); set role authenticated;
select public.delete_version((select id from public.item_versions where named));
select tests.rows($$select * from public.item_versions where named$$, 0, 'named version deleted');
select public.trash_item('20000000-0000-4000-8000-000000000001');
select public.delete_item_forever('20000000-0000-4000-8000-000000000001');
reset role;
select tests.rows($$select * from public.item_versions where item_id = '20000000-0000-4000-8000-000000000001'$$, 0, 'history goes with the item');
select 'versions: all checks passed';
