-- Browser error tracking (2026-11-21): uncaught errors in the online studio, so problems are seen before anyone reports
-- them. The studio sends the message only after removing addresses and anything that looks like a token or key; the
-- database cleans it again. Same message from the same person within an hour counts up instead of adding a row.
-- People cannot read the table (not even their own rows); the administrator reads it with `npm run errors`.
create table public.client_errors (
  id bigint generated always as identity primary key,
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  user_id uuid,
  version text not null default '' check (char_length(version) <= 60),
  place text not null default '' check (char_length(place) <= 80),
  browser text not null default '' check (char_length(browser) <= 80),
  message text not null check (char_length(message) between 1 and 400),
  count int not null default 1
);
create index client_errors_recent on public.client_errors (last_at desc);
create index client_errors_same on public.client_errors (user_id, message, last_at desc);
alter table public.client_errors enable row level security;
revoke all on public.client_errors from anon, authenticated;

create function public.report_client_error(message text, place text default '', version text default '', browser text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare
  clean text := left(regexp_replace(regexp_replace(regexp_replace(btrim(coalesce(message, '')),
    'https?://[^\s"''<>]+', '<address>', 'g'),
    '(bearer\s+\S+|eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\S*|sk-ant-[A-Za-z0-9_-]+|[A-Za-z0-9+/_-]{40,})', '<hidden>', 'gi'),
    '[[:cntrl:]]', ' ', 'g'), 400);
  me uuid := auth.uid();
begin
  if me is null or clean = '' then return; end if;
  if not public.take_rate_limit('client-errors', 60, 3600) then return; end if;
  update public.client_errors e set count = e.count + 1, last_at = now()
   where e.id = (select id from public.client_errors where user_id = me and client_errors.message = clean and last_at > now() - interval '1 hour' order by last_at desc limit 1);
  if not found then
    insert into public.client_errors (user_id, version, place, browser, message)
    values (me, left(coalesce(version, ''), 60), left(coalesce(place, ''), 80), left(coalesce(browser, ''), 80), clean);
  end if;
end $$;
revoke all on function public.report_client_error(text, text, text, text) from public, anon;
grant execute on function public.report_client_error(text, text, text, text) to authenticated;

-- Old rows go after 90 days (with the daily clean-up below).
create function public.purge_client_errors() returns void
language sql security definer set search_path = '' as $$ delete from public.client_errors where last_at < now() - interval '90 days' $$;
revoke all on function public.purge_client_errors() from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    perform cron.schedule('purge-client-errors', '41 3 * * *', 'select public.purge_client_errors()');
  end if;
end $$;
