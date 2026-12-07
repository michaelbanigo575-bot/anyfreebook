-- Class materials: a shelf of PDFs, slides, documents, books and links for each class.
-- Run after 037_class_recordings.sql. Run on the TEST project first.
--
-- This is the list only. Showing an item to the class still uses the existing
-- classrooms.material_url / material_title (008_classroom_materials.sql) and the reader's live
-- page sync, so there is one way of sharing, not two.
-- Files are uploaded the same way as before (the "publications" bucket, 20 MB), and the shelf keeps
-- their address. Only the class host adds or removes items. Anyone who may see the class may see
-- the shelf (public class: everyone, private class: the host and people who joined), before,
-- during and after the class, so students can revise.

-- Clean-up of the first draft of this file (it had its own private bucket and a share table).
-- Only runs where that draft was run: it is recognised by the old "path" column.
do $$
begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'class_materials' and column_name = 'path') then
    drop policy if exists "class materials upload" on storage.objects;
    drop policy if exists "class materials read" on storage.objects;
    drop function if exists public.class_material_can_upload(text);
    drop function if exists public.class_material_can_read(text);
    drop function if exists public.class_material_prepare(uuid, text, text, int);
    drop function if exists public.class_material_ready(uuid);
    drop function if exists public.class_share_set(uuid, uuid, int);
    drop function if exists public.class_materials_list(uuid);
    if exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'class_share') then
      alter publication supabase_realtime drop table public.class_share;
    end if;
    drop table if exists public.class_share;
    drop table if exists public.class_materials;
    update storage.buckets set public = false, allowed_mime_types = array['application/x-unused'] where id = 'class-materials';
  end if;
end $$;

create table if not exists public.class_materials (
  id uuid primary key default gen_random_uuid(),
  classroom_id uuid not null references public.classrooms(id) on delete cascade,
  kind text not null check (kind in ('file', 'book', 'link')),
  title text not null check (char_length(title) between 1 and 150),
  url text check (url is null or (url ~* '^https://' and char_length(url) <= 2000)),
  publication_id uuid references public.publications(id) on delete cascade,
  size_bytes int check (size_bytes between 1 and 104857600),
  added_by uuid references public.profiles(id) on delete set null,
  removed_at timestamptz,
  created_at timestamptz not null default now(),
  check ((kind in ('file', 'link') and url is not null) or (kind = 'book' and publication_id is not null))
);
create index if not exists idx_class_materials on public.class_materials(classroom_id, created_at);
alter table public.class_materials enable row level security;
revoke all on public.class_materials from anon, authenticated;

-- May this person see the class's materials? p_user is null for a guest.
create or replace function public.class_material_may_see(p_classroom uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from classrooms c
    where c.id = p_classroom
      and (p_user is null or not exists (select 1 from class_audience a where a.classroom_id = c.id and a.user_id = p_user and a.banned_at is not null))
      and (c.visibility = 'public'
           or (p_user is not null and (c.host_id = p_user
               or exists (select 1 from classroom_attendance t where t.classroom_id = c.id and t.user_id = p_user)))));
$$;

create or replace function public.class_material_host(p_classroom uuid)
returns uuid language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not class_is_host(p_classroom, auth.uid()) then raise exception 'class:not-host'; end if;
  return auth.uid();
end $$;

-- A class keeps at most 50 items.
create or replace function public.class_material_room(p_classroom uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from class_materials where classroom_id = p_classroom and removed_at is null) >= 50 then
    raise exception 'class:too-many-materials';
  end if;
end $$;

-- A file the host already uploaded (or any https link) goes on the shelf.
create or replace function public.class_material_add(p_classroom uuid, p_kind text, p_title text, p_url text, p_size int)
returns uuid language plpgsql security definer set search_path = public as $$
declare me uuid := class_material_host(p_classroom); v_id uuid;
begin
  perform class_material_room(p_classroom);
  if p_kind not in ('file', 'link') then raise exception 'class:unavailable'; end if;
  if p_url is null or p_url !~* '^https://[^\s]+$' then raise exception 'class:bad-link'; end if;
  insert into class_materials (classroom_id, kind, title, url, size_bytes, added_by)
    values (p_classroom, p_kind, left(btrim(coalesce(nullif(btrim(p_title), ''), p_url)), 150), p_url, p_size, me)
    returning id into v_id;
  return v_id;
end $$;

create or replace function public.class_material_add_book(p_classroom uuid, p_publication uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare me uuid := class_material_host(p_classroom); v_title text; v_id uuid;
begin
  perform class_material_room(p_classroom);
  select title into v_title from publications where id = p_publication and status = 'published';
  if not found then raise exception 'class:book-unavailable'; end if;
  insert into class_materials (classroom_id, kind, title, publication_id, added_by)
    values (p_classroom, 'book', left(v_title, 150), p_publication, me)
    returning id into v_id;
  return v_id;
end $$;

create or replace function public.class_material_remove(p_material uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_class uuid;
begin
  select classroom_id into v_class from class_materials where id = p_material and removed_at is null;
  if not found then return; end if;
  perform class_material_host(v_class);
  update class_materials set removed_at = now() where id = p_material;
end $$;

-- The shelf, oldest first. A book's address is its uploaded file if it has one, else our reader page.
create or replace function public.class_materials_list(p_classroom uuid)
returns table (id uuid, kind text, title text, url text, size_bytes int, book_slug text, book_file text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select m.id, m.kind, m.title, m.url, m.size_bytes, p.slug, p.external_url, m.created_at
  from class_materials m left join publications p on p.id = m.publication_id and p.status = 'published'
  where m.classroom_id = p_classroom and m.removed_at is null
    and (m.kind <> 'book' or p.id is not null)
    and class_material_may_see(p_classroom, auth.uid())
  order by m.created_at;
$$;

revoke all on function public.class_material_may_see(uuid, uuid), public.class_material_host(uuid), public.class_material_room(uuid),
  public.class_material_add(uuid, text, text, text, int), public.class_material_add_book(uuid, uuid),
  public.class_material_remove(uuid), public.class_materials_list(uuid)
  from public, anon, authenticated;
grant execute on function public.class_materials_list(uuid) to anon, authenticated;
grant execute on function public.class_material_add(uuid, text, text, text, int), public.class_material_add_book(uuid, uuid),
  public.class_material_remove(uuid) to authenticated;
