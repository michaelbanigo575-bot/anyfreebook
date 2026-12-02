-- Files in private chats, and voice notes in private chats and groups. Run after 033_push.sql.
--
-- NOT YET APPLIED. Review it first; it changes the chat tables and adds a private storage bucket.
--
-- How it works (the same three steps as group files):
--   1. ask   - the database checks every rule and names the one place the file may go
--   2. upload - the browser sends the file to exactly that place
--   3. finish - the server reads the first bytes to check the type, then the database checks what really
--               arrived and, only then, posts the message that carries it
-- Files live in a PRIVATE bucket "chat-media". Only the two people in a chat, or the members of a group, can open them.
--
-- Rules, kept in chat_media_limits so they can change without new code:
--   * voice notes: up to 10 minutes (600 seconds) and 12 MB; deleted 90 days after they are sent
--   * files in private chats: PDF, Word, PowerPoint, JPEG, PNG, WebP; up to 100 MB; kept until someone removes them
--   * 30 uploads a person a day; 2 GB for one chat or group; 100 GB across the whole app
--   * a chat that is still only a request cannot carry files or voice notes (requests carry no links either)
--   * blocked and suspended people cannot send or open anything
-- Types are checked by name, declared type and first bytes. This is not a virus scan.

-- Stops before changing anything if an earlier chat script has not been run.
do $guard$
begin
  if to_regprocedure('public.chat_study_writer(uuid)') is null
     or to_regprocedure('public.chat_group_may(uuid, uuid, text)') is null
     or to_regprocedure('public.chat_allowed(uuid)') is null
     or to_regclass('public.chat_group_timeouts') is null then
    raise exception 'STOP: run the earlier chat scripts first (021 to 029). Nothing was changed.';
  end if;
end $guard$;

create table if not exists public.chat_media_limits (
  id boolean primary key default true check (id),
  file_bytes bigint not null default 104857600 check (file_bytes between 1 and 104857600),
  voice_bytes bigint not null default 12582912 check (voice_bytes between 1 and 104857600),
  voice_seconds int not null default 600 check (voice_seconds between 1 and 3600),
  retention_days int not null default 90 check (retention_days between 1 and 3650),
  uploads_per_day int not null default 30,
  chat_bytes bigint not null default 2147483648,
  total_bytes bigint not null default 107374182400
);
insert into public.chat_media_limits (id) values (true) on conflict (id) do nothing;
alter table public.chat_media_limits enable row level security;
revoke all on public.chat_media_limits from anon, authenticated;

create table if not exists public.chat_media (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid references public.chat_conversations(id) on delete cascade,
  group_id uuid references public.chat_groups(id) on delete cascade,
  check ((conversation_id is null) <> (group_id is null)),
  uploader_id uuid references public.profiles(id) on delete set null,
  kind text not null check (kind in ('file', 'voice')),
  name text not null check (char_length(name) between 1 and 150),
  mime text not null,
  size_bytes int not null check (size_bytes between 1 and 104857600),
  duration_s int check (duration_s is null or duration_s between 1 and 3600),
  path text not null unique,
  ready boolean not null default false,
  message_id bigint,
  removed_at timestamptz,
  purged_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists idx_chat_media_conv on public.chat_media(conversation_id, created_at desc);
create index if not exists idx_chat_media_group on public.chat_media(group_id, created_at desc);
create index if not exists idx_chat_media_uploader on public.chat_media(uploader_id, created_at);
create index if not exists idx_chat_media_due on public.chat_media(expires_at) where purged_at is null;
alter table public.chat_media enable row level security;
revoke all on public.chat_media from anon, authenticated;

-- A message that carries a file or voice note points at it. The message text is a short label, so every
-- existing screen and report still shows something sensible.
alter table public.chat_messages add column if not exists media_id uuid references public.chat_media(id) on delete set null;
alter table public.chat_group_messages add column if not exists media_id uuid references public.chat_media(id) on delete set null;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chat-media', 'chat-media', false, 104857600, array[
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'image/jpeg', 'image/png', 'image/webp',
  'audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/aac'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- The extension each type must have, or null for a type that is not allowed.
create or replace function public.chat_media_extension(p_kind text, p_mime text)
returns text language sql immutable as $$
  select case when p_kind = 'file' then
      case p_mime
        when 'application/pdf' then 'pdf'
        when 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' then 'docx'
        when 'application/vnd.openxmlformats-officedocument.presentationml.presentation' then 'pptx'
        when 'image/jpeg' then 'jpg' when 'image/png' then 'png' when 'image/webp' then 'webp' end
    when p_kind = 'voice' then
      case p_mime when 'audio/webm' then 'webm' when 'audio/ogg' then 'ogg' when 'audio/mp4' then 'm4a'
        when 'audio/mpeg' then 'mp3' when 'audio/aac' then 'aac' end
  end;
$$;

-- Can this person use this chat or group for media right now? Answers about the person asking only.
create or replace function public.chat_media_can_use(p_conversation uuid, p_group uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select not chat_suspended(p_user) and case
    when p_group is not null then chat_group_is_member(p_group, p_user)
    else exists (
      select 1 from chat_conversations c
      where c.id = p_conversation and p_user in (c.user_a, c.user_b) and c.status = 'active'
        and not chat_blocked(p_user, case when c.user_a = p_user then c.user_b else c.user_a end)
        and not chat_suspended(case when c.user_a = p_user then c.user_b else c.user_a end))
  end;
$$;

create or replace function public.chat_media_can_upload(p_path text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from chat_media m
    where m.path = p_path and m.uploader_id = auth.uid() and not m.ready and m.removed_at is null
      and m.created_at > now() - interval '1 hour'
      and chat_media_can_use(m.conversation_id, m.group_id, auth.uid()));
$$;

create or replace function public.chat_media_can_read(p_path text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from chat_media m
    where m.path = p_path and m.ready and m.removed_at is null and m.purged_at is null
      and (m.expires_at is null or m.expires_at > now())
      and (m.group_id is not null and chat_group_is_member(m.group_id, auth.uid())
           or m.conversation_id is not null and exists (
                select 1 from chat_conversations c
                where c.id = m.conversation_id and auth.uid() in (c.user_a, c.user_b)))
      and (m.uploader_id is null or not chat_blocked(auth.uid(), m.uploader_id)));
$$;

-- Add and read only. There is deliberately no rule that lets people change or erase a stored file.
drop policy if exists "chat media upload" on storage.objects;
create policy "chat media upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'chat-media' and public.chat_media_can_upload(name));
drop policy if exists "chat media read" on storage.objects;
create policy "chat media read" on storage.objects for select to authenticated
  using (bucket_id = 'chat-media' and public.chat_media_can_read(name));

-- Step 1: may this be sent? If so, where does it go?
create or replace function public.chat_media_prepare(
  p_conversation uuid, p_group uuid, p_kind text, p_name text, p_mime text, p_size int, p_duration int default null)
returns table (media_id uuid, path text) language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare
  me uuid;
  lim chat_media_limits;
  v_ext text := chat_media_extension(p_kind, p_mime);
  v_name text;
  v_given text;
  v_id uuid := gen_random_uuid();
  v_path text;
  v_holder uuid := coalesce(p_group, p_conversation);
begin
  if (p_conversation is null) = (p_group is null) then raise exception 'chat:not-found'; end if;
  select * into lim from chat_media_limits where id;
  if not found then raise exception 'chat:unavailable'; end if;

  if p_group is not null then
    me := chat_study_writer(p_group);          -- member, not suspended, not timed out; locks the group
  else
    me := chat_me();
    perform pg_advisory_xact_lock(hashtext('chat:' || me::text));
    if chat_suspended(me) then raise exception 'chat:suspended'; end if;
    perform 1 from chat_conversations where id = p_conversation and me in (user_a, user_b) for update;
    if not found then raise exception 'chat:not-found'; end if;
    -- the same answer for every closed door, so a block is not revealed
    if not chat_media_can_use(p_conversation, null, me) then raise exception 'chat:unavailable'; end if;
  end if;
  if not chat_allowed(me) then raise exception 'chat:unavailable'; end if;

  -- one request at a time across the app, so the overall cap cannot be raced
  perform pg_advisory_xact_lock(hashtext('chat:media'));

  if p_kind = 'voice' then
    if v_ext is null then raise exception 'chat:file-type'; end if;
    if p_duration is null or p_duration < 1 or p_duration > lim.voice_seconds then raise exception 'chat:voice-too-long'; end if;
    if p_size is null or p_size < 1 or p_size > lim.voice_bytes then raise exception 'chat:file-size'; end if;
    v_name := 'voice-note.' || v_ext;
  elsif p_kind = 'file' then
    -- no folders or hidden control characters in a file's name
    v_name := btrim(regexp_replace(coalesce(p_name, ''), '[[:cntrl:]/\\<>:"|?*]+', ' ', 'g'));
    v_given := lower(substring(v_name from '\.([A-Za-z0-9]+)$'));
    if v_ext is null or v_given is null or not (v_given = v_ext or (v_ext = 'jpg' and v_given = 'jpeg')) then
      raise exception 'chat:file-type';
    end if;
    if char_length(v_name) > 150 then v_name := left(v_name, 140) || '.' || v_given; end if;
    if p_size is null or p_size < 1 or p_size > lim.file_bytes then raise exception 'chat:file-size'; end if;
  else
    raise exception 'chat:file-type';
  end if;

  if (select count(*) from chat_media m where m.uploader_id = me and m.created_at > now() - interval '1 day') >= lim.uploads_per_day then
    raise exception 'chat:too-many-files';
  end if;
  -- unfinished uploads hold space for an hour; removed files still take up space until they are deleted
  if (select coalesce(sum(m.size_bytes), 0) + p_size > lim.chat_bytes from chat_media m
      where coalesce(m.group_id, m.conversation_id) = v_holder and m.purged_at is null
        and (m.ready or m.created_at > now() - interval '1 hour')) then
    raise exception 'chat:group-storage-full';
  end if;
  if (select coalesce(sum(m.size_bytes), 0) + p_size > lim.total_bytes from chat_media m
      where m.purged_at is null and (m.ready or m.created_at > now() - interval '1 hour')) then
    raise exception 'chat:storage-full';
  end if;

  v_path := v_holder::text || '/' || v_id::text || '.' || v_ext;
  insert into chat_media (id, conversation_id, group_id, uploader_id, kind, name, mime, size_bytes, duration_s, path, expires_at)
    values (v_id, p_conversation, p_group, me, p_kind, v_name, p_mime, p_size,
            case when p_kind = 'voice' then p_duration end, v_path,
            case when p_kind = 'voice' then now() + make_interval(days => lim.retention_days) end);
  return query select v_id, v_path;
end $$;

-- Step 3, server only: the app first reads the start of the uploaded file to check it really is the type it
-- claims, then calls this. People cannot call it, so the check cannot be skipped. It posts the message.
create or replace function public.chat_media_finish(p_media uuid, p_user uuid)
returns bigint language plpgsql security definer set search_path = public as $$
declare m chat_media; v_meta jsonb; v_id bigint; v_label text;
begin
  select * into m from chat_media where id = p_media and uploader_id = p_user and removed_at is null for update;
  if not found then raise exception 'chat:not-found'; end if;
  if m.ready then return m.message_id; end if;
  if chat_suspended(p_user) or not chat_allowed(p_user) or not chat_media_can_use(m.conversation_id, m.group_id, p_user) then
    raise exception 'chat:unavailable';
  end if;
  if m.group_id is not null then
    perform chat_group_lock(m.group_id);
    if exists (select 1 from chat_group_timeouts where group_id = m.group_id and user_id = p_user and until > clock_timestamp()) then
      raise exception 'chat:timed-out';
    end if;
  end if;
  select metadata into v_meta from storage.objects where bucket_id = 'chat-media' and name = m.path;
  if v_meta is null or (v_meta->>'size')::bigint is distinct from m.size_bytes::bigint
     or (v_meta->>'mimetype') is distinct from m.mime then
    raise exception 'chat:upload-failed';
  end if;
  v_label := case when m.kind = 'voice' then 'Voice message' else left('File: ' || m.name, 1990) end;
  perform chat_check_rate(p_user);
  if m.group_id is not null then
    insert into chat_group_messages (group_id, sender_id, body, media_id) values (m.group_id, p_user, v_label, m.id) returning id into v_id;
    update chat_groups set last_message_at = now() where id = m.group_id;
    update chat_group_members set last_read_id = v_id where group_id = m.group_id and user_id = p_user;
  else
    insert into chat_messages (conversation_id, sender_id, body, media_id) values (m.conversation_id, p_user, v_label, m.id) returning id into v_id;
    update chat_conversations set last_message_at = now() where id = m.conversation_id;
    insert into chat_reads (conversation_id, user_id, last_read_id) values (m.conversation_id, p_user, v_id)
      on conflict (conversation_id, user_id) do update set last_read_id = excluded.last_read_id;
  end if;
  update chat_media set ready = true, message_id = v_id where id = m.id;
  return v_id;
end $$;

-- What the screen needs to show the files and voice notes in a list of messages.
create or replace function public.chat_media_for(p_ids uuid[])
returns table (media_id uuid, kind text, name text, mime text, size_bytes int, duration_s int, path text,
               gone boolean, mine boolean, can_remove boolean)
language sql stable security definer set search_path = public as $$
  select m.id, m.kind, m.name, m.mime, m.size_bytes, m.duration_s,
    case when m.removed_at is null and m.purged_at is null and (m.expires_at is null or m.expires_at > now()) then m.path end,
    m.removed_at is not null or m.purged_at is not null or (m.expires_at is not null and m.expires_at <= now()),
    coalesce(m.uploader_id = auth.uid(), false),
    coalesce(m.uploader_id = auth.uid(), false) or (m.group_id is not null and chat_group_may(m.group_id, auth.uid(), 'moderate'))
  from chat_media m
  where m.id = any(p_ids) and m.ready
    and (m.group_id is not null and chat_group_is_member(m.group_id, auth.uid())
         or m.conversation_id is not null and exists (
              select 1 from chat_conversations c where c.id = m.conversation_id and auth.uid() in (c.user_a, c.user_b)))
    and (m.uploader_id is null or not chat_blocked(auth.uid(), m.uploader_id));
$$;

create or replace function public.chat_media_remove(p_media uuid)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := chat_me(); m chat_media;
begin
  select * into m from chat_media where id = p_media and removed_at is null;
  if not found then raise exception 'chat:not-found'; end if;
  if m.group_id is not null then
    perform chat_group_lock(m.group_id);
    if not chat_group_is_member(m.group_id, me) then raise exception 'chat:not-found'; end if;
    if m.uploader_id is distinct from me and not chat_group_may(m.group_id, me, 'moderate') then raise exception 'chat:not-found'; end if;
    update chat_group_messages set deleted_at = now() where id = m.message_id and deleted_at is null;
  else
    if m.uploader_id is distinct from me or not exists (
         select 1 from chat_conversations c where c.id = m.conversation_id and me in (c.user_a, c.user_b)) then
      raise exception 'chat:not-found';
    end if;
  end if;
  update chat_media set removed_at = now() where id = m.id;
end $$;

create or replace function public.chat_media_report(p_media uuid, p_reason text, p_details text default '')
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); m chat_media;
begin
  if me is null then raise exception 'chat:sign-in-required'; end if;
  select * into m from chat_media where id = p_media and ready;
  if not found or m.uploader_id = me or not chat_media_can_read(m.path) then raise exception 'chat:not-found'; end if;
  perform pg_advisory_xact_lock(hashtext('chat:' || me::text));
  if (select count(*) from chat_reports where reporter_id = me and created_at > now() - interval '1 day') >= 10 then
    raise exception 'chat:too-many-reports';
  end if;
  insert into chat_reports (reporter_id, reported_id, conversation_id, group_id, reason, details, evidence)
    values (me, m.uploader_id, m.conversation_id, m.group_id, p_reason, left(coalesce(p_details, ''), 1000),
      jsonb_build_array(jsonb_build_object('id', 0, 'sender_id', m.uploader_id,
        'body', case m.kind when 'voice' then 'Voice message (' || coalesce(m.duration_s, 0) || ' seconds)' else 'Shared file: ' || m.name end
                || ' (stored as ' || m.path || ')', 'created_at', m.created_at)));
end $$;

-- Server only, run each night: what is due to be deleted. Voice notes after 90 days; anything removed more than 30 days ago
-- (kept that long so a report can still be checked). The server deletes the stored files, then calls chat_media_purged.
create or replace function public.chat_media_due(p_limit int default 200)
returns table (media_id uuid, path text) language sql stable security definer set search_path = public as $$
  select m.id, m.path from chat_media m
  where m.purged_at is null and m.ready
    and ((m.expires_at is not null and m.expires_at <= now()) or (m.removed_at is not null and m.removed_at <= now() - interval '30 days'))
  order by m.created_at limit least(greatest(coalesce(p_limit, 200), 1), 500);
$$;

create or replace function public.chat_media_purged(p_ids uuid[])
returns void language sql security definer set search_path = public as $$
  update chat_media set purged_at = now() where id = any(p_ids) and purged_at is null;
$$;

do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p
           where p.pronamespace = 'public'::regnamespace and p.proname like 'chat\_media\_%'
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;
grant execute on function
  public.chat_media_can_use(uuid, uuid, uuid), public.chat_media_can_upload(text), public.chat_media_can_read(text),
  public.chat_media_prepare(uuid, uuid, text, text, text, int, int), public.chat_media_for(uuid[]),
  public.chat_media_remove(uuid), public.chat_media_report(uuid, text, text)
  to authenticated;
grant execute on function public.chat_media_finish(uuid, uuid), public.chat_media_due(int), public.chat_media_purged(uuid[]) to service_role;
