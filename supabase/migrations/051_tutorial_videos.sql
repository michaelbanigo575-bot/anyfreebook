-- ANYFREEBOOK: a bucket for tutorial and lecture videos that authors upload to the Learn tab.
-- Run in Supabase Dashboard -> SQL Editor -> New query -> paste -> Run. TEST PROJECT FIRST. Safe to run twice.
-- 50 MB per video (the most the free plan allows; raise it later on a paid plan). Videos live in {user id}/ folders.
-- Links to YouTube/Vimeo keep working as before. This bucket is a starter: the video URL is stored as a plain link,
-- so the videos can be moved to a video host (e.g. Cloudflare Stream) later without changing any post.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('tutorial-videos', 'tutorial-videos', true, 52428800, array['video/mp4', 'video/webm', 'video/quicktime'])
on conflict (id) do update set public = true, file_size_limit = 52428800,
  allowed_mime_types = array['video/mp4', 'video/webm', 'video/quicktime'];

drop policy if exists "tutorial videos upload own" on storage.objects;
create policy "tutorial videos upload own" on storage.objects for insert
  with check (bucket_id = 'tutorial-videos' and auth.uid()::text = (storage.foldername(name))[1]);
drop policy if exists "tutorial videos delete own" on storage.objects;
create policy "tutorial videos delete own" on storage.objects for delete
  using (bucket_id = 'tutorial-videos' and auth.uid()::text = (storage.foldername(name))[1]);
drop policy if exists "tutorial videos public read" on storage.objects;
create policy "tutorial videos public read" on storage.objects for select
  using (bucket_id = 'tutorial-videos');

select id, file_size_limit, allowed_mime_types from storage.buckets where id = 'tutorial-videos';
