-- Every terms acceptance is kept (2026-11-28): terms_acceptances holds the current version per account; this table keeps
-- each acceptance (version and time), so an earlier agreement is never overwritten. Written only through accept_terms();
-- readable only by its owner. The 2026-11-28 terms add the "built largely with AI" and "tested on Pega 26.1.1" notices,
-- so every account accepts again on its next visit.
create table public.terms_acceptance_history (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  version text not null check (length(version) between 1 and 20),
  accepted_at timestamptz not null default now()
);
create index terms_acceptance_history_user on public.terms_acceptance_history (user_id, accepted_at);
alter table public.terms_acceptance_history enable row level security;
create policy terms_history_read_own on public.terms_acceptance_history for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.terms_acceptance_history from anon, authenticated;
grant select on public.terms_acceptance_history to authenticated;

-- The acceptances recorded before this table existed.
insert into public.terms_acceptance_history (user_id, version, accepted_at) select user_id, version, accepted_at from public.terms_acceptances;

create or replace function public.accept_terms(version text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  if version is null or version !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Unknown terms version.' using errcode = '22023'; end if;
  insert into public.terms_acceptances (user_id, version, accepted_at) values (auth.uid(), version, now())
  on conflict (user_id) do update set version = excluded.version, accepted_at = excluded.accepted_at;
  insert into public.terms_acceptance_history (user_id, version, accepted_at) values (auth.uid(), version, now());
end $$;
revoke execute on function public.accept_terms(text) from public, anon;
grant execute on function public.accept_terms(text) to authenticated;
