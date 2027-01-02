-- Problem reports and suggestions from the studio (Report a problem). A signed-in person adds reports and reads their
-- own (with the status the administrator gave them); nobody reads anyone else's through the API. The administrator
-- triages through the SQL editor or `npm run feedback` (Supabase CLI login), never through the studio:
--   select * from public.feedback_inbox('new');
--   select public.feedback_triage('<id>', 'fixed', 'Fixed in 24d7a04, live now.');

create table public.feedback (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null check (kind in ('bug', 'suggestion')),
  title text not null check (char_length(btrim(title)) between 3 and 140),
  body text not null check (char_length(body) <= 4000),
  -- What the studio knew: version, browser, panel, selection kind, Pega version, recent errors (no server address, no tokens).
  context jsonb not null default '{}'::jsonb check (jsonb_typeof(context) = 'object' and octet_length(context::text) <= 8000),
  -- The open design, only when the person ticks "Attach the open design".
  design jsonb check (design is null or (jsonb_typeof(design) = 'object' and octet_length(design::text) <= 300000)),
  status text not null default 'new' check (status in ('new', 'investigating', 'fixed', 'wontfix', 'duplicate', 'planned')),
  note text check (note is null or char_length(note) <= 2000),
  updated_at timestamptz not null default now()
);
create index feedback_new on public.feedback (created_at) where status = 'new';
create index feedback_user on public.feedback (user_id, created_at desc);
alter table public.feedback enable row level security;

create policy feedback_own_read on public.feedback for select to authenticated using (user_id = auth.uid());
create policy feedback_own_insert on public.feedback for insert to authenticated with check (user_id = auth.uid() and status = 'new' and note is null);
revoke all on public.feedback from anon, authenticated;
grant select on public.feedback to authenticated;
grant insert (kind, title, body, context, design) on public.feedback to authenticated;

-- At most 20 reports a day per person (a typo in a loop must not fill the table).
create function public.feedback_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.feedback where user_id = new.user_id and created_at > now() - interval '1 day') >= 20 then
    raise exception 'You have sent 20 reports today. Thank you! Try again tomorrow.' using errcode = '54000';
  end if;
  return new;
end $$;
create trigger feedback_limit before insert on public.feedback for each row execute function public.feedback_limit();

-- Administrator only (SQL editor / CLI): the inbox and a status change with a note the reporter sees.
create function public.feedback_inbox(wanted text default 'new') returns table (id uuid, created_at timestamptz, reporter text, kind text, title text, body text, context jsonb, has_design boolean, status text, note text)
language sql stable security definer set search_path = '' as $$
  select f.id, f.created_at, u.email::text, f.kind, f.title, f.body, f.context, f.design is not null, f.status, f.note
  from public.feedback f left join auth.users u on u.id = f.user_id
  where wanted = 'all' or f.status = wanted
  order by f.created_at
$$;
create function public.feedback_triage(report uuid, new_status text, new_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.feedback set status = new_status, note = nullif(btrim(left(coalesce(new_note, ''), 2000)), ''), updated_at = now() where id = report;
  if not found then raise exception 'No such report.' using errcode = '22023'; end if;
end $$;
revoke execute on function public.feedback_inbox(text), public.feedback_triage(uuid, text, text) from public, anon, authenticated;
