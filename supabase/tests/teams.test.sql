-- Isolation and team rules for step 1. Each block acts as one person through the same API role Supabase uses.
\set ON_ERROR_STOP on
select tests.person('alice@example.com'), tests.person('bob@example.com'), tests.person('carol@example.com'), tests.person('mallory@example.com');

-- Every new account gets a personal space it owns, and nothing else.
select tests.act_as('alice'); set role authenticated;
select tests.rows('select * from public.teams', 1, 'alice sees only her personal space');
select tests.rows($$select * from public.team_members where role = 'owner'$$, 1, 'alice owns her space');
select tests.rows('select id, email, display_name from public.profiles', 1, 'alice sees only her own profile');

-- Direct writes are not allowed: membership changes only through the functions.
select tests.fails($$insert into public.teams (name, created_by) values ('Sneaky', auth.uid())$$, 'permission denied');
select tests.fails($$insert into public.team_members (team_id, user_id, role) select id, auth.uid(), 'owner' from public.teams$$, 'permission denied');
select tests.fails($$update public.teams set name = 'Renamed'$$, 'permission denied');
select tests.fails($$delete from public.team_members$$, 'permission denied');
select tests.fails($$update public.profiles set email = 'x@example.com'$$, 'permission denied');
update public.profiles set display_name = 'Alice';

-- Alice creates a team; names are unique, case-insensitive.
select public.create_team('Claims Team');
select tests.fails($$select public.create_team('claims team')$$, 'already have a team');
select tests.fails($$select public.create_team('   ')$$, '');
select tests.fails($$select public.invite_member((select id from public.teams where personal), 'bob@example.com', 'developer')$$, 'Personal spaces cannot be shared');
select tests.invite((select id from public.teams where name = 'Claims Team'), 'Bob@Example.com', 'developer');
select tests.invite((select id from public.teams where name = 'Claims Team'), 'carol@example.com', 'viewer');
reset role;
insert into tests.ids select 'claims', id from public.teams where name = 'Claims Team';
insert into tests.ids select 'bob-invite', id from public.team_invites where email = 'bob@example.com';
insert into tests.ids select 'alice-space', id from public.teams where personal and created_by = tests.id('alice');

-- Mallory: sees nothing of the team, cannot act on it or on others' invites.
select tests.act_as('mallory'); set role authenticated;
select tests.rows('select * from public.teams', 1, 'mallory sees only her own space');
select tests.rows('select id from public.team_invites', 0, 'mallory sees no invites');
select tests.rows('select id, email, display_name from public.profiles', 1, 'mallory sees only herself');
select tests.fails($$select public.invite_member(tests.id('claims'), 'mallory@example.com', 'owner')$$, 'Only team owners');
select tests.fails($$select public.accept_invite((select id from public.team_invites limit 1), 'AAAA-BBBB-CCCC')$$, '');
select tests.fails($$select public.rename_team(tests.id('claims'), 'Mine')$$, 'Only team owners');
select tests.fails($$select public.delete_team(tests.id('claims'))$$, 'Only team owners');
select tests.fails($$select public.remove_member(tests.id('claims'), tests.id('alice'))$$, 'Only team owners');
select tests.fails($$select public.set_member_role(tests.id('claims'), tests.id('mallory'), 'owner')$$, 'Only team owners');
reset role;
-- Even knowing an invite's ID does not help someone it was not sent to.
select tests.act_as('mallory'); set role authenticated;
select tests.fails($$select public.accept_invite(tests.id('bob-invite'), tests.code('bob@example.com'))$$, 'Invite not found');
select public.decline_invite(tests.id('bob-invite'));
reset role;
select tests.rows($$select id from public.team_invites where id = tests.id('bob-invite')$$, 1, 'mallory could not decline bob''s invite');
select tests.act_as('mallory'); set role authenticated;
select tests.rows($$select * from public.teams where id = tests.id('alice-space')$$, 0, 'mallory cannot read alice''s space by ID');
select tests.fails($$select public.remove_member(tests.id('alice-space'), tests.id('alice'))$$, 'Only team owners');
reset role;

-- Bob accepts his own invite and becomes a developer; he now sees the team, its members and their profiles.
select tests.act_as('bob'); set role authenticated;
select tests.rows('select id from public.team_invites', 1, 'bob sees the invite addressed to him');
-- The invited address alone is not enough (review F3): the owner's code is needed, and the hash is never readable.
select tests.fails($$select public.accept_invite((select id from public.team_invites), null)$$, 'invite code is not right');
select tests.fails($$select public.accept_invite((select id from public.team_invites), '0000-0000-0000')$$, 'invite code is not right');
select tests.fails($$select code_hash from public.team_invites$$, 'permission denied');
select public.accept_invite((select id from public.team_invites), lower(tests.code('bob@example.com')));
select tests.rows('select * from public.teams', 2, 'bob sees personal + Claims Team');
select tests.rows($$select * from public.team_members where team_id = tests.id('claims')$$, 2, 'bob sees both members');
select tests.rows('select id, email, display_name from public.profiles', 2, 'bob sees alice and himself');
select tests.rows(format('select 1 where public.my_role(%L) = %L', tests.id('claims'), 'developer'), 1, 'bob is a developer');
-- Developers cannot manage the team or see pending invites for others.
select tests.rows('select id from public.team_invites', 0, 'bob sees no other invites');
select tests.fails($$select public.invite_member(tests.id('claims'), 'mallory@example.com', 'viewer')$$, 'Only team owners');
select tests.fails($$select public.set_member_role(tests.id('claims'), tests.id('bob'), 'owner')$$, 'Only team owners');
-- Bob still cannot see Alice's personal space.
select tests.rows($$select * from public.teams where personal and created_by = tests.id('alice')$$, 0, 'personal spaces stay private');
reset role;

-- Owner rules: roles, at least one owner, removing people.
select tests.act_as('alice'); set role authenticated;
select tests.rows('select id from public.team_invites', 1, 'alice still sees the pending invite for carol');
select tests.fails($$select public.set_member_role(tests.id('claims'), tests.id('alice'), 'developer')$$, 'at least one owner');
select tests.fails($$select public.remove_member(tests.id('claims'), tests.id('alice'))$$, 'at least one owner');
select tests.fails($$select public.invite_member(tests.id('claims'), 'bob@example.com', 'viewer')$$, 'already in this team');
select public.set_member_role(tests.id('claims'), tests.id('bob'), 'viewer');
select public.remove_member(tests.id('claims'), tests.id('bob'));
select tests.rows($$select * from public.team_members where team_id = tests.id('claims')$$, 1, 'bob removed');
select tests.fails($$select public.delete_team((select id from public.teams where personal))$$, 'personal space cannot be deleted');
reset role;

-- Bob, removed, loses access at once.
select tests.act_as('bob'); set role authenticated;
select tests.rows('select * from public.teams', 1, 'bob back to his personal space only');
select tests.rows('select id, email, display_name from public.profiles', 1, 'bob no longer sees alice');
reset role;

-- An expired invite cannot be used.
update public.team_invites set expires_at = now() - interval '1 minute' where email = 'carol@example.com';
select tests.act_as('carol'); set role authenticated;
select tests.fails($$select public.accept_invite((select id from public.team_invites), tests.code('carol@example.com'))$$, 'expired');
select public.decline_invite((select id from public.team_invites));
select tests.rows('select id from public.team_invites', 0, 'carol declined');
reset role;

-- Signed-out visitors (the publishable key alone) get nothing.
select tests.act_as(null); set role anon;
select tests.fails('select * from public.teams', 'permission denied');
select tests.fails('select * from public.profiles', 'permission denied');
select tests.fails('select * from public.team_members', 'permission denied');
select tests.fails('select id from public.team_invites', 'permission denied');
select tests.fails($$select public.create_team('Anon team')$$, 'permission denied');
reset role;

-- Nobody can run the sign-up trigger function by hand.
select tests.act_as('mallory'); set role authenticated;
select tests.fails('select public.handle_new_user()', 'permission denied');
reset role;

-- Deleting the team removes its memberships and invites.
select tests.act_as('alice'); set role authenticated;
select public.delete_team(tests.id('claims'));
select tests.rows('select * from public.teams', 1, 'team deleted');
reset role;
select 'teams.test.sql passed' as result;
