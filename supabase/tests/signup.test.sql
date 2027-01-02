-- Sign-up: GitHub for anyone whose address GitHub verified; email + password only for addresses on signup_allowed.
\set ON_ERROR_STOP on
select tests.person('olga@example.com');
select tests.act_as('olga'); set role authenticated;
select public.create_team('Signup Team');
select tests.invite((select id from public.teams where name = 'Signup Team'), 'newbie@example.com', 'developer');
reset role;
do $$
begin
  if public.hook_before_user_created('{"user": {"email": "stranger@example.com"}}') -> 'error' is null then raise exception 'an address not on the list is refused'; end if;
  insert into public.signup_allowed (email) values ('listed@example.com');
  if public.hook_before_user_created('{"user": {"email": "Listed@Example.com"}}') <> '{}'::jsonb then raise exception 'a listed address may sign up'; end if;
  -- A place on the list lasts 30 days (review F3).
  insert into public.signup_allowed (email, added_at) values ('stale@example.com', now() - interval '31 days');
  if public.hook_before_user_created('{"user": {"email": "stale@example.com"}}') -> 'error' is null then raise exception 'a listing older than 30 days is refused'; end if;
  -- A team invite alone no longer opens password sign-up (anyone can create a team and invite any address).
  if public.hook_before_user_created('{"user": {"email": " NewBie@Example.com ", "app_metadata": {"provider": "email"}}}') -> 'error' is null then raise exception 'an invited address cannot sign up with a password'; end if;
  if public.hook_before_user_created('{"user": {"email": "stranger@example.com", "app_metadata": {"provider": "github"}, "user_metadata": {"email_verified": true}}}') <> '{}'::jsonb then raise exception 'GitHub with a verified address may sign up'; end if;
  if public.hook_before_user_created('{"user": {"email": "stranger@example.com", "app_metadata": {"provider": "github"}, "user_metadata": {"email_verified": false}}}') -> 'error' is null then raise exception 'GitHub with an unverified address is refused'; end if;
  if public.hook_before_user_created('{"user": {"email": "stranger@example.com", "app_metadata": {"provider": "github"}, "user_metadata": {"email_verified": "true"}}}') -> 'error' is null then raise exception 'only the boolean counts as verified'; end if;
  if public.hook_before_user_created('{"user": {"email": "listed@example.com", "app_metadata": {"provider": "github"}, "user_metadata": {}}}') -> 'error' is null then raise exception 'the list does not excuse an unverified GitHub address'; end if;
  if public.hook_before_user_created('{"user": {"email": "stranger@example.com", "app_metadata": {"provider": "email"}, "user_metadata": {"email_verified": true, "provider": "github"}}}') -> 'error' is null then raise exception 'what a person writes about themselves does not open the door'; end if;
  if public.hook_before_user_created('{"user": {"app_metadata": {"provider": "github"}, "user_metadata": {"email_verified": true}}}') -> 'error' is null then raise exception 'GitHub without an address is refused'; end if;
  if public.hook_before_user_created('{"user": {}}') -> 'error' is null then raise exception 'no email: refused'; end if;
  if public.hook_before_user_created('{"user": {"email": "not-an-address"}}') -> 'error' is null then raise exception 'a malformed address is refused'; end if;
end $$;

-- Nobody can call the hook or see the allow-list through the API.
select tests.act_as('olga'); set role authenticated;
select tests.fails($$select public.hook_before_user_created('{"user": {"email": "x@example.com"}}')$$, 'permission denied');
select tests.fails($$select * from public.signup_allowed$$, 'permission denied');
select tests.fails($$insert into public.signup_allowed (email) values ('me@example.com')$$, 'permission denied');
reset role;
select tests.act_as(null); set role anon;
select tests.fails($$select public.hook_before_user_created('{"user": {"email": "x@example.com"}}')$$, 'permission denied');
select tests.fails($$select * from public.signup_allowed$$, 'permission denied');
reset role;
select 'signup: all checks passed';
