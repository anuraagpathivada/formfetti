-- Problem reports: people add and read only their own; the status is the administrator's; a daily limit.
\set ON_ERROR_STOP on
select tests.person('fb-rita@example.com'), tests.person('fb-omar@example.com');

select tests.act_as('fb-rita'); set role authenticated;
insert into public.feedback (kind, title, body, context) values ('bug', 'Publish button does nothing', 'Clicked it twice.', '{"version":"test"}');
select tests.rows($$select * from public.feedback$$, 1, 'rita reads her report');
select tests.fails($$insert into public.feedback (kind, title, body, status) values ('bug', 'Marked fixed', 'x', 'fixed')$$, 'permission denied');
select tests.fails($$insert into public.feedback (kind, title, body, user_id) values ('bug', 'As someone else', 'x', tests.id('fb-omar'))$$, 'permission denied');
select tests.fails($$insert into public.feedback (kind, title, body) values ('praise', 'Wrong kind', 'x')$$, 'violates check');
select tests.fails($$update public.feedback set status = 'fixed'$$, 'permission denied');
select tests.fails($$delete from public.feedback$$, 'permission denied');
select tests.fails($$select * from public.feedback_inbox('all')$$, 'permission denied');
select tests.fails($$select public.feedback_triage(gen_random_uuid(), 'fixed')$$, 'permission denied');
reset role;

select tests.act_as('fb-omar'); set role authenticated;
select tests.rows($$select * from public.feedback$$, 0, 'omar does not see rita''s report');
reset role;
set role anon;
select tests.fails($$insert into public.feedback (kind, title, body) values ('bug', 'Anonymous', 'x')$$, 'permission denied');
reset role;

-- The administrator (SQL editor) triages; rita sees the status and the note.
select public.feedback_triage((select id from public.feedback limit 1), 'fixed', 'Fixed in the next build.');
select tests.rows($$select * from public.feedback_inbox('fixed')$$, 1, 'the inbox lists it as fixed');
select tests.act_as('fb-rita'); set role authenticated;
select tests.rows($$select * from public.feedback where status = 'fixed' and note = 'Fixed in the next build.'$$, 1, 'rita sees the status and note');
-- 20 a day at most.
do $$ begin for i in 1..19 loop insert into public.feedback (kind, title, body) values ('suggestion', 'Idea ' || i, 'x'); end loop; end $$;
select tests.fails($$insert into public.feedback (kind, title, body) values ('suggestion', 'One too many', 'x')$$, '20 reports today');
reset role;
select 'feedback: all checks passed';
