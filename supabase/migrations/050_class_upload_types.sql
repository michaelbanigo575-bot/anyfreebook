-- ANYFREEBOOK: let teachers upload Excel sheets, PowerPoint and GIFs to a class, as well as Word, PDF and pictures.
-- Run in Supabase Dashboard -> SQL Editor -> New query -> paste -> Run.
-- TEST PROJECT FIRST. Safe to run twice. It only ADDS types to the "publications" bucket's list and never removes one.
-- If the bucket has no list at all (every type allowed), it is left alone.

update storage.buckets
set allowed_mime_types = (
  select array_agg(distinct m order by m)
  from unnest(
    allowed_mime_types || array[
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-powerpoint',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'image/jpeg', 'image/png', 'image/webp', 'image/gif'
    ]
  ) as m
)
where id = 'publications' and allowed_mime_types is not null;

-- Check: this should list the bucket with the new types in it.
select id, allowed_mime_types from storage.buckets where id = 'publications';
