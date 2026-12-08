-- 040: private calls end like phone calls, and leave a line in the chat.
--  * Either person hanging up ends a one-to-one call for both, straight away.
--  * Declining ends it; the caller is told "Declined".
--  * No answer in 45 seconds ends it as "Missed".
--  * If someone in an answered one-to-one call stops responding (45 s), the call ends.
--  * call_history lists the calls of a chat, for the "Voice call · 3:12" lines.
-- Group calls are unchanged. Run after 035_calls.sql and 039_call_ringing.sql.

do $guard$
begin
  if to_regprocedure('public.call_ringing()') is null then
    raise exception 'STOP: run 039_call_ringing.sql first. Nothing was changed.';
  end if;
end $guard$;

alter table public.calls add column if not exists answered_at timestamptz;
alter table public.calls add column if not exists end_reason text
  check (end_reason in ('hangup', 'declined', 'missed', 'cancelled', 'dropped', 'ended'));

-- The moment the other person joins a one-to-one call, it counts as answered.
create or replace function public.call_mark_answered()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update calls set answered_at = coalesce(answered_at, now())
    where id = new.call_id and conversation_id is not null and started_by is distinct from new.user_id and answered_at is null;
  return new;
end $$;
drop trigger if exists trg_call_mark_answered on public.call_participants;
create trigger trg_call_mark_answered after insert or update of joined_at on public.call_participants
  for each row when (new.left_at is null) execute function public.call_mark_answered();

-- Closes one call with a reason, and everyone in it leaves.
create or replace function public.call_close(p_call uuid, p_reason text, p_by uuid)
returns void language sql security definer set search_path = public as $$
  update calls set ended_at = now(), ended_by = p_by, end_reason = p_reason where id = p_call and ended_at is null;
  update call_participants set left_at = now(), sfu_session = null, tracks = '[]'::jsonb where call_id = p_call and left_at is null;
$$;

create or replace function public.call_tidy(p_call uuid)
returns void language plpgsql security definer set search_path = public as $$
declare l call_limits; c calls;
begin
  select * into l from call_limits where id;
  update call_participants set left_at = now()
    where call_id = p_call and left_at is null and last_seen <= now() - make_interval(secs => l.idle_seconds);
  select * into c from calls where id = p_call and ended_at is null;
  if not found then return; end if;
  if c.conversation_id is not null then
    -- nobody answered in time
    if c.answered_at is null and c.started_at <= now() - interval '45 seconds' then
      perform call_close(p_call, 'missed', null); return;
    end if;
    -- answered, and now someone is gone
    if c.answered_at is not null and (select count(*) from call_participants p where p.call_id = p_call and p.left_at is null) < 2 then
      perform call_close(p_call, 'dropped', null); return;
    end if;
    -- the caller vanished before anyone answered
    if c.answered_at is null and not exists (select 1 from call_participants p where p.call_id = p_call and p.left_at is null)
       and c.started_at <= now() - interval '15 seconds' then
      perform call_close(p_call, 'cancelled', null); return;
    end if;
  end if;
  update calls x set ended_at = now(), end_reason = coalesce(x.end_reason, 'ended')
    where x.id = p_call and x.ended_at is null
      and not exists (select 1 from call_participants p where p.call_id = x.id and p.left_at is null)
      and coalesce((select max(p.last_seen) from call_participants p where p.call_id = x.id), x.started_at)
          <= now() - make_interval(mins => l.empty_minutes);
end $$;

-- Hanging up. In a one-to-one call this ends it for both people.
create or replace function public.call_leave(p_call uuid)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); c calls;
begin
  if me is null then raise exception 'chat:sign-in-required'; end if;
  select * into c from calls where id = p_call and ended_at is null;
  if found and c.conversation_id is not null and chat_media_can_use(c.conversation_id, null, me) then
    perform call_close(p_call, case when c.answered_at is null then 'cancelled' else 'hangup' end, me);
    return;
  end if;
  update call_participants set left_at = now(), sfu_session = null, tracks = '[]'::jsonb
    where call_id = p_call and user_id = me and left_at is null;
end $$;

-- The person being called says no.
create or replace function public.call_decline(p_call uuid)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); c calls;
begin
  if me is null then raise exception 'chat:sign-in-required'; end if;
  select * into c from calls where id = p_call and ended_at is null and conversation_id is not null;
  if not found or c.started_by = me or not chat_media_can_use(c.conversation_id, null, me) then return; end if;
  if c.answered_at is null then perform call_close(p_call, 'declined', me); end if;
end $$;

-- How a call ended, for the screen of someone who was in it.
create or replace function public.call_outcome(p_call uuid)
returns table (ended boolean, reason text, answered boolean, seconds int)
language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid(); c calls;
begin
  if me is null then return; end if;
  select * into c from calls where id = p_call;
  if not found or not chat_media_can_use(c.conversation_id, c.group_id, me) then return; end if;
  return query select c.ended_at is not null, c.end_reason, c.answered_at is not null,
    case when c.answered_at is not null and c.ended_at is not null then extract(epoch from c.ended_at - c.answered_at)::int else 0 end;
end $$;

-- The calls of one private chat, newest last, for lines in the conversation.
create or replace function public.call_history(p_conversation uuid)
returns table (call_id uuid, video boolean, mine boolean, started_at timestamptz, ended_at timestamptz, answered boolean, reason text, seconds int)
language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null or not chat_media_can_use(p_conversation, null, me) then return; end if;
  return query select c.id, c.video, c.started_by = me, c.started_at, c.ended_at, c.answered_at is not null, c.end_reason,
    case when c.answered_at is not null and c.ended_at is not null then extract(epoch from c.ended_at - c.answered_at)::int else 0 end
  from calls c where c.conversation_id = p_conversation and c.ended_at is not null
  order by c.started_at desc limit 50;
end $$;

-- The roster of a call that has ended now says so, so both screens close with "Call ended".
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
  if exists (select 1 from calls x where x.id = p_call and x.ended_at is not null) then raise exception 'chat:not-found'; end if;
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

-- Ringing stops when the call is answered, declined or missed; it also tidies, so a missed call closes on time.
create or replace function public.call_ringing()
returns table (call_id uuid, video boolean, conversation_id uuid, caller_name text, caller_avatar text)
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); r record;
begin
  if me is null then return; end if;
  for r in select c.id from calls c join chat_conversations cv on cv.id = c.conversation_id
           where c.ended_at is null and c.answered_at is null and me in (cv.user_a, cv.user_b) and c.started_by <> me loop
    perform call_tidy(r.id);
  end loop;
  return query
  select c.id, c.video, c.conversation_id,
         coalesce(pr.display_name::text, pr.creator_handle::text, 'Someone'), pr.avatar_url::text
  from calls c
  join chat_conversations cv on cv.id = c.conversation_id and cv.status = 'active'
  join profiles pr on pr.id = c.started_by
  left join push_settings ps on ps.user_id = me
  where c.ended_at is null and c.answered_at is null
    and c.started_at > now() - interval '45 seconds'
    and c.started_by <> me
    and me in (cv.user_a, cv.user_b)
    and not call_is_active(c.id, me)
    and call_is_active(c.id, c.started_by)
    and not chat_blocked(me, c.started_by)
    and coalesce(ps.calls, true)
  order by c.started_at desc
  limit 1;
end $$;

revoke all on function public.call_mark_answered(), public.call_close(uuid, text, uuid), public.call_tidy(uuid) from public, anon, authenticated;
revoke all on function public.call_leave(uuid), public.call_decline(uuid), public.call_outcome(uuid), public.call_history(uuid),
  public.call_roster(uuid), public.call_ringing() from public, anon;
grant execute on function public.call_leave(uuid), public.call_decline(uuid), public.call_outcome(uuid), public.call_history(uuid),
  public.call_roster(uuid), public.call_ringing() to authenticated;

-- tell the database's web API about the new functions straight away
notify pgrst, 'reload schema';

-- the result you should see under the editor: "5 of 5 call functions ready"
select count(*) || ' of 5 call functions ready' as result
from pg_proc
where pronamespace = 'public'::regnamespace
  and proname in ('call_ringing', 'call_decline', 'call_history', 'call_close', 'call_outcome');
