-- Class materials: PDFs, slides, documents, images, books from the library and links,
-- shown beside a live class. Run after 037_class_recordings.sql. Run on the TEST project first.
--
-- Only the class host adds or removes materials. Anyone who may see the class may see its
-- materials (public class: everyone, private class: the host and people who joined), before,
-- during and after the class, so students can revise.
-- Files live in a PRIVATE bucket "class-materials". Adding a file takes three steps, like group
-- files: ask (rules checked, place named), upload to exactly that place, then mark it ready.
-- The host is trusted to mark their own upload ready; types are checked by name and declared type
-- (and by the bucket), not by a virus scan.
-- class_share holds what the host is showing now and on which page, so students can follow along.
-- It is sent live through Supabase Realtime.

create table if not exists public.class_materials (
  id uuid primary key default gen_random_uuid(),
  classroom_id uuid not null references public.classrooms(id) on delete cascade,
  kind text not null check (kind in ('file', 'book', 'link')),
  title text not null check (char_length(title) between 1 and 150),
  mime text,
  size_bytes int check (size_bytes between 1 and 104857600),
  path text unique,
  url text check (url is null or (url ~* '^https://' and char_length(url) <= 2000)),
  publication_id uuid references public.publications(id) on delete cascade,
  ready boolean not null default false,
  added_by uuid references public.profiles(id) on delete set null,
  removed_at timestamptz,
  created_at timestamptz not null default now(),
  check ((kind = 'file' and path is not null and mime is not null and size_bytes is not null)
      or (kind = 'book' and publication_id is not null)
      or (kind = 'link' and url is not null))
);
create index if not exists idx_class_materials on public.class_materials(classroom_id, created_at);
alter table public.class_materials enable row level security;
revoke all on public.class_materials from anon, authenticated;

create table if not exists public.class_share (
  classroom_id uuid primary key references public.classrooms(id) on delete cascade,
  material_id uuid references public.class_materials(id) on delete set null,
  page int not null default 1 check (page between 1 and 100000),
  updated_at timestamptz not null default now()
);
alter table public.class_share enable row level security;
revoke all on public.class_share from anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('class-materials', 'class-materials', false, 104857600, array[
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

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

-- Students read the share pointer directly, so Realtime can send changes to them.
drop policy if exists "class share readable" on public.class_share;
create policy "class share readable" on public.class_share for select to anon, authenticated
  using (public.class_material_may_see(classroom_id, auth.uid()));
grant select on public.class_share to anon, authenticated;

create or replace function public.class_material_can_upload(p_path text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from class_materials m
    where m.path = p_path and m.added_by = auth.uid() and not m.ready and m.removed_at is null
      and m.created_at > now() - interval '1 hour' and class_is_host(m.classroom_id, auth.uid()));
$$;

create or replace function public.class_material_can_read(p_path text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from class_materials m
    where m.path = p_path and m.ready and m.removed_at is null
      and class_material_may_see(m.classroom_id, auth.uid()));
$$;

-- Add and read only: stored files are never changed or erased by people.
drop policy if exists "class materials upload" on storage.objects;
create policy "class materials upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'class-materials' and public.class_material_can_upload(name));
drop policy if exists "class materials read" on storage.objects;
create policy "class materials read" on storage.objects for select to anon, authenticated
  using (bucket_id = 'class-materials' and public.class_material_can_read(name));

create or replace function public.class_material_host(p_classroom uuid)
returns uuid language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not class_is_host(p_classroom, auth.uid()) then raise exception 'class:not-host'; end if;
  return auth.uid();
end $$;

-- A class keeps at most 50 materials, and a host adds at most 30 files a day.
create or replace function public.class_material_room(p_classroom uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from class_materials where classroom_id = p_classroom and removed_at is null) >= 50 then
    raise exception 'class:too-many-materials';
  end if;
end $$;

-- Step 1 for a file: where does it go?
create or replace function public.class_material_prepare(p_classroom uuid, p_name text, p_mime text, p_size int)
returns table (material_id uuid, path text) language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare
  me uuid := class_material_host(p_classroom);
  v_ext text := chat_file_extension(p_mime);
  v_name text := btrim(regexp_replace(coalesce(p_name, ''), '[[:cntrl:]/\\<>:"|?*]+', ' ', 'g'));
  v_given text := lower(substring(v_name from '\.([A-Za-z0-9]+)$'));
  v_id uuid := gen_random_uuid();
  v_path text;
begin
  perform class_material_room(p_classroom);
  if v_ext is null or v_given is null or not (v_given = v_ext or (v_ext = 'jpg' and v_given = 'jpeg')) then
    raise exception 'class:file-type';
  end if;
  if p_size is null or p_size < 1 or p_size > 104857600 then raise exception 'class:file-size'; end if;
  if (select count(*) from class_materials m where m.added_by = me and m.kind = 'file' and m.created_at > now() - interval '1 day') >= 30 then
    raise exception 'class:too-many-files';
  end if;
  if char_length(v_name) > 150 then v_name := left(v_name, 140) || '.' || v_given; end if;
  v_path := p_classroom::text || '/' || v_id::text || '.' || v_ext;
  insert into class_materials (id, classroom_id, kind, title, mime, size_bytes, path, added_by)
    values (v_id, p_classroom, 'file', v_name, p_mime, p_size, v_path, me);
  return query select v_id, v_path;
end $$;

-- Step 3 for a file: the upload arrived.
create or replace function public.class_material_ready(p_material uuid)
returns void language plpgsql security definer set search_path = public as $$
declare m class_materials;
begin
  select * into m from class_materials where id = p_material and kind = 'file' and removed_at is null;
  if not found then raise exception 'class:unavailable'; end if;
  perform class_material_host(m.classroom_id);
  if not exists (select 1 from storage.objects o where o.bucket_id = 'class-materials' and o.name = m.path) then
    raise exception 'class:upload-missing';
  end if;
  update class_materials set ready = true where id = p_material;
end $$;

create or replace function public.class_material_add_link(p_classroom uuid, p_title text, p_url text)
returns uuid language plpgsql security definer set search_path = public as $$
declare me uuid := class_material_host(p_classroom); v_id uuid;
begin
  perform class_material_room(p_classroom);
  if p_url !~* '^https://[^\s]+$' then raise exception 'class:bad-link'; end if;
  insert into class_materials (classroom_id, kind, title, url, ready, added_by)
    values (p_classroom, 'link', left(btrim(coalesce(nullif(btrim(p_title), ''), p_url)), 150), p_url, true, me)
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
  insert into class_materials (classroom_id, kind, title, publication_id, ready, added_by)
    values (p_classroom, 'book', left(v_title, 150), p_publication, true, me)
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
  update class_share set material_id = null, page = 1, updated_at = now() where classroom_id = v_class and material_id = p_material;
end $$;

-- The class's materials, oldest first, for anyone who may see the class.
create or replace function public.class_materials_list(p_classroom uuid)
returns table (id uuid, kind text, title text, mime text, size_bytes int, path text, url text, book_slug text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select m.id, m.kind, m.title, m.mime, m.size_bytes, m.path, m.url, p.slug, m.created_at
  from class_materials m left join publications p on p.id = m.publication_id and p.status = 'published'
  where m.classroom_id = p_classroom and m.ready and m.removed_at is null
    and class_material_may_see(p_classroom, auth.uid())
  order by m.created_at;
$$;

-- The host shows a material (or nothing) at a page.
create or replace function public.class_share_set(p_classroom uuid, p_material uuid, p_page int)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform class_material_host(p_classroom);
  if p_material is not null and not exists (
    select 1 from class_materials where id = p_material and classroom_id = p_classroom and ready and removed_at is null) then
    raise exception 'class:unavailable';
  end if;
  insert into class_share (classroom_id, material_id, page, updated_at)
    values (p_classroom, p_material, greatest(1, least(coalesce(p_page, 1), 100000)), now())
  on conflict (classroom_id) do update set material_id = excluded.material_id, page = excluded.page, updated_at = now();
end $$;

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'class_share') then
    alter publication supabase_realtime add table public.class_share;
  end if;
end $$;

revoke all on function public.class_material_may_see(uuid, uuid), public.class_material_can_upload(text), public.class_material_can_read(text),
  public.class_material_host(uuid), public.class_material_room(uuid), public.class_material_prepare(uuid, text, text, int),
  public.class_material_ready(uuid), public.class_material_add_link(uuid, text, text), public.class_material_add_book(uuid, uuid),
  public.class_material_remove(uuid), public.class_materials_list(uuid), public.class_share_set(uuid, uuid, int)
  from public, anon, authenticated;
-- used inside policies, so the people the policies apply to need them
grant execute on function public.class_material_may_see(uuid, uuid), public.class_material_can_read(text) to anon, authenticated;
grant execute on function public.class_material_can_upload(text) to authenticated;
grant execute on function public.class_materials_list(uuid) to anon, authenticated;
grant execute on function public.class_material_prepare(uuid, text, text, int), public.class_material_ready(uuid),
  public.class_material_add_link(uuid, text, text), public.class_material_add_book(uuid, uuid),
  public.class_material_remove(uuid), public.class_share_set(uuid, uuid, int)
  to authenticated;
