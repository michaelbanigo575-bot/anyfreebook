-- File sharing in groups. Run after 028_signup_welcome.sql.
--
-- Files live in a PRIVATE storage bucket. Only current members of the group can open them.
-- Sharing a file takes three steps: ask (the database checks every rule and names the place),
-- upload to exactly that place, then finish (the database checks what really arrived).
-- A deleted or reported file is hidden but kept, so a report can still be checked.
-- Files are a shared shelf, like study notes: people who join later can see them.
-- The files themselves are kept in Supabase Storage (bucket "group-files"), not in database tables;
-- the table below holds only a short record for each file.
-- PDF, Word, PowerPoint, JPEG, PNG and WebP. Limits are in chat_file_limits so they can be changed
-- without new code: 100 MB a file, 10,000 files a group, 20 uploads a person a day, and two
-- spending caps: 5 GB a group and 50 GB across the whole app.
-- File types are checked by name and declared type. This is not a virus scan.

alter table public.chat_groups add column if not exists uploads_staff_only boolean not null default false;

create table if not exists public.chat_group_files (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.chat_groups(id) on delete cascade,
  uploader_id uuid references public.profiles(id) on delete set null,
  name text not null check (char_length(name) between 1 and 150),
  mime text not null,
  size_bytes int not null check (size_bytes between 1 and 104857600),
  path text not null unique,
  ready boolean not null default false,
  removed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists idx_chat_group_files on public.chat_group_files(group_id, created_at desc);
create index if not exists idx_chat_group_files_uploader on public.chat_group_files(uploader_id, created_at);

create table if not exists public.chat_file_limits (
  id boolean primary key default true check (id),
  file_bytes bigint not null default 104857600 check (file_bytes between 1 and 104857600),
  files_per_group int not null default 10000,
  uploads_per_day int not null default 20,
  group_bytes bigint not null default 5368709120,
  total_bytes bigint not null default 53687091200
);
insert into public.chat_file_limits (id) values (true) on conflict (id) do nothing;
alter table public.chat_file_limits enable row level security;
revoke all on public.chat_file_limits from anon, authenticated;

alter table public.chat_group_files enable row level security;
revoke all on public.chat_group_files from anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('group-files', 'group-files', false, 104857600, array[
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- The extension each type must have, or null for a type that is not allowed.
create or replace function public.chat_file_extension(p_mime text)
returns text language sql immutable as $$
  select case p_mime
    when 'application/pdf' then 'pdf'
    when 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' then 'docx'
    when 'application/vnd.openxmlformats-officedocument.presentationml.presentation' then 'pptx'
    when 'image/jpeg' then 'jpg' when 'image/png' then 'png' when 'image/webp' then 'webp' end;
$$;

-- Used by the storage rules. Both answer only about the person asking.
create or replace function public.chat_file_can_upload(p_path text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from chat_group_files f
    where f.path = p_path and f.uploader_id = auth.uid() and not f.ready and f.removed_at is null
      and f.created_at > now() - interval '1 hour'
      and chat_group_is_member(f.group_id, auth.uid()) and not chat_suspended(auth.uid()));
$$;

create or replace function public.chat_file_can_read(p_path text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from chat_group_files f
    where f.path = p_path and f.ready and f.removed_at is null
      and chat_group_is_member(f.group_id, auth.uid())
      and (f.uploader_id is null or not chat_blocked(auth.uid(), f.uploader_id)));
$$;

-- Add and read only. There is deliberately no rule that lets people change or erase a stored file.
drop policy if exists "group files upload" on storage.objects;
create policy "group files upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'group-files' and public.chat_file_can_upload(name));
drop policy if exists "group files read" on storage.objects;
create policy "group files read" on storage.objects for select to authenticated
  using (bucket_id = 'group-files' and public.chat_file_can_read(name));

-- Step 1: may this file be shared? If so, where does it go?
create or replace function public.chat_file_prepare(p_group uuid, p_name text, p_mime text, p_size int)
returns table (file_id uuid, path text) language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare
  me uuid := chat_study_writer(p_group);
  v_ext text := chat_file_extension(p_mime);
  -- no folders or hidden control characters in a file's name
  v_name text := btrim(regexp_replace(coalesce(p_name, ''), '[[:cntrl:]/\\<>:"|?*]+', ' ', 'g'));
  v_given text;
  v_id uuid := gen_random_uuid();
  v_path text;
  lim chat_file_limits;
begin
  select * into lim from chat_file_limits where id;
  if not found then raise exception 'chat:unavailable'; end if;
  -- one upload request at a time across the app, so the overall cap cannot be raced
  perform pg_advisory_xact_lock(hashtext('chat:files'));
  if (select uploads_staff_only from chat_groups where id = p_group) and not chat_group_is_staff(p_group, me) then
    raise exception 'chat:uploads-staff-only';
  end if;
  v_given := lower(substring(v_name from '\.([A-Za-z0-9]+)$'));
  if v_ext is null or v_given is null or not (v_given = v_ext or (v_ext = 'jpg' and v_given = 'jpeg')) then
    raise exception 'chat:file-type';
  end if;
  if char_length(v_name) > 150 then v_name := left(v_name, 140) || '.' || v_given; end if;
  if p_size is null or p_size < 1 or p_size > lim.file_bytes then raise exception 'chat:file-size'; end if;
  if (select count(*) from chat_group_files f where f.uploader_id = me and f.created_at > now() - interval '1 day') >= lim.uploads_per_day then
    raise exception 'chat:too-many-files';
  end if;
  -- unfinished uploads hold space for an hour; kept (removed) files still take up space
  if (select coalesce(sum(f.size_bytes), 0) + p_size > lim.group_bytes
        or count(*) filter (where f.removed_at is null) >= lim.files_per_group
      from chat_group_files f where f.group_id = p_group and (f.ready or f.created_at > now() - interval '1 hour')) then
    raise exception 'chat:group-storage-full';
  end if;
  if (select coalesce(sum(f.size_bytes), 0) + p_size > lim.total_bytes from chat_group_files f
      where f.ready or f.created_at > now() - interval '1 hour') then
    raise exception 'chat:storage-full';
  end if;
  v_path := p_group::text || '/' || v_id::text || '.' || v_ext;
  insert into chat_group_files (id, group_id, uploader_id, name, mime, size_bytes, path)
    values (v_id, p_group, me, v_name, p_mime, p_size, v_path);
  return query select v_id, v_path;
end $$;

-- Step 3, server only: the app first reads the start of the uploaded file to check it really is the
-- type it claims, then calls this. People cannot call it, so the check cannot be skipped.
create or replace function public.chat_file_finish(p_group uuid, p_file uuid, p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
declare f chat_group_files; v_meta jsonb;
begin
  perform chat_group_lock(p_group);
  if chat_suspended(p_user) or not chat_group_is_member(p_group, p_user) or not chat_allowed(p_user)
     or exists (select 1 from chat_group_timeouts where group_id = p_group and user_id = p_user and until > clock_timestamp()) then
    raise exception 'chat:unavailable';
  end if;
  select * into f from chat_group_files where id = p_file and group_id = p_group and uploader_id = p_user and removed_at is null;
  if not found then raise exception 'chat:not-found'; end if;
  if f.ready then return; end if;
  select metadata into v_meta from storage.objects where bucket_id = 'group-files' and name = f.path;
  if v_meta is null or (v_meta->>'size')::bigint is distinct from f.size_bytes::bigint
     or (v_meta->>'mimetype') is distinct from f.mime then
    raise exception 'chat:upload-failed';
  end if;
  update chat_group_files set ready = true where id = f.id;
end $$;

create or replace function public.chat_file_list(p_group uuid, p_offset int default 0)
returns table (file_id uuid, name text, mime text, size_bytes int, path text, uploader_name text, mine boolean, can_remove boolean, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select f.id, f.name, f.mime, f.size_bytes, f.path,
    coalesce(p.display_name::text, p.creator_handle::text, 'Former member'),
    coalesce(f.uploader_id = auth.uid(), false),
    coalesce(f.uploader_id = auth.uid(), false) or chat_group_may(p_group, auth.uid(), 'moderate'),
    f.created_at
  from chat_group_files f left join profiles p on p.id = f.uploader_id
  where f.group_id = p_group and f.ready and f.removed_at is null and chat_group_is_member(p_group, auth.uid())
    and (f.uploader_id is null or not chat_blocked(auth.uid(), f.uploader_id))
  order by f.created_at desc, f.id
  limit 50 offset greatest(coalesce(p_offset, 0), 0);
$$;

create or replace function public.chat_file_remove(p_group uuid, p_file uuid)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := chat_me();
begin
  perform chat_group_lock(p_group);
  if not chat_group_is_member(p_group, me) then raise exception 'chat:not-found'; end if;
  update chat_group_files set removed_at = now()
    where id = p_file and group_id = p_group and removed_at is null
      and (uploader_id = me or chat_group_may(p_group, me, 'moderate'));
  if not found then raise exception 'chat:not-found'; end if;
end $$;

create or replace function public.chat_file_report(p_group uuid, p_file uuid, p_reason text, p_details text default '')
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); f chat_group_files;
begin
  if me is null then raise exception 'chat:sign-in-required'; end if;
  select * into f from chat_group_files where id = p_file and group_id = p_group;
  if not found or f.uploader_id = me or not chat_file_can_read(f.path) then raise exception 'chat:not-found'; end if;
  perform pg_advisory_xact_lock(hashtext('chat:' || me::text));
  if (select count(*) from chat_reports where reporter_id = me and created_at > now() - interval '1 day') >= 10 then
    raise exception 'chat:too-many-reports';
  end if;
  insert into chat_reports (reporter_id, reported_id, group_id, reason, details, evidence)
    values (me, f.uploader_id, p_group, p_reason, left(coalesce(p_details, ''), 1000),
      jsonb_build_array(jsonb_build_object('id', 0, 'sender_id', f.uploader_id,
        'body', 'Shared file: ' || f.name || ' (stored as ' || f.path || ')', 'created_at', f.created_at)));
end $$;

create or replace function public.chat_file_settings(p_group uuid, p_staff_only boolean)
returns void language plpgsql security definer set search_path = public as $$
declare g chat_groups := chat_group_as_admin(p_group);
begin
  update chat_groups set uploads_staff_only = coalesce(p_staff_only, false) where id = g.id;
end $$;

create or replace function public.chat_file_rules(p_group uuid)
returns table (staff_only boolean, can_upload boolean, used_bytes bigint, group_bytes bigint, file_bytes bigint)
language sql stable security definer set search_path = public as $$
  select g.uploads_staff_only, not g.uploads_staff_only or chat_group_is_staff(g.id, auth.uid()),
    (select coalesce(sum(f.size_bytes), 0)::bigint from chat_group_files f where f.group_id = g.id and f.ready),
    (select l.group_bytes from chat_file_limits l), (select l.file_bytes from chat_file_limits l)
  from chat_groups g where g.id = p_group and chat_group_is_member(g.id, auth.uid());
$$;

do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p
           where p.pronamespace = 'public'::regnamespace and p.proname like 'chat\_file\_%'
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;
grant execute on function
  public.chat_file_can_upload(text), public.chat_file_can_read(text), public.chat_file_prepare(uuid, text, text, int),
 
  public.chat_file_list(uuid, int), public.chat_file_remove(uuid, uuid),
  public.chat_file_report(uuid, uuid, text, text), public.chat_file_settings(uuid, boolean), public.chat_file_rules(uuid)
  to authenticated;
grant execute on function public.chat_file_finish(uuid, uuid, uuid) to service_role;
