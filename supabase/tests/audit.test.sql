-- Audit log: written by the database, append-only, a team's entries for its owner only, your own without a team.
\set ON_ERROR_STOP on
select tests.person('au-olga@example.com'), tests.person('au-dev@example.com'), tests.person('au-out@example.com');
select tests.act_as('au-olga'); set role authenticated;
select public.create_team('Audit Guild');
reset role;
insert into tests.ids select 'au-team', id from public.teams where name = 'Audit Guild';
insert into public.team_members (team_id, user_id, role) values (tests.id('au-team'), tests.id('au-dev'), 'developer');

-- A developer edits: created, edited (once per 10 minutes however often it saves), renamed, trashed, restored.
select tests.act_as('au-dev'); set role authenticated;
insert into public.items (id, team_id, kind, name, data) values ('00000000-0000-4000-8000-0000000000a1', tests.id('au-team'), 'design', 'Intake form', '{"v":1}');
update public.items set data = '{"v":2}' where id = '00000000-0000-4000-8000-0000000000a1';
update public.items set data = '{"v":3}' where id = '00000000-0000-4000-8000-0000000000a1';
update public.items set name = 'Intake form v2' where id = '00000000-0000-4000-8000-0000000000a1';
-- The developer cannot read the team's log, nor write or change entries directly.
select tests.fails($$select * from public.audit_log(tests.id('au-team'))$$, 'Only the team owner');
select tests.fails($$select * from public.audit_events$$, 'permission denied');
select tests.fails($$insert into public.audit_events (action) values ('item.created')$$, 'permission denied');
select tests.fails($$select public.audit('item.created', null, '', '', '')$$, 'permission denied');
-- Publishes are recorded with the person's own session, only in their own spaces.
select public.audit_publish(tests.id('au-team'), 'Studio_Forms_Intake', 'CustomConstellation', '01-01-01', 'https://pega.example.com', '26.1.1', '00000000-0000-4000-8000-0000000000a1', true, 200);
select tests.fails($$select public.audit_publish(tests.id('au-team'), 'bad key!', '', '', '', '', '', true, 200)$$, 'Unknown component');
reset role;
select tests.act_as('au-out'); set role authenticated;
select tests.fails($$select public.audit_publish(tests.id('au-team'), 'Studio_Forms_Intake', '', '', '', '', '', true, 200)$$, 'Not a member');
select tests.fails($$select * from public.audit_log(tests.id('au-team'))$$, 'Only the team owner');
reset role;

-- The owner reads it all, newest first, and changes roles (recorded too).
select tests.act_as('au-olga'); set role authenticated;
select tests.rows($$select * from public.audit_log(tests.id('au-team')) where action = 'item.edited'$$, 1, 'edits are coalesced');
select tests.rows($$select * from public.audit_log(tests.id('au-team')) where action in ('item.created', 'item.renamed') and actor_email = 'au-dev@example.com'$$, 2, 'create and rename by the developer');
select tests.rows($$select * from public.audit_log(tests.id('au-team')) where action = 'pega.published' and details ->> 'patch' = '26.1.1' and (details ->> 'ok')::boolean$$, 1, 'the publish');
select tests.rows($$select * from public.audit_log(tests.id('au-team')) where action = 'member.added'$$, 2, 'owner and developer joined');
select public.set_publisher(tests.id('au-team'), tests.id('au-dev'), true);
select tests.rows($$select * from public.audit_log(tests.id('au-team')) where action = 'member.publisher_changed'$$, 1, 'publisher choice');
select tests.rows($$select * from public.audit_log(tests.id('au-team'), null, 2)$$, 2, 'max rows');
reset role;

-- Append-only even for the table owner; sign-ins land on the person's own log.
select tests.fails($$update public.audit_events set action = 'item.deleted'$$, 'append-only');
select tests.fails($$delete from public.audit_events$$, 'append-only');
select tests.fails($$truncate public.audit_events$$, 'append-only');
update auth.users set last_sign_in_at = now(), raw_app_meta_data = '{"provider":"email"}' where id = tests.id('au-dev');
select tests.act_as('au-dev'); set role authenticated;
select tests.rows($$select * from public.audit_log(null) where action = 'account.signed_in' and details ->> 'provider' = 'email'$$, 1, 'own sign-in');
select tests.rows($$select * from public.audit_log(null) where action like 'item.%'$$, 0, 'team entries are not in the personal log');
reset role;
select tests.act_as('au-out'); set role authenticated;
select tests.rows($$select * from public.audit_log(null) where action = 'account.signed_in'$$, 0, 'not someone else''s sign-in');
reset role;

-- Erasing an account keeps what happened and forgets the address.
update public.profiles set disabled_at = now() where id = tests.id('au-dev');
select tests.rows($$select * from public.audit_events where action = 'account.disabled' and target_id = tests.id('au-dev')::text$$, 1, 'disabled recorded');
delete from auth.users where id = tests.id('au-dev');
select tests.rows($$select * from public.audit_events where actor = tests.id('au-dev') and actor_email is not null$$, 0, 'address forgotten');
select tests.rows($$select * from public.audit_events where actor = tests.id('au-dev') and action = 'item.created'$$, 1, 'entries kept');
select tests.rows($$select * from public.audit_events where action = 'account.erased'$$, 1, 'erasure recorded');
select 'audit ok';
