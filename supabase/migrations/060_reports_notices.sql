-- 060: stages 3, 4 and 6. Notices, assignments, early warnings and the accreditation pack.
-- Run after 058. Safe to run twice. No official school results are stored.

create table if not exists public.course_posts (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  kind text not null check (kind in ('notice', 'assignment')),
  title text not null check (char_length(title) between 2 and 160),
  body text not null default '' check (char_length(body) <= 5000),
  due_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists idx_course_posts_course on public.course_posts(course_id);

create table if not exists public.course_submissions (
  post_id uuid not null references public.course_posts(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 10000),
  submitted_at timestamptz not null default now(),
  feedback text check (char_length(feedback) <= 2000),
  primary key (post_id, student_id)
);

alter table public.course_posts enable row level security;
alter table public.course_submissions enable row level security;

create or replace function public.post_can_teach(p_post uuid) returns boolean as $$
  select exists (select 1 from course_posts p where p.id = p_post and public.course_can_teach(p.course_id));
$$ language sql stable security definer set search_path = public;

drop policy if exists "posts teach" on public.course_posts;
create policy "posts teach" on public.course_posts for all
  using (public.course_can_teach(course_id)) with check (public.course_can_teach(course_id));
drop policy if exists "posts students read" on public.course_posts;
create policy "posts students read" on public.course_posts for select
  using (public.course_is_active_student(course_id));

drop policy if exists "submissions read" on public.course_submissions;
create policy "submissions read" on public.course_submissions for select
  using (student_id = auth.uid() or public.post_can_teach(post_id));
drop policy if exists "submissions feedback" on public.course_submissions;
create policy "submissions feedback" on public.course_submissions for update
  using (public.post_can_teach(post_id)) with check (public.post_can_teach(post_id));
-- a lecturer writes feedback and nothing else; students hand in through submit_work()
revoke insert, update, delete on public.course_submissions from authenticated, anon;
grant update (feedback) on public.course_submissions to authenticated;

create or replace function public.submit_work(p_post uuid, p_body text) returns void as $$
declare p course_posts%rowtype;
begin
  select * into p from course_posts where id = p_post and kind = 'assignment';
  if not found or not public.course_is_active_student(p.course_id) then raise exception 'This assignment is not open to you'; end if;
  if char_length(trim(coalesce(p_body, ''))) not between 1 and 10000 then raise exception 'Write your answer first'; end if;
  insert into course_submissions (post_id, student_id, body) values (p_post, auth.uid(), trim(p_body))
  on conflict (post_id, student_id) do update set body = excluded.body, submitted_at = now()
    where course_submissions.feedback is null;
  if not found then raise exception 'Your lecturer has already replied to this one'; end if;
end; $$ language plpgsql security definer set search_path = public;

-- One report for whoever asks, limited to the courses they may teach:
-- a lecturer sees their courses, a head their department, an administrator the school.
create or replace function public.institution_report(p_institution uuid) returns jsonb as $$
declare v_ids uuid[]; v_attempt uuid;
begin
  select coalesce(array_agg(c.id), '{}') into v_ids from courses c join departments d on d.id = c.department_id
  where d.institution_id = p_institution and public.course_can_teach(c.id);
  if cardinality(v_ids) = 0 and not public.inst_is_admin(p_institution) then raise exception 'Nothing to report'; end if;
  for v_attempt in select a.id from exam_attempts a join mock_exams e on e.id = a.exam_id
    where e.course_id = any(v_ids) and a.submitted_at is null and a.deadline < now() loop
    perform public.exam_close_attempt(v_attempt);
  end loop;

  return jsonb_build_object(
    'courses', coalesce((select jsonb_agg(to_jsonb(x) order by x.department, x.code) from (
      select c.id, d.name as department, c.code, c.title,
        coalesce(p.display_name, '') as lecturer,
        (select count(*) from course_students s where s.course_id = c.id and s.status = 'active')::int as students,
        (select count(*) from course_materials m where m.course_id = c.id)::int as materials,
        coalesce((select jsonb_agg(m.title order by m.created_at) from course_materials m where m.course_id = c.id), '[]'::jsonb) as material_titles,
        (select count(*) from mock_exams e where e.course_id = c.id and e.status <> 'draft')::int as exams,
        (select count(*) from exam_questions q join mock_exams e on e.id = q.exam_id where e.course_id = c.id and q.status = 'draft')::int as waiting,
        (select count(*) from course_posts o where o.course_id = c.id and o.kind = 'notice')::int as notices,
        (select count(*) from course_posts o where o.course_id = c.id and o.kind = 'assignment')::int as assignments,
        (select round(avg(100.0 * a.score / a.total))::int from exam_attempts a join mock_exams e on e.id = a.exam_id
           where e.course_id = c.id and a.submitted_at is not null) as average
      from courses c join departments d on d.id = c.department_id left join profiles p on p.id = c.lecturer_id
      where c.id = any(v_ids)) x), '[]'::jsonb),
    'students', coalesce((select jsonb_agg(to_jsonb(y) order by y.code, y.name) from (
      select s.course_id, c.code, s.full_name as name, s.matric,
        (select round(avg(best))::int from (
           select max(100.0 * a.score / a.total) as best from exam_attempts a join mock_exams e on e.id = a.exam_id
           where e.course_id = s.course_id and a.student_id = s.profile_id and a.submitted_at is not null group by e.id) b) as average,
        (select count(*) from mock_exams e where e.course_id = s.course_id and e.status = 'closed'
           and not exists (select 1 from exam_attempts a where a.exam_id = e.id and a.student_id = s.profile_id))::int as exams_missed,
        (select count(*) from course_posts o where o.course_id = s.course_id and o.kind = 'assignment' and o.due_at < now()
           and o.due_at > s.joined_at
           and not exists (select 1 from course_submissions w where w.post_id = o.id and w.student_id = s.profile_id))::int as work_missed
      from course_students s join courses c on c.id = s.course_id
      where s.course_id = any(v_ids) and s.status = 'active') y), '[]'::jsonb),
    'topics', coalesce((select jsonb_agg(to_jsonb(t) order by t.percent) from (
      select c.code, q.topic, round(100.0 * count(*) filter (where i.chosen = q.answer) / count(*))::int as percent, count(*)::int as answered
      from exam_attempt_items i join exam_attempts a on a.id = i.attempt_id join exam_questions q on q.id = i.question_id
      join mock_exams e on e.id = a.exam_id join courses c on c.id = e.course_id
      where c.id = any(v_ids) and a.submitted_at is not null group by c.code, q.topic
      order by 3 limit 30) t), '[]'::jsonb),
    'staff', coalesce((select jsonb_agg(to_jsonb(z) order by z.department, z.name) from (
      select d.name as department, coalesce(p.display_name, 'Member') as name,
        case when d.head_id = l.profile_id then 'Head of department' else 'Lecturer' end as role
      from department_lecturers l join departments d on d.id = l.department_id join profiles p on p.id = l.profile_id
      where d.institution_id = p_institution and public.dept_can_manage(d.id)) z), '[]'::jsonb));
end; $$ language plpgsql security definer set search_path = public;

revoke all on function public.submit_work(uuid, text), public.institution_report(uuid) from public, anon;
grant execute on function public.submit_work(uuid, text), public.institution_report(uuid) to authenticated;

notify pgrst, 'reload schema';
select 'ok' as reports_and_notices;
