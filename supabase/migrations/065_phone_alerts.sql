-- 065: everything that lands in the Inbox also reaches the phone. Run after 064. Safe to run twice.

create extension if not exists pg_net;

alter table public.notifications add column if not exists pushed_at timestamptz;
alter table public.push_settings add column if not exists updates boolean not null default true;

create or replace function public.push_get_updates()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select updates from push_settings where user_id = auth.uid()), true);
$$;
create or replace function public.push_set_updates(p_on boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'chat:sign-in-required'; end if;
  insert into push_settings (user_id, updates) values (auth.uid(), coalesce(p_on, true))
    on conflict (user_id) do update set updates = excluded.updates;
end $$;

-- Server only. Claims fresh alerts (so each is sent once, however often this is asked) and says where to send them.
create or replace function public.push_targets_for_notices(p_ids uuid[])
returns table (endpoint text, p256dh text, auth text, notice_id uuid, title text, link text)
language sql volatile security definer set search_path = public as $$
  with claimed as (
    update notifications set pushed_at = now()
    where id = any(p_ids) and pushed_at is null and read_at is null and created_at > now() - interval '10 minutes'
    returning id, user_id, type, title, link
  )
  select s.endpoint, s.p256dh, s.auth, n.id, n.title, n.link
  from claimed n
  join push_subscriptions s on s.user_id = n.user_id
  left join push_settings ps on ps.user_id = n.user_id
  where case when n.type = 'live_class' then coalesce(ps.classes, true) else coalesce(ps.updates, true) end
    and not (ps.quiet_start is not null and (
      case when ps.quiet_start <= ps.quiet_end
        then extract(hour from now() + make_interval(mins => ps.utc_offset_min)) between ps.quiet_start and ps.quiet_end - 1
        else extract(hour from now() + make_interval(mins => ps.utc_offset_min)) >= ps.quiet_start
          or extract(hour from now() + make_interval(mins => ps.utc_offset_min)) < ps.quiet_end end));
$$;

revoke all on function public.push_get_updates(), public.push_set_updates(boolean), public.push_targets_for_notices(uuid[])
  from public, anon, authenticated;
grant execute on function public.push_get_updates(), public.push_set_updates(boolean) to authenticated;
grant execute on function public.push_targets_for_notices(uuid[]) to service_role;

-- Tell the site about new alerts, a few at a time. It only carries their ids; a failure never blocks the alert itself.
create or replace function public.ping_new_notices() returns trigger
language plpgsql security definer set search_path = public as $$
declare batch jsonb;
begin
  begin
    for batch in
      select jsonb_agg(x.id) from (
        select a.id, (row_number() over () - 1) / 20 as part from added a
        where exists (select 1 from push_subscriptions s where s.user_id = a.user_id)
      ) x group by x.part
    loop
      perform net.http_post(url := 'https://anyfreebook.com/api/push/inbox', body := jsonb_build_object('ids', batch));
    end loop;
  exception when others then null;
  end;
  return null;
end $$;
drop trigger if exists trg_ping_new_notices on public.notifications;
create trigger trg_ping_new_notices after insert on public.notifications
  referencing new table as added for each statement execute function public.ping_new_notices();

-- A course class going live, and a mock exam opening, now tell the students.
create or replace function public.tell_course_live() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.course_id is not null and new.status = 'live' and old.status is distinct from 'live' then
    insert into notifications (user_id, actor_id, type, title, link)
    select s.profile_id, new.host_id, 'live_class', left(c.code || ' is live now: ' || new.title, 200), '/class/' || new.room_code
    from course_students s join courses c on c.id = s.course_id
    where s.course_id = new.course_id and s.status = 'active' and s.profile_id <> new.host_id
      -- followers of a public class were already told
      and not (new.visibility = 'public' and exists (select 1 from author_follows f where f.author_id = new.host_id and f.follower_id = s.profile_id));
  end if;
  return null;
end $$;
drop trigger if exists trg_tell_course_live on public.classrooms;
create trigger trg_tell_course_live after update on public.classrooms for each row execute function public.tell_course_live();

create or replace function public.tell_exam_open() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'open' and old.status is distinct from 'open' then
    perform tell_class(new.course_id, 'mock exam is open, ' || new.title);
  end if;
  return null;
end $$;
drop trigger if exists trg_tell_exam_open on public.mock_exams;
create trigger trg_tell_exam_open after update on public.mock_exams for each row execute function public.tell_exam_open();

notify pgrst, 'reload schema';
