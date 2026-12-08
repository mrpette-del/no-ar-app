-- No Ar: esquema multi-utilizador.
-- Corre este ficheiro uma vez no Supabase: SQL Editor > New query > colar > Run.
-- Segurança: as tabelas têm RLS ligada e NENHUMA política, por isso o browser (chave anon)
-- não lê nem escreve nada. Tudo passa pelas funções do servidor (chave service_role).

create table if not exists public.profiles (
  user_id        uuid primary key references auth.users(id) on delete cascade,
  business       jsonb       not null default '{}'::jsonb,
  publish_days   int[]       not null default '{2,4,6}',
  publish_hour   int         not null default 11 check (publish_hour between 0 and 23),
  auto_approve   boolean     not null default false,
  timezone       text        not null default 'Europe/Lisbon',
  plan           text        not null default 'trial',
  plan_expires_at timestamptz,
  period_start   date        not null default current_date,
  ai_used        int         not null default 0,
  posts_used     int         not null default 0,
  created_at     timestamptz not null default now()
);

create table if not exists public.social_accounts (
  user_id         uuid primary key references auth.users(id) on delete cascade,
  fb_page_id      text not null,
  page_name       text not null default '',
  ig_user_id      text not null,
  ig_username     text not null default '',
  token_enc       text not null,
  needs_reconnect boolean not null default false,
  connected_at    timestamptz not null default now()
);

create table if not exists public.posts (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users(id) on delete cascade,
  tipo            text not null check (tipo in ('Foto','Vídeo')),
  nicho           text not null default '',
  url             text not null,
  legenda         text not null,
  hashtags        text not null default '',
  publish_at      timestamptz not null,
  status          text not null default 'queued'
                  check (status in ('queued','processing','published','failed','cancelled')),
  attempts        int  not null default 0,
  ig_container_id text,
  ig_media_id     text,
  fb_post_id      text,
  error           text,
  created_at      timestamptz not null default now(),
  started_at      timestamptz,
  published_at    timestamptz
);
create index if not exists posts_due_idx on public.posts (status, publish_at);
create index if not exists posts_user_idx on public.posts (user_id, publish_at desc);

alter table public.profiles        enable row level security;
alter table public.social_accounts enable row level security;
alter table public.posts           enable row level security;

-- Cria o perfil quando alguém se regista.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (user_id) values (new.id) on conflict do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Gasta uma unidade da quota de forma atómica (kind = 'ai' ou 'post').
-- O período mensal reinicia-se sozinho nos planos pagos; o teste gratuito não reinicia.
create or replace function public.consume_quota(p_user uuid, p_kind text, p_limit int)
returns boolean language plpgsql security definer set search_path = public as $$
declare p public.profiles;
begin
  select * into p from public.profiles where user_id = p_user for update;
  if not found then return false; end if;
  if p.plan <> 'trial' and p.period_start < date_trunc('month', now())::date then
    update public.profiles set period_start = date_trunc('month', now())::date, ai_used = 0, posts_used = 0
      where user_id = p_user;
    p.ai_used := 0; p.posts_used := 0;
  end if;
  if p_kind = 'ai' then
    if p.ai_used >= p_limit then return false; end if;
    update public.profiles set ai_used = ai_used + 1 where user_id = p_user;
  elsif p_kind = 'post' then
    if p.posts_used >= p_limit then return false; end if;
    update public.profiles set posts_used = posts_used + 1 where user_id = p_user;
  else
    return false;
  end if;
  return true;
end $$;

create or replace function public.refund_post(p_user uuid)
returns void language sql security definer set search_path = public as $$
  update public.profiles set posts_used = greatest(posts_used - 1, 0) where user_id = p_user;
$$;

revoke all on function public.consume_quota(uuid, text, int) from public, anon, authenticated;
revoke all on function public.refund_post(uuid) from public, anon, authenticated;
grant execute on function public.consume_quota(uuid, text, int) to service_role;
grant execute on function public.refund_post(uuid) to service_role;

create or replace function public.refund_ai(p_user uuid)
returns void language sql security definer set search_path = public as $$
  update public.profiles set ai_used = greatest(ai_used - 1, 0) where user_id = p_user;
$$;
revoke all on function public.refund_ai(uuid) from public, anon, authenticated;
grant execute on function public.refund_ai(uuid) to service_role;
