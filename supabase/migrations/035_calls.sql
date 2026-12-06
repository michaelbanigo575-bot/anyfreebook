-- Voice and video calls in private chats and groups. Run after 034_chat_media.sql.
--
-- NOT YET APPLIED. Review it first.
--
-- The call itself (sound and pictures) runs on Cloudflare's media server. This file is only the rules and the roll call:
--   * who may start or join a call (the same people who may message each other; blocks and suspensions apply)
--   * who is in the call right now, and what they are sharing (the app reads this list, never the browser's word)
--   * how many (50 in a group, 2 in a private chat)
--   * who is in charge (the person who started a private call; the admin and helpers of a group) and what they can do
--     (mute, remove, end the call)
-- Nothing is recorded. People can only reach these tables through the functions below.
-- A person who stops answering for 45 seconds is counted as gone. A call with nobody in it for 5 minutes is closed.

do $guard$
begin
  if to_regprocedure('public.chat_media_can_use(uuid, uuid, uuid)') is null
     or to_regprocedure('public.chat_group_is_staff(uuid, uuid)') is null
     or to_regprocedure('public.chat_allowed(uuid)') is null
     or to_regclass('public.chat_group_timeouts') is null then
    raise exception 'STOP: run the earlier chat scripts first (021 to 034). Nothing was changed.';
  end if;
end $guard$;

create table if not exists public.call_limits (
  id boolean primary key default true check (id),
  group_max int not null default 50 check (group_max between 2 and 100),
  starts_per_hour int not null default 20,
  idle_seconds int not null default 45,
  empty_minutes int not null default 5
);
insert into public.call_limits (id) values (true) on conflict (id) do nothing;
alter table public.call_limits enable row level security;
revoke all on public.call_limits from anon, authenticated;

create table if not exists public.calls (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid references public.chat_conversations(id) on delete cascade,
  group_id uuid references public.chat_groups(id) on delete cascade,
  check ((conversation_id is null) <> (group_id is null)),
  started_by uuid references public.profiles(id) on delete set null,
  video boolean not null default false,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  ended_by uuid references public.profiles(id) on delete set null
);
-- one open call per chat or group
create unique index if not exists idx_calls_one_open_chat on public.calls(conversation_id) where ended_at is null and conversation_id is not null;
create unique index if not exists idx_calls_one_open_group on public.calls(group_id) where ended_at is null and group_id is not null;
create index if not exists idx_calls_started_by on public.calls(started_by, started_at);
alter table public.calls enable row level security;
revoke all on public.calls from anon, authenticated;

create table if not exists public.call_participants (
  call_id uuid not null references public.calls(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  -- the media server session: written only by the server, so the browser cannot claim someone else's
  sfu_session text,
  -- what they share: e.g. [{"name":"audio","kind":"audio"},{"name":"video","kind":"video"}]
  tracks jsonb not null default '[]'::jsonb,
  muted boolean not null default false,
  camera boolean not null default false,
  hand boolean not null default false,
  -- a host muted this person; only a host can undo it
  host_muted boolean not null default false,
  -- removed by a host: cannot come back into this call
  kicked_at timestamptz,
  joined_at timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  left_at timestamptz,
  primary key (call_id, user_id)
);
create index if not exists idx_call_participants_active on public.call_participants(call_id) where left_at is null;
alter table public.call_participants enable row level security;
revoke all on public.call_participants from anon, authenticated;

-- ---------------------------------------------------------------- helpers

-- Is this person in charge of this call? (the starter of a private call; staff of a group)
create or replace function public.call_is_host(p_call uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from calls c
    where c.id = p_call and (
      (c.group_id is not null and chat_group_is_staff(c.group_id, p_user))
      or (c.conversation_id is not null and c.started_by = p_user)));
$$;

-- Is this person an active member of this open call right now?
create or replace function public.call_is_active(p_call uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from call_participants p join calls c on c.id = p.call_id, call_limits l
    where p.call_id = p_call and p.user_id = p_user and c.ended_at is null and p.left_at is null and p.kicked_at is null
      and p.last_seen > now() - make_interval(secs => l.idle_seconds));
$$;

-- Closes calls that are empty for too long and marks people who stopped answering as gone. Safe to run often.
create or replace function public.call_tidy(p_call uuid)
returns void language plpgsql security definer set search_path = public as $$
declare l call_limits;
begin
  select * into l from call_limits where id;
  update call_participants set left_at = now()
    where call_id = p_call and left_at is null and last_seen <= now() - make_interval(secs => l.idle_seconds);
  update calls c set ended_at = now()
    where c.id = p_call and c.ended_at is null
      and not exists (select 1 from call_participants p where p.call_id = c.id and p.left_at is null)
      and coalesce((select max(p.last_seen) from call_participants p where p.call_id = c.id), c.started_at)
          <= now() - make_interval(mins => l.empty_minutes);
end $$;

-- ---------------------------------------------------------------- what people can do

-- Is there a call going on in this chat or group? Anyone in it can ask.
create or replace function public.call_open(p_conversation uuid, p_group uuid)
returns table (call_id uuid, video boolean, people int, i_am_in boolean)
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); v_call uuid; l call_limits;
begin
  if me is null then raise exception 'chat:sign-in-required'; end if;
  if (p_conversation is null) = (p_group is null) or not chat_media_can_use(p_conversation, p_group, me) then return; end if;
  select id into v_call from calls where ended_at is null and (conversation_id = p_conversation or group_id = p_group) limit 1;
  if v_call is null then return; end if;
  perform call_tidy(v_call);
  select * into l from call_limits where id;
  return query select c.id, c.video,
    (select count(*)::int from call_participants p where p.call_id = c.id and p.left_at is null and p.kicked_at is null
        and p.last_seen > now() - make_interval(secs => l.idle_seconds)),
    call_is_active(c.id, me)
  from calls c where c.id = v_call and c.ended_at is null;
end $$;

-- Starts a call, or returns the one already going on.
create or replace function public.call_start(p_conversation uuid, p_group uuid, p_video boolean default false)
returns uuid language plpgsql security definer set search_path = public as $$
declare me uuid := chat_me(); v_call uuid; l call_limits;
begin
  perform pg_advisory_xact_lock(hashtext('chat:' || me::text));
  if chat_suspended(me) or not chat_allowed(me) then raise exception 'chat:unavailable'; end if;
  if (p_conversation is null) = (p_group is null) then raise exception 'chat:not-found'; end if;
  if p_group is not null then
    perform chat_group_lock(p_group);
    if exists (select 1 from chat_group_timeouts where group_id = p_group and user_id = me and until > clock_timestamp()) then
      raise exception 'chat:timed-out';
    end if;
  end if;
  -- the same answer for every closed door, so a block is not revealed
  if not chat_media_can_use(p_conversation, p_group, me) then raise exception 'chat:unavailable'; end if;

  select id into v_call from calls where ended_at is null and (conversation_id = p_conversation or group_id = p_group) limit 1;
  if v_call is not null then perform call_tidy(v_call); end if;
  select id into v_call from calls where ended_at is null and (conversation_id = p_conversation or group_id = p_group) limit 1;
  if v_call is not null then return v_call; end if;

  select * into l from call_limits where id;
  if (select count(*) from calls where started_by = me and started_at > now() - interval '1 hour') >= l.starts_per_hour then
    raise exception 'chat:slow-down';
  end if;
  insert into calls (conversation_id, group_id, started_by, video) values (p_conversation, p_group, me, coalesce(p_video, false)) returning id into v_call;
  return v_call;
end $$;

-- Joins an open call. Returns who is in charge and the limit. Full calls and removed people are turned away.
create or replace function public.call_join(p_call uuid)
returns table (is_host boolean, max_people int, video boolean, group_call boolean)
language plpgsql security definer set search_path = public as $$
declare me uuid := chat_me(); c calls; l call_limits; v_max int; v_now int; p call_participants;
begin
  perform pg_advisory_xact_lock(hashtext('chat:' || me::text));
  if chat_suspended(me) or not chat_allowed(me) then raise exception 'chat:unavailable'; end if;
  select * into c from calls where id = p_call and ended_at is null for update;
  if not found then raise exception 'chat:not-found'; end if;
  if c.group_id is not null then
    perform chat_group_lock(c.group_id);
    if exists (select 1 from chat_group_timeouts where group_id = c.group_id and user_id = me and until > clock_timestamp()) then
      raise exception 'chat:timed-out';
    end if;
  end if;
  if not chat_media_can_use(c.conversation_id, c.group_id, me) then raise exception 'chat:unavailable'; end if;
  perform call_tidy(p_call);
  select * into c from calls where id = p_call and ended_at is null;
  if not found then raise exception 'chat:not-found'; end if;

  select * into p from call_participants where call_id = p_call and user_id = me;
  if found and p.kicked_at is not null then raise exception 'chat:call-removed'; end if;

  select * into l from call_limits where id;
  v_max := case when c.group_id is not null then l.group_max else 2 end;
  select count(*)::int into v_now from call_participants x
    where x.call_id = p_call and x.left_at is null and x.kicked_at is null and x.user_id <> me
      and x.last_seen > now() - make_interval(secs => l.idle_seconds);
  if v_now >= v_max then raise exception 'chat:call-full'; end if;

  insert into call_participants (call_id, user_id) values (p_call, me)
    on conflict (call_id, user_id) do update set sfu_session = null, tracks = '[]'::jsonb, muted = false, camera = false, hand = false,
      joined_at = now(), last_seen = now(), left_at = null;
  return query select call_is_host(p_call, me), v_max, c.video, c.group_id is not null;
end $$;

-- Server only: remember the media-server session for this person, so the browser cannot claim another's.
create or replace function public.call_register(p_call uuid, p_user uuid, p_session text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_session is null or char_length(p_session) > 200 then raise exception 'chat:not-found'; end if;
  if not call_is_active(p_call, p_user) then raise exception 'chat:not-found'; end if;
  update call_participants set sfu_session = p_session, tracks = '[]'::jsonb, last_seen = now() where call_id = p_call and user_id = p_user;
end $$;

-- What I am sharing. Only names the app uses are accepted, at most three, and only once the server registered my session.
create or replace function public.call_publish(p_call uuid, p_tracks jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); t jsonb;
begin
  if me is null then raise exception 'chat:sign-in-required'; end if;
  if not call_is_active(p_call, me) then raise exception 'chat:not-found'; end if;
  if jsonb_typeof(p_tracks) <> 'array' or jsonb_array_length(p_tracks) > 3 then raise exception 'chat:not-found'; end if;
  for t in select * from jsonb_array_elements(p_tracks) loop
    if (t->>'name') not in ('audio', 'video', 'screen') or (t->>'kind') not in ('audio', 'video') then raise exception 'chat:not-found'; end if;
  end loop;
  update call_participants set tracks = p_tracks, last_seen = now() where call_id = p_call and user_id = me and sfu_session is not null;
  if not found then raise exception 'chat:not-found'; end if;
end $$;

-- My switches, and a sign that I am still here. A host's mute cannot be undone by me.
create or replace function public.call_state(p_call uuid, p_muted boolean, p_camera boolean, p_hand boolean)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'chat:sign-in-required'; end if;
  if not call_is_active(p_call, me) then raise exception 'chat:not-found'; end if;
  update call_participants set
      muted = case when host_muted then true else coalesce(p_muted, muted) end,
      camera = coalesce(p_camera, camera), hand = coalesce(p_hand, hand), last_seen = now()
    where call_id = p_call and user_id = me;
end $$;

create or replace function public.call_ping(p_call uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); ok boolean;
begin
  if me is null then raise exception 'chat:sign-in-required'; end if;
  update call_participants set last_seen = now() where call_id = p_call and user_id = me and left_at is null and kicked_at is null
    and exists (select 1 from calls c where c.id = p_call and c.ended_at is null);
  ok := found;
  -- false tells the screen the call has ended or I was removed
  return ok;
end $$;

-- Who is in the call right now. Only people who may use the chat see it. People I blocked (or who blocked me) are
-- listed as blocked, so the screen never pulls their picture or sound.
create or replace function public.call_roster(p_call uuid)
returns table (user_id uuid, name text, avatar text, sfu_session text, tracks jsonb, muted boolean, camera boolean, hand boolean,
               host_muted boolean, is_host boolean, is_me boolean, blocked boolean)
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); c calls; l call_limits;
begin
  if me is null then raise exception 'chat:sign-in-required'; end if;
  select * into c from calls where id = p_call;
  if not found or not chat_media_can_use(c.conversation_id, c.group_id, me) then raise exception 'chat:not-found'; end if;
  perform call_tidy(p_call);
  select * into l from call_limits where id;
  return query
    select p.user_id, coalesce(pr.display_name::text, pr.creator_handle::text, 'Reader'), pr.avatar_url::text,
           p.sfu_session, p.tracks, p.muted, p.camera, p.hand, p.host_muted, call_is_host(p_call, p.user_id), p.user_id = me,
           p.user_id <> me and chat_blocked(me, p.user_id)
    from call_participants p join profiles pr on pr.id = p.user_id
    where p.call_id = p_call and p.left_at is null and p.kicked_at is null
      and p.last_seen > now() - make_interval(secs => l.idle_seconds)
    order by p.joined_at;
end $$;

create or replace function public.call_leave(p_call uuid)
returns void language sql security definer set search_path = public as $$
  update call_participants set left_at = now(), sfu_session = null, tracks = '[]'::jsonb
    where call_id = p_call and user_id = auth.uid() and left_at is null;
$$;

-- The host ends it for everyone.
create or replace function public.call_end(p_call uuid)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := chat_me();
begin
  if not call_is_host(p_call, me) then raise exception 'chat:not-found'; end if;
  update calls set ended_at = now(), ended_by = me where id = p_call and ended_at is null;
  update call_participants set left_at = now() where call_id = p_call and left_at is null;
end $$;

-- ---------------------------------------------------------------- server only

-- A host acts on someone. Returns that person's media-server session so the server can cut their sound or picture there.
-- actions: mute, unmute (allow them to speak again), remove, lower_hand
create or replace function public.call_moderate(p_call uuid, p_actor uuid, p_target uuid, p_action text)
returns text language plpgsql security definer set search_path = public as $$
declare v_session text;
begin
  if not call_is_host(p_call, p_actor) or not call_is_active(p_call, p_actor) then raise exception 'chat:not-found'; end if;
  if p_target = p_actor then raise exception 'chat:not-found'; end if;
  -- staff cannot act on other staff
  if call_is_host(p_call, p_target) and exists (select 1 from calls c where c.id = p_call and c.group_id is not null) then
    raise exception 'chat:not-found';
  end if;
  select sfu_session into v_session from call_participants where call_id = p_call and user_id = p_target and left_at is null;
  if not found then raise exception 'chat:not-found'; end if;
  if p_action = 'mute' then
    update call_participants set host_muted = true, muted = true where call_id = p_call and user_id = p_target;
  elsif p_action = 'unmute' then
    update call_participants set host_muted = false where call_id = p_call and user_id = p_target;
  elsif p_action = 'lower_hand' then
    update call_participants set hand = false where call_id = p_call and user_id = p_target;
  elsif p_action = 'remove' then
    update call_participants set kicked_at = now(), left_at = now(), sfu_session = null, tracks = '[]'::jsonb where call_id = p_call and user_id = p_target;
  else
    raise exception 'chat:not-found';
  end if;
  return v_session;
end $$;

-- Server only: may this person use the media server for this call? Returns their registered session and what they may do.
create or replace function public.call_access(p_call uuid, p_user uuid)
returns table (sfu_session text, host_muted boolean)
language sql stable security definer set search_path = public as $$
  select p.sfu_session, p.host_muted from call_participants p
  where p.call_id = p_call and p.user_id = p_user and call_is_active(p_call, p_user);
$$;

-- Server only: is this media-server session one of an active, unblocked person in the same call, and does it share this track?
create or replace function public.call_may_pull(p_call uuid, p_user uuid, p_session text, p_track text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from call_participants p
    where p.call_id = p_call and p.sfu_session = p_session and p.user_id <> p_user and call_is_active(p_call, p.user_id)
      and p.tracks @> jsonb_build_array(jsonb_build_object('name', p_track))
      and not chat_blocked(p_user, p.user_id)
      and not (p_track = 'audio' and p.host_muted))
    and call_is_active(p_call, p_user);
$$;

-- Server only: who should be told that a call started? The other person (private chat) or the other members (group),
-- if they have calls on and it is not their quiet hours. Names the caller, nothing else.
create or replace function public.push_targets_for_call(p_call uuid, p_caller uuid)
returns table (endpoint text, p256dh text, auth text, caller_name text, group_name text, video boolean)
language sql stable security definer set search_path = public as $$
  with c as (select * from calls where id = p_call and ended_at is null and started_by = p_caller)
  select s.endpoint, s.p256dh, s.auth, coalesce(pr.display_name::text, pr.creator_handle::text, 'Someone'), g.name::text, c.video
  from c
  join profiles pr on pr.id = p_caller
  left join chat_groups g on g.id = c.group_id
  join lateral (
    select cv.user_a as uid from chat_conversations cv where cv.id = c.conversation_id and cv.status = 'active' and cv.user_a <> p_caller
    union select cv.user_b from chat_conversations cv where cv.id = c.conversation_id and cv.status = 'active' and cv.user_b <> p_caller
    union select m.user_id from chat_group_members m where m.group_id = c.group_id and m.status = 'member' and m.user_id <> p_caller
      and not coalesce(m.muted, false)
  ) t on true
  join push_subscriptions s on s.user_id = t.uid
  left join push_settings ps on ps.user_id = s.user_id
  where not chat_blocked(t.uid, p_caller) and not chat_suspended(p_caller) and coalesce(ps.calls, true)
    and not (ps.quiet_start is not null and (
      case when ps.quiet_start <= ps.quiet_end
        then extract(hour from now() + make_interval(mins => ps.utc_offset_min)) between ps.quiet_start and ps.quiet_end - 1
        else extract(hour from now() + make_interval(mins => ps.utc_offset_min)) >= ps.quiet_start
          or extract(hour from now() + make_interval(mins => ps.utc_offset_min)) < ps.quiet_end end))
  limit 100;
$$;

do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p
           where p.pronamespace = 'public'::regnamespace and (p.proname like 'call\_%' or p.proname = 'push_targets_for_call')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;
grant execute on function
  public.call_open(uuid, uuid), public.call_start(uuid, uuid, boolean), public.call_join(uuid),
  public.call_publish(uuid, jsonb), public.call_state(uuid, boolean, boolean, boolean), public.call_ping(uuid),
  public.call_roster(uuid), public.call_leave(uuid), public.call_end(uuid)
  to authenticated;
grant execute on function
  public.call_register(uuid, uuid, text), public.call_moderate(uuid, uuid, uuid, text), public.call_access(uuid, uuid),
  public.call_may_pull(uuid, uuid, text, text), public.push_targets_for_call(uuid, uuid)
  to service_role;
