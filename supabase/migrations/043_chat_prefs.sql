-- 043: each person's own choices for a private chat: pin, archive, mute, clear.
create table if not exists public.chat_prefs (
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  conversation_id uuid not null references public.chat_conversations(id) on delete cascade,
  pinned boolean not null default false,
  archived boolean not null default false,
  muted_until timestamptz,
  cleared_before bigint not null default 0,
  primary key (user_id, conversation_id)
);
alter table public.chat_prefs enable row level security;
drop policy if exists "own chat prefs" on public.chat_prefs;
create policy "own chat prefs" on public.chat_prefs for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and exists (
    select 1 from public.chat_conversations c where c.id = conversation_id and auth.uid() in (c.user_a, c.user_b)));
grant select, insert, update, delete on public.chat_prefs to authenticated;
revoke all on public.chat_prefs from anon;

-- message alerts skip a chat the person muted
create or replace function public.push_targets_for_message(p_conversation uuid, p_sender uuid)
returns table (endpoint text, p256dh text, auth text, sender_name text)
language sql stable security definer set search_path = public as $$
  select s.endpoint, s.p256dh, s.auth, coalesce(p.display_name::text, p.creator_handle::text, 'Someone')
  from chat_conversations c
  join profiles p on p.id = p_sender
  join push_subscriptions s on s.user_id = case when c.user_a = p_sender then c.user_b else c.user_a end
  left join push_settings ps on ps.user_id = s.user_id
  left join chat_prefs cp on cp.user_id = s.user_id and cp.conversation_id = c.id
  where c.id = p_conversation and p_sender in (c.user_a, c.user_b) and c.status = 'active'
    and not chat_blocked(c.user_a, c.user_b) and not chat_suspended(p_sender)
    and coalesce(ps.messages, true)
    and not coalesce(cp.muted_until > now(), false)
    and not (ps.quiet_start is not null and (
      case when ps.quiet_start <= ps.quiet_end
        then extract(hour from now() + make_interval(mins => ps.utc_offset_min)) between ps.quiet_start and ps.quiet_end - 1
        else extract(hour from now() + make_interval(mins => ps.utc_offset_min)) >= ps.quiet_start
          or extract(hour from now() + make_interval(mins => ps.utc_offset_min)) < ps.quiet_end end));
$$;

notify pgrst, 'reload schema';
select case when count(*) = 1 then 'chat settings ready' else 'missing' end as result
from pg_tables where schemaname = 'public' and tablename = 'chat_prefs';
