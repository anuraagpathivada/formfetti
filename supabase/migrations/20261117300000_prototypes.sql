-- Shared clickable prototypes (src/prototype.ts, src/prototype-share.ts). A signed-in person shares a screen or a case
-- flow as static screens and gets a private link (/prototype.html#<token>). Anyone with the link sees the screens and,
-- if the author allowed it, reads and adds comments per screen; nobody can list links or reach a prototype without
-- its token. Only the token's SHA-256 is stored, like runner tickets.
--  * share_prototype(name, data, days, comments) → id + token (shown once). At most 50 live links a person, 4 MB each,
--    7 to 90 days.
--  * my_prototypes() / revoke_prototype(id) / prototype_comments_for(id): the author's own links.
--  * open_prototype(token) / prototype_comments(token) / add_prototype_comment(token, screen, author, body): for the
--    link (anon too). Comments: plain text, at most 300 per prototype and 30 a minute.

create table public.prototypes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  hash bytea not null unique,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  data jsonb not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 4000000),
  allow_comments boolean not null default true,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked boolean not null default false,
  views int not null default 0
);
create index prototypes_user on public.prototypes (user_id, created_at desc);
alter table public.prototypes enable row level security;
revoke all on public.prototypes from anon, authenticated;

create table public.prototype_comments (
  id uuid primary key default gen_random_uuid(),
  prototype_id uuid not null references public.prototypes (id) on delete cascade,
  screen text not null check (char_length(screen) between 1 and 80),
  author text not null default '' check (char_length(author) <= 60),
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index prototype_comments_on on public.prototype_comments (prototype_id, created_at);
alter table public.prototype_comments enable row level security;
revoke all on public.prototype_comments from anon, authenticated;

-- The live prototype behind a token (internal).
create function public.prototype_by_token(token text) returns public.prototypes language sql stable security definer set search_path = '' as $$
  select p.* from public.prototypes p
   where token ~ '^[0-9a-f]{64}$' and p.hash = sha256(convert_to(token, 'UTF8')) and not p.revoked and p.expires_at > now();
$$;

create function public.share_prototype(name text, data jsonb, days int default 30, comments boolean default true)
returns table (id uuid, token text) language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  secret text;
  made uuid;
begin
  if me is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  if days is null or days not between 7 and 90 then raise exception 'A link lasts 7 to 90 days.' using errcode = '22023'; end if;
  if data is null or jsonb_typeof(data) <> 'object' or (data ->> 'version') is distinct from '1' or jsonb_typeof(data -> 'screens') <> 'array'
     or jsonb_array_length(data -> 'screens') not between 1 and 60 then
    raise exception 'This is not a prototype from the studio.' using errcode = '22023';
  end if;
  if octet_length(data::text) > 4000000 then raise exception 'This prototype is too large to share.' using errcode = '54000'; end if;
  if (select count(*) from public.prototypes p where p.user_id = me and not p.revoked and p.expires_at > now()) >= 50 then
    raise exception 'You have 50 live prototype links: revoke one first.' using errcode = '54000';
  end if;
  secret := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into public.prototypes (user_id, hash, name, data, allow_comments, expires_at)
  values (me, sha256(convert_to(secret, 'UTF8')), left(btrim(coalesce(name, '')), 120), data, coalesce(comments, true), now() + make_interval(days => days))
  returning prototypes.id into made;
  return query select made, secret;
end $$;

create function public.my_prototypes() returns table (id uuid, name text, created_at timestamptz, expires_at timestamptz, revoked boolean, allow_comments boolean, views int, screens int, comments bigint)
language sql stable security definer set search_path = '' as $$
  select p.id, p.name, p.created_at, p.expires_at, p.revoked, p.allow_comments, p.views, jsonb_array_length(p.data -> 'screens'),
         (select count(*) from public.prototype_comments c where c.prototype_id = p.id)
    from public.prototypes p where p.user_id = auth.uid() order by p.created_at desc limit 200
$$;

create function public.revoke_prototype(link uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.prototypes set revoked = true where id = link and user_id = auth.uid();
  if not found then raise exception 'No such prototype link.' using errcode = '22023'; end if;
end $$;

create function public.prototype_comments_for(link uuid) returns table (id uuid, screen text, author text, body text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select c.id, c.screen, c.author, c.body, c.created_at from public.prototype_comments c
   join public.prototypes p on p.id = c.prototype_id
   where p.id = link and p.user_id = auth.uid() order by c.created_at
$$;

-- For the link: the screens (and whether comments are on). Counts a view.
create function public.open_prototype(token text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  proto public.prototypes;
begin
  proto := public.prototype_by_token(token);
  if proto.id is null then return null; end if;
  update public.prototypes set views = views + 1 where id = proto.id;
  return jsonb_build_object('name', proto.name, 'data', proto.data, 'comments', proto.allow_comments, 'expires', proto.expires_at);
end $$;

create function public.prototype_comments(token text) returns table (id uuid, screen text, author text, body text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select c.id, c.screen, c.author, c.body, c.created_at from public.prototype_comments c
   where c.prototype_id = (select p.id from public.prototype_by_token(token) p where p.allow_comments)
   order by c.created_at limit 300
$$;

create function public.add_prototype_comment(token text, screen text, author text, body text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  proto public.prototypes;
  clean_body text := btrim(regexp_replace(coalesce(body, ''), '[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]', '', 'g'));
begin
  proto := public.prototype_by_token(token);
  if proto.id is null then raise exception 'This prototype link has expired or was revoked.' using errcode = '22023'; end if;
  if not proto.allow_comments then raise exception 'Comments are off for this prototype.' using errcode = '42501'; end if;
  if screen is null or char_length(screen) not between 1 and 80
     or not exists (select 1 from jsonb_array_elements(proto.data -> 'screens') s where s ->> 'id' = screen) then
    raise exception 'No such screen.' using errcode = '22023';
  end if;
  if char_length(clean_body) not between 1 and 1000 then raise exception 'A comment has 1 to 1000 characters.' using errcode = '22023'; end if;
  if (select count(*) from public.prototype_comments c where c.prototype_id = proto.id) >= 300 then
    raise exception 'This prototype has 300 comments, the most it takes.' using errcode = '54000';
  end if;
  if (select count(*) from public.prototype_comments c where c.prototype_id = proto.id and c.created_at > now() - interval '1 minute') >= 30 then
    raise exception 'Many comments at once: wait a minute.' using errcode = '54000';
  end if;
  insert into public.prototype_comments (prototype_id, screen, author, body)
  values (proto.id, screen, left(btrim(regexp_replace(coalesce(author, ''), '[\x00-\x1f\x7f]', '', 'g')), 60), clean_body);
end $$;

revoke execute on function public.prototype_by_token(text), public.share_prototype(text, jsonb, int, boolean), public.my_prototypes(),
  public.revoke_prototype(uuid), public.prototype_comments_for(uuid), public.open_prototype(text), public.prototype_comments(text),
  public.add_prototype_comment(text, text, text, text) from public, anon, authenticated;
grant execute on function public.share_prototype(text, jsonb, int, boolean), public.my_prototypes(), public.revoke_prototype(uuid),
  public.prototype_comments_for(uuid) to authenticated;
grant execute on function public.open_prototype(text), public.prototype_comments(text), public.add_prototype_comment(text, text, text, text) to anon, authenticated;
