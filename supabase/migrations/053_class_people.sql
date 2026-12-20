-- 053: the host sees everyone watching, and can mute all speakers at once.
-- Both functions are host-only: anyone else gets 'class:unavailable'.

create or replace function public.class_viewers(p_classroom uuid)
returns table (user_id uuid, name text, avatar text, online boolean, hand boolean, invited boolean, banned boolean, on_stage boolean, host_muted boolean, last_seen timestamptz)
language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null or not class_is_host(p_classroom, me) then raise exception 'class:unavailable'; end if;
  return query
    select a.user_id, coalesce(pr.display_name::text, pr.creator_handle::text, 'Reader'), pr.avatar_url::text,
           a.last_seen > now() - interval '2 minutes',
           a.hand_at is not null, a.invited_at is not null, a.banned_at is not null,
           class_on_stage(p_classroom, a.user_id),
           coalesce((select s.host_muted from class_stage s where s.classroom_id = p_classroom and s.user_id = a.user_id and s.left_at is null), false),
           a.last_seen
    from class_audience a join profiles pr on pr.id = a.user_id
    where a.classroom_id = p_classroom and a.user_id <> me
    order by (a.last_seen > now() - interval '2 minutes') desc, (a.hand_at is not null) desc, 2
    limit 300;
end $$;

create or replace function public.class_mute_all(p_classroom uuid, p_muted boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not class_is_host(p_classroom, auth.uid()) then raise exception 'class:unavailable'; end if;
  update class_stage set host_muted = coalesce(p_muted, true), muted = case when coalesce(p_muted, true) then true else muted end
    where classroom_id = p_classroom and left_at is null and role <> 'host';
end $$;

revoke all on function public.class_viewers(uuid), public.class_mute_all(uuid, boolean) from public, anon, authenticated;
grant execute on function public.class_viewers(uuid), public.class_mute_all(uuid, boolean) to authenticated;
