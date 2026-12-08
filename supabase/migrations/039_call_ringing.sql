-- 039: incoming call alerts inside the app.
-- Lists one-to-one calls that are ringing for me right now: started by the other person in the
-- last 60 seconds, still open, the caller still in it, and I have not joined yet.
-- Read-only. Run after 035_calls.sql.

do $guard$
begin
  if to_regprocedure('public.call_is_active(uuid, uuid)') is null or to_regclass('public.push_settings') is null then
    raise exception 'STOP: run 033_push.sql and 035_calls.sql first. Nothing was changed.';
  end if;
end $guard$;

create or replace function public.call_ringing()
returns table (call_id uuid, video boolean, conversation_id uuid, caller_name text, caller_avatar text)
language sql stable security definer set search_path = public as $$
  select c.id, c.video, c.conversation_id,
         coalesce(pr.display_name::text, pr.creator_handle::text, 'Someone'), pr.avatar_url::text
  from calls c
  join chat_conversations cv on cv.id = c.conversation_id and cv.status = 'active'
  join profiles pr on pr.id = c.started_by
  left join push_settings ps on ps.user_id = auth.uid()
  where auth.uid() is not null
    and c.ended_at is null
    and c.started_at > now() - interval '60 seconds'
    and c.started_by <> auth.uid()
    and auth.uid() in (cv.user_a, cv.user_b)
    and not call_is_active(c.id, auth.uid())
    and call_is_active(c.id, c.started_by)
    and not chat_blocked(auth.uid(), c.started_by)
    and coalesce(ps.calls, true)
  order by c.started_at desc
  limit 1;
$$;

revoke all on function public.call_ringing() from public, anon;
grant execute on function public.call_ringing() to authenticated;
