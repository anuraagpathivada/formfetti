-- Browser errors: cleaned, counted up, unreadable through the API, signed-in only.
\set ON_ERROR_STOP on
select tests.person('ce-ana@example.com');
select tests.act_as('ce-ana'); set role authenticated;
select public.report_client_error('Failed to fetch https://pega.example.com/prweb/api with Bearer abc.def', 'canvas', 'abc123', 'Chrome 140');
select public.report_client_error('Failed to fetch https://pega.example.com/prweb/api with Bearer abc.def', 'canvas', 'abc123', 'Chrome 140');
select public.report_client_error('token eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.sig leaked', 'publish');
select tests.fails($$select * from public.client_errors$$, 'permission denied');
reset role;
select tests.rows($$select * from public.client_errors where message = 'Failed to fetch <address> with <hidden>' and count = 2$$, 1, 'cleaned and counted');
select tests.rows($$select * from public.client_errors where message like '%eyJ%' or message like '%pega.example%'$$, 0, 'no tokens or addresses');
set role anon;
select tests.fails($$select public.report_client_error('x')$$, 'permission denied');
reset role;
select 'client errors ok';
