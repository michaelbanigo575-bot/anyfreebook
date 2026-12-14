-- 046_cbt.sql — CBT practice tests. Safe to re-run.
-- The browser never reads these tables: only the server, through the functions below.
begin;

create table if not exists public.cbt_questions (
  id bigint generated always as identity primary key,
  subject text not null,
  level smallint not null check (level between 1 and 3),
  topic text not null default '',
  question text not null check (length(question) between 8 and 1200),
  options jsonb not null check (jsonb_typeof(options) = 'array' and jsonb_array_length(options) = 4),
  answer smallint not null check (answer between 0 and 3),
  explanation text not null default '',
  status text not null default 'live' check (status in ('draft', 'live', 'hidden')),
  created_at timestamptz not null default now()
);
-- the same wording with the same options cannot be stored twice
create unique index if not exists cbt_questions_same on public.cbt_questions
  (subject, md5(lower(regexp_replace(question, '\s+', ' ', 'g')) || options::text));
create index if not exists cbt_questions_pick on public.cbt_questions (subject, level) where status = 'live';

create table if not exists public.cbt_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  level smallint not null,
  minutes int not null,
  subjects text[] not null,
  items jsonb not null,               -- [{ "id": 1, "perm": [2,0,3,1] }]
  started_at timestamptz not null default now(),
  deadline timestamptz,               -- null = no time limit
  submitted_at timestamptz,
  result jsonb
);
create index if not exists cbt_attempts_user on public.cbt_attempts (user_id, started_at desc);

create table if not exists public.cbt_seen (
  user_id uuid not null references public.profiles(id) on delete cascade,
  question_id bigint not null references public.cbt_questions(id) on delete cascade,
  seen_at timestamptz not null default now(),
  correct boolean not null default false,
  primary key (user_id, question_id)
);

create table if not exists public.cbt_reports (
  question_id bigint not null references public.cbt_questions(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (question_id, user_id)
);

alter table public.cbt_questions enable row level security;
alter table public.cbt_attempts enable row level security;
alter table public.cbt_seen enable row level security;
alter table public.cbt_reports enable row level security;
revoke all on public.cbt_questions, public.cbt_attempts, public.cbt_seen, public.cbt_reports from anon, authenticated;

-- How many live questions each subject has at each level.
create or replace function public.cbt_bank()
returns table (subject text, level smallint, n bigint)
language sql stable security definer set search_path = public as $$
  select subject, level, count(*) from cbt_questions where status = 'live' group by 1, 2;
$$;

create or replace function public.cbt_start(p_user uuid, p_subjects text[], p_level int, p_minutes int, p_timed boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_count int := coalesce(array_length(p_subjects, 1), 0);
  v_total int; v_left int; v_weight numeric; v_want int; v_n int := 0; i int;
  v_items jsonb := '[]'; v_questions jsonb := '[]';
  q record; v_perm int[];
  v_id uuid; v_deadline timestamptz;
begin
  if v_count < 1 or v_count > 4 or (select count(distinct s) from unnest(p_subjects) s) <> v_count
     or p_level not between 1 and 3 or p_minutes not between 10 and 180 then
    raise exception 'cbt:bad-request';
  end if;
  perform pg_advisory_xact_lock(hashtext('cbt:' || p_user::text));
  if (select count(*) from cbt_attempts where user_id = p_user and started_at > now() - interval '1 day') >= 20 then
    raise exception 'cbt:daily-limit';
  end if;

  -- pace by level: Easy 60s, Medium 40s, Hard 30s a question
  v_total := least(180, p_minutes * 60 / (case p_level when 1 then 60 when 2 then 40 else 30 end));
  v_left := v_total;
  -- in a set of four, English carries 60 questions to the others' 40
  v_weight := v_count + case when v_count = 4 and 'English' = any(p_subjects) then 0.5 else 0 end;

  for i in 1 .. v_count loop
    v_want := case when i = v_count then v_left
      else round(v_total * (case when v_count = 4 and p_subjects[i] = 'English' then 1.5 else 1 end) / v_weight) end;
    v_left := v_left - v_want;
    v_n := 0;
    -- Never seen first, then ones missed before, then the longest ago. The pick is drawn at random from
    -- twice as many as needed, and then mixed, so a repeat never replays an earlier test.
    for q in
      select x.id, x.subject, x.question, x.options from (
        select pool.id, pool.subject, pool.question, pool.options from (
          select c.id, c.subject, c.question, c.options, (s.question_id is not null) as old
          from cbt_questions c
          left join cbt_seen s on s.question_id = c.id and s.user_id = p_user
          where c.status = 'live' and c.subject = p_subjects[i] and c.level = p_level
          order by (s.question_id is not null), coalesce(s.correct, false), s.seen_at, random()
          limit v_want * 2
        ) pool
        order by pool.old, random()
        limit v_want
      ) x
      order by random()
    loop
      select array_agg(g order by random()) into v_perm from generate_series(0, 3) g;
      v_items := v_items || jsonb_build_object('id', q.id, 'perm', to_jsonb(v_perm));
      v_questions := v_questions || jsonb_build_object('id', q.id, 'subject', q.subject, 'question', q.question,
        'options', (select jsonb_agg(q.options -> p.o order by p.n) from unnest(v_perm) with ordinality as p(o, n)));
      v_n := v_n + 1;
    end loop;
    if v_n = 0 then raise exception 'cbt:no-questions'; end if;
  end loop;

  if p_timed then v_deadline := now() + make_interval(mins => p_minutes); end if;
  insert into cbt_attempts (user_id, level, minutes, subjects, items, deadline)
    values (p_user, p_level, p_minutes, p_subjects, v_items, v_deadline) returning id into v_id;
  insert into cbt_seen (user_id, question_id)
    select p_user, (e ->> 'id')::bigint from jsonb_array_elements(v_items) e
    on conflict (user_id, question_id) do update set seen_at = now();

  return jsonb_build_object('id', v_id, 'timed', p_timed,
    'seconds', case when p_timed then p_minutes * 60 end, 'questions', v_questions);
end $$;

-- Marks a test once. Sending it again (poor network) returns the same result.
-- p_answers: { "<question id>": <position picked, 0-3> }
create or replace function public.cbt_submit(p_user uuid, p_attempt uuid, p_answers jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  a cbt_attempts; e jsonb; q cbt_questions; v_items jsonb := '[]'; v_result jsonb;
  v_perm int[]; v_picked int; v_key int; v_ok boolean;
begin
  select * into a from cbt_attempts where id = p_attempt and user_id = p_user for update;
  if not found then raise exception 'cbt:not-found'; end if;
  if a.submitted_at is not null then return a.result; end if;

  for e in select value from jsonb_array_elements(a.items) loop
    select * into q from cbt_questions where id = (e ->> 'id')::bigint;
    if not found then continue; end if;
    select array_agg(value::int order by ord) into v_perm from jsonb_array_elements_text(e -> 'perm') with ordinality as t(value, ord);
    v_picked := case when (p_answers ->> q.id::text) ~ '^[0-3]$' then (p_answers ->> q.id::text)::int end;
    v_key := array_position(v_perm, q.answer::int) - 1;
    v_ok := v_picked is not distinct from v_key;
    v_items := v_items || jsonb_build_object('id', q.id, 'subject', q.subject, 'topic', q.topic, 'question', q.question,
      'options', (select jsonb_agg(q.options -> p.o order by p.n) from unnest(v_perm) with ordinality as p(o, n)),
      'picked', v_picked, 'answer', v_key, 'explanation', q.explanation);
    update cbt_seen set correct = v_ok, seen_at = now() where user_id = p_user and question_id = q.id;
  end loop;

  v_result := jsonb_build_object(
    'level', a.level, 'minutes', a.minutes,
    'late', a.deadline is not null and now() > a.deadline + interval '60 seconds',
    'seconds_used', least(floor(extract(epoch from now() - a.started_at)), a.minutes * 60 * 10)::int,
    'items', v_items);
  update cbt_attempts set submitted_at = now(), result = v_result where id = a.id;
  return v_result;
end $$;

-- "Report this question": three different people hide it until it is checked.
create or replace function public.cbt_report(p_user uuid, p_question bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  -- only for a question this person has actually been given
  if not exists (select 1 from cbt_seen where user_id = p_user and question_id = p_question) then return; end if;
  insert into cbt_reports (question_id, user_id) values (p_question, p_user) on conflict do nothing;
  if (select count(*) from cbt_reports where question_id = p_question) >= 3 then
    update cbt_questions set status = 'hidden' where id = p_question;
  end if;
end $$;

revoke all on function public.cbt_bank(), public.cbt_start(uuid, text[], int, int, boolean),
  public.cbt_submit(uuid, uuid, jsonb), public.cbt_report(uuid, bigint) from public, anon, authenticated;
grant execute on function public.cbt_bank(), public.cbt_start(uuid, text[], int, int, boolean),
  public.cbt_submit(uuid, uuid, jsonb), public.cbt_report(uuid, bigint) to service_role;

commit;
