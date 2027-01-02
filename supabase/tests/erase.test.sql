-- Permanent erasure (administrator only): only disabled accounts, typed confirmation, shared teams handed over and kept.
\set ON_ERROR_STOP on
select tests.person('era-ann@example.com'), tests.person('era-bo@example.com');

-- Ann has a personal design, a team "Erase shared" with Bo (and its design), a team with nobody else, a Pega server
-- and an AI key.
select tests.act_as('era-ann'); set role authenticated;
create temp table ann_state as select
  (select id from public.teams where personal and created_by = auth.uid()) as personal,
  public.create_team('Erase shared') as shared,
  public.create_team('Erase alone') as alone;
grant select on ann_state to authenticated;
insert into public.items (team_id, kind, name, data) select personal, 'design', 'Ann private', '{}' from ann_state;
insert into public.items (team_id, kind, name, data) select shared, 'design', 'Shared design', '{}' from ann_state;
select tests.invite((select shared from ann_state), 'era-bo@example.com', 'developer');
select public.register_pega_server('https://ann.pegacloud.net');
reset role;
select tests.act_as('era-bo'); set role authenticated;
select public.accept_invite((select id from public.team_invites where email = 'era-bo@example.com'), tests.code('era-bo@example.com'));
reset role;

-- Not through the API, not for an enabled account, not without the typed confirmation.
set role authenticated;
select tests.fails($$select public.erase_account('era-ann@example.com', 'era-ann@example.com')$$, 'permission denied');
reset role;
select tests.fails($$select public.erase_account('era-ann@example.com', 'era-ann@example.com')$$, 'Disable the account first');
update public.profiles set disabled_at = now() where id = tests.id('era-ann');
select tests.fails($$select public.erase_account('era-ann@example.com', 'someone@example.com')$$, 'Type the address twice');

do $$
declare result jsonb := public.erase_account('ERA-ANN@example.com', 'era-ann@example.com');
begin
  if result ->> 'erased' <> 'era-ann@example.com' then raise exception 'unexpected result %', result; end if;
  if (result ->> 'personalItems')::int <> 1 then raise exception 'personal items %', result; end if;
  if (result ->> 'teamsRemoved')::int <> 1 then raise exception 'teams removed %', result; end if;
  if result -> 'teamsHandedOver' -> 0 ->> 'owner' <> 'era-bo@example.com' then raise exception 'hand-over %', result; end if;
end $$;

-- Ann is gone with her personal space, settings and the team nobody else was in.
do $$ begin
  if exists (select 1 from auth.users where id = tests.id('era-ann')) then raise exception 'auth user remains'; end if;
  if exists (select 1 from public.profiles where email = 'era-ann@example.com') then raise exception 'profile remains'; end if;
  if exists (select 1 from public.items where name = 'Ann private') then raise exception 'personal design remains'; end if;
  if exists (select 1 from public.teams where name = 'Erase alone') then raise exception 'empty team remains'; end if;
  if exists (select 1 from public.pega_servers where origin = 'https://ann.pegacloud.net') then raise exception 'pega server remains'; end if;
end $$;

-- Bo keeps the shared team, now as its owner, with its design.
select tests.act_as('era-bo'); set role authenticated;
select tests.rows($$select * from public.items where name = 'Shared design'$$, 1, 'the shared design stays for the teammate');
do $$ begin
  if public.my_role((select id from public.teams where name = 'Erase shared')) <> 'owner' then raise exception 'Bo is not the owner'; end if;
end $$;
reset role;

-- No table remembers her: not her address, not the names of her private work, not her Pega server.
do $$ declare t record; n int; begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format($q$select count(*) from public.%I x where x::text ilike '%%era-ann@%%' or x::text ilike '%%Ann private%%' or x::text ilike '%%ann.pegacloud%%'$q$, t.tablename) into n;
    if n > 0 then raise exception '% still holds % rows about the erased person', t.tablename, n; end if;
  end loop;
end $$;
-- The entries themselves stay, and the log still refuses changes.
select tests.fails($$update public.audit_events set target_name = ''$$, 'append-only');
select tests.fails($$delete from public.audit_events$$, 'append-only');
do $$ begin
  if not exists (select 1 from public.audit_events where action = 'account.erased' and target_id is not null) then raise exception 'the erasure itself is not recorded'; end if;
end $$;
select 'erase: ok';
