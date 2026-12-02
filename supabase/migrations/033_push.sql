-- Push notifications. Run after 032_ai_documents.sql.
--
-- NOT YET APPLIED. Review it first.
--
-- A "subscription" is one browser or phone that said yes to notifications. We keep only the address the browser
-- gave us and two keys it needs to open the message. Nobody can read these back: people can add or remove their own
-- device and change their own switches, and only the server can see the list when it needs to send.
-- A message notification says who wrote ("New message from Ada"), never what they wrote.
-- Up to 5 devices a person; a device that stops answering is dropped after three failures.

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null unique check (char_length(endpoint) between 20 and 1000 and endpoint like 'https://%'),
  p256dh text not null check (char_length(p256dh) between 20 and 200),
  auth text not null check (char_length(auth) between 8 and 100),
  user_agent text check (user_agent is null or char_length(user_agent) <= 200),
  failed_count int not null default 0,
  created_at timestamptz not null default now(),
  last_ok_at timestamptz
);
create index if not exists idx_push_subs_user on public.push_subscriptions(user_id);
alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;

create table if not exists public.push_settings (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  messages boolean not null default true,
  calls boolean not null default true,
  classes boolean not null default true,
  -- quiet hours as whole hours in the person's own time, 0 to 23; both null means no quiet hours
  quiet_start smallint check (quiet_start between 0 and 23),
  quiet_end smallint check (quiet_end between 0 and 23),
  -- the person's own offset from UTC in minutes, sent by their device, so quiet hours mean their own night
  utc_offset_min smallint not null default 0 check (utc_offset_min between -840 and 840)
);
alter table public.push_settings enable row level security;
revoke all on public.push_settings from anon, authenticated;

-- Remember this device. Replaces an older record of the same device, and keeps the newest 5.
create or replace function public.push_subscribe(p_endpoint text, p_p256dh text, p_auth text, p_agent text default null)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'chat:sign-in-required'; end if;
  insert into push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
    values (me, p_endpoint, p_p256dh, p_auth, left(p_agent, 200))
    on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
      user_agent = excluded.user_agent, failed_count = 0;
  delete from push_subscriptions where user_id = me and id not in (
    select id from push_subscriptions where user_id = me order by created_at desc limit 5);
  insert into push_settings (user_id) values (me) on conflict (user_id) do nothing;
end $$;

create or replace function public.push_unsubscribe(p_endpoint text)
returns void language sql security definer set search_path = public as $$
  delete from push_subscriptions where endpoint = p_endpoint and user_id = auth.uid();
$$;

create or replace function public.push_my_settings()
returns table (messages boolean, calls boolean, classes boolean, quiet_start smallint, quiet_end smallint, devices int)
language sql stable security definer set search_path = public as $$
  select coalesce(s.messages, true), coalesce(s.calls, true), coalesce(s.classes, true), s.quiet_start, s.quiet_end,
    (select count(*)::int from push_subscriptions x where x.user_id = auth.uid())
  from (select 1) o left join push_settings s on s.user_id = auth.uid()
  where auth.uid() is not null;
$$;

create or replace function public.push_set(p_messages boolean, p_calls boolean, p_classes boolean,
  p_quiet_start smallint, p_quiet_end smallint, p_offset smallint)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'chat:sign-in-required'; end if;
  if (p_quiet_start is null) <> (p_quiet_end is null) then raise exception 'chat:bad-quiet-hours'; end if;
  insert into push_settings (user_id, messages, calls, classes, quiet_start, quiet_end, utc_offset_min)
    values (me, coalesce(p_messages, true), coalesce(p_calls, true), coalesce(p_classes, true), p_quiet_start, p_quiet_end,
            coalesce(p_offset, 0))
    on conflict (user_id) do update set messages = excluded.messages, calls = excluded.calls, classes = excluded.classes,
      quiet_start = excluded.quiet_start, quiet_end = excluded.quiet_end, utc_offset_min = excluded.utc_offset_min;
end $$;

-- Server only: who should hear about a new private message? Only the other person, and only if they have
-- push on, are not blocking the sender, and it is not their quiet hours.
create or replace function public.push_targets_for_message(p_conversation uuid, p_sender uuid)
returns table (endpoint text, p256dh text, auth text, sender_name text)
language sql stable security definer set search_path = public as $$
  select s.endpoint, s.p256dh, s.auth, coalesce(p.display_name::text, p.creator_handle::text, 'Someone')
  from chat_conversations c
  join profiles p on p.id = p_sender
  join push_subscriptions s on s.user_id = case when c.user_a = p_sender then c.user_b else c.user_a end
  left join push_settings ps on ps.user_id = s.user_id
  where c.id = p_conversation and p_sender in (c.user_a, c.user_b) and c.status = 'active'
    and not chat_blocked(c.user_a, c.user_b) and not chat_suspended(p_sender)
    and coalesce(ps.messages, true)
    and not (ps.quiet_start is not null and (
      case when ps.quiet_start <= ps.quiet_end
        then extract(hour from now() + make_interval(mins => ps.utc_offset_min)) between ps.quiet_start and ps.quiet_end - 1
        else extract(hour from now() + make_interval(mins => ps.utc_offset_min)) >= ps.quiet_start
          or extract(hour from now() + make_interval(mins => ps.utc_offset_min)) < ps.quiet_end end));
$$;

-- Server only: the same for a group message, to every member except the sender who has not muted the group.
create or replace function public.push_targets_for_group(p_group uuid, p_sender uuid)
returns table (endpoint text, p256dh text, auth text, sender_name text, group_name text)
language sql stable security definer set search_path = public as $$
  select s.endpoint, s.p256dh, s.auth, coalesce(p.display_name::text, p.creator_handle::text, 'Someone'), g.name::text
  from chat_groups g
  join chat_group_members m on m.group_id = g.id and m.user_id <> p_sender and m.status = 'member'
  join profiles p on p.id = p_sender
  join push_subscriptions s on s.user_id = m.user_id
  left join push_settings ps on ps.user_id = s.user_id
  where g.id = p_group and chat_group_is_member(g.id, p_sender) and not chat_suspended(p_sender)
    and not coalesce(m.muted, false) and not chat_blocked(m.user_id, p_sender)
    and coalesce(ps.messages, true)
    and not (ps.quiet_start is not null and (
      case when ps.quiet_start <= ps.quiet_end
        then extract(hour from now() + make_interval(mins => ps.utc_offset_min)) between ps.quiet_start and ps.quiet_end - 1
        else extract(hour from now() + make_interval(mins => ps.utc_offset_min)) >= ps.quiet_start
          or extract(hour from now() + make_interval(mins => ps.utc_offset_min)) < ps.quiet_end end))
  limit 500;
$$;

-- Server only: a send worked or failed. A gone device (the browser said 404 or 410) is dropped at once.
create or replace function public.push_result(p_endpoint text, p_ok boolean, p_gone boolean default false)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_ok then
    update push_subscriptions set failed_count = 0, last_ok_at = now() where endpoint = p_endpoint;
  elsif p_gone then
    delete from push_subscriptions where endpoint = p_endpoint;
  else
    update push_subscriptions set failed_count = failed_count + 1 where endpoint = p_endpoint;
    delete from push_subscriptions where endpoint = p_endpoint and failed_count >= 3;
  end if;
end $$;

do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p
           where p.pronamespace = 'public'::regnamespace and p.proname like 'push\_%'
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;
grant execute on function
  public.push_subscribe(text, text, text, text), public.push_unsubscribe(text), public.push_my_settings(),
  public.push_set(boolean, boolean, boolean, smallint, smallint, smallint)
  to authenticated;
grant execute on function
  public.push_targets_for_message(uuid, uuid), public.push_targets_for_group(uuid, uuid), public.push_result(text, boolean, boolean)
  to service_role;
