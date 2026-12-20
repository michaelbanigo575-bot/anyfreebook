-- ANYFREEBOOK: likes and comments on feed posts (the Learn videos). Books already have their own.
-- Run in Supabase Dashboard -> SQL Editor -> New query -> paste -> Run. TEST PROJECT FIRST. Safe to run twice.

create table if not exists public.feed_post_likes (
  post_id uuid not null references public.feed_posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
create table if not exists public.feed_post_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.feed_posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 500),
  created_at timestamptz not null default now()
);
create index if not exists idx_feed_post_comments_post on public.feed_post_comments(post_id, created_at desc);

alter table public.feed_post_likes enable row level security;
alter table public.feed_post_comments enable row level security;

drop policy if exists "feed likes read" on public.feed_post_likes;
create policy "feed likes read" on public.feed_post_likes for select using (true);
drop policy if exists "feed likes add own" on public.feed_post_likes;
create policy "feed likes add own" on public.feed_post_likes for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "feed likes remove own" on public.feed_post_likes;
create policy "feed likes remove own" on public.feed_post_likes for delete to authenticated using (user_id = auth.uid());

drop policy if exists "feed comments read" on public.feed_post_comments;
create policy "feed comments read" on public.feed_post_comments for select using (true);
drop policy if exists "feed comments add own" on public.feed_post_comments;
create policy "feed comments add own" on public.feed_post_comments for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "feed comments remove own" on public.feed_post_comments;
create policy "feed comments remove own" on public.feed_post_comments for delete to authenticated using (user_id = auth.uid());

-- the counts on the post follow the rows
create or replace function public.bump_feed_post_likes() returns trigger as $$
begin
  if tg_op = 'INSERT' then update public.feed_posts set like_count = like_count + 1 where id = new.post_id;
  else update public.feed_posts set like_count = greatest(0, like_count - 1) where id = old.post_id; end if;
  return null;
end; $$ language plpgsql security definer set search_path = public;
drop trigger if exists trg_feed_post_likes on public.feed_post_likes;
create trigger trg_feed_post_likes after insert or delete on public.feed_post_likes
  for each row execute procedure public.bump_feed_post_likes();

create or replace function public.bump_feed_post_comments() returns trigger as $$
begin
  if tg_op = 'INSERT' then update public.feed_posts set comment_count = comment_count + 1 where id = new.post_id;
  else update public.feed_posts set comment_count = greatest(0, comment_count - 1) where id = old.post_id; end if;
  return null;
end; $$ language plpgsql security definer set search_path = public;
drop trigger if exists trg_feed_post_comments on public.feed_post_comments;
create trigger trg_feed_post_comments after insert or delete on public.feed_post_comments
  for each row execute procedure public.bump_feed_post_comments();

select 'ok' as feed_post_social, (select count(*) from public.feed_post_likes) as likes, (select count(*) from public.feed_post_comments) as comments;
