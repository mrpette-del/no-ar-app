-- Carrosséis: lista de fotos (a primeira também fica em "url").
alter table public.posts add column if not exists urls text[];
