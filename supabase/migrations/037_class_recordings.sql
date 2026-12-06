-- Class recordings, kept in Supabase storage. Run after 036_class_stage.sql.
--
-- NOT YET APPLIED. Run on the TEST project first.
--
-- The host's own browser records the class and uploads it when the class ends. Same safe three steps as chat files:
--   1. ask: the database checks the person is the host, the size and count are fine, and names the one place it may go
--   2. upload to exactly that place
--   3. the server reads the first bytes, then the database checks what really arrived and attaches it to the class
-- Nobody can read the files directly. Watching goes through the server, which checks who may see the replay.
-- Viewers are told while a recording is running. Replays are erased after the retention time below.

do $guard$
begin
  if to_regclass('public.class_stage') is null then
    raise exception 'STOP: run 036_class_stage.sql first. Nothing was changed.';
  end if;
end $guard$;

create table if not exists public.class_recording_limits (
  id boolean primary key default true check (id),
  max_bytes bigint not null default 524288000,        -- 500 MB for one recording
  per_class int not null default 3,                   -- recordings kept per class
  total_bytes bigint not null default 53687091200,    -- 50 GB across all classes
  retention_days int not null default 180
);
insert into public.class_recording_limits (id) values (true) on conflict (id) do nothing;
alter table public.class_recording_limits enable row level security;
revoke all on public.class_recording_limits from anon, authenticated;

create table if not exists public.class_recordings (
  id uuid primary key default gen_random_uuid(),
  classroom_id uuid not null references public.classrooms(id) on delete cascade,
  host_id uuid not null references public.profiles(id) on delete cascade,
  path text not null unique,
  mime text not null check (mime in ('video/webm', 'video/mp4', 'audio/webm', 'audio/mp4')),
  declared_size bigint not null check (declared_size > 0),
  size bigint,
  seconds int,
  ready boolean not null default false,
  created_at timestamptz not null default now(),
  removed_at timestamptz
);
create index if not exists idx_class_recordings_class on public.class_recordings(classroom_id, created_at desc);
alter table public.class_recordings enable row level security;
revoke all on public.class_recordings from anon, authenticated;

alter table public.classrooms add column if not exists recording_started_at timestamptz;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('class-recordings', 'class-recordings', false, 524288000, array['video/webm', 'video/mp4', 'audio/webm', 'audio/mp4'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- ---------------------------------------------------------------- the host's steps

-- The host switches the "recording" notice on or off. Everyone watching sees it.
create or replace function public.class_recording_mark(p_classroom uuid, p_on boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not class_is_host(p_classroom, auth.uid()) then raise exception 'class:unavailable'; end if;
  update classrooms set recording_started_at = case when p_on then now() else null end where id = p_classroom;
end $$;

-- Step 1: may this recording be uploaded? If so, where does it go?
create or replace function public.class_recording_prepare(p_classroom uuid, p_mime text, p_size bigint, p_seconds int)
returns table (id uuid, path text)
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); l class_recording_limits; v_id uuid := gen_random_uuid(); v_ext text; v_total bigint;
begin
  if me is null or not class_is_host(p_classroom, me) then raise exception 'class:unavailable'; end if;
  select * into l from class_recording_limits where class_recording_limits.id;
  v_ext := case p_mime when 'video/webm' then 'webm' when 'audio/webm' then 'webm' when 'video/mp4' then 'mp4' when 'audio/mp4' then 'mp4' end;
  if v_ext is null then raise exception 'class:file-type'; end if;
  if p_size is null or p_size <= 0 or p_size > l.max_bytes then raise exception 'class:file-too-big'; end if;
  if (select count(*) from class_recordings r where r.classroom_id = p_classroom and r.removed_at is null) >= l.per_class then raise exception 'class:too-many'; end if;
  select coalesce(sum(r.declared_size), 0) into v_total from class_recordings r where r.removed_at is null;
  if v_total + p_size > l.total_bytes then raise exception 'class:storage-full'; end if;
  insert into class_recordings (id, classroom_id, host_id, path, mime, declared_size, seconds)
    values (v_id, p_classroom, me, p_classroom::text || '/' || v_id::text || '.' || v_ext, p_mime, p_size, least(greatest(coalesce(p_seconds, 0), 0), 86400));
  return query select v_id, p_classroom::text || '/' || v_id::text || '.' || v_ext;
end $$;

-- Step 2's permission: upload only to the exact place named in step 1, once, within two hours.
create or replace function public.class_recording_can_upload(p_path text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from class_recordings r
    where r.path = p_path and r.host_id = auth.uid() and not r.ready and r.removed_at is null and r.created_at > now() - interval '2 hours'
      and class_is_host(r.classroom_id, auth.uid()));
$$;

drop policy if exists "class recording upload" on storage.objects;
create policy "class recording upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'class-recordings' and public.class_recording_can_upload(name));
-- no read, change or erase rules on purpose: files are only reached through the server

-- ---------------------------------------------------------------- server only

-- Step 3: the file arrived and looks right. Check what really landed, then attach it to the class.
create or replace function public.class_recording_finish(p_id uuid, p_user uuid)
returns void language plpgsql security definer set search_path = public, storage as $$
declare r class_recordings; v_size bigint; l class_recording_limits;
begin
  select * into r from class_recordings where id = p_id and host_id = p_user and removed_at is null;
  if not found then raise exception 'class:not-found'; end if;
  if r.ready then return; end if;
  select * into l from class_recording_limits where id;
  select (metadata->>'size')::bigint into v_size from storage.objects where bucket_id = 'class-recordings' and name = r.path;
  if v_size is null or v_size <= 0 or v_size > l.max_bytes or v_size > r.declared_size * 12 / 10 + 65536 then
    delete from storage.objects where bucket_id = 'class-recordings' and name = r.path;
    delete from class_recordings where id = p_id;
    raise exception 'class:upload-failed';
  end if;
  update class_recordings set ready = true, size = v_size where id = p_id;
  update classrooms set recording_url = '/api/class/replay?c=' || r.classroom_id::text, recording_started_at = null where id = r.classroom_id;
end $$;

-- Who may watch the replay? Public class: anyone. Private class: the host and people who joined it. Returns the file.
create or replace function public.class_recording_for(p_classroom uuid, p_user uuid)
returns text language sql stable security definer set search_path = public as $$
  select r.path from class_recordings r join classrooms c on c.id = r.classroom_id
  where r.classroom_id = p_classroom and r.ready and r.removed_at is null and c.status = 'ended'
    and (c.visibility = 'public' or c.host_id = p_user
         or (p_user is not null and exists (select 1 from classroom_attendance a where a.classroom_id = c.id and a.user_id = p_user)))
    and (p_user is null or not exists (select 1 from class_audience b where b.classroom_id = c.id and b.user_id = p_user and b.banned_at is not null))
  order by r.created_at desc limit 1;
$$;

create or replace function public.class_recording_on(p_classroom uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select recording_started_at is not null from classrooms where id = p_classroom and status = 'live'), false);
$$;

-- Daily clean-up: recordings older than the retention time.
create or replace function public.class_recording_due(p_limit int default 50)
returns table (id uuid, path text)
language sql stable security definer set search_path = public as $$
  select r.id, r.path from class_recordings r, class_recording_limits l
  where r.removed_at is null and r.created_at < now() - make_interval(days => l.retention_days)
  order by r.created_at limit least(greatest(coalesce(p_limit, 50), 1), 200);
$$;

create or replace function public.class_recording_purged(p_ids uuid[])
returns void language sql security definer set search_path = public as $$
  update class_recordings set removed_at = now(), ready = false where id = any(p_ids);
  update classrooms set recording_url = null where recording_url like '/api/class/replay%'
    and not exists (select 1 from class_recordings r where r.classroom_id = classrooms.id and r.ready and r.removed_at is null);
$$;

do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'class\_recording\_%'
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;
grant execute on function public.class_recording_mark(uuid, boolean), public.class_recording_prepare(uuid, text, bigint, int), public.class_recording_can_upload(text) to authenticated;
grant execute on function public.class_recording_finish(uuid, uuid), public.class_recording_for(uuid, uuid), public.class_recording_on(uuid),
  public.class_recording_due(int), public.class_recording_purged(uuid[]) to service_role;
