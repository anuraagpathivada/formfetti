-- AI assist in the online studio: each person's own Anthropic API key, stored encrypted. The AI function
-- (server/ai-function.ts) encrypts it with AES-256-GCM and a server-only secret (AI_KEY_SECRET) bound to the person's
-- id; this table, the database backups and the person's own browser only ever hold ciphertext and a "sk-ant-…abcd" hint.
-- Each person reads and writes only their own row, through these functions.

create table public.ai_keys (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  ciphertext text not null check (length(ciphertext) <= 700 and ciphertext ~ '^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{20,}$'),
  hint text not null check (hint ~ '^sk-ant-…[A-Za-z0-9_-]{4}$'),
  saved_at timestamptz not null default now()
);
alter table public.ai_keys enable row level security;
revoke all on public.ai_keys from anon, authenticated;

create function public.save_ai_key(ciphertext text, hint text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  insert into public.ai_keys (user_id, ciphertext, hint) values (auth.uid(), ciphertext, hint)
    on conflict (user_id) do update set ciphertext = excluded.ciphertext, hint = excluded.hint, saved_at = now();
end $$;

create function public.my_ai_key() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('ciphertext', ciphertext, 'hint', hint, 'savedAt', saved_at) from public.ai_keys where user_id = auth.uid();
$$;

create function public.forget_ai_key() returns void language sql security definer set search_path = '' as $$
  delete from public.ai_keys where user_id = auth.uid();
$$;

-- Only these functions: a blanket revoke here would also drop the runner's grants to anon (runner_tickets migration).
revoke execute on function public.save_ai_key(text, text), public.my_ai_key(), public.forget_ai_key() from public, anon;
grant execute on function public.save_ai_key(text, text), public.my_ai_key(), public.forget_ai_key() to authenticated;
