-- 042: private chats get reply, react, edit (15 minutes) and delete; chats can carry short videos.
update storage.buckets set allowed_mime_types = array[
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm',
  'audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/aac']
where id = 'chat-media';

create or replace function public.chat_media_extension(p_kind text, p_mime text)
returns text language sql immutable as $$
  select case when p_kind = 'file' then
      case p_mime
        when 'application/pdf' then 'pdf'
        when 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' then 'docx'
        when 'application/vnd.openxmlformats-officedocument.presentationml.presentation' then 'pptx'
        when 'image/jpeg' then 'jpg' when 'image/png' then 'png' when 'image/webp' then 'webp'
        when 'video/mp4' then 'mp4' when 'video/webm' then 'webm' end
    when p_kind = 'voice' then
      case p_mime when 'audio/webm' then 'webm' when 'audio/ogg' then 'ogg' when 'audio/mp4' then 'm4a'
        when 'audio/mpeg' then 'mp3' when 'audio/aac' then 'aac' end
  end;
$$;
alter table public.chat_messages add column if not exists reply_to bigint;
alter table public.chat_messages add column if not exists edited_at timestamptz;
alter table public.chat_messages add column if not exists deleted_at timestamptz;

create table if not exists public.chat_message_reactions (
  message_id bigint not null references public.chat_messages(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  emoji text not null check (char_length(emoji) between 1 and 16),
  primary key (message_id, user_id)
);
alter table public.chat_message_reactions enable row level security;
-- no direct reading or writing: only through the functions below
revoke all on public.chat_message_reactions from anon, authenticated;

create or replace function public.chat_reply(p_conversation uuid, p_body text, p_reply bigint)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := chat_me();
begin
  perform chat_send(p_conversation, p_body);
  if p_reply is not null and exists (select 1 from chat_messages where id = p_reply and conversation_id = p_conversation) then
    update chat_messages set reply_to = p_reply
      where id = (select max(id) from chat_messages where conversation_id = p_conversation and sender_id = me);
  end if;
end $$;

create or replace function public.chat_react(p_message bigint, p_emoji text)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := chat_me(); m chat_messages;
begin
  select * into m from chat_messages where id = p_message and deleted_at is null;
  if not found or not chat_media_can_use(m.conversation_id, null, me) then raise exception 'chat:not-found'; end if;
  if p_emoji is null then
    delete from chat_message_reactions where message_id = m.id and user_id = me;
  else
    insert into chat_message_reactions (message_id, user_id, emoji) values (m.id, me, left(p_emoji, 16))
      on conflict (message_id, user_id) do update set emoji = excluded.emoji;
  end if;
end $$;

create or replace function public.chat_reactions(p_conversation uuid)
returns table (message_id bigint, emoji text, total bigint, mine boolean)
language sql stable security definer set search_path = public as $$
  select r.message_id, r.emoji, count(*), bool_or(r.user_id = auth.uid())
  from chat_message_reactions r join chat_messages x on x.id = r.message_id
  where x.conversation_id = p_conversation and x.deleted_at is null
    and exists (select 1 from chat_conversations c where c.id = p_conversation and auth.uid() in (c.user_a, c.user_b))
    and x.id > coalesce((select max(id) from chat_messages where conversation_id = p_conversation), 0) - 500
  group by r.message_id, r.emoji;
$$;

create or replace function public.chat_edit_message(p_message bigint, p_body text)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := chat_me();
begin
  if chat_suspended(me) then raise exception 'chat:suspended'; end if;
  update chat_messages set body = chat_clean(p_body, 2000), edited_at = now()
    where id = p_message and sender_id = me and deleted_at is null and media_id is null
      and created_at > now() - interval '15 minutes';
  if not found then raise exception 'chat:not-found'; end if;
end $$;

create or replace function public.chat_delete_message(p_message bigint)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := chat_me();
begin
  update chat_messages set body = 'Message deleted', deleted_at = now(), media_id = null
    where id = p_message and sender_id = me and deleted_at is null;
  if not found then raise exception 'chat:not-found'; end if;
  delete from chat_message_reactions where message_id = p_message;
end $$;

revoke all on function public.chat_reply(uuid, text, bigint), public.chat_react(bigint, text), public.chat_reactions(uuid),
  public.chat_edit_message(bigint, text), public.chat_delete_message(bigint) from public, anon;
grant execute on function public.chat_reply(uuid, text, bigint), public.chat_react(bigint, text), public.chat_reactions(uuid),
  public.chat_edit_message(bigint, text), public.chat_delete_message(bigint) to authenticated;

notify pgrst, 'reload schema';
select count(*) || ' of 5 message functions ready' as result from pg_proc
where pronamespace = 'public'::regnamespace
  and proname in ('chat_reply', 'chat_react', 'chat_reactions', 'chat_edit_message', 'chat_delete_message');
