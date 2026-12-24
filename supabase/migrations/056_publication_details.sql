-- 056: extra details on a publication (hook line, tags, language, level, series, author's note, cover design).
alter table public.publications add column if not exists details jsonb not null default '{}'::jsonb;
alter table public.publications drop constraint if exists publications_details_size;
alter table public.publications add constraint publications_details_size
  check (jsonb_typeof(details) = 'object' and pg_column_size(details) <= 4000);
notify pgrst, 'reload schema';
