-- Terms acceptance: each person records and reads only their own; no direct writes; anonymous callers get nothing.
\set ON_ERROR_STOP on
select tests.person('tina@example.com');
select tests.person('tom@example.com');
delete from public.terms_acceptances;
select tests.act_as('tina'); set role authenticated;
-- Before accepting, the database does nothing for her: no saving, no teams, no AI or publishing budget. Signing in works.
select tests.fails($$insert into public.items (team_id, kind, name, data) select id, 'design', 'Too early', '{}'::jsonb from public.teams where personal$$, 'Accept the current terms');
select tests.fails($$select public.create_team('Too early')$$, 'Accept the current terms');
select tests.fails($$select public.take_rate_limit('ai', 5, 60)$$, 'Accept the current terms');
select public.note_activity();
-- An old version or a date to come does not count.
select tests.fails($$select public.accept_terms('2026-11-28')$$, 'replaced by newer ones');
select tests.fails($$select public.accept_terms('2999-01-01')$$, 'Unknown terms version');
select tests.fails($$select * from public.studio_limits$$, 'permission denied');
select tests.fails($$select public.stored_bytes(auth.uid())$$, 'permission denied');
reset role; update public.studio_limits set terms_version = '2026-11-20'; select tests.act_as('tina'); set role authenticated;
select public.accept_terms('2026-11-20');
do $$ begin if (select version from public.terms_acceptances) <> '2026-11-20' then raise exception 'own acceptance readable'; end if; end $$;
select tests.fails($$select public.accept_terms('anything; drop table x')$$, 'Unknown terms version');
select tests.fails($$insert into public.terms_acceptances (user_id, version) values (auth.uid(), '2030-01-01')$$, 'permission denied');
select tests.fails($$update public.terms_acceptances set version = '2030-01-01'$$, 'permission denied');
-- A newer version is accepted again; both acceptances stay in the history.
select public.accept_terms('2026-11-28');
do $$ begin if (select version from public.terms_acceptances) <> '2026-11-28' then raise exception 'current version updated'; end if; end $$;
do $$ begin if (select string_agg(version, ',' order by id) from public.terms_acceptance_history) <> '2026-11-20,2026-11-28' then raise exception 'every acceptance kept'; end if; end $$;
select tests.fails($$insert into public.terms_acceptance_history (user_id, version) values (auth.uid(), '2030-01-01')$$, 'permission denied');
select tests.fails($$delete from public.terms_acceptance_history$$, 'permission denied');
reset role;
select tests.act_as('tom'); set role authenticated;
do $$ begin if exists (select 1 from public.terms_acceptances) then raise exception 'tom must not see tina''s acceptance'; end if; end $$;
do $$ begin if exists (select 1 from public.terms_acceptance_history) then raise exception 'tom must not see tina''s history'; end if; end $$;
reset role;
select tests.act_as(null); set role anon;
select tests.fails($$select public.accept_terms('2026-11-20')$$, 'permission denied');
select tests.fails($$select * from public.terms_acceptances$$, 'permission denied');
select tests.fails($$select * from public.terms_acceptance_history$$, 'permission denied');
reset role;
update public.studio_limits set terms_version = '2026-12-30';
select 'terms: all checks passed';
