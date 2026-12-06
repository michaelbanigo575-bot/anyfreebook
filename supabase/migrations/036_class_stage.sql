-- Live classes on the new media server: a stage (the host and up to 8 invited speakers) and an audience. Run after 035.
--
-- NOT YET APPLIED. Run on the TEST project first.
--
-- The sound and pictures run on Cloudflare's media server. This file is the rules and the roll call:
--   * private class: only signed-in people who joined it (and the host) can watch; public class: guests may watch too
--     (guests never touch the database; the server checks the class is public and live)
--   * only the host starts the stage; a speaker is someone the host invited, who raised a hand and accepted
--   * the host can mute, bring back to the audience, or ban someone from the class
--   * a person who stops answering for 45 seconds is gone; nobody can use the stage once the class is not live
-- Nothing is recorded here. Recording is done by the host's own browser.

do $guard$
begin
  if to_regclass('public.calls') is null or to_regclass('public.classrooms') is null or to_regclass('public.classroom_attendance') is null then
    raise exception 'STOP: run 035_calls.sql and the classroom scripts first. Nothing was changed.';
  end if;
end $guard$;

create table if not exists public.class_limits (
  id boolean primary key default true check (id),
  stage_max int not null default 8 check (stage_max between 2 and 20),
  guests_max int not null default 300 check (guests_max between 0 and 5000),
  idle_seconds int not null default 45
);
insert into public.class_limits (id) values (true) on conflict (id) do nothing;
alter table public.class_limits enable row level security;
revoke all on public.class_limits from anon, authenticated;

-- people on stage
create table if not exists public.class_stage (
  classroom_id uuid not null references public.classrooms(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null check (role in ('host', 'speaker')),
  sfu_session text,
  tracks jsonb not null default '[]'::jsonb,
  muted boolean not null default false,
  camera boolean not null default false,
  host_muted boolean not null default false,
  joined_at timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  left_at timestamptz,
  primary key (classroom_id, user_id)
);
create index if not exists idx_class_stage_active on public.class_stage(classroom_id) where left_at is null;
alter table public.class_stage enable row level security;
revoke all on public.class_stage from anon, authenticated;

-- signed-in watchers: hands, invitations, bans
create table if not exists public.class_audience (
  classroom_id uuid not null references public.classrooms(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  hand_at timestamptz,
  invited_at timestamptz,
  banned_at timestamptz,
  last_seen timestamptz not null default now(),
  primary key (classroom_id, user_id)
);
create index if not exists idx_class_audience_hands on public.class_audience(classroom_id, hand_at) where hand_at is not null;
alter table public.class_audience enable row level security;
revoke all on public.class_audience from anon, authenticated;

-- ---------------------------------------------------------------- helpers

create or replace function public.class_is_host(p_classroom uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from classrooms c where c.id = p_classroom and c.host_id = p_user);
$$;

-- May this person watch? Server passes null for a guest: only a public, live class qualifies.
create or replace function public.class_may_view(p_classroom uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from classrooms c
    where c.id = p_classroom and c.status = 'live'
      and (p_user is null or not exists (select 1 from class_audience a where a.classroom_id = c.id and a.user_id = p_user and a.banned_at is not null))
      and (c.visibility = 'public'
           or (p_user is not null and (c.host_id = p_user
               or exists (select 1 from classroom_attendance t where t.classroom_id = c.id and t.user_id = p_user)))));
$$;

create or replace function public.class_on_stage(p_classroom uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from class_stage s, class_limits l
    where s.classroom_id = p_classroom and s.user_id = p_user and s.left_at is null
      and s.last_seen > now() - make_interval(secs => l.idle_seconds));
$$;

create or replace function public.class_tidy(p_classroom uuid)
returns void language plpgsql security definer set search_path = public as $$
declare l class_limits;
begin
  select * into l from class_limits where id;
  update class_stage set left_at = now() where classroom_id = p_classroom and left_at is null and last_seen <= now() - make_interval(secs => l.idle_seconds);
  -- when the class stops being live, the stage empties
  update class_stage s set left_at = now() where s.classroom_id = p_classroom and s.left_at is null
    and exists (select 1 from classrooms c where c.id = p_classroom and c.status <> 'live');
end $$;

-- ---------------------------------------------------------------- what people can do

-- A signed-in person starts watching. Returns what they are: host, invited to speak, and the limits.
create or replace function public.class_join(p_classroom uuid)
returns table (is_host boolean, invited boolean, stage_max int)
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); l class_limits;
begin
  if me is null then raise exception 'class:sign-in-required'; end if;
  if not class_may_view(p_classroom, me) then raise exception 'class:unavailable'; end if;
  select * into l from class_limits where id;
  insert into class_audience (classroom_id, user_id) values (p_classroom, me)
    on conflict (classroom_id, user_id) do update set last_seen = now();
  return query select class_is_host(p_classroom, me),
    coalesce((select a.invited_at is not null from class_audience a where a.classroom_id = p_classroom and a.user_id = me), false), l.stage_max;
end $$;

-- Still here. Also tells the screen whether I was invited, removed, or the class ended.
create or replace function public.class_ping(p_classroom uuid)
returns table (live boolean, invited boolean, banned boolean, on_stage boolean)
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'class:sign-in-required'; end if;
  update class_audience set last_seen = now() where classroom_id = p_classroom and user_id = me;
  update class_stage set last_seen = now() where classroom_id = p_classroom and user_id = me and left_at is null;
  return query select exists (select 1 from classrooms c where c.id = p_classroom and c.status = 'live'),
    coalesce((select a.invited_at is not null from class_audience a where a.classroom_id = p_classroom and a.user_id = me), false),
    coalesce((select a.banned_at is not null from class_audience a where a.classroom_id = p_classroom and a.user_id = me), false),
    class_on_stage(p_classroom, me);
end $$;

create or replace function public.class_hand(p_classroom uuid, p_up boolean)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'class:sign-in-required'; end if;
  if not class_may_view(p_classroom, me) then raise exception 'class:unavailable'; end if;
  update class_audience set hand_at = case when p_up then coalesce(hand_at, now()) else null end, last_seen = now()
    where classroom_id = p_classroom and user_id = me and banned_at is null;
end $$;

-- Takes the stage: the host always; anyone else only when invited and there is room.
create or replace function public.class_stage_join(p_classroom uuid)
returns table (role text, stage_max int)
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); l class_limits; v_role text; v_now int; a class_audience;
begin
  if me is null then raise exception 'class:sign-in-required'; end if;
  perform pg_advisory_xact_lock(hashtext('class:' || p_classroom::text));
  if not class_may_view(p_classroom, me) then raise exception 'class:unavailable'; end if;
  perform class_tidy(p_classroom);
  select * into l from class_limits where id;
  if class_is_host(p_classroom, me) then v_role := 'host';
  else
    select * into a from class_audience where classroom_id = p_classroom and user_id = me;
    if not found or a.invited_at is null or a.banned_at is not null then raise exception 'class:not-invited'; end if;
    v_role := 'speaker';
  end if;
  select count(*)::int into v_now from class_stage s where s.classroom_id = p_classroom and s.left_at is null and s.user_id <> me
    and s.last_seen > now() - make_interval(secs => l.idle_seconds);
  if v_now >= l.stage_max then raise exception 'class:stage-full'; end if;
  insert into class_stage (classroom_id, user_id, role) values (p_classroom, me, v_role)
    on conflict (classroom_id, user_id) do update set role = excluded.role, sfu_session = null, tracks = '[]'::jsonb, muted = false, camera = false,
      joined_at = now(), last_seen = now(), left_at = null;
  update class_audience set hand_at = null where classroom_id = p_classroom and user_id = me;
  return query select v_role, l.stage_max;
end $$;

create or replace function public.class_stage_leave(p_classroom uuid)
returns void language sql security definer set search_path = public as $$
  update class_stage set left_at = now(), sfu_session = null, tracks = '[]'::jsonb where classroom_id = p_classroom and user_id = auth.uid() and left_at is null;
$$;

create or replace function public.class_publish(p_classroom uuid, p_tracks jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); t jsonb;
begin
  if me is null then raise exception 'class:sign-in-required'; end if;
  if not class_on_stage(p_classroom, me) then raise exception 'class:unavailable'; end if;
  if jsonb_typeof(p_tracks) <> 'array' or jsonb_array_length(p_tracks) > 3 then raise exception 'class:unavailable'; end if;
  for t in select * from jsonb_array_elements(p_tracks) loop
    if (t->>'name') not in ('audio', 'video', 'screen') or (t->>'kind') not in ('audio', 'video') then raise exception 'class:unavailable'; end if;
  end loop;
  update class_stage set tracks = p_tracks, last_seen = now() where classroom_id = p_classroom and user_id = me and sfu_session is not null and left_at is null;
  if not found then raise exception 'class:unavailable'; end if;
end $$;

create or replace function public.class_stage_state(p_classroom uuid, p_muted boolean, p_camera boolean)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'class:sign-in-required'; end if;
  update class_stage set muted = case when host_muted then true else coalesce(p_muted, muted) end, camera = coalesce(p_camera, camera), last_seen = now()
    where classroom_id = p_classroom and user_id = me and left_at is null;
end $$;

-- Who is on stage right now. Any signed-in person who may watch can ask (guests get it from the server).
create or replace function public.class_roster(p_classroom uuid)
returns table (user_id uuid, name text, avatar text, role text, sfu_session text, tracks jsonb, muted boolean, camera boolean, host_muted boolean, is_me boolean)
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'class:sign-in-required'; end if;
  if not class_may_view(p_classroom, me) then raise exception 'class:unavailable'; end if;
  perform class_tidy(p_classroom);
  return query
    select s.user_id, coalesce(pr.display_name::text, pr.creator_handle::text, 'Reader'), pr.avatar_url::text, s.role, s.sfu_session, s.tracks, s.muted, s.camera,
           s.host_muted, s.user_id = me
    from class_stage s join profiles pr on pr.id = s.user_id
    where s.classroom_id = p_classroom and s.left_at is null order by (s.role = 'host') desc, s.joined_at;
end $$;

-- Raised hands, longest waiting first. Host only.
create or replace function public.class_hands(p_classroom uuid)
returns table (user_id uuid, name text, avatar text, waiting_since timestamptz, invited boolean)
language plpgsql security definer set search_path = public as $$
begin
  if not class_is_host(p_classroom, auth.uid()) then raise exception 'class:unavailable'; end if;
  return query
    select a.user_id, coalesce(pr.display_name::text, pr.creator_handle::text, 'Reader'), pr.avatar_url::text, a.hand_at, a.invited_at is not null
    from class_audience a join profiles pr on pr.id = a.user_id
    where a.classroom_id = p_classroom and a.banned_at is null and (a.hand_at is not null or a.invited_at is not null)
      and a.last_seen > now() - interval '2 minutes'
    order by a.hand_at nulls last limit 50;
end $$;

-- The host invites someone to speak (or takes the invitation back), or bans someone. Banning also sends them off stage.
create or replace function public.class_host_action(p_classroom uuid, p_user uuid, p_action text)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null or not class_is_host(p_classroom, me) or p_user = me then raise exception 'class:unavailable'; end if;
  if p_action = 'invite' then
    update class_audience set invited_at = now(), hand_at = null where classroom_id = p_classroom and user_id = p_user and banned_at is null;
  elsif p_action = 'uninvite' then
    update class_audience set invited_at = null where classroom_id = p_classroom and user_id = p_user;
    update class_stage set left_at = now(), sfu_session = null, tracks = '[]'::jsonb where classroom_id = p_classroom and user_id = p_user and left_at is null;
  elsif p_action = 'lower_hand' then
    update class_audience set hand_at = null where classroom_id = p_classroom and user_id = p_user;
  elsif p_action = 'ban' then
    update class_audience set banned_at = now(), hand_at = null, invited_at = null where classroom_id = p_classroom and user_id = p_user;
    update class_stage set left_at = now(), sfu_session = null, tracks = '[]'::jsonb where classroom_id = p_classroom and user_id = p_user and left_at is null;
  elsif p_action = 'unban' then
    update class_audience set banned_at = null where classroom_id = p_classroom and user_id = p_user;
  else
    raise exception 'class:unavailable';
  end if;
end $$;

-- Mute or let speak again. Host only.
create or replace function public.class_mute(p_classroom uuid, p_user uuid, p_muted boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not class_is_host(p_classroom, auth.uid()) or p_user = auth.uid() then raise exception 'class:unavailable'; end if;
  update class_stage set host_muted = coalesce(p_muted, true), muted = case when coalesce(p_muted, true) then true else muted end
    where classroom_id = p_classroom and user_id = p_user and left_at is null;
end $$;

-- ---------------------------------------------------------------- server only

create or replace function public.class_register(p_classroom uuid, p_user uuid, p_session text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_session is null or char_length(p_session) > 200 or not class_on_stage(p_classroom, p_user) then raise exception 'class:unavailable'; end if;
  update class_stage set sfu_session = p_session, tracks = '[]'::jsonb, last_seen = now() where classroom_id = p_classroom and user_id = p_user and left_at is null;
end $$;

create or replace function public.class_access(p_classroom uuid, p_user uuid)
returns table (sfu_session text, host_muted boolean)
language sql stable security definer set search_path = public as $$
  select s.sfu_session, s.host_muted from class_stage s where s.classroom_id = p_classroom and s.user_id = p_user and class_on_stage(p_classroom, p_user);
$$;

-- Is this class open to guests right now? Returns the stage people so the server can hand a guest what to watch.
create or replace function public.class_guest_stage(p_classroom uuid)
returns table (user_id uuid, name text, role text, sfu_session text, tracks jsonb, muted boolean, host_muted boolean)
language sql stable security definer set search_path = public as $$
  select s.user_id, coalesce(pr.display_name::text, pr.creator_handle::text, 'Reader'), s.role, s.sfu_session, s.tracks, s.muted, s.host_muted
  from class_stage s join profiles pr on pr.id = s.user_id, class_limits l
  where s.classroom_id = p_classroom and s.left_at is null and s.last_seen > now() - make_interval(secs => l.idle_seconds)
    and class_may_view(p_classroom, null)
  order by (s.role = 'host') desc, s.joined_at;
$$;

-- May this viewer (null for a guest) pull this track? Only stage people, only what they share, never a host-muted voice.
create or replace function public.class_may_pull(p_classroom uuid, p_user uuid, p_session text, p_track text)
returns boolean language sql stable security definer set search_path = public as $$
  select class_may_view(p_classroom, p_user) and exists (
    select 1 from class_stage s, class_limits l
    where s.classroom_id = p_classroom and s.sfu_session = p_session and s.left_at is null and s.user_id is distinct from p_user
      and s.last_seen > now() - make_interval(secs => l.idle_seconds)
      and s.tracks @> jsonb_build_array(jsonb_build_object('name', p_track))
      and not (p_track = 'audio' and s.host_muted));
$$;

do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'class\_%' and p.proname <> 'classroom_attendance_count'
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;
grant execute on function
  public.class_join(uuid), public.class_ping(uuid), public.class_hand(uuid, boolean), public.class_stage_join(uuid), public.class_stage_leave(uuid),
  public.class_publish(uuid, jsonb), public.class_stage_state(uuid, boolean, boolean), public.class_roster(uuid), public.class_hands(uuid),
  public.class_host_action(uuid, uuid, text), public.class_mute(uuid, uuid, boolean)
  to authenticated;
grant execute on function
  public.class_may_view(uuid, uuid), public.class_register(uuid, uuid, text), public.class_access(uuid, uuid), public.class_guest_stage(uuid),
  public.class_may_pull(uuid, uuid, text, text), public.class_on_stage(uuid, uuid), public.class_is_host(uuid, uuid), public.class_tidy(uuid)
  to service_role;
