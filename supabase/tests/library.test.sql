-- Your own components: drafts by developers, approval only by the owner (frozen), Publishers chosen by the owner.
\set ON_ERROR_STOP on
select tests.person('lib-olga@example.com'), tests.person('lib-dev@example.com'), tests.person('lib-view@example.com'), tests.person('lib-out@example.com');
select tests.act_as('lib-olga'); set role authenticated;
select public.create_team('Component Guild');
reset role;
insert into tests.ids select 'lib-team', id from public.teams where name = 'Component Guild';
insert into public.team_members (team_id, user_id, role) values (tests.id('lib-team'), tests.id('lib-dev'), 'developer'), (tests.id('lib-team'), tests.id('lib-view'), 'viewer');

-- A developer adds a draft; it cannot approve itself, not even by writing "approved" into its data.
select tests.act_as('lib-dev'); set role authenticated;
insert into public.items (id, team_id, kind, name, data) values ('00000000-0000-4000-8000-0000000000c1', tests.id('lib-team'), 'library', 'Score tile', '{"markup":"<p>{{score}}</p>","status":"submitted"}');
select tests.fails($$select public.approve_component('00000000-0000-4000-8000-0000000000c1', 1)$$, 'Only the owner');
select tests.fails($$insert into public.component_approvals (item_id, team_id, decision, decision_revision) values ('00000000-0000-4000-8000-0000000000c1', tests.id('lib-team'), 'approved', 1)$$, 'permission denied');
do $$ begin if public.can_publish(tests.id('lib-team')) then raise exception 'a developer is not a publisher by default'; end if; end $$;
select tests.fails($$select public.set_publisher(tests.id('lib-team'), auth.uid(), true)$$, 'Only the owner');
reset role;

-- The owner approves the revision they saw; a stale revision is refused.
select tests.act_as('lib-olga'); set role authenticated;
select tests.fails($$select public.approve_component('00000000-0000-4000-8000-0000000000c1', 7)$$, 'changed since');
select public.approve_component('00000000-0000-4000-8000-0000000000c1', 1, 'Looks good');
select tests.rows($$select * from public.component_approvals where approved_data ->> 'status' = 'approved' and approved_revision = 1$$, 1, 'approved copy frozen');
do $$ begin if not public.can_publish(tests.id('lib-team')) then raise exception 'the owner can publish'; end if; end $$;
select public.set_publisher(tests.id('lib-team'), tests.id('lib-dev'), true);
select tests.fails($$select public.set_publisher(tests.id('lib-team'), tests.id('lib-view'), true)$$, 'not a developer or owner');
reset role;

-- The developer changes the draft: the approved version stays as it was; asking for changes keeps it too.
select tests.act_as('lib-dev'); set role authenticated;
update public.items set data = '{"markup":"<p>{{score}} points</p>","status":"submitted"}' where id = '00000000-0000-4000-8000-0000000000c1';
do $$ begin if not public.can_publish(tests.id('lib-team')) then raise exception 'the publisher can publish'; end if; end $$;
select tests.rows($$select * from public.approved_markups(tests.id('lib-team')) m where m = '<p>{{score}}</p>'$$, 1, 'the approved markup, not the new draft');
reset role;
select tests.act_as('lib-olga'); set role authenticated;
select tests.fails($$select public.reject_component('00000000-0000-4000-8000-0000000000c1', '  ')$$, 'Say what');
select public.reject_component('00000000-0000-4000-8000-0000000000c1', 'Add a label');
select tests.rows($$select * from public.component_approvals where decision = 'rejected' and approved_data ->> 'markup' = '<p>{{score}}</p>'$$, 1, 'rejecting the new draft keeps the approved version');
reset role;

-- Viewers read but cannot publish; outsiders see nothing.
select tests.act_as('lib-view'); set role authenticated;
select tests.rows($$select * from public.component_approvals$$, 1, 'members read approvals');
do $$ begin if public.can_publish(tests.id('lib-team')) then raise exception 'a viewer cannot publish'; end if; end $$;
reset role;
select tests.act_as('lib-out'); set role authenticated;
select tests.rows($$select * from public.component_approvals$$, 0, 'outsiders see no approvals');
select tests.fails($$select public.approved_markups(tests.id('lib-team'))$$, 'Not a member');
do $$ begin if public.can_publish(tests.id('lib-team')) then raise exception 'outsiders cannot publish'; end if; end $$;
reset role;

-- Design kits use the same approval: a developer's kit draft, approved only by the owner, never in approved_markups.
select tests.act_as('lib-dev'); set role authenticated;
insert into public.items (id, team_id, kind, name, data) values ('00000000-0000-4000-8000-0000000000c9', tests.id('lib-team'), 'kit', 'Team look', '{"name":"Team look","status":"submitted","theme":{"theme":"neutral","radius":6,"primary":""}}');
select tests.fails($$select public.approve_component('00000000-0000-4000-8000-0000000000c9', 1)$$, 'Only the owner');
reset role;
select tests.act_as('lib-olga'); set role authenticated;
select public.approve_component('00000000-0000-4000-8000-0000000000c9', 1);
select tests.rows($$select * from public.component_approvals where item_id = '00000000-0000-4000-8000-0000000000c9' and approved_data ->> 'status' = 'approved'$$, 1, 'kit approved by the owner');
select tests.rows($$select * from public.approved_markups(tests.id('lib-team')) m where m is null$$, 0, 'kits are not publisher markup');
reset role;
select 'library: all checks passed';
