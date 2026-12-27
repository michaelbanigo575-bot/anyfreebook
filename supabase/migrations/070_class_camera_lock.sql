-- 070: the host can switch a speaker's camera off and keep it off. The microphone already works this way (036).
-- Run after 069. Safe to run twice.

alter table public.class_stage add column if not exists host_camera_off boolean not null default false;

-- Lock or allow again. Allowing does not switch the camera on: the person chooses to.
create or replace function public.class_camera(p_classroom uuid, p_user uuid, p_off boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not class_is_host(p_classroom, auth.uid()) or p_user = auth.uid() then raise exception 'class:unavailable'; end if;
  update class_stage set host_camera_off = coalesce(p_off, true), camera = case when coalesce(p_off, true) then false else camera end
    where classroom_id = p_classroom and user_id = p_user and left_at is null;
end $$;

create or replace function public.class_camera_locked(p_classroom uuid)
returns table (user_id uuid)
language sql stable security definer set search_path = public as $$
  select s.user_id from class_stage s
  where s.classroom_id = p_classroom and s.left_at is null and s.host_camera_off and class_may_view(p_classroom, auth.uid());
$$;

create or replace function public.class_stage_state(p_classroom uuid, p_muted boolean, p_camera boolean)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'class:sign-in-required'; end if;
  update class_stage set muted = case when host_muted then true else coalesce(p_muted, muted) end,
      camera = case when host_camera_off then false else coalesce(p_camera, camera) end, last_seen = now()
    where classroom_id = p_classroom and user_id = me and left_at is null;
end $$;

-- the server refuses to hand out a locked camera, whatever the person's own screen does
create or replace function public.class_may_pull(p_classroom uuid, p_user uuid, p_session text, p_track text)
returns boolean language sql stable security definer set search_path = public as $$
  select class_may_view(p_classroom, p_user) and exists (
    select 1 from class_stage s, class_limits l
    where s.classroom_id = p_classroom and s.sfu_session = p_session and s.left_at is null and s.user_id is distinct from p_user
      and s.last_seen > now() - make_interval(secs => l.idle_seconds)
      and s.tracks @> jsonb_build_array(jsonb_build_object('name', p_track))
      and not (p_track = 'audio' and s.host_muted)
      and not (p_track = 'video' and s.host_camera_off));
$$;

revoke all on function public.class_camera(uuid, uuid, boolean), public.class_camera_locked(uuid) from public, anon, authenticated;
grant execute on function public.class_camera(uuid, uuid, boolean), public.class_camera_locked(uuid) to authenticated;

select 'ok' as class_camera_lock;
