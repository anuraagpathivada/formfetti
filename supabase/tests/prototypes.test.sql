-- Shared prototypes: only the author lists and revokes links; a link (token) opens the screens for anyone, comments
-- are plain text with limits; nothing is reachable without the token; revoked or expired links stop working.
\set ON_ERROR_STOP on
select tests.person('pr-ana@example.com'), tests.person('pr-ben@example.com');
create temporary table shared (id uuid, token text);
grant all on shared to anon, authenticated;

select tests.act_as('pr-ana'); set role authenticated;
insert into shared select * from public.share_prototype('Recipe flow', '{"version":1,"name":"Recipe flow","screens":[{"id":"s1","title":"Enter","stage":"Intake","html":"<p>x</p>"},{"id":"s2","title":"Approve","stage":"Validation","html":"<p>y</p>"}]}'::jsonb, 30, true);
select tests.rows($$select * from shared where token ~ '^[0-9a-f]{64}$'$$, 1, 'ana gets a 64-hex token once');
select tests.rows($$select * from public.my_prototypes() where screens = 2 and views = 0$$, 1, 'ana lists her link');
select tests.fails($$select * from public.share_prototype('Bad', '{"version":2,"screens":[]}'::jsonb)$$, 'not a prototype');
select tests.fails($$select * from public.share_prototype('Too long', '{"version":1,"screens":[{"id":"a","html":""}]}'::jsonb, 365)$$, '7 to 90 days');
select tests.fails($$select * from public.prototypes$$, 'permission denied');
select tests.fails($$select * from public.prototype_comments$$, 'permission denied');
reset role;

-- Anyone with the link (anon): sees the screens, comments on a real screen, cannot list or revoke.
set role anon;
select tests.rows($$select 1 where public.open_prototype((select token from shared)) ->> 'name' = 'Recipe flow'$$, 1, 'the link opens the prototype');
select tests.rows($$select 1 where public.open_prototype(repeat('0', 64)) is null$$, 1, 'a wrong token opens nothing');
select tests.rows($$select 1 where public.open_prototype('not-a-token') is null$$, 1, 'a malformed token opens nothing');
select public.add_prototype_comment((select token from shared), 's2', 'Viewer', 'Make the Approve button clearer.');
select tests.fails($$select public.add_prototype_comment((select token from shared), 'nope', 'Viewer', 'x')$$, 'No such screen');
select tests.fails($$select public.add_prototype_comment((select token from shared), 's1', 'Viewer', '   ')$$, '1 to 1000');
select tests.rows($$select * from public.prototype_comments((select token from shared)) where screen = 's2'$$, 1, 'viewers read the comments');
select tests.fails($$select * from public.my_prototypes()$$, 'permission denied');
select tests.fails($$select public.revoke_prototype((select id from shared))$$, 'permission denied');
select tests.fails($$select * from public.share_prototype('Anon', '{"version":1,"screens":[{"id":"a","html":""}]}'::jsonb)$$, 'permission denied');
reset role;

-- Ben (signed in, not the author): cannot see or revoke ana's link or read her comments through his own functions.
select tests.act_as('pr-ben'); set role authenticated;
select tests.rows($$select * from public.my_prototypes()$$, 0, 'ben lists none');
select tests.fails($$select public.revoke_prototype((select id from shared))$$, 'No such prototype link');
select tests.rows($$select * from public.prototype_comments_for((select id from shared))$$, 0, 'ben reads no comments by id');
reset role;

-- Ana reads the comment, counts the views, revokes; the link then stops.
select tests.act_as('pr-ana'); set role authenticated;
select tests.rows($$select * from public.prototype_comments_for((select id from shared))$$, 1, 'ana reads the comment');
select tests.rows($$select * from public.my_prototypes() where views = 1 and comments = 1$$, 1, 'views and comments are counted');
select public.revoke_prototype((select id from shared));
reset role;
set role anon;
select tests.rows($$select 1 where public.open_prototype((select token from shared)) is null$$, 1, 'a revoked link opens nothing');
select tests.fails($$select public.add_prototype_comment((select token from shared), 's1', 'x', 'late')$$, 'expired or was revoked');
reset role;

-- Comments off, expiry, and the per-minute limit.
select tests.act_as('pr-ana'); set role authenticated;
delete from shared;
insert into shared select * from public.share_prototype('Quiet', '{"version":1,"screens":[{"id":"a","html":""}]}'::jsonb, 7, false);
reset role;
set role anon;
select tests.fails($$select public.add_prototype_comment((select token from shared), 'a', 'x', 'hello')$$, 'Comments are off');
select tests.rows($$select * from public.prototype_comments((select token from shared))$$, 0, 'no comments when they are off');
reset role;
update public.prototypes set expires_at = now() - interval '1 second' where id = (select id from shared);
set role anon;
select tests.rows($$select 1 where public.open_prototype((select token from shared)) is null$$, 1, 'an expired link opens nothing');
reset role;
select tests.act_as('pr-ana'); set role authenticated;
delete from shared;
insert into shared select * from public.share_prototype('Busy', '{"version":1,"screens":[{"id":"a","html":""}]}'::jsonb, 7, true);
reset role;
set role anon;
do $$ begin for i in 1..30 loop perform public.add_prototype_comment((select token from shared), 'a', 'x', 'note ' || i); end loop; end $$;
select tests.fails($$select public.add_prototype_comment((select token from shared), 'a', 'x', 'one more')$$, 'wait a minute');
reset role;
select 'prototypes: all checks passed';
