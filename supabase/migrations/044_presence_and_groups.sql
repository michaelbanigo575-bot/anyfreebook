-- 044: read ticks, online / last seen (each can be turned off), and groups catching up with private chats.
alter table public.chat_settings add column if not exists show_presence boolean not null default true;
alter table public.chat_settings add column if not exists read_receipts boolean not null default true;
alter table public.chat_settings add column if not exists last_seen_at timestamptz;

-- called every minute or so while the site is open
create or replace function public.chat_heartbeat()
returns void language sql security definer set search_path = public as $$
  update chat_settings set last_seen_at = now() where user_id = auth.uid();
$$;

create or replace function public.chat_set_privacy(p_presence boolean, p_receipts boolean)
returns void language sql security definer set search_path = public as $$
  update chat_settings set show_presence = coalesce(p_presence, show_presence), read_receipts = coalesce(p_receipts, read_receipts)
  where user_id = auth.uid();
$$;

create or replace function public.chat_my_privacy()
returns table (show_presence boolean, read_receipts boolean)
language sql stable security definer set search_path = public as $$
  select s.show_presence, s.read_receipts from chat_settings s where s.user_id = auth.uid();
$$;

-- Like WhatsApp: you only see someone's last seen or read ticks if you share your own.
create or replace function public.chat_peer_status(p_conversation uuid)
returns table (online boolean, last_seen timestamptz, read_id bigint)
language sql stable security definer set search_path = public as $$
  with c as (
    select case when x.user_a = auth.uid() then x.user_b else x.user_a end as other
    from chat_conversations x
    where x.id = p_conversation and auth.uid() in (x.user_a, x.user_b) and x.status = 'active'
      and not chat_blocked(x.user_a, x.user_b)
  )
  select
    case when me.show_presence and them.show_presence then them.last_seen_at > now() - interval '90 seconds' end,
    case when me.show_presence and them.show_presence then them.last_seen_at end,
    case when me.read_receipts and them.read_receipts then coalesce(r.last_read_id, 0) end
  from c
  join chat_settings me on me.user_id = auth.uid()
  join chat_settings them on them.user_id = c.other
  left join chat_reads r on r.conversation_id = p_conversation and r.user_id = c.other;
$$;

-- groups: edit within 15 minutes
alter table public.chat_group_messages add column if not exists edited_at timestamptz;
create or replace function public.chat_group_edit_message(p_group uuid, p_message bigint, p_body text)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := chat_me();
begin
  if chat_suspended(me) or not chat_group_is_member(p_group, me) then raise exception 'chat:not-found'; end if;
  update chat_group_messages set body = chat_clean(p_body, 2000), edited_at = now()
    where id = p_message and group_id = p_group and sender_id = me and deleted_at is null and media_id is null
      and created_at > now() - interval '15 minutes';
  if not found then raise exception 'chat:not-found'; end if;
end $$;

-- groups: each person's own pin, archive and clear
create table if not exists public.chat_group_prefs (
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  group_id uuid not null references public.chat_groups(id) on delete cascade,
  pinned boolean not null default false,
  archived boolean not null default false,
  cleared_before bigint not null default 0,
  primary key (user_id, group_id)
);
alter table public.chat_group_prefs enable row level security;
drop policy if exists "own group prefs" on public.chat_group_prefs;
create policy "own group prefs" on public.chat_group_prefs for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and chat_group_is_member(group_id, auth.uid()));
grant select, insert, update, delete on public.chat_group_prefs to authenticated;
revoke all on public.chat_group_prefs from anon;

revoke all on function public.chat_heartbeat(), public.chat_set_privacy(boolean, boolean), public.chat_my_privacy(),
  public.chat_peer_status(uuid), public.chat_group_edit_message(uuid, bigint, text) from public, anon;
grant execute on function public.chat_heartbeat(), public.chat_set_privacy(boolean, boolean), public.chat_my_privacy(),
  public.chat_peer_status(uuid), public.chat_group_edit_message(uuid, bigint, text) to authenticated;

notify pgrst, 'reload schema';
select count(*) || ' of 5 ready' as result from pg_proc
where pronamespace = 'public'::regnamespace
  and proname in ('chat_heartbeat', 'chat_set_privacy', 'chat_my_privacy', 'chat_peer_status', 'chat_group_edit_message');
