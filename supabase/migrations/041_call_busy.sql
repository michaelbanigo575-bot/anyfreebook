-- 041: "Busy" - a one-to-one call to someone already in another call is turned away.
create or replace function public.call_user_busy(p_user uuid, p_except uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from call_participants p join calls c on c.id = p.call_id, call_limits l
    where l.id and p.user_id = p_user and p.left_at is null and c.ended_at is null
      and c.conversation_id is distinct from p_except
      and p.last_seen > now() - make_interval(secs => l.idle_seconds));
$$;
revoke all on function public.call_user_busy(uuid, uuid) from public, anon, authenticated;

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

  if p_conversation is not null and call_user_busy(
       (select case when cv.user_a = me then cv.user_b else cv.user_a end from chat_conversations cv where cv.id = p_conversation),
       p_conversation) then
    raise exception 'chat:busy';
  end if;

  select * into l from call_limits where id;
  if (select count(*) from calls where started_by = me and started_at > now() - interval '1 hour') >= l.starts_per_hour then
    raise exception 'chat:slow-down';
  end if;
  insert into calls (conversation_id, group_id, started_by, video) values (p_conversation, p_group, me, coalesce(p_video, false)) returning id into v_call;
  return v_call;
end $$;


notify pgrst, 'reload schema';
select case when count(*) = 1 then 'busy check ready' else 'missing' end as result
from pg_proc where pronamespace = 'public'::regnamespace and proname = 'call_user_busy';
