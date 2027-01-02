-- Terms of use + privacy notice acceptance per account (2026-11-20). Password sign-ups tick a box; people who arrive by
-- Microsoft, Google or SAML single sign-on accept once on their first visit. Kept apart from profiles (teammates can
-- read profiles). Written only through accept_terms(); readable only by its owner.
create table public.terms_acceptances (
  user_id uuid primary key references auth.users (id) on delete cascade,
  version text not null check (length(version) between 1 and 20),
  accepted_at timestamptz not null default now()
);
alter table public.terms_acceptances enable row level security;
create policy terms_read_own on public.terms_acceptances for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.terms_acceptances from anon, authenticated;
grant select on public.terms_acceptances to authenticated;

create function public.accept_terms(version text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  if version is null or version !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Unknown terms version.' using errcode = '22023'; end if;
  insert into public.terms_acceptances (user_id, version, accepted_at) values (auth.uid(), version, now())
  on conflict (user_id) do update set version = excluded.version, accepted_at = excluded.accepted_at;
end $$;
revoke execute on function public.accept_terms(text) from public, anon;
grant execute on function public.accept_terms(text) to authenticated;
