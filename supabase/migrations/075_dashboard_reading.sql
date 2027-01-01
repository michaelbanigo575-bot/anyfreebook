-- 075: reading figures for the institution dashboard, and the on/off switches. Run after 074.
-- Safe to run twice. Both switches start off, so nothing changes on screen.

-- ------------------------------------------------------------ switches (only the server key may flip them)
create table if not exists public.feature_switches (key text primary key, is_on boolean not null default false);
insert into public.feature_switches (key) values ('institution_dashboard'), ('reading_clock') on conflict do nothing;
alter table public.feature_switches enable row level security;
drop policy if exists "switches are public" on public.feature_switches;
create policy "switches are public" on public.feature_switches for select using (true);
revoke insert, update, delete on public.feature_switches from anon, authenticated;

-- ------------------------------------------------------------ keep read hours after the daily limit
create or replace function public.reading_ping(p_slug text, p_page int, p_pages int) returns jsonb as $$
declare me uuid := auth.uid(); w publications%rowtype; c reading_clock%rowtype;
  v_add int := 0; v_turn smallint; v_need int; v_done int; v_secs int; v_inst uuid;
begin
  if me is null then return null; end if;
  select * into w from publications where slug = p_slug and status = 'published';
  if not found or w.author_id = me or p_page is null or p_page < 1 or coalesce(p_pages, 0) < 1 or p_page > least(p_pages, 5000) then return null; end if;
  perform pg_advisory_xact_lock(hashtext('read' || me::text));
  select * into c from reading_clock where reader_id = me;
  if found and c.publication_id = w.id and now() - c.last_ping < interval '60 seconds' then
    v_add := least(floor(extract(epoch from now() - c.last_ping))::int, 15);
  end if;
  insert into reading_clock values (me, w.id, now())
  on conflict (reader_id) do update set publication_id = excluded.publication_id, last_ping = excluded.last_ping;

  -- the longest length anyone has reported is used, so nobody can shrink a book
  if least(p_pages, 5000) > w.page_count then
    w.page_count := least(p_pages, 5000);
    update publications set page_count = w.page_count where id = w.id;
  end if;

  select count(*) + 1 into v_turn from verified_reads where reader_id = me and publication_id = w.id and day = current_date;
  -- time is kept even after the day's two verified reads (as turn 3), so read hours stay true
  insert into page_reads as r (reader_id, publication_id, turn, page, seconds) values (me, w.id, least(v_turn, 3), p_page, v_add)
  on conflict (reader_id, publication_id, day, turn, page) do update set seconds = r.seconds + excluded.seconds;
  if v_turn > 2 then return jsonb_build_object('today', 2); end if;

  v_need := greatest(1, ceil(w.page_count * 0.3)::int);
  select count(*) filter (where seconds >= 20), coalesce(sum(seconds), 0) into v_done, v_secs
    from page_reads where reader_id = me and publication_id = w.id and day = current_date and turn = v_turn;

  if v_done >= v_need and v_secs >= 60 then
    -- school pot when the reader studies at a verified institution the author teaches at
    select d.institution_id into v_inst
      from course_students s join courses co on co.id = s.course_id
      join departments d on d.id = co.department_id join institutions i on i.id = d.institution_id
      where s.profile_id = me and s.status = 'active' and i.verified and public.teaches_at(w.author_id, i.id)
      order by exists (select 1 from course_books b where b.course_id = co.id and b.publication_id = w.id) desc, s.joined_at
      limit 1;
    insert into verified_reads (reader_id, publication_id, author_id, turn, pot, institution_id)
    values (me, w.id, w.author_id, v_turn, case when v_inst is null then 'public' else 'school' end, v_inst)
    on conflict do nothing;
    return jsonb_build_object('today', v_turn, 'verified', true);
  end if;
  return jsonb_build_object('today', v_turn - 1, 'pages', v_done, 'need', v_need);
end; $$ language plpgsql security definer set search_path = public;
revoke all on function public.reading_ping(text, int, int) from public, anon;
grant execute on function public.reading_ping(text, int, int) to authenticated;

-- ------------------------------------------------------------ dashboard figures
create index if not exists idx_page_reads_work on public.page_reads(publication_id, reader_id);

-- Course books only, and only from the day the student joined the course. An institution admin sees
-- every course, a head sees their department, a lecturer their own courses.
create or replace function public.institution_insights(p_institution uuid, p_days int default 7) returns jsonb as $$
declare v_since date := current_date - (least(greatest(coalesce(p_days, 7), 1), 370) - 1); out jsonb;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  with mine as (
    select c.id, c.code, c.title, c.lecturer_id, c.department_id from courses c
      join departments d on d.id = c.department_id
     where d.institution_id = p_institution and public.course_can_teach(c.id)
  ), books as (
    select b.course_id, p.id as publication_id, p.page_count from course_books b
      join publications p on p.id = b.publication_id where b.course_id in (select id from mine)
  ), enrolled as (
    select s.course_id, s.profile_id, s.full_name, s.matric, s.joined_at::date as joined
      from course_students s where s.status = 'active' and s.course_id in (select id from mine)
  ), reads as (
    select e.course_id, e.profile_id, b.publication_id, b.page_count, r.day, r.page, r.seconds
      from enrolled e join books b on b.course_id = e.course_id
      join page_reads r on r.reader_id = e.profile_id and r.publication_id = b.publication_id and r.day >= e.joined
  ), pages as (
    select course_id, profile_id, publication_id, page_count, page from reads
     group by course_id, profile_id, publication_id, page_count, page having sum(seconds) >= 20
  ), per_book as (
    select course_id, profile_id, publication_id,
           least(1.0, count(*)::numeric / greatest(max(page_count), 1)) as done
      from pages group by course_id, profile_id, publication_id
  ), per_student as (
    select e.course_id, e.profile_id, e.full_name, e.matric,
      coalesce(round(100 * (select sum(done) from per_book x where x.course_id = e.course_id and x.profile_id = e.profile_id)
        / nullif((select count(*) from books b where b.course_id = e.course_id), 0)), 0)::int as pct,
      coalesce((select sum(seconds) from reads r where r.course_id = e.course_id and r.profile_id = e.profile_id and r.day >= v_since), 0)::int as seconds,
      (select max(day) from reads r where r.course_id = e.course_id and r.profile_id = e.profile_id) as last_day
      from enrolled e
  )
  select jsonb_build_object(
    'courses', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'code', m.code, 'title', m.title,
        'department_id', m.department_id, 'lecturer_id', m.lecturer_id,
        'books', (select count(*) from books b where b.course_id = m.id)) order by m.code) from mine m), '[]'),
    'students', coalesce((select jsonb_agg(to_jsonb(s)) from per_student s), '[]'),
    'days', coalesce((select jsonb_agg(jsonb_build_object('day', day, 'seconds', secs) order by day)
        from (select day, sum(seconds)::int as secs from reads where day >= v_since group by day) t), '[]')
  ) into out;
  return out;
end; $$ language plpgsql security definer set search_path = public stable;
revoke all on function public.institution_insights(uuid, int) from public, anon;
grant execute on function public.institution_insights(uuid, int) to authenticated;

notify pgrst, 'reload schema';
select 'ok' as dashboard_reading;
