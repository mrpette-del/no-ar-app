-- Carrosséis: lista de fotos (a primeira também fica em "url").
alter table public.posts add column if not exists urls text[];

alter table public.posts drop constraint if exists posts_tipo_check;
alter table public.posts add constraint posts_tipo_check check (tipo = any (array['Foto','Vídeo','Carrossel']));
