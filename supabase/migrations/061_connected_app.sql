-- 061: the connected app. School alerts, invites inside the app, course group chats, books in courses.
-- Run after 060. Safe to run twice.

alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in ('live_class', 'new_publication', 'new_post', 'welcome', 'author_message', 'assignment', 'teach', 'study'));

-- One unread alert per page and wording, never to the person who caused it.
create or replace function public.note(p_user uuid, p_type text, p_title text, p_link text) returns void as $$
  insert into notifications (user_id, actor_id, type, title, link)
  select p_user, auth.uid(), p_type, left(p_title, 200), p_link
  where p_user is not null and p_user is distinct from auth.uid()
    and not exists (select 1 from notifications n where n.user_id = p_user and n.link = p_link
                    and n.title = left(p_title, 200) and n.read_at is null);
$$ language sql security definer set search_path = public;
revoke all on function public.note(uuid, text, text, text) from public, anon, authenticated;

-- ------------------------------------------------------------ alerts
create or replace function public.tell_department() returns trigger as $$
declare v_name text; v_link text;
begin
  select i.name, '/institutions/' || i.slug || '/dashboard' into v_name, v_link from institutions i where i.id = new.institution_id;
  if new.head_id is not null and (tg_op = 'INSERT' or new.head_id is distinct from old.head_id) then
    perform note(new.head_id, 'teach', 'You are now head of ' || new.name || ', ' || v_name, v_link);
  end if;
  return null;
end; $$ language plpgsql security definer set search_path = public;
drop trigger if exists trg_tell_department on public.departments;
create trigger trg_tell_department after insert or update on public.departments for each row execute procedure public.tell_department();

create or replace function public.tell_lecturer() returns trigger as $$
begin
  perform note(new.profile_id, 'teach', 'You were added to ' || d.name || ', ' || i.name, '/institutions/' || i.slug || '/dashboard')
  from departments d join institutions i on i.id = d.institution_id where d.id = new.department_id;
  return null;
end; $$ language plpgsql security definer set search_path = public;
drop trigger if exists trg_tell_lecturer on public.department_lecturers;
create trigger trg_tell_lecturer after insert on public.department_lecturers for each row execute procedure public.tell_lecturer();

create or replace function public.tell_course() returns trigger as $$
begin
  if new.lecturer_id is not null and (tg_op = 'INSERT' or new.lecturer_id is distinct from old.lecturer_id) then
    perform note(new.lecturer_id, 'teach', new.code || ' · ' || new.title || ' is yours to teach', '/institutions/courses/' || new.id);
  end if;
  return null;
end; $$ language plpgsql security definer set search_path = public;
drop trigger if exists trg_tell_course on public.courses;
create trigger trg_tell_course after insert or update on public.courses for each row execute procedure public.tell_course();

create or replace function public.tell_student_join() returns trigger as $$
declare c courses%rowtype;
begin
  select * into c from courses where id = new.course_id;
  if tg_op = 'INSERT' and new.status = 'pending' then
    perform note(c.lecturer_id, 'teach', c.code || ': a student is waiting for your approval', '/institutions/courses/' || c.id);
  elsif tg_op = 'UPDATE' and new.status = 'active' and old.status = 'pending' then
    perform note(new.profile_id, 'study', 'You are in ' || c.code || ' · ' || c.title, '/institutions/courses/' || c.id);
  end if;
  return null;
end; $$ language plpgsql security definer set search_path = public;
drop trigger if exists trg_tell_student_join on public.course_students;
create trigger trg_tell_student_join after insert or update on public.course_students for each row execute procedure public.tell_student_join();

create or replace function public.tell_class(p_course uuid, p_title text) returns void as $$
  select public.note(s.profile_id, 'study', c.code || ': ' || p_title, '/institutions/courses/' || c.id)
  from course_students s join courses c on c.id = s.course_id where s.course_id = p_course and s.status = 'active';
$$ language sql security definer set search_path = public;
revoke all on function public.tell_class(uuid, text) from public, anon, authenticated;

create or replace function public.tell_post() returns trigger as $$
begin
  perform tell_class(new.course_id, case new.kind when 'assignment' then 'new assignment, ' else 'notice, ' end || new.title);
  return null;
end; $$ language plpgsql security definer set search_path = public;
drop trigger if exists trg_tell_post on public.course_posts;
create trigger trg_tell_post after insert on public.course_posts for each row execute procedure public.tell_post();

create or replace function public.tell_exam() returns trigger as $$
begin
  if new.status = 'open' and (tg_op = 'INSERT' or old.status <> 'open') then
    perform tell_class(new.course_id, new.title || ' is open');
  end if;
  return null;
end; $$ language plpgsql security definer set search_path = public;
drop trigger if exists trg_tell_exam on public.mock_exams;
create trigger trg_tell_exam after insert or update on public.mock_exams for each row execute procedure public.tell_exam();

create or replace function public.tell_work() returns trigger as $$
declare c courses%rowtype; v_title text;
begin
  select co.* into c from courses co join course_posts p on p.course_id = co.id where p.id = new.post_id;
  select title into v_title from course_posts where id = new.post_id;
  if tg_op = 'INSERT' then
    perform note(c.lecturer_id, 'teach', c.code || ': work handed in for ' || v_title, '/institutions/courses/' || c.id);
  elsif new.feedback is not null and new.feedback is distinct from old.feedback then
    perform note(new.student_id, 'study', c.code || ': your lecturer replied on ' || v_title, '/institutions/courses/' || c.id);
  end if;
  return null;
end; $$ language plpgsql security definer set search_path = public;
drop trigger if exists trg_tell_work on public.course_submissions;
create trigger trg_tell_work after insert or update on public.course_submissions for each row execute procedure public.tell_work();

create or replace function public.tell_partner() returns trigger as $$
declare v_from text; v_to text; v_to_slug text; v_from_slug text;
begin
  select name, slug into v_from, v_from_slug from institutions where id = new.from_id;
  select name, slug into v_to, v_to_slug from institutions where id = new.to_id;
  if tg_op = 'INSERT' then
    perform note(i.owner_id, 'teach', v_from || ' wants to partner with you', '/institutions/' || v_to_slug || '/dashboard')
    from institutions i where i.id = new.to_id;
  elsif new.status = 'active' and old.status = 'requested' then
    perform note(i.owner_id, 'teach', v_to || ' accepted your partnership', '/institutions/' || v_from_slug || '/dashboard')
    from institutions i where i.id = new.from_id;
  end if;
  return null;
end; $$ language plpgsql security definer set search_path = public;
drop trigger if exists trg_tell_partner on public.institution_partnerships;
create trigger trg_tell_partner after insert or update on public.institution_partnerships for each row execute procedure public.tell_partner();

-- ------------------------------------------------------------ invites inside the app
alter table public.institution_invites add column if not exists invitee_id uuid references public.profiles(id) on delete cascade;

-- A personal invite works for that person only; the sender hears when it is taken.
create or replace function public.guard_invitee() returns trigger as $$
begin
  if new.used_by is not null and new.used_by is distinct from old.used_by then
    if new.invitee_id is not null and new.used_by <> new.invitee_id then raise exception 'This invite was sent to someone else'; end if;
    perform note(new.created_by, 'teach', 'Your invite was accepted', '/institutions/' || i.slug || '/dashboard')
    from institutions i where i.id = new.institution_id;
  end if;
  return new;
end; $$ language plpgsql security definer set search_path = public;
drop trigger if exists trg_guard_invitee on public.institution_invites;
create trigger trg_guard_invitee before update on public.institution_invites for each row execute procedure public.guard_invitee();

create or replace function public.invite_person(p_department uuid, p_role text, p_email text) returns text as $$
declare d departments%rowtype; v_user uuid; v_token text; v_name text;
begin
  select * into d from departments where id = p_department;
  if not found or p_role not in ('head', 'teacher') or not public.dept_can_manage(p_department)
     or (p_role = 'head' and not public.inst_is_admin(d.institution_id)) then
    raise exception 'Not allowed';
  end if;
  if (select count(*) from institution_invites where created_by = auth.uid() and invitee_id is not null
      and created_at > now() - interval '1 day') >= 50 then
    raise exception 'That is enough invites for today';
  end if;
  select id into v_user from profiles where lower(email) = lower(trim(p_email));
  if v_user is null then return 'no-account'; end if;
  if v_user = auth.uid() then raise exception 'That is you'; end if;
  v_token := replace(gen_random_uuid()::text, '-', '');
  insert into institution_invites (institution_id, department_id, role, token, created_by, invitee_id)
  values (d.institution_id, d.id, p_role, v_token, auth.uid(), v_user);
  select name into v_name from institutions where id = d.institution_id;
  perform note(v_user, 'teach', v_name || case p_role when 'head' then ' invites you to head ' else ' invites you to teach in ' end || d.name,
    '/institutions/join/' || v_token);
  return 'sent';
end; $$ language plpgsql security definer set search_path = public;

-- ------------------------------------------------------------ a group chat for each course
alter table public.courses add column if not exists group_id uuid references public.chat_groups(id) on delete set null;

-- Creates the class group when first opened, and lets in whoever belongs to the class.
-- Class groups are not held to the 50-member limit of ordinary groups.
create or replace function public.course_group(p_course uuid) returns uuid as $$
declare c courses%rowtype; v_group uuid; v_max bigint; v_status text;
begin
  if not (public.course_can_teach(p_course) or public.course_is_active_student(p_course)) then
    raise exception 'Not your class';
  end if;
  select * into c from courses where id = p_course for update;
  v_group := c.group_id;
  if v_group is null then
    insert into chat_groups (name, description, visibility, history_for_new, owner_id, created_by)
    values (left(c.code || ' · ' || c.title, 60), 'Class group', 'private', true, coalesce(c.lecturer_id, auth.uid()), auth.uid())
    returning id into v_group;
    update courses set group_id = v_group where id = p_course;
    if c.lecturer_id is not null then
      insert into chat_group_members (group_id, user_id, status, joined_at) values (v_group, c.lecturer_id, 'member', now())
      on conflict do nothing;
    end if;
  end if;
  select status into v_status from chat_group_members where group_id = v_group and user_id = auth.uid();
  if v_status = 'banned' then raise exception 'You were removed from this group'; end if;
  if v_status is distinct from 'member' then
    select coalesce(max(id), 0) into v_max from chat_group_messages where group_id = v_group;
    insert into chat_group_members (group_id, user_id, status, last_read_id, joined_at)
    values (v_group, auth.uid(), 'member', v_max, now())
    on conflict (group_id, user_id) do update set status = 'member', updated_at = now();
  end if;
  return v_group;
end; $$ language plpgsql security definer set search_path = public;

-- Someone who leaves a class leaves its group.
create or replace function public.leave_course_group() returns trigger as $$
begin
  delete from chat_group_members m using courses c
  where c.id = old.course_id and m.group_id = c.group_id and m.user_id = old.profile_id
    and m.user_id is distinct from c.lecturer_id and m.status <> 'banned';
  return null;
end; $$ language plpgsql security definer set search_path = public;
drop trigger if exists trg_leave_course_group on public.course_students;
create trigger trg_leave_course_group after delete on public.course_students for each row execute procedure public.leave_course_group();

-- ------------------------------------------------------------ books in a course
create table if not exists public.course_books (
  course_id uuid not null references public.courses(id) on delete cascade,
  publication_id uuid not null references public.publications(id) on delete cascade,
  added_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (course_id, publication_id)
);
alter table public.course_books enable row level security;
drop policy if exists "course books read" on public.course_books;
create policy "course books read" on public.course_books for select
  using (public.course_can_teach(course_id) or public.course_is_active_student(course_id));
drop policy if exists "course books add" on public.course_books;
create policy "course books add" on public.course_books for insert with check (
  public.course_can_teach(course_id) and added_by = auth.uid()
  and exists (select 1 from public.publications p where p.id = publication_id and p.status = 'published'));
drop policy if exists "course books remove" on public.course_books;
create policy "course books remove" on public.course_books for delete using (public.course_can_teach(course_id));

create or replace function public.tell_book() returns trigger as $$
begin
  perform note(p.author_id, 'teach', c.code || ' adopted your book, ' || p.title, '/read/' || p.slug)
  from publications p, courses c where p.id = new.publication_id and c.id = new.course_id;
  perform tell_class(new.course_id, 'new class book, ' || p.title) from publications p where p.id = new.publication_id;
  return null;
end; $$ language plpgsql security definer set search_path = public;
drop trigger if exists trg_tell_book on public.course_books;
create trigger trg_tell_book after insert on public.course_books for each row execute procedure public.tell_book();

revoke all on function public.invite_person(uuid, text, text), public.course_group(uuid) from public, anon;
grant execute on function public.invite_person(uuid, text, text), public.course_group(uuid) to authenticated;

notify pgrst, 'reload schema';
select 'ok' as connected_app;
