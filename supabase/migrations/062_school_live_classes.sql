-- 062: live classes for schools, and trustworthy attendance. Run after 061. Safe to run twice.

alter table public.classrooms add column if not exists course_id uuid references public.courses(id) on delete set null;
alter table public.classrooms add column if not exists partner_institution_id uuid references public.institutions(id) on delete set null;
create index if not exists idx_classrooms_course on public.classrooms(course_id);
alter table public.classroom_session_attendance add column if not exists last_seen timestamptz not null default now();

-- Guest lecturers: may hold live classes for a course until a date. Nothing else.
create table if not exists public.course_guests (
  course_id uuid not null references public.courses(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  until timestamptz not null,
  primary key (course_id, profile_id)
);
alter table public.course_guests enable row level security;
drop policy if exists "guests read" on public.course_guests;
create policy "guests read" on public.course_guests for select using (profile_id = auth.uid() or public.course_can_teach(course_id));
drop policy if exists "guests remove" on public.course_guests;
create policy "guests remove" on public.course_guests for delete using (public.course_can_teach(course_id));

create or replace function public.course_may_host(p_course uuid) returns boolean as $$
  select public.course_can_teach(p_course)
      or exists (select 1 from course_guests g where g.course_id = p_course and g.profile_id = auth.uid() and g.until > now());
$$ language sql security definer set search_path = public stable;

create or replace function public.add_guest(p_course uuid, p_email text, p_days int) returns text as $$
declare v_user uuid; c courses%rowtype;
begin
  select * into c from courses where id = p_course;
  if not found or not public.course_can_teach(p_course) or p_days not between 1 and 365 then raise exception 'Not allowed'; end if;
  select id into v_user from profiles where lower(email) = lower(trim(p_email));
  if v_user is null then return 'no-account'; end if;
  insert into course_guests (course_id, profile_id, until) values (p_course, v_user, now() + make_interval(days => p_days))
  on conflict (course_id, profile_id) do update set until = excluded.until;
  perform note(v_user, 'teach', 'You are a guest lecturer for ' || c.code || ' · ' || c.title, '/classrooms/new?course=' || c.id);
  return 'added';
end; $$ language plpgsql security definer set search_path = public;

-- What a host may choose: their courses, and the partner schools each can be opened to.
create or replace function public.my_class_courses() returns jsonb as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'code', c.code, 'title', c.title, 'school', i.name,
    'partners', (select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name)), '[]'::jsonb)
                 from institution_partnerships p join institutions o
                   on o.id = case when p.from_id = i.id then p.to_id else p.from_id end
                 where p.status = 'active' and i.id in (p.from_id, p.to_id))) order by i.name, c.code), '[]'::jsonb)
  from courses c join departments d on d.id = c.department_id join institutions i on i.id = d.institution_id
  where auth.uid() is not null and (c.lecturer_id = auth.uid()
    or exists (select 1 from course_guests g where g.course_id = c.id and g.profile_id = auth.uid() and g.until > now()));
$$ language sql security definer set search_path = public stable;

-- A school is only attached to a class through a course the host may teach.
create or replace function public.guard_classroom() returns trigger as $$
declare v_inst uuid;
begin
  if auth.uid() is null then return new; end if;   -- server jobs
  if tg_op = 'UPDATE' and old.course_id is not null and old.started_at is not null
     and (new.course_id is distinct from old.course_id or new.started_at is null) then
    raise exception 'A held school class cannot be changed';
  end if;
  if tg_op = 'UPDATE' and new.course_id is not distinct from old.course_id
     and new.institution_id is not distinct from old.institution_id
     and new.partner_institution_id is not distinct from old.partner_institution_id
     and new.visibility is not distinct from old.visibility then
    return new;
  end if;
  if new.course_id is null then
    new.institution_id := null; new.partner_institution_id := null;
    return new;
  end if;
  if not public.course_may_host(new.course_id) then raise exception 'You do not teach this course'; end if;
  select d.institution_id into v_inst from courses c join departments d on d.id = c.department_id where c.id = new.course_id;
  new.institution_id := v_inst;
  new.visibility := 'private';
  if new.partner_institution_id is not null and not exists (select 1 from institution_partnerships p where p.status = 'active'
      and ((p.from_id = v_inst and p.to_id = new.partner_institution_id) or (p.to_id = v_inst and p.from_id = new.partner_institution_id))) then
    raise exception 'That school is not a partner';
  end if;
  return new;
end; $$ language plpgsql security definer set search_path = public;
drop trigger if exists trg_guard_classroom on public.classrooms;
create trigger trg_guard_classroom before insert or update on public.classrooms for each row execute procedure public.guard_classroom();

-- A school's record of a held class cannot be deleted by the host.
create or replace function public.keep_school_class() returns trigger as $$
begin
  if old.course_id is not null and old.started_at is not null and auth.uid() = old.host_id then
    raise exception 'This class is part of a school record and stays';
  end if;
  return old;
end; $$ language plpgsql security definer set search_path = public;
drop trigger if exists trg_keep_school_class on public.classrooms;
create trigger trg_keep_school_class before delete on public.classrooms for each row execute procedure public.keep_school_class();

-- ------------------------------------------------------------ who may join
create or replace function public.class_may_join(p_classroom uuid, p_token text default null) returns boolean as $$
  select exists (
    select 1 from classrooms c where c.id = p_classroom and (
      c.host_id = auth.uid()
      or (c.course_id is null and c.visibility = 'public')
      or (c.course_id is null and c.visibility = 'private' and (
            exists (select 1 from classroom_invites i where i.classroom_id = c.id and i.token = p_token)
            or exists (select 1 from classroom_attendance a where a.classroom_id = c.id and a.user_id = auth.uid())))
      or (c.course_id is not null and (
            public.course_can_teach(c.course_id) or public.course_is_active_student(c.course_id)
            or (c.partner_institution_id is not null and exists (
                  select 1 from course_students s join courses co on co.id = s.course_id join departments d on d.id = co.department_id
                  where d.institution_id = c.partner_institution_id and s.profile_id = auth.uid() and s.status = 'active'))))));
$$ language sql security definer set search_path = public stable;

create or replace function public.classroom_access_ok(p_code text, p_token text) returns boolean as $$
  select exists (select 1 from classrooms c where c.room_code = p_code and public.class_may_join(c.id, p_token));
$$ language sql security definer set search_path = public stable;

create or replace function public.can_view_classroom_people(p_classroom uuid) returns boolean as $$
  select public.class_may_join(p_classroom, null);
$$ language sql security definer set search_path = public stable;

-- The video rule from 036, with school classes checked against the course.
create or replace function public.class_may_view(p_classroom uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from classrooms c
    where c.id = p_classroom and c.status = 'live'
      and (p_user is null or not exists (select 1 from class_audience a where a.classroom_id = c.id and a.user_id = p_user and a.banned_at is not null))
      and ((c.course_id is null and c.visibility = 'public')
           or (p_user is not null and (c.host_id = p_user
               or (c.course_id is null and exists (select 1 from classroom_attendance t where t.classroom_id = c.id and t.user_id = p_user))
               or (c.course_id is not null and (
                     exists (select 1 from course_students s where s.course_id = c.course_id and s.profile_id = p_user and s.status = 'active')
                     or exists (select 1 from courses k where k.id = c.course_id and k.lecturer_id = p_user)
                     or (c.partner_institution_id is not null and exists (
                           select 1 from course_students s join courses co on co.id = s.course_id join departments d on d.id = co.department_id
                           where d.institution_id = c.partner_institution_id and s.profile_id = p_user and s.status = 'active')))))))) ;
$$;

-- ------------------------------------------------------------ attendance that can be trusted
drop policy if exists "anyone joins" on public.classroom_attendance;
drop policy if exists "may join" on public.classroom_attendance;
create policy "may join" on public.classroom_attendance for insert with check (
  public.class_may_join(classroom_id, null) and (user_id is null or user_id = auth.uid()));
drop policy if exists "signed-in users chat" on public.classroom_messages;
create policy "signed-in users chat" on public.classroom_messages for insert with check (
  auth.uid() = user_id and public.class_may_join(classroom_id, null));
drop policy if exists "classroom sessions insertable" on public.classroom_sessions;
create policy "classroom sessions insertable" on public.classroom_sessions for insert with check (
  exists (select 1 from public.classrooms c where c.id = classroom_id and c.host_id = auth.uid()));
-- only class_checkin writes these now
drop policy if exists "anyone records session attendance" on public.classroom_session_attendance;

-- Joining with a private link.
create or replace function public.class_enter(p_classroom uuid, p_token text, p_session_key text, p_name text) returns int as $$
begin
  if not public.class_may_join(p_classroom, p_token) then raise exception 'Not allowed'; end if;
  insert into classroom_attendance (classroom_id, user_id, session_key, display_name)
  values (p_classroom, auth.uid(), left(p_session_key, 100), left(p_name, 60))
  on conflict (classroom_id, session_key) do nothing;
  return (select count(*)::int from classroom_attendance where classroom_id = p_classroom);
end; $$ language plpgsql security definer set search_path = public;

-- Called every 30 seconds while in class. The database counts the time, not the browser.
create or replace function public.class_checkin(p_classroom uuid, p_token text, p_guest text, p_name text) returns void as $$
declare c classrooms%rowtype; v_session uuid; v_name text; v_guest text;
begin
  select * into c from classrooms where id = p_classroom;
  if not found or c.status <> 'live' or not public.class_may_join(p_classroom, p_token) then return; end if;
  perform pg_advisory_xact_lock(hashtext('checkin:' || p_classroom::text));
  select id into v_session from classroom_sessions where classroom_id = p_classroom and ended_at is null order by started_at desc limit 1;
  if v_session is null then
    insert into classroom_sessions (classroom_id, host_id, title) values (p_classroom, c.host_id, c.title) returning id into v_session;
  end if;
  v_guest := case when auth.uid() is null then left(coalesce(nullif(p_guest, ''), 'guest'), 100) end;
  update classroom_session_attendance set
    watch_seconds = watch_seconds + least(60, greatest(0, extract(epoch from now() - last_seen)::int)), last_seen = now()
  where session_id = v_session and (user_id = auth.uid() or guest_id = v_guest);
  if found then return; end if;
  v_name := coalesce((select display_name from profiles where id = auth.uid()), nullif(trim(p_name), ''), 'Guest');
  insert into classroom_session_attendance (session_id, classroom_id, user_id, guest_id, display_name)
  values (v_session, p_classroom, auth.uid(), v_guest, left(v_name, 60));
end; $$ language plpgsql security definer set search_path = public;

create or replace function public.close_class_sessions() returns trigger as $$
begin
  if new.status = 'ended' and old.status is distinct from 'ended' then
    update classroom_sessions set ended_at = now() where classroom_id = new.id and ended_at is null;
  end if;
  return null;
end; $$ language plpgsql security definer set search_path = public;
drop trigger if exists trg_close_class_sessions on public.classrooms;
create trigger trg_close_class_sessions after update on public.classrooms for each row execute procedure public.close_class_sessions();

-- ------------------------------------------------------------ alerts
create or replace function public.tell_live_class() returns trigger as $$
begin
  if new.course_id is null then return null; end if;
  if tg_op = 'INSERT' then
    perform note(s.profile_id, 'study', 'Live class scheduled: ' || new.title, '/class/' || new.room_code)
    from course_students s where s.course_id = new.course_id and s.status = 'active';
  elsif new.status = 'live' and old.status is distinct from 'live' then
    perform note(s.profile_id, 'study', 'Live now: ' || new.title, '/class/' || new.room_code)
    from course_students s where s.course_id = new.course_id and s.status = 'active';
  end if;
  return null;
end; $$ language plpgsql security definer set search_path = public;
drop trigger if exists trg_tell_live_class on public.classrooms;
create trigger trg_tell_live_class after insert or update on public.classrooms for each row execute procedure public.tell_live_class();

-- ------------------------------------------------------------ the school's record
-- A school sees classes held for its courses; a partner school sees only its own students in them.
create or replace function public.institution_live_classes(p_institution uuid) returns jsonb as $$
  select coalesce(jsonb_agg(x order by x.scheduled_at desc), '[]'::jsonb) from (
    select c.id, c.title, c.scheduled_at, co.code, co.id as course_id, h.display_name as host,
      case when c.started_at is not null then case when c.status = 'live' then 'live' else 'held' end
           when c.scheduled_at + make_interval(mins => coalesce(c.duration_min, 60)) < now() then 'missed'
           else 'coming' end as state,
      case when c.started_at is not null
           then round(extract(epoch from coalesce(c.ended_at, now()) - c.started_at) / 60)::int end as minutes,
      case when d.institution_id = p_institution then (select count(*) from course_students s where s.course_id = co.id and s.status = 'active') end as enrolled,
      (select coalesce(jsonb_agg(jsonb_build_object('name', coalesce(st.full_name, a.name), 'matric', st.matric, 'minutes', a.minutes) order by a.name), '[]'::jsonb)
       from (select user_id, max(display_name) as name, round(sum(watch_seconds) / 60.0)::int as minutes
             from classroom_session_attendance where classroom_id = c.id and user_id is not null and user_id <> c.host_id group by user_id) a
       left join lateral (select s.full_name, s.matric from course_students s join courses k on k.id = s.course_id join departments dd on dd.id = k.department_id
             where s.profile_id = a.user_id and s.status = 'active' and dd.institution_id = p_institution limit 1) st on true
       where d.institution_id = p_institution or st.matric is not null) as attended
    from classrooms c join courses co on co.id = c.course_id join departments d on d.id = co.department_id
    left join profiles h on h.id = c.host_id
    where (d.institution_id = p_institution and (public.inst_is_admin(p_institution) or public.course_can_teach(co.id)))
       or (c.partner_institution_id = p_institution and public.inst_is_admin(p_institution))
    order by c.scheduled_at desc limit 200) x;
$$ language sql security definer set search_path = public stable;

revoke all on function public.add_guest(uuid, text, int), public.my_class_courses(), public.institution_live_classes(uuid) from public, anon;
grant execute on function public.add_guest(uuid, text, int), public.my_class_courses(), public.institution_live_classes(uuid) to authenticated;
revoke all on function public.class_may_join(uuid, text), public.class_enter(uuid, text, text, text), public.class_checkin(uuid, text, text, text), public.course_may_host(uuid) from public;
grant execute on function public.class_may_join(uuid, text), public.class_enter(uuid, text, text, text), public.class_checkin(uuid, text, text, text), public.course_may_host(uuid) to anon, authenticated;

notify pgrst, 'reload schema';
select 'ok' as school_live_classes;
