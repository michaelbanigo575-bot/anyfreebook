-- 058: mock exams. Run after 057. Safe to run twice.
-- Students never read the question table: everything they see comes from the functions below.

create table if not exists public.course_materials (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 160),
  body text not null check (char_length(body) between 100 and 400000),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists idx_course_materials_course on public.course_materials(course_id);

create table if not exists public.mock_exams (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  title text not null check (char_length(title) between 2 and 120),
  per_student int not null default 20 check (per_student between 1 and 100),
  minutes int not null default 30 check (minutes between 1 and 240),
  attempts int not null default 1 check (attempts between 1 and 10),
  status text not null default 'draft' check (status in ('draft', 'open', 'closed')),
  created_at timestamptz not null default now()
);
create index if not exists idx_mock_exams_course on public.mock_exams(course_id);

create table if not exists public.exam_questions (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references public.mock_exams(id) on delete cascade,
  question text not null check (char_length(question) between 5 and 1000),
  options jsonb not null check (jsonb_typeof(options) = 'array' and jsonb_array_length(options) between 2 and 6),
  answer int not null check (answer >= 0),
  topic text not null default 'General',
  difficulty text not null default 'medium' check (difficulty in ('easy', 'medium', 'hard')),
  source text,
  explanation text,
  status text not null default 'draft' check (status in ('draft', 'approved', 'removed')),
  created_at timestamptz not null default now(),
  check (answer < jsonb_array_length(options))
);
create index if not exists idx_exam_questions_exam on public.exam_questions(exam_id, status);

create table if not exists public.exam_attempts (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references public.mock_exams(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  started_at timestamptz not null default now(),
  deadline timestamptz not null,
  submitted_at timestamptz,
  score int,
  total int not null
);
create index if not exists idx_exam_attempts_exam on public.exam_attempts(exam_id, student_id);

create table if not exists public.exam_attempt_items (
  attempt_id uuid not null references public.exam_attempts(id) on delete cascade,
  position int not null,
  question_id uuid not null references public.exam_questions(id) on delete cascade,
  option_order int[] not null,
  chosen int,            -- index into the original options; -1 means skipped
  reported boolean not null default false,
  primary key (attempt_id, position)
);

alter table public.course_materials enable row level security;
alter table public.mock_exams enable row level security;
alter table public.exam_questions enable row level security;
alter table public.exam_attempts enable row level security;
alter table public.exam_attempt_items enable row level security;

create or replace function public.course_is_active_student(p_course uuid) returns boolean as $$
  select exists (select 1 from course_students where course_id = p_course and profile_id = auth.uid() and status = 'active');
$$ language sql stable security definer set search_path = public;

create or replace function public.exam_can_teach(p_exam uuid) returns boolean as $$
  select exists (select 1 from mock_exams e where e.id = p_exam and public.course_can_teach(e.course_id));
$$ language sql stable security definer set search_path = public;

drop policy if exists "materials teach" on public.course_materials;
create policy "materials teach" on public.course_materials for all
  using (public.course_can_teach(course_id)) with check (public.course_can_teach(course_id));

drop policy if exists "exams teach" on public.mock_exams;
create policy "exams teach" on public.mock_exams for all
  using (public.course_can_teach(course_id)) with check (public.course_can_teach(course_id));
drop policy if exists "exams students read" on public.mock_exams;
create policy "exams students read" on public.mock_exams for select
  using (status <> 'draft' and public.course_is_active_student(course_id));

drop policy if exists "questions teach" on public.exam_questions;
create policy "questions teach" on public.exam_questions for all
  using (public.exam_can_teach(exam_id)) with check (public.exam_can_teach(exam_id));
-- exam_attempts and exam_attempt_items have no policies: only the functions below touch them.

-- An exam opens only with enough approved questions.
create or replace function public.guard_exam_open() returns trigger as $$
begin
  if new.status = 'open' and (select count(*) from exam_questions where exam_id = new.id and status = 'approved') < new.per_student then
    raise exception 'Approve at least % questions first', new.per_student;
  end if;
  return new;
end; $$ language plpgsql security definer set search_path = public;
drop trigger if exists trg_guard_exam_open on public.mock_exams;
create trigger trg_guard_exam_open before insert or update on public.mock_exams
  for each row execute procedure public.guard_exam_open();

-- Marks an attempt once it is finished or out of time.
create or replace function public.exam_close_attempt(p_attempt uuid) returns void as $$
  update exam_attempts a set submitted_at = least(now(), a.deadline),
    score = (select count(*) from exam_attempt_items i join exam_questions q on q.id = i.question_id
             where i.attempt_id = a.id and i.chosen = q.answer)
  where a.id = p_attempt and a.submitted_at is null;
$$ language sql security definer set search_path = public;

-- Starts an attempt, or carries on with the unfinished one. Each student gets their own draw,
-- in the same mix of difficulty and topics, with options in their own order.
create or replace function public.start_exam(p_exam uuid) returns uuid as $$
declare e mock_exams%rowtype; v_id uuid; v_used int; v_total int;
begin
  select * into e from mock_exams where id = p_exam;
  if not found or e.status <> 'open' or not public.course_is_active_student(e.course_id) then
    raise exception 'This exam is not open to you';
  end if;
  perform pg_advisory_xact_lock(hashtext(p_exam::text || auth.uid()::text));
  for v_id in select id from exam_attempts where exam_id = p_exam and student_id = auth.uid() and submitted_at is null and deadline < now() loop
    perform public.exam_close_attempt(v_id);
  end loop;
  select id into v_id from exam_attempts where exam_id = p_exam and student_id = auth.uid() and submitted_at is null;
  if v_id is not null then return v_id; end if;
  select count(*) into v_used from exam_attempts where exam_id = p_exam and student_id = auth.uid();
  if v_used >= e.attempts then raise exception 'You have used all your attempts'; end if;
  select least(e.per_student, count(*)) into v_total from exam_questions where exam_id = p_exam and status = 'approved';
  if v_total = 0 then raise exception 'This exam has no questions'; end if;

  insert into exam_attempts (exam_id, student_id, deadline, total)
  values (p_exam, auth.uid(), now() + make_interval(mins => e.minutes), v_total) returning id into v_id;

  insert into exam_attempt_items (attempt_id, position, question_id, option_order)
  select v_id, row_number() over (order by random()), picked.id,
         array(select g from generate_series(0, jsonb_array_length(picked.options) - 1) g order by random())
  from (
    select ranked.id, ranked.options from (
      select q.id, q.options,
             (row_number() over (partition by q.difficulty, q.topic order by random()) - random())
             / count(*) over (partition by q.difficulty, q.topic) as turn
      from exam_questions q where q.exam_id = p_exam and q.status = 'approved'
    ) ranked order by ranked.turn limit v_total
  ) picked;
  return v_id;
end; $$ language plpgsql security definer set search_path = public;

-- The one question the student is on, or done = true. Never sends the answer.
create or replace function public.exam_current(p_attempt uuid) returns jsonb as $$
declare a exam_attempts%rowtype; i record;
begin
  select * into a from exam_attempts where id = p_attempt and student_id = auth.uid();
  if not found then raise exception 'Not your exam'; end if;
  if a.submitted_at is null and a.deadline < now() then
    perform public.exam_close_attempt(a.id);
    return jsonb_build_object('done', true);
  end if;
  if a.submitted_at is not null then return jsonb_build_object('done', true); end if;
  select it.position, it.option_order, q.question, q.options into i
  from exam_attempt_items it join exam_questions q on q.id = it.question_id
  where it.attempt_id = a.id and it.chosen is null order by it.position limit 1;
  if not found then
    perform public.exam_close_attempt(a.id);
    return jsonb_build_object('done', true);
  end if;
  return jsonb_build_object('done', false, 'position', i.position, 'total', a.total,
    'seconds_left', greatest(0, floor(extract(epoch from a.deadline - now())))::int,
    'question', i.question,
    'options', (select jsonb_agg(i.options -> o.v order by o.n) from unnest(i.option_order) with ordinality o(v, n)));
end; $$ language plpgsql security definer set search_path = public;

-- p_choice is the place on the student's own screen; -1 skips. No going back.
create or replace function public.exam_answer(p_attempt uuid, p_position int, p_choice int) returns jsonb as $$
begin
  if not exists (select 1 from exam_attempts where id = p_attempt and student_id = auth.uid()) then
    raise exception 'Not your exam';
  end if;
  update exam_attempt_items it set chosen = case when p_choice < 0 then -1 else coalesce(it.option_order[p_choice + 1], -1) end
  from exam_attempts a
  where a.id = it.attempt_id and it.attempt_id = p_attempt and it.position = p_position and it.chosen is null
    and a.submitted_at is null and a.deadline + interval '5 seconds' >= now();
  return public.exam_current(p_attempt);
end; $$ language plpgsql security definer set search_path = public;

-- After finishing: the score, and what to revise.
create or replace function public.exam_review(p_attempt uuid) returns jsonb as $$
declare a exam_attempts%rowtype;
begin
  select * into a from exam_attempts where id = p_attempt and student_id = auth.uid();
  if not found or a.submitted_at is null then raise exception 'Finish the exam first'; end if;
  return jsonb_build_object('score', a.score, 'total', a.total, 'items', (
    select jsonb_agg(jsonb_build_object('position', it.position, 'question', q.question, 'topic', q.topic,
             'correct', coalesce(it.chosen = q.answer, false), 'right', q.options ->> q.answer,
             'explanation', q.explanation, 'source', q.source, 'reported', it.reported) order by it.position)
    from exam_attempt_items it join exam_questions q on q.id = it.question_id where it.attempt_id = a.id));
end; $$ language plpgsql security definer set search_path = public;

create or replace function public.exam_report_question(p_attempt uuid, p_position int) returns void as $$
  update exam_attempt_items it set reported = true from exam_attempts a
  where a.id = it.attempt_id and a.id = p_attempt and a.student_id = auth.uid()
    and a.submitted_at is not null and it.position = p_position;
$$ language sql security definer set search_path = public;

create or replace function public.my_exam_attempts(p_course uuid)
returns table (attempt_id uuid, exam_id uuid, score int, total int, finished boolean) as $$
  select a.id, a.exam_id, a.score, a.total, a.submitted_at is not null or a.deadline < now()
  from exam_attempts a join mock_exams e on e.id = a.exam_id
  where e.course_id = p_course and a.student_id = auth.uid() order by a.started_at;
$$ language sql stable security definer set search_path = public;

-- For the lecturer: each student's best score, weak topics, and reported questions.
create or replace function public.exam_results(p_exam uuid) returns jsonb as $$
declare v_id uuid;
begin
  if not public.exam_can_teach(p_exam) then raise exception 'Not allowed'; end if;
  for v_id in select id from exam_attempts where exam_id = p_exam and submitted_at is null and deadline < now() loop
    perform public.exam_close_attempt(v_id);
  end loop;
  return jsonb_build_object(
    'students', coalesce((select jsonb_agg(to_jsonb(s) order by s.percent) from (
        select cs.full_name as name, cs.matric, max(round(100.0 * a.score / a.total))::int as percent, count(a.id)::int as attempts
        from mock_exams e
        join course_students cs on cs.course_id = e.course_id and cs.status = 'active'
        left join exam_attempts a on a.exam_id = e.id and a.student_id = cs.profile_id and a.submitted_at is not null
        where e.id = p_exam group by cs.profile_id, cs.full_name, cs.matric) s), '[]'::jsonb),
    'topics', coalesce((select jsonb_agg(to_jsonb(t) order by t.percent) from (
        select q.topic, round(100.0 * count(*) filter (where it.chosen = q.answer) / count(*))::int as percent, count(*)::int as answered
        from exam_attempt_items it join exam_attempts a on a.id = it.attempt_id join exam_questions q on q.id = it.question_id
        where a.exam_id = p_exam and a.submitted_at is not null group by q.topic) t), '[]'::jsonb),
    'reported', coalesce((select jsonb_agg(distinct it.question_id) from exam_attempt_items it
        join exam_attempts a on a.id = it.attempt_id where a.exam_id = p_exam and it.reported), '[]'::jsonb));
end; $$ language plpgsql security definer set search_path = public;

revoke all on function public.exam_close_attempt(uuid) from public, anon, authenticated;
revoke all on function public.start_exam(uuid), public.exam_current(uuid), public.exam_answer(uuid, int, int),
  public.exam_review(uuid), public.exam_report_question(uuid, int), public.my_exam_attempts(uuid), public.exam_results(uuid) from public, anon;
grant execute on function public.start_exam(uuid), public.exam_current(uuid), public.exam_answer(uuid, int, int),
  public.exam_review(uuid), public.exam_report_question(uuid, int), public.my_exam_attempts(uuid), public.exam_results(uuid) to authenticated;

notify pgrst, 'reload schema';
select 'ok' as mock_exams;
