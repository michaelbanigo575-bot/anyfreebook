-- 055: authors follow up their readers (messages, reading with deadlines, private notes, quizzes and scores).
-- Needs 054. Readers can mute an author. Safe to run more than once.

alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in ('live_class', 'new_publication', 'new_post', 'welcome', 'author_message', 'assignment'));

create table if not exists public.reader_mutes (
  reader_id uuid not null references public.profiles(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (reader_id, author_id));
create table if not exists public.author_messages (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles(id) on delete cascade,
  reader_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 500),
  created_at timestamptz not null default now());
create index if not exists idx_author_messages on public.author_messages(reader_id, created_at desc);
create table if not exists public.reader_notes (
  author_id uuid not null references public.profiles(id) on delete cascade,
  reader_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(body) <= 2000),
  updated_at timestamptz not null default now(),
  primary key (author_id, reader_id));
create table if not exists public.assignments (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles(id) on delete cascade,
  publication_id uuid not null references public.publications(id) on delete cascade,
  due_on date not null,
  created_at timestamptz not null default now());
create table if not exists public.assignment_readers (
  assignment_id uuid not null references public.assignments(id) on delete cascade,
  reader_id uuid not null references public.profiles(id) on delete cascade,
  primary key (assignment_id, reader_id));
-- questions hold the answers, so only the author can read the table; readers go through quiz_get
create table if not exists public.author_quizzes (
  publication_id uuid primary key references public.publications(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  questions jsonb not null check (jsonb_typeof(questions) = 'array' and jsonb_array_length(questions) between 1 and 20),
  updated_at timestamptz not null default now());
create table if not exists public.quiz_attempts (
  id uuid primary key default gen_random_uuid(),
  publication_id uuid not null references public.publications(id) on delete cascade,
  reader_id uuid not null references public.profiles(id) on delete cascade,
  score int not null, total int not null, by_topic jsonb not null,
  created_at timestamptz not null default now());
create index if not exists idx_quiz_attempts on public.quiz_attempts(publication_id, reader_id, created_at);

alter table public.reader_mutes enable row level security;
alter table public.author_messages enable row level security;
alter table public.reader_notes enable row level security;
alter table public.assignments enable row level security;
alter table public.assignment_readers enable row level security;
alter table public.author_quizzes enable row level security;
alter table public.quiz_attempts enable row level security;

drop policy if exists "own mutes" on public.reader_mutes;
create policy "own mutes" on public.reader_mutes for all using (auth.uid() = reader_id) with check (auth.uid() = reader_id);
drop policy if exists "own messages" on public.author_messages;
create policy "own messages" on public.author_messages for select using (auth.uid() in (reader_id, author_id));
drop policy if exists "own notes" on public.reader_notes;
create policy "own notes" on public.reader_notes for all using (auth.uid() = author_id) with check (auth.uid() = author_id);
drop policy if exists "own quiz" on public.author_quizzes;
create policy "own quiz" on public.author_quizzes for all using (auth.uid() = author_id)
  with check (auth.uid() = author_id and exists (select 1 from public.publications p where p.id = publication_id and p.author_id = auth.uid()));
drop policy if exists "own attempts" on public.quiz_attempts;
create policy "own attempts" on public.quiz_attempts for select using (auth.uid() = reader_id);
-- assignments are read and written only through the functions below

-- Readers can report a message, like other content.
alter table public.content_reports drop constraint if exists content_reports_kind_check;
alter table public.content_reports add constraint content_reports_kind_check
  check (kind in ('post', 'publication', 'comment', 'class', 'author_message'));

-- The caller's readers out of the ones asked for, without those who muted or blocked them.
create or replace function public.author_may_reach(p_readers uuid[])
returns setof uuid language sql stable security definer set search_path = public as $$
  select r.reader_id from author_reader_list(null) r
  where r.reader_id = any(p_readers)
    and not exists (select 1 from reader_mutes m where m.reader_id = r.reader_id and m.author_id = auth.uid())
    and not exists (select 1 from chat_blocks b where b.blocker_id = r.reader_id and b.blocked_id = auth.uid())
$$;

create or replace function public.author_send(p_readers uuid[], p_body text)
returns int language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); msg text := btrim(coalesce(p_body, '')); who text; n int;
begin
  if me is null or char_length(msg) not between 1 and 500 then raise exception 'readers:unavailable'; end if;
  if (select count(*) from author_messages where author_id = me and created_at > now() - interval '1 day')
     + coalesce(array_length(p_readers, 1), 0) > 500 then raise exception 'readers:daily-limit'; end if;
  select coalesce(display_name::text, creator_handle::text, 'An author you read') into who from profiles where id = me;
  with sent as (
    insert into author_messages (author_id, reader_id, body) select me, x, msg from author_may_reach(p_readers) x
    returning reader_id
  )
  insert into notifications (user_id, actor_id, type, title, link)
  select reader_id, me, 'author_message', left(who || ': ' || msg, 200), '/from-authors' from sent;
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function public.author_assign(p_publication uuid, p_readers uuid[], p_due date)
returns int language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); w record; who text; a uuid; n int;
begin
  select title, slug into w from publications where id = p_publication and author_id = me and status = 'published';
  if me is null or not found or p_due is null or p_due < current_date then raise exception 'readers:unavailable'; end if;
  if (select count(*) from assignments where author_id = me and created_at > now() - interval '1 day') >= 20 then
    raise exception 'readers:daily-limit'; end if;
  select coalesce(display_name::text, creator_handle::text, 'An author you read') into who from profiles where id = me;
  insert into assignments (author_id, publication_id, due_on) values (me, p_publication, p_due) returning id into a;
  insert into assignment_readers select a, x from author_may_reach(p_readers) x;
  insert into notifications (user_id, actor_id, type, title, link)
  select reader_id, me, 'assignment', left(who || ' set reading for ' || to_char(p_due, 'FMDD Mon') || ': ' || w.title, 200), '/read/' || w.slug
  from assignment_readers where assignment_id = a;
  get diagnostics n = row_count;
  return n;
end $$;

-- "Done" means the reader has got to 90% of the work.
create or replace function public.author_assignments()
returns table (id uuid, title text, due_on date, readers bigint, done bigint, waiting uuid[])
language sql stable security definer set search_path = public as $$
  select a.id, p.title::text, a.due_on, count(ar.reader_id), count(ar.reader_id) filter (where d.ok),
         coalesce(array_agg(ar.reader_id) filter (where ar.reader_id is not null and not d.ok), '{}')
  from assignments a
  join publications p on p.id = a.publication_id
  left join assignment_readers ar on ar.assignment_id = a.id
  left join lateral (select exists (select 1 from publication_reads r where r.publication_id = a.publication_id
    and r.reader_id = ar.reader_id and r.shared and r.scroll_pct >= 90) as ok) d on true
  where a.author_id = auth.uid()
  group by a.id, p.title, a.due_on
  order by a.created_at desc limit 30
$$;

-- What a reader has been sent, and the reading set for them.
drop function if exists public.my_from_authors();
create function public.my_from_authors()
returns table (id uuid, kind text, author_id uuid, author text, body text, link text, due_on date, done boolean, muted boolean, at timestamptz)
language sql stable security definer set search_path = public as $$
  select x.id, x.kind, x.author_id, coalesce(pr.display_name::text, pr.creator_handle::text, 'Author'), x.body, x.link, x.due_on, x.done,
         exists (select 1 from reader_mutes m where m.reader_id = auth.uid() and m.author_id = x.author_id), x.at
  from (
    select id, 'message' as kind, author_id, body, null::text as link, null::date as due_on, null::boolean as done, created_at as at
    from author_messages where reader_id = auth.uid()
    union all
    select a.id, 'reading', a.author_id, p.title::text, '/read/' || p.slug, a.due_on,
      exists (select 1 from publication_reads r where r.publication_id = p.id and r.reader_id = auth.uid() and r.shared and r.scroll_pct >= 90),
      a.created_at
    from assignment_readers ar join assignments a on a.id = ar.assignment_id join publications p on p.id = a.publication_id
    where ar.reader_id = auth.uid()
  ) x join profiles pr on pr.id = x.author_id
  -- nothing from someone blocked, and no message this reader has reported
  where not exists (select 1 from chat_blocks b where b.blocker_id = auth.uid() and b.blocked_id = x.author_id)
    and not exists (select 1 from content_reports cr where cr.reporter_id = auth.uid() and cr.kind = 'author_message' and cr.ref_id = x.id)
  order by x.at desc limit 100
$$;

create or replace function public.quiz_get(p_publication uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_agg(jsonb_build_object('question', q->>'question', 'options', q->'options') order by n)
  from author_quizzes z join publications p on p.id = z.publication_id and p.status = 'published',
       jsonb_array_elements(z.questions) with ordinality as t(q, n)
  where z.publication_id = p_publication
$$;

create or replace function public.quiz_submit(p_publication uuid, p_answers int[])
returns jsonb language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); qs jsonb; q jsonb; i int := 0; ok boolean; s int := 0; t text; topics jsonb := '{}'; marks jsonb := '[]';
begin
  if me is null then raise exception 'readers:unavailable'; end if;
  select z.questions into qs from author_quizzes z join publications p on p.id = z.publication_id and p.status = 'published'
    where z.publication_id = p_publication;
  if qs is null then raise exception 'readers:unavailable'; end if;
  if (select count(*) from quiz_attempts where publication_id = p_publication and reader_id = me and created_at > now() - interval '1 day') >= 5 then
    raise exception 'readers:daily-limit'; end if;
  for q in select value from jsonb_array_elements(qs) loop
    i := i + 1;
    ok := coalesce(p_answers[i] = (q->>'answer')::int, false);
    t := coalesce(nullif(btrim(q->>'topic'), ''), 'General');
    topics := jsonb_set(topics, array[t], jsonb_build_array(
      coalesce((topics->t->>0)::int, 0) + ok::int, coalesce((topics->t->>1)::int, 0) + 1));
    s := s + ok::int;
    marks := marks || to_jsonb(ok);
  end loop;
  insert into quiz_attempts (publication_id, reader_id, score, total, by_topic) values (p_publication, me, s, i, topics);
  return jsonb_build_object('score', s, 'total', i, 'marks', marks);
end $$;

-- First and latest score per reader, across the caller's works or one of them.
create or replace function public.author_scores(p_publication uuid default null)
returns table (reader_id uuid, first_pct int, latest_pct int)
language sql stable security definer set search_path = public as $$
  with a as (
    select q.reader_id, q.publication_id, q.score * 100.0 / q.total as pct,
      row_number() over (partition by q.reader_id, q.publication_id order by q.created_at) as first_n,
      row_number() over (partition by q.reader_id, q.publication_id order by q.created_at desc) as last_n
    from quiz_attempts q join publications p on p.id = q.publication_id
    where p.author_id = auth.uid() and (p_publication is null or p.id = p_publication)
  )
  select reader_id, round(avg(pct) filter (where first_n = 1))::int, round(avg(pct) filter (where last_n = 1))::int
  from a group by reader_id
$$;

-- One reader's strengths: right answers per topic in their latest try at each of the caller's quizzes.
create or replace function public.author_reader_topics(p_reader uuid)
returns table (topic text, correct bigint, total bigint)
language sql stable security definer set search_path = public as $$
  select t.key, sum((t.value->>0)::int), sum((t.value->>1)::int)
  from (
    select distinct on (q.publication_id) q.by_topic
    from quiz_attempts q join publications p on p.id = q.publication_id
    where p.author_id = auth.uid() and q.reader_id = p_reader
    order by q.publication_id, q.created_at desc
  ) l, jsonb_each(l.by_topic) t
  group by t.key order by 2.0 * sum((t.value->>0)::int) / greatest(sum((t.value->>1)::int), 1) desc
$$;

revoke execute on function public.author_may_reach(uuid[]) from public, anon, authenticated;
revoke execute on function public.author_send(uuid[], text), public.author_assign(uuid, uuid[], date), public.author_assignments(),
  public.my_from_authors(), public.quiz_submit(uuid, int[]), public.author_scores(uuid), public.author_reader_topics(uuid) from public, anon;
grant execute on function public.author_send(uuid[], text), public.author_assign(uuid, uuid[], date), public.author_assignments(),
  public.my_from_authors(), public.quiz_submit(uuid, int[]), public.author_scores(uuid), public.author_reader_topics(uuid) to authenticated;
grant execute on function public.quiz_get(uuid) to anon, authenticated;

notify pgrst, 'reload schema';
