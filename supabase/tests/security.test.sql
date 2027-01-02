-- Security hardening (20261120090000_security_hardening): storage limits, per-creator team names, email sync, confirmed
-- invitees, disabled accounts refused everywhere, what teammates may read, withdrawn invites, relay changes, rate limits.
\set ON_ERROR_STOP on
select tests.person('sec-ada@example.com'), tests.person('sec-bea@example.com'), tests.person('sec-cy@example.com'),
       tests.person('sec-dot@example.com'), tests.person('sec-eli@example.com');

-- 2. Team names are unique per creator: Bea may use a name Ada already uses; Ada may not use it twice. -------------
select tests.act_as('sec-ada'); set role authenticated;
select public.create_team('Shared Name');
reset role;
insert into tests.ids select 'sec-team', id from public.teams where name = 'Shared Name' and created_by = tests.id('sec-ada');
select tests.act_as('sec-bea'); set role authenticated;
select public.create_team('shared name');
reset role;
select tests.act_as('sec-ada'); set role authenticated;
select tests.fails($$select public.create_team('SHARED NAME')$$, 'You already have a team called');

-- 1. Teams: at most 20 created per person. -------------------------------------------------------------------------
do $$ begin for n in 2..20 loop perform public.create_team('Ada team ' || n); end loop; end $$;
select tests.fails($$select public.create_team('Ada team 21')$$, 'created 20 teams');

-- 1. Invites: at most 50 open per team; renewing an existing invite still works. -----------------------------------
do $$ begin for n in 1..50 loop perform tests.invite(tests.id('sec-team'), 'guest' || n || '@example.com', 'viewer'); end loop; end $$;
select tests.fails($$select public.invite_member(tests.id('sec-team'), 'guest51@example.com', 'viewer')$$, '50 open invites');
select tests.invite(tests.id('sec-team'), 'guest7@example.com', 'developer');
reset role;
delete from public.team_invites where team_id = tests.id('sec-team');

-- 4. An unconfirmed address cannot accept an invite. ----------------------------------------------------------------
insert into auth.users (email, email_confirmed_at) values ('sec-new@example.com', null);
insert into tests.ids select 'sec-new', id from auth.users where email = 'sec-new@example.com';
insert into public.terms_acceptances (user_id, version) select tests.id('sec-new'), terms_version from public.studio_limits;
select tests.act_as('sec-ada'); set role authenticated;
select tests.invite(tests.id('sec-team'), 'sec-new@example.com', 'developer');
reset role;
select tests.act_as('sec-new'); set role authenticated;
do $$ begin if public.my_email() is not null then raise exception 'my_email must be null while unconfirmed'; end if; end $$;
select tests.rows($$select id from public.team_invites$$, 0, 'an unconfirmed person sees no invites');
reset role;
insert into tests.ids select 'sec-new-invite', id from public.team_invites where email = 'sec-new@example.com';
select tests.act_as('sec-new'); set role authenticated;
select tests.fails($$select public.accept_invite(tests.id('sec-new-invite'), tests.code('sec-new@example.com'))$$, 'Invite not found');
reset role;
update auth.users set email_confirmed_at = now() where id = tests.id('sec-new');
select tests.act_as('sec-new'); set role authenticated;
select public.accept_invite(tests.id('sec-new-invite'), tests.code('sec-new@example.com'));
select tests.rows($$select * from public.teams where id = tests.id('sec-team')$$, 1, 'once confirmed the invite works');
reset role;

-- 6. Teammates read id, email and display name, never activity or disabled dates. ----------------------------------
select tests.act_as('sec-new'); set role authenticated;
select tests.rows($$select id, email, display_name from public.profiles$$, 2, 'sec-new sees herself and ada');
select tests.fails($$select last_active_at from public.profiles$$, 'permission denied');
select tests.fails($$select inactive_since from public.profiles$$, 'permission denied');
select tests.fails($$select disabled_at from public.profiles where id = tests.id('sec-ada')$$, 'permission denied');
select tests.fails($$select * from public.profiles$$, 'permission denied');
update public.profiles set display_name = 'New';
reset role;
select tests.rows($$select * from public.profiles where id = tests.id('sec-new') and display_name = 'New'$$, 1, 'the own display name can still change');

-- 7. Invites sent by an owner who is demoted or removed are withdrawn; accepting checks the sender. ---------------
select tests.act_as('sec-ada'); set role authenticated;
select tests.invite(tests.id('sec-team'), 'sec-bea@example.com', 'owner');
reset role;
select tests.act_as('sec-bea'); set role authenticated;
select public.accept_invite((select id from public.team_invites where email = 'sec-bea@example.com'), tests.code('sec-bea@example.com'));
select tests.invite(tests.id('sec-team'), 'later1@example.com', 'viewer');
reset role;
select tests.act_as('sec-ada'); set role authenticated;
select public.set_member_role(tests.id('sec-team'), tests.id('sec-bea'), 'developer');
reset role;
select tests.rows($$select id from public.team_invites where email = 'later1@example.com'$$, 0, 'a demoted owner''s invites are withdrawn');
select tests.act_as('sec-ada'); set role authenticated;
select public.set_member_role(tests.id('sec-team'), tests.id('sec-bea'), 'owner');
reset role;
select tests.act_as('sec-bea'); set role authenticated;
select tests.invite(tests.id('sec-team'), 'later2@example.com', 'viewer');
select tests.invite(tests.id('sec-team'), 'sec-cy@example.com', 'viewer');
reset role;
select tests.act_as('sec-ada'); set role authenticated;
select public.remove_member(tests.id('sec-team'), tests.id('sec-bea'));
reset role;
select tests.rows($$select id from public.team_invites where invited_by = tests.id('sec-bea')$$, 0, 'a removed owner''s invites are withdrawn');
-- Even an invite left behind (written directly here) stops once its sender is no longer an owner.
insert into public.team_invites (team_id, email, role, invited_by, code_hash) values (tests.id('sec-team'), 'sec-cy@example.com', 'viewer', tests.id('sec-bea'), sha256(convert_to('AAAA-BBBB-CCCC', 'UTF8')));
select tests.act_as('sec-cy'); set role authenticated;
select tests.fails($$select public.accept_invite((select id from public.team_invites), 'AAAA-BBBB-CCCC')$$, 'no longer valid');
select public.decline_invite((select id from public.team_invites));
select tests.rows($$select id from public.team_invites$$, 0, 'the stale invite can be declined');
reset role;

-- 3. profiles.email follows auth.users; the administrator finds people by their sign-in address (not unique since
--    20261120120000: company SSO may give one address a second account). -------------------------------------------
update auth.users set email = 'sec-dot.new@example.com' where id = tests.id('sec-dot');
select tests.rows($$select * from public.profiles where id = tests.id('sec-dot') and email = 'sec-dot.new@example.com'$$, 1, 'the profile follows the new address');
update public.profiles set disabled_at = now() where id = tests.id('sec-dot');
do $$ begin
  if public.enable_account('sec-dot@example.com') then raise exception 'the old address must not find her'; end if;
  if not public.enable_account('sec-dot.new@example.com') then raise exception 'the new address finds her'; end if;
end $$;
select tests.rows($$select * from public.profiles where id = tests.id('sec-dot') and disabled_at is null$$, 1, 'enabled by the new address');
-- Erasing hands a team to an heir who already has a team with that name: it gets a number.
select tests.act_as('sec-eli'); set role authenticated;
select public.create_team('Handover');
select tests.invite((select id from public.teams where name = 'Handover'), 'sec-dot.new@example.com', 'developer');
reset role;
select tests.act_as('sec-dot'); set role authenticated;
select public.create_team('Handover');
select public.accept_invite((select id from public.team_invites where email = 'sec-dot.new@example.com'), tests.code('sec-dot.new@example.com'));
reset role;
update public.profiles set disabled_at = now() where id = tests.id('sec-eli');
select public.erase_account('sec-eli@example.com', 'sec-eli@example.com');
select tests.rows($$select * from public.teams where created_by = tests.id('sec-dot') and name in ('Handover', 'Handover (2)')$$, 2, 'the handed-over team got a number');

-- 5. A disabled account is refused by every function it could call. -----------------------------------------------
select tests.act_as('sec-cy'); set role authenticated;
select public.register_pega_server('https://cy.pegacloud.net');
reset role;
update public.profiles set disabled_at = now() where id = tests.id('sec-cy');
select tests.act_as('sec-cy'); set role authenticated;
do $$
declare call text;
begin
  foreach call in array array[
    $q$select public.create_team('Cy team')$q$,
    $q$select public.rename_team(tests.id('sec-team'), 'x')$q$,
    $q$select public.invite_member(tests.id('sec-team'), 'x@example.com', 'viewer')$q$,
    $q$select public.accept_invite(gen_random_uuid(), 'AAAA-BBBB-CCCC')$q$,
    $q$select public.decline_invite(gen_random_uuid())$q$,
    $q$select public.set_member_role(tests.id('sec-team'), tests.id('sec-ada'), 'viewer')$q$,
    $q$select public.remove_member(tests.id('sec-team'), tests.id('sec-ada'))$q$,
    $q$select * from public.share_prototype('x', '{"version":1,"screens":[{"id":"a","html":""}]}'::jsonb)$q$,
    $q$select * from public.my_prototypes()$q$,
    $q$select public.revoke_prototype(gen_random_uuid())$q$,
    $q$select * from public.prototype_comments_for(gen_random_uuid())$q$,
    $q$select public.put_runner_payload('{"x":1}'::jsonb)$q$,
    $q$select public.issue_runner_ticket()$q$,
    $q$select public.register_pega_server('https://cy2.pegacloud.net')$q$,
    $q$select public.forget_pega_server()$q$,
    $q$select public.can_publish(tests.id('sec-team'))$q$,
    $q$select public.note_activity()$q$,
    $q$select public.release_item(gen_random_uuid())$q$,
    $q$select public.take_rate_limit('ai', 5, 60)$q$,
    $q$insert into public.feedback (kind, title, body) values ('bug', 'Broken', 'x')$q$
  ] loop
    perform tests.fails(call, 'account is disabled');
  end loop;
end $$;
update public.profiles set display_name = 'Cy';
reset role;
select tests.rows($$select * from public.profiles where id = tests.id('sec-cy') and display_name is null$$, 1, 'a disabled person cannot change the display name');
select tests.rows($$select * from public.pega_servers where user_id = tests.id('sec-cy')$$, 1, 'her Pega server was not forgotten');

-- 8. The Pega relay address changes at most 10 times a day; registering the same address again is no change. -------
select tests.act_as('sec-bea'); set role authenticated;
do $$ begin for n in 1..10 loop perform public.register_pega_server('https://pega' || n || '.example.net'); end loop; end $$;
select public.register_pega_server('https://pega10.example.net');
select tests.fails($$select public.register_pega_server('https://pega11.example.net')$$, '10 times today');
select tests.fails($$select public.take_rate_limit('db:pega-server-change', 1000, 1)$$, 'Unknown rate limit');
reset role;
select tests.rows($$select * from public.pega_servers where user_id = tests.id('sec-bea') and origin = 'https://pega10.example.net'$$, 1, 'the tenth address stays');

-- 9. take_rate_limit counts per person and bucket, refuses beyond the limit and starts again in the next window. ----
select tests.act_as('sec-ada'); set role authenticated;
do $$ begin
  if not (public.take_rate_limit('publish', 3, 3600) and public.take_rate_limit('publish', 3, 3600) and public.take_rate_limit('publish', 3, 3600)) then
    raise exception 'three hits are allowed';
  end if;
  if public.take_rate_limit('publish', 3, 3600) then raise exception 'the fourth hit must be refused'; end if;
  if not public.take_rate_limit('ai', 3, 3600) then raise exception 'another bucket counts apart'; end if;
end $$;
select tests.fails($$select public.take_rate_limit('Bad Bucket', 3, 60)$$, 'Unknown rate limit');
select tests.fails($$select public.take_rate_limit('ok', 0, 60)$$, '1 to 100000');
select tests.fails($$select public.take_rate_limit('ok', 3, 0)$$, '1 to 100000');
select tests.fails($$select * from public.rate_limits$$, 'permission denied');
reset role;
select tests.act_as('sec-bea'); set role authenticated;
do $$ begin if not public.take_rate_limit('publish', 3, 3600) then raise exception 'bea has her own count'; end if; end $$;
reset role;
update public.rate_limits set window_start = window_start - interval '2 hours' where user_id = tests.id('sec-ada') and bucket = 'publish';
select tests.act_as('sec-ada'); set role authenticated;
do $$ begin if not public.take_rate_limit('publish', 3, 3600) then raise exception 'a new window starts again'; end if; end $$;
reset role;
select tests.rows($$select * from public.rate_limits where user_id = tests.id('sec-ada') and bucket = 'publish'$$, 1, 'the old window was cleaned');
select tests.act_as(null); set role anon;
select tests.fails($$select public.take_rate_limit('publish', 3, 60)$$, 'permission denied');
reset role;

-- 1. Items: 2000 live per space, 4000 counting the trash. -----------------------------------------------------------
select tests.act_as('sec-ada');
insert into tests.ids select 'sec-ada-space', id from public.teams where personal and created_by = tests.id('sec-ada');
insert into public.items (team_id, kind, name, data) select tests.id('sec-ada-space'), 'design', 'd' || g, '{}' from generate_series(1, 1999) g;
set role authenticated;
insert into public.items (team_id, kind, name, data) values (tests.id('sec-ada-space'), 'design', 'd2000', '{}');
select tests.fails($$insert into public.items (team_id, kind, name, data) values (tests.id('sec-ada-space'), 'design', 'd2001', '{}')$$, 'holds 2000');
select public.trash_item((select id from public.items where name = 'd1'));
insert into public.items (team_id, kind, name, data) values (tests.id('sec-ada-space'), 'design', 'd2001', '{}');
select tests.fails($$select public.restore_item((select id from public.items where name = 'd1'))$$, 'holds 2000');
reset role;
update public.items set deleted_at = now() where team_id = tests.id('sec-ada-space') and deleted_at is null;
insert into public.items (team_id, kind, name, data) select tests.id('sec-ada-space'), 'flow', 'f' || g, '{}' from generate_series(1, 1999) g;
set role authenticated;
select tests.fails($$insert into public.items (team_id, kind, name, data) values (tests.id('sec-ada-space'), 'flow', 'f2000', '{}')$$, 'Empty the trash');
reset role;
delete from public.items where team_id = tests.id('sec-ada-space');

-- 1. Named versions: 100 per item. -----------------------------------------------------------------------------------
set role authenticated;
insert into public.items (team_id, kind, name, data) values (tests.id('sec-ada-space'), 'design', 'Versioned', '{}');
reset role;
insert into public.item_versions (item_id, team_id, revision, name, data, message, named)
  select id, team_id, 1, name, data, 'v' || g, true from public.items, generate_series(1, 100) g where name = 'Versioned';
set role authenticated;
select tests.fails($$select public.name_version((select id from public.items where name = 'Versioned'), 'one more')$$, '100 named versions');
reset role;

-- 1. Prototypes: 100 rows in all (revoked and expired count); the nightly job clears them. --------------------------
insert into public.prototypes (user_id, hash, name, data, expires_at, revoked)
  select tests.id('sec-ada'), sha256(convert_to('p' || g, 'UTF8')), 'Old ' || g, '{"version":1,"screens":[]}', now() + interval '7 days', true from generate_series(1, 100) g;
set role authenticated;
select tests.fails($$select * from public.share_prototype('New', '{"version":1,"screens":[{"id":"a","html":""}]}'::jsonb)$$, 'counting revoked and expired');
reset role;
-- 1. Nightly: revoked/expired prototypes, reports older than 12 months, old trash and old rate-limit rows go.
insert into public.feedback (user_id, kind, title, body, created_at) values (tests.id('sec-ada'), 'bug', 'Ancient', 'x', now() - interval '13 months'),
  (tests.id('sec-ada'), 'bug', 'Recent', 'x', now() - interval '1 month');
insert into public.rate_limits (user_id, bucket, window_seconds, window_start, hits) values (tests.id('sec-bea'), 'old', 60, now() - interval '1 day', 1);
select public.retire_inactive_users(30);
select tests.rows($$select * from public.prototypes where user_id = tests.id('sec-ada')$$, 0, 'revoked prototypes are cleared');
select tests.rows($$select * from public.feedback where user_id = tests.id('sec-ada')$$, 1, 'only the recent report stays');
select tests.rows($$select * from public.rate_limits where bucket = 'old'$$, 0, 'old rate-limit rows are cleared');
set role authenticated;
select tests.rows($$select * from public.share_prototype('New', '{"version":1,"screens":[{"id":"a","html":""}]}'::jsonb)$$, 1, 'sharing works again');
reset role;
select 'security hardening: all checks passed';
