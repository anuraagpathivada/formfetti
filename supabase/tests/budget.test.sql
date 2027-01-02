-- One person's storage budget: a full account cannot add or grow, can still shrink and tidy up, and nobody else is affected.
\set ON_ERROR_STOP on
select tests.person('hoarder@example.com');
select tests.person('neighbour@example.com');
update public.studio_limits set person_bytes = 20000;
select tests.act_as('hoarder'); set role authenticated;
insert into public.items (team_id, kind, name, data) select id, 'design', 'Big one', jsonb_build_object('noise', (select string_agg(md5(n::text || random()::text), '') from generate_series(1, 700) n)) from public.teams where personal;
select tests.fails($$insert into public.items (team_id, kind, name, data) select id, 'design', 'One more', '{}'::jsonb from public.teams where personal$$, 'fill the space your account has');
select tests.fails($$update public.items set data = data || '{"more": "words"}'::jsonb where name = 'Big one'$$, 'fill the space your account has');
select tests.fails($$select public.share_prototype('Shared', '{"version": 1, "screens": [{}]}'::jsonb)$$, 'fill the space your account has');
update public.items set data = '{}'::jsonb where name = 'Big one';
do $$ begin if (select data from public.items where name = 'Big one') <> '{}'::jsonb then raise exception 'shrinking must work'; end if; end $$;
reset role;
select tests.act_as('neighbour'); set role authenticated;
insert into public.items (team_id, kind, name, data) select id, 'design', 'Mine', '{}'::jsonb from public.teams where personal;
reset role;
select tests.act_as(null);
update public.studio_limits set person_bytes = 50000000;

-- How many case types and designs one person keeps, over all their teams; others and listed people are not affected.
select tests.person('maker@example.com');
select tests.person('vip@example.com');
select tests.act_as('maker'); set role authenticated;
do $$ begin if public.my_limits() ->> 'maxDesigns' is not null then raise exception 'no limit unless the owner sets one'; end if; end $$;
reset role;
update public.studio_limits set max_case_types = 1, max_designs = 2, unlimited = '{vip@example.com}';
select tests.act_as('maker'); set role authenticated;
select public.create_team('Way round');
insert into public.items (team_id, kind, name, data) select id, 'flow', 'Claim', '{}'::jsonb from public.teams where personal;
select tests.fails($$insert into public.items (team_id, kind, name, data) select id, 'flow', 'Second', '{}'::jsonb from public.teams where name = 'Way round'$$, 'keeps 1 case type per person');
insert into public.items (team_id, kind, name, data) select id, 'design', 'One', '{}'::jsonb from public.teams where personal;
insert into public.items (team_id, kind, name, data) select id, 'design', 'Two', '{}'::jsonb from public.teams where name = 'Way round';
select tests.fails($$insert into public.items (team_id, kind, name, data) select id, 'design', 'Three', '{}'::jsonb from public.teams where personal$$, 'keeps 2 designs per person');
update public.items set data = '{"a": 1}'::jsonb where name = 'One';
select public.trash_item((select id from public.items where name = 'One'));
insert into public.items (team_id, kind, name, data) select id, 'design', 'Three', '{}'::jsonb from public.teams where personal;
select tests.fails($$select public.restore_item((select id from public.items where name = 'One'))$$, 'keeps 2 designs per person');
do $$ begin if public.my_limits() <> '{"designs": 2, "flows": 1, "maxDesigns": 2, "maxFlows": 1}'::jsonb then raise exception 'my_limits: %', public.my_limits(); end if; end $$;
reset role;
-- Work left behind in a team the person is no longer in does not count.
delete from public.team_members where user_id = tests.id('maker') and team_id = (select id from public.teams where name = 'Way round');
select tests.act_as('maker'); set role authenticated;
do $$ begin if public.my_limits() ->> 'designs' <> '1' then raise exception 'left-behind work counts: %', public.my_limits(); end if; end $$;
reset role;
select tests.act_as('vip'); set role authenticated;
insert into public.items (team_id, kind, name, data) select id, 'flow', 'A' || n, '{}'::jsonb from public.teams, generate_series(1, 3) n where personal;
do $$ begin if public.my_limits() ->> 'maxFlows' is not null then raise exception 'a listed person has no limit'; end if; end $$;
reset role;
select tests.act_as(null);
update public.studio_limits set max_case_types = null, max_designs = null, unlimited = '{}';
-- An account with something in the trash can be erased.
update public.profiles set disabled_at = now() where id = tests.id('maker');
select public.erase_account('maker@example.com', 'maker@example.com');
do $$ begin if exists (select 1 from auth.users where email = 'maker@example.com') then raise exception 'erased'; end if; end $$;
select 'budget: all checks passed';
