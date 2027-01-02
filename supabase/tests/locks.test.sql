-- Step 3: edit locks (one editor at a time) and unique names per space and kind.
\set ON_ERROR_STOP on
select tests.person('lena@example.com'), tests.person('marc@example.com'), tests.person('vera@example.com'), tests.person('otto@example.com');
select tests.act_as('lena'); set role authenticated;
select public.create_team('Lock Team');
reset role;
insert into tests.ids select 'locks', id from public.teams where name = 'Lock Team';
insert into tests.ids select 'otto-space', id from public.teams where personal and created_by = tests.id('otto');
insert into public.team_members (team_id, user_id, role) values (tests.id('locks'), tests.id('marc'), 'developer'), (tests.id('locks'), tests.id('vera'), 'viewer');
update public.profiles set display_name = 'Lena L' where id = tests.id('lena');

select tests.act_as('lena'); set role authenticated;
insert into public.items (id, team_id, kind, name, data) values
  ('10000000-0000-4000-8000-000000000001', tests.id('locks'), 'design', 'Intake', '{"name":"Intake"}'),
  ('10000000-0000-4000-8000-000000000002', tests.id('locks'), 'flow', 'Intake', '{}');

-- Unique names: per space and kind, ignoring case and outer spaces; another kind or another space may reuse it.
select tests.fails($$insert into public.items (team_id, kind, name, data) values (tests.id('locks'), 'design', 'intake ', '{}')$$, 'items_unique_name');
insert into public.items (team_id, kind, name, data) values (tests.id('locks'), 'design', 'Intake 2', '{}');
select tests.fails($$update public.items set name = 'Intake' where name = 'Intake 2'$$, 'items_unique_name');

-- Lena opens the design: she holds the lock; renewing is fine.
select tests.rows($$select 1 where (public.claim_item('10000000-0000-4000-8000-000000000001') ->> 'ok')::boolean$$, 1, 'lena claims the design');
select tests.rows($$select 1 where (public.claim_item('10000000-0000-4000-8000-000000000001') ->> 'ok')::boolean$$, 1, 'lena renews her claim');
update public.items set data = '{"name":"Intake","v":2}' where id = '10000000-0000-4000-8000-000000000001';
-- Locks are not client-writable.
select tests.fails($$update public.items set locked_by = null where id = '10000000-0000-4000-8000-000000000001'$$, 'permission denied');
reset role;

-- Marc (developer) cannot claim it nor change it while Lena's lock is live; he is told who has it.
select tests.act_as('marc'); set role authenticated;
select tests.rows($$select 1 where public.claim_item('10000000-0000-4000-8000-000000000001') ->> 'holder' = 'Lena L'$$, 1, 'marc learns lena is editing');
select tests.fails($$update public.items set data = '{"marc":1}' where id = '10000000-0000-4000-8000-000000000001'$$, 'Lena L is editing');
select tests.fails($$select public.trash_item('10000000-0000-4000-8000-000000000001')$$, 'is editing');
-- He cannot release Lena's lock either.
select public.release_item('10000000-0000-4000-8000-000000000001');
select tests.fails($$update public.items set data = '{"marc":1}' where id = '10000000-0000-4000-8000-000000000001'$$, 'is editing');
-- The flow with the same name is free.
select tests.rows($$select 1 where (public.claim_item('10000000-0000-4000-8000-000000000002') ->> 'ok')::boolean$$, 1, 'marc claims the flow');
reset role;

-- Vera (viewer) never gets a lock; Otto (outsider) learns nothing about the item.
select tests.act_as('vera'); set role authenticated;
select tests.rows($$select 1 where (public.claim_item('10000000-0000-4000-8000-000000000001') ->> 'viewer')::boolean$$, 1, 'viewers get no lock');
reset role;
select tests.act_as('otto'); set role authenticated;
select tests.rows($$select 1 where public.claim_item('10000000-0000-4000-8000-000000000001') = '{"ok": true, "missing": true}'::jsonb$$, 1, 'otto learns nothing');
reset role;

-- Lena closes the design (release): Marc may now edit. A lock nobody renews expires after two minutes.
select tests.act_as('lena'); set role authenticated;
select public.release_item('10000000-0000-4000-8000-000000000001');
reset role;
select tests.act_as('marc'); set role authenticated;
update public.items set data = '{"name":"Intake","marc":1}' where id = '10000000-0000-4000-8000-000000000001';
select tests.rows($$select 1 where (public.claim_item('10000000-0000-4000-8000-000000000001') ->> 'ok')::boolean$$, 1, 'marc claims after release');
reset role;
update public.items set lock_expires = now() - interval '1 second' where id = '10000000-0000-4000-8000-000000000001';
select tests.act_as('lena'); set role authenticated;
select tests.rows($$select 1 where (public.claim_item('10000000-0000-4000-8000-000000000001') ->> 'ok')::boolean$$, 1, 'an expired lock can be taken');
reset role;

-- Restore from the trash never collides with a name taken meanwhile.
select tests.act_as('lena'); set role authenticated;
select public.release_item('10000000-0000-4000-8000-000000000001');
select public.trash_item('10000000-0000-4000-8000-000000000001');
insert into public.items (team_id, kind, name, data) values (tests.id('locks'), 'design', 'Intake', '{"name":"Intake"}');
select tests.rows($$select 1 where public.restore_item('10000000-0000-4000-8000-000000000001') = 'Intake (restored)'$$, 1, 'restored under a free name');
select tests.rows($$select 1 from public.items where id = '10000000-0000-4000-8000-000000000001' and data ->> 'name' = 'Intake (restored)'$$, 1, 'the design''s own name follows');
reset role;
select 'locks: all checks passed';
