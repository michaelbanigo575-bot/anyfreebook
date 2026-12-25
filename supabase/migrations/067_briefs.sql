-- 067: Briefs - short posts that sit in the author's ring for 24 hours. Run after 066.
-- Safe to run twice. The record is kept after 24 hours; only the author sees it then.

create table if not exists public.briefs (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null default 'text' check (kind in ('text', 'photo', 'video')),
  body text not null default '' check (char_length(body) <= 500),
  media_url text check (char_length(media_url) <= 600),
  target_url text check (target_url ~ '^/[a-zA-Z0-9]' and char_length(target_url) <= 300),
  created_at timestamptz not null default now(),
  check (body <> '' or media_url is not null)
);
create index if not exists idx_briefs_new on public.briefs(created_at desc);
create index if not exists idx_briefs_author on public.briefs(author_id, created_at desc);
alter table public.briefs enable row level security;

drop policy if exists "read briefs" on public.briefs;
create policy "read briefs" on public.briefs for select
  using (created_at > now() - interval '24 hours' or author_id = auth.uid());
drop policy if exists "creators post briefs" on public.briefs;
create policy "creators post briefs" on public.briefs for insert
  with check (author_id = auth.uid() and public.is_approved_creator() and created_at > now() - interval '1 minute' and created_at <= now() + interval '1 minute');
drop policy if exists "delete own brief" on public.briefs;
create policy "delete own brief" on public.briefs for delete using (author_id = auth.uid());

-- One row per person per Brief. Only the person and the Brief's author can see it.
create table if not exists public.brief_views (
  brief_id uuid not null references public.briefs(id) on delete cascade,
  viewer_id uuid not null references public.profiles(id) on delete cascade,
  reaction text check (reaction in ('love', 'wow', 'insightful', 'brilliant', 'enjoyed', 'helpful')),
  opened boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (brief_id, viewer_id)
);
alter table public.brief_views enable row level security;

drop policy if exists "see own view or views of own brief" on public.brief_views;
create policy "see own view or views of own brief" on public.brief_views for select
  using (viewer_id = auth.uid() or exists (select 1 from public.briefs b where b.id = brief_id and b.author_id = auth.uid()));
drop policy if exists "record own view" on public.brief_views;
create policy "record own view" on public.brief_views for insert
  with check (viewer_id = auth.uid() and exists (select 1 from public.briefs b where b.id = brief_id and b.author_id <> auth.uid()));
drop policy if exists "change own view" on public.brief_views;
create policy "change own view" on public.brief_views for update using (viewer_id = auth.uid()) with check (viewer_id = auth.uid());

alter table public.content_reports drop constraint if exists content_reports_kind_check;
alter table public.content_reports add constraint content_reports_kind_check
  check (kind in ('post', 'publication', 'comment', 'class', 'author_message', 'brief'));

-- Bigger books: 50 MB instead of 20.
update storage.buckets set file_size_limit = 52428800 where id = 'publications';
