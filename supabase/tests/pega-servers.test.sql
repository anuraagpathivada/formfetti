-- Each person's own Pega server for the hosted proxy; activity; retiring people inactive for 30 days.
\set ON_ERROR_STOP on
select tests.person('pia@example.com'), tests.person('quin@example.com');
insert into auth.sessions (user_id) values (tests.id('pia')), (tests.id('pia')), (tests.id('quin'));

-- Only https addresses of public host names are accepted (no IPs, ports, paths, credentials or internal names).
select tests.act_as('pia'); set role authenticated;
select tests.fails($$select public.register_pega_server('http://pega.acme.io')$$, 'https address');
select tests.fails($$select public.register_pega_server('https://10.0.0.5')$$, 'https address');
select tests.fails($$select public.register_pega_server('https://169.254.169.254/')$$, 'https address');
select tests.fails($$select public.register_pega_server('https://pega.acme.io:8443')$$, 'https address');
select tests.fails($$select public.register_pega_server('https://pega.acme.io/prweb')$$, 'https address');
select tests.fails($$select public.register_pega_server('https://user:pw@pega.acme.io')$$, 'https address');
select tests.fails($$select public.register_pega_server('https://localhost')$$, 'https address');
select tests.fails($$select public.register_pega_server('https://pega.corp')$$, 'https address');
select tests.fails($$select public.register_pega_server('https://x.localtest.me')$$, 'https address');
select tests.fails($$select public.register_pega_server('https://localtest.me')$$, 'https address');
select tests.fails($$select public.register_pega_server('https://127.0.0.1.nip.io')$$, 'https address');
select tests.fails($$select public.register_pega_server('https://intranet')$$, 'https address');
select tests.fails($$select public.pega_origin('https://pega.acme.io')$$, 'permission denied');
select tests.fails($$select public.retire_inactive_users(30)$$, 'permission denied');

-- Pia registers her server; the proxy gets exactly it; nobody can write the table directly.
do $$ begin
  if public.register_pega_server('HTTPS://Pega.Acme.io/') ->> 'origin' <> 'https://pega.acme.io' then raise exception 'origin not normalised'; end if;
  if public.pega_server_for_proxy() <> 'https://pega.acme.io' then raise exception 'proxy should get pia''s server'; end if;
  if (public.register_pega_server('https://lab.pegacloud.net') ->> 'replaced') <> 'https://pega.acme.io' then raise exception 'replacing should report the old server'; end if;
end $$;
select tests.rows($$select * from public.pega_servers$$, 1, 'pia has one server (replaced, not added)');
select tests.fails($$insert into public.pega_servers (user_id, origin) values (auth.uid(), 'https://evil.io')$$, 'permission denied');
select tests.fails($$update public.pega_servers set origin = 'https://evil.io'$$, 'permission denied');
reset role;

-- Quin cannot see or use Pia's server.
select tests.act_as('quin'); set role authenticated;
select tests.rows($$select * from public.pega_servers$$, 0, 'quin sees no one else''s server');
do $$ begin if public.pega_server_for_proxy() is not null then raise exception 'quin has no server'; end if; end $$;
reset role;

-- Signed-out visitors can do nothing.
select tests.act_as(null); set role anon;
select tests.fails($$select public.register_pega_server('https://pega.acme.io')$$, 'permission denied');
select tests.fails($$select public.pega_server_for_proxy()$$, 'permission denied');
select tests.fails($$select * from public.pega_servers$$, 'permission denied');
reset role;

-- 31 days later Pia has not been back; Quin used the studio yesterday.
update public.profiles set last_active_at = now() - interval '31 days' where id = tests.id('pia');
update public.profiles set last_active_at = now() - interval '1 day' where id = tests.id('quin');
do $$ begin if public.retire_inactive_users(30) <> 1 then raise exception 'exactly pia should be retired'; end if; end $$;
select tests.rows($$select * from public.pega_servers where user_id = tests.id('pia')$$, 0, 'pia''s Pega server is removed');
select tests.rows($$select * from auth.sessions where user_id = tests.id('pia')$$, 0, 'pia is signed out everywhere');
select tests.rows($$select * from auth.sessions where user_id = tests.id('quin')$$, 1, 'quin keeps his session');
select tests.rows($$select * from public.profiles where id = tests.id('pia') and inactive_since is not null$$, 1, 'pia is marked inactive');
do $$ begin if public.retire_inactive_users(30) <> 0 then raise exception 'retiring twice does nothing'; end if; end $$;

-- Pia signs in again: active again, and connecting registers her server again.
select tests.act_as('pia'); set role authenticated;
select public.note_activity();
reset role;
select tests.rows($$select * from public.profiles where id = tests.id('pia') and inactive_since is null$$, 1, 'signing in again makes pia active');
select tests.act_as('pia'); set role authenticated;
select public.register_pega_server('https://lab.pegacloud.net');
do $$ begin if public.pega_server_for_proxy() <> 'https://lab.pegacloud.net' then raise exception 'pia''s server is back'; end if; end $$;
reset role;
select 'pega servers: all checks passed';
