-- Soft account deletion: nothing is deleted; the person can no longer sign in or reach anything; an admin can undo it.
\set ON_ERROR_STOP on
select tests.person('dis-wen@example.com'), tests.person('dis-xia@example.com');
insert into auth.sessions (user_id) values (tests.id('dis-wen')), (tests.id('dis-wen'));

-- Wen has a design in her personal space, a team with Xia, a Pega server, a runner ticket and an AI key.
select tests.act_as('dis-wen'); set role authenticated;
create temp table wen_state as select
  (select id from public.teams where personal and created_by = auth.uid()) as personal,
  public.create_team('Disable test team') as team;
grant select on wen_state to authenticated;
insert into public.items (team_id, kind, name, data) select personal, 'design', 'Wen design', '{}' from wen_state;
insert into public.items (team_id, kind, name, data) select team, 'design', 'Team design', '{}' from wen_state;
select tests.invite((select team from wen_state), 'dis-xia@example.com', 'developer');
select public.register_pega_server('https://wen.pegacloud.net');
select public.issue_runner_ticket();
reset role;
select tests.act_as('dis-xia'); set role authenticated;
select public.accept_invite((select id from public.team_invites where email = 'dis-xia@example.com'), tests.code('dis-xia@example.com'));
reset role;

select tests.act_as('dis-wen'); set role authenticated;
do $$ begin if (public.my_account() ->> 'disabled')::boolean then raise exception 'not disabled yet'; end if; end $$;
select public.disable_my_account();
-- Even with her old token she now reaches nothing.
select tests.rows($$select * from public.items$$, 0, 'a disabled person reads no items');
select tests.rows($$select * from public.teams$$, 0, 'a disabled person sees no teams');
select tests.fails($$insert into public.items (team_id, kind, name, data) select personal, 'design', 'x', '{}' from wen_state$$, 'row-level security');
do $$ begin
  if public.pega_server_for_proxy() is not null then raise exception 'relay must refuse a disabled person'; end if;
  if not (public.my_account() ->> 'disabled')::boolean then raise exception 'my_account says disabled'; end if;
end $$;
select tests.fails($$select public.enable_account('dis-wen@example.com')$$, 'permission denied');
reset role;

-- Nothing was deleted; sign-in is banned; sessions are gone; Xia keeps working in the team.
select tests.rows($$select * from public.items where name in ('Wen design', 'Team design') and deleted_at is null$$, 2, 'her items still exist');
select tests.rows($$select * from public.pega_servers where user_id = tests.id('dis-wen')$$, 1, 'her Pega server setting still exists');
select tests.rows($$select * from public.team_members where user_id = tests.id('dis-wen')$$, 2, 'her memberships still exist');
select tests.rows($$select * from auth.users where id = tests.id('dis-wen') and banned_until > now() + interval '50 years'$$, 1, 'sign-in is banned');
select tests.rows($$select * from auth.sessions where user_id = tests.id('dis-wen')$$, 0, 'signed out everywhere');
select tests.rows($$select * from public.runner_tickets where user_id = tests.id('dis-wen')$$, 0, 'runner tickets stop');
select tests.act_as('dis-xia'); set role authenticated;
select tests.rows($$select * from public.items where name = 'Team design'$$, 1, 'teammates keep the team design');
reset role;

-- The administrator enables her again: everything is back.
do $$ begin if not public.enable_account('DIS-WEN@example.com') then raise exception 'enable failed'; end if; end $$;
select tests.rows($$select * from auth.users where id = tests.id('dis-wen') and banned_until is null$$, 1, 'sign-in allowed again');
select tests.act_as('dis-wen'); set role authenticated;
select tests.rows($$select * from public.items where name in ('Wen design', 'Team design')$$, 2, 'she sees her work again');
do $$ begin if public.pega_server_for_proxy() <> 'https://wen.pegacloud.net' then raise exception 'relay works again'; end if; end $$;
reset role;
select tests.act_as(null); set role anon;
select tests.fails($$select public.disable_my_account()$$, 'permission denied');
select tests.fails($$select public.my_account()$$, 'permission denied');
reset role;
select 'disable account: all checks passed';
