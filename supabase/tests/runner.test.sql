-- Runner tickets and the design handed to the online runner: each ticket opens only its owner's Pega server and design.
\set ON_ERROR_STOP on
select tests.person('rae@example.com'), tests.person('sol@example.com'), tests.person('tam@example.com');
create table tests.tickets (name text primary key, ticket text not null);
grant all on tests.tickets to anon, authenticated;

-- Without a registered Pega server there is no ticket.
select tests.act_as('tam'); set role authenticated;
select tests.fails($$select public.issue_runner_ticket()$$, 'Connect to Pega first');
reset role;

select tests.act_as('rae'); set role authenticated;
select public.register_pega_server('https://rae.pegacloud.net');
insert into tests.tickets values ('rae', public.issue_runner_ticket());
select public.put_runner_payload('{"type":"studio-design","who":"rae"}');
select tests.fails($$select public.put_runner_payload('[1,2]')$$, 'must be an object');
select tests.fails($$select * from public.runner_tickets$$, 'permission denied');
select tests.fails($$select * from public.runner_payloads$$, 'permission denied');
select tests.fails($$select public.runner_ticket_owner('x')$$, 'permission denied');
reset role;

select tests.act_as('sol'); set role authenticated;
select public.register_pega_server('https://sol.pegacloud.net');
insert into tests.tickets values ('sol', public.issue_runner_ticket());
select public.put_runner_payload('{"type":"studio-design","who":"sol"}');
reset role;

-- The runner's relay has no studio session: it asks as a signed-out visitor with the ticket only.
select tests.act_as(null); set role anon;
do $$
declare rae text := (select ticket from tests.tickets where name = 'rae'); sol text := (select ticket from tests.tickets where name = 'sol');
begin
  if length(rae) <> 64 or rae = sol then raise exception 'tickets must be 64 hex characters and unique'; end if;
  if public.runner_ticket_server(rae) <> 'https://rae.pegacloud.net' then raise exception 'rae''s ticket opens rae''s server'; end if;
  if public.runner_ticket_server(sol) <> 'https://sol.pegacloud.net' then raise exception 'sol''s ticket opens sol''s server'; end if;
  if public.runner_payload(rae) -> 'payload' ->> 'who' <> 'rae' then raise exception 'rae''s ticket reads rae''s design'; end if;
  if public.runner_payload(sol) -> 'payload' ->> 'who' <> 'sol' then raise exception 'sol''s ticket reads sol''s design'; end if;
  if public.runner_ticket_server(upper(rae)) is not null or public.runner_ticket_server('') is not null
     or public.runner_ticket_server(repeat('0', 64)) is not null or public.runner_ticket_server(null) is not null then
    raise exception 'unknown or altered tickets open nothing';
  end if;
  if public.runner_payload(repeat('a', 64)) is not null then raise exception 'unknown tickets read no design'; end if;
end $$;
select tests.fails($$select public.issue_runner_ticket()$$, 'permission denied');
select tests.fails($$select public.put_runner_payload('{}')$$, 'permission denied');
reset role;

-- Changing server moves the ticket with the person (always their current server only).
select tests.act_as('rae'); set role authenticated;
select public.register_pega_server('https://rae2.pegacloud.net');
reset role;
do $$ begin
  if public.runner_ticket_server((select ticket from tests.tickets where name = 'rae')) <> 'https://rae2.pegacloud.net' then raise exception 'ticket follows the current server'; end if;
end $$;

-- Expired tickets open nothing; at most 20 live tickets per person.
update public.runner_tickets set expires_at = now() - interval '1 minute' where user_id = tests.id('sol');
do $$ begin
  if public.runner_ticket_server((select ticket from tests.tickets where name = 'sol')) is not null then raise exception 'expired ticket'; end if;
  if public.runner_payload((select ticket from tests.tickets where name = 'sol')) is not null then raise exception 'expired ticket reads no design'; end if;
end $$;
select tests.act_as('rae'); set role authenticated;
select public.issue_runner_ticket() from generate_series(1, 30);
reset role;
select tests.rows($$select * from public.runner_tickets where user_id = tests.id('rae')$$, 20, 'at most 20 live tickets');

-- Retired for inactivity: tickets and runner design are gone with the server.
update public.profiles set last_active_at = now() - interval '31 days' where id = tests.id('rae');
select public.retire_inactive_users(30);
select tests.rows($$select * from public.runner_tickets where user_id = tests.id('rae')$$, 0, 'retired: no tickets');
select tests.rows($$select * from public.runner_payloads where user_id = tests.id('rae')$$, 0, 'retired: no runner design');
select tests.rows($$select * from public.runner_tickets where user_id = tests.id('sol')$$, 0, 'expired tickets cleaned nightly');
select 'runner tickets: all checks passed';
