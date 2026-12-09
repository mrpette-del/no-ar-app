-- Instagram ligado diretamente (login unificado da Meta), sem Página do Facebook. Corre depois da 002.

create table if not exists public.instagram_accounts (
  user_id          uuid primary key references auth.users(id) on delete cascade,
  ig_user_id       text not null,
  username         text not null default '',
  token_enc        text not null,
  expires_at       timestamptz,
  needs_reconnect  boolean not null default false,
  connected_at     timestamptz not null default now()
);
alter table public.instagram_accounts enable row level security;
