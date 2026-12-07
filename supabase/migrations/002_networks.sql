-- Facebook independente do Instagram e TikTok. Corre depois da 001.

alter table public.social_accounts alter column ig_user_id drop not null;

create table if not exists public.tiktok_accounts (
  user_id            uuid primary key references auth.users(id) on delete cascade,
  open_id            text not null,
  display_name       text not null default '',
  access_enc         text not null,
  refresh_enc        text not null,
  access_expires_at  timestamptz not null,
  refresh_expires_at timestamptz not null,
  needs_reconnect    boolean not null default false,
  connected_at       timestamptz not null default now()
);
alter table public.tiktok_accounts enable row level security;

-- Onde o cliente quer publicar (por omissão Instagram e Facebook).
alter table public.profiles add column if not exists networks jsonb not null
  default '{"instagram":true,"facebook":true,"tiktok":false}'::jsonb;

-- Redes escolhidas para cada post e o resultado em cada uma.
alter table public.posts add column if not exists networks text[] not null default '{instagram,facebook}';
alter table public.posts add column if not exists results jsonb not null default '{}'::jsonb;
