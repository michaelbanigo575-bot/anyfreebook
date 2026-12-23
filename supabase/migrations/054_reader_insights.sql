-- 054: authors see who reads their work, for how long, and follow up.
--
-- Only reading recorded by a page that shows "the author can see your reading activity" is ever shown
-- (publication_reads.shared). Nothing read before that page is live can appear. Signed-out readers are
-- counted in totals only. Safe to run more than once.

alter table public.publication_reads add column if not exists shared boolean not null default false;
alter table public.publication_reads add column if not exists shared_seconds int not null default 0;
create index if not exists idx_pub_reads_reader on public.publication_reads(reader_id) where shared;

-- The reader is now taken from the sign-in, not from what the page sends, so nobody can write reading
-- records in another person's name. p_reader is kept only so older open pages still work.
drop function if exists public.record_pub_read(text, text, int, int, uuid);
drop function if exists public.record_pub_read(text, text, int, int, uuid, int, boolean);
create function public.record_pub_read(
  p_slug text, p_session text, p_seconds int, p_scroll int, p_reader uuid default null,
  p_add int default 0, p_shared boolean default false
) returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  v_pub uuid;
  v_verified boolean := (p_seconds >= 30 and p_scroll >= 50);
  v_existing boolean;
  v_add int := case when coalesce(p_shared, false) then least(greatest(coalesce(p_add, 0), 0), 3600) else 0 end;
begin
  select id into v_pub from publications where slug = p_slug and status = 'published';
  if v_pub is null then return; end if;

  select true into v_existing from publication_reads
    where publication_id = v_pub and session_key = p_session and day = current_date;

  insert into publication_reads as r (publication_id, reader_id, session_key, read_seconds, scroll_pct, verified, shared, shared_seconds)
  values (v_pub, me, p_session, p_seconds, p_scroll, v_verified, coalesce(p_shared, false), v_add)
  on conflict (publication_id, session_key, day) do update set
    reader_id = coalesce(r.reader_id, excluded.reader_id),
    read_seconds = greatest(r.read_seconds, excluded.read_seconds),
    scroll_pct = greatest(r.scroll_pct, excluded.scroll_pct),
    verified = r.verified or excluded.verified,
    shared = r.shared or excluded.shared,
    shared_seconds = r.shared_seconds + excluded.shared_seconds
  -- a second account on the same device must not add to the first one's record
  where r.reader_id is null or r.reader_id is not distinct from excluded.reader_id;

  if v_verified and v_existing is null then
    update publications set read_count = read_count + 1, total_read_seconds = total_read_seconds + p_seconds
      where id = v_pub;
  end if;
end $$;
grant execute on function public.record_pub_read(text, text, int, int, uuid, int, boolean) to anon, authenticated;

-- One row per signed-in person who read, liked or commented on the caller's work (or on one work).
create or replace function public.author_reader_list(p_publication uuid default null)
returns table (reader_id uuid, name text, avatar text, seconds bigint, week_seconds bigint, furthest int,
               days bigint, last_read timestamptz, liked boolean, comments bigint)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'readers:unavailable'; end if;
  return query
  with works as (
    select id from publications where author_id = me and (p_publication is null or id = p_publication)
  ), reads as (
    select r.reader_id as who, sum(r.shared_seconds)::bigint as secs,
           coalesce(sum(r.shared_seconds) filter (where r.day > current_date - 7), 0)::bigint as week_secs,
           max(r.scroll_pct) as far, count(distinct r.day) as days, max(r.created_at) as first_seen, max(r.day) as last_day
    from publication_reads r join works w on w.id = r.publication_id
    where r.shared and r.reader_id is not null group by r.reader_id
  ), likes as (
    select l.user_id as who from publication_likes l join works w on w.id = l.publication_id group by l.user_id
  ), said as (
    select c.user_id as who, count(*) as n from publication_comments c join works w on w.id = c.publication_id group by c.user_id
  ), people as (
    select who from reads union select who from likes union select who from said
  )
  select p.who, coalesce(pr.display_name::text, pr.creator_handle::text, 'Reader'), pr.avatar_url::text,
         coalesce(rd.secs, 0), coalesce(rd.week_secs, 0), coalesce(rd.far, 0)::int, coalesce(rd.days, 0),
         rd.last_day::timestamptz, lk.who is not null, coalesce(s.n, 0)
  from people p
  join profiles pr on pr.id = p.who
  left join reads rd on rd.who = p.who
  left join likes lk on lk.who = p.who
  left join said s on s.who = p.who
  where p.who <> me
  order by coalesce(rd.secs, 0) desc, 2
  limit 500;
end $$;

-- Readers who were not signed in: totals only.
create or replace function public.author_guest_totals(p_publication uuid default null)
returns table (readers bigint, seconds bigint)
language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'readers:unavailable'; end if;
  return query
  select count(distinct r.session_key), coalesce(sum(r.shared_seconds), 0)::bigint
  from publication_reads r join publications p on p.id = r.publication_id
  where p.author_id = me and (p_publication is null or p.id = p_publication) and r.shared and r.reader_id is null;
end $$;

-- One reader, work by work. Only for someone who has read, liked or commented on the caller's work.
create or replace function public.author_reader_works(p_reader uuid)
returns table (publication_id uuid, title text, seconds bigint, week_seconds bigint, furthest int, days bigint,
               last_read timestamptz, liked boolean, comments bigint)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'readers:unavailable'; end if;
  return query
  select * from (
    select p.id, p.title::text,
           coalesce(sum(r.shared_seconds), 0)::bigint as secs,
           coalesce(sum(r.shared_seconds) filter (where r.day > current_date - 7), 0)::bigint,
           coalesce(max(r.scroll_pct), 0)::int, count(distinct r.day) as n_days, max(r.day)::timestamptz,
           exists (select 1 from publication_likes l where l.publication_id = p.id and l.user_id = p_reader) as is_liked,
           (select count(*) from publication_comments c where c.publication_id = p.id and c.user_id = p_reader) as said
    from publications p
    left join publication_reads r on r.publication_id = p.id and r.reader_id = p_reader and r.shared
    where p.author_id = me
    group by p.id, p.title
  ) x(publication_id, title, seconds, week_seconds, furthest, days, last_read, liked, comments)
  where x.days > 0 or x.liked or x.comments > 0
  order by x.seconds desc;
end $$;

-- The same reader's time in each of the last eight weeks, and the caller's classes they attended.
create or replace function public.author_reader_weeks(p_reader uuid)
returns table (week date, seconds bigint)
language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'readers:unavailable'; end if;
  return query
  select date_trunc('week', r.day)::date, sum(r.shared_seconds)::bigint
  from publication_reads r join publications p on p.id = r.publication_id
  where p.author_id = me and r.reader_id = p_reader and r.shared and r.day > current_date - 56
  group by 1 order by 1 desc;
end $$;

create or replace function public.author_reader_classes(p_reader uuid)
returns table (title text, joined_at timestamptz, seconds bigint)
language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'readers:unavailable'; end if;
  return query
  select c.title::text, a.joined_at, coalesce(a.watch_seconds, 0)::bigint
  from classroom_session_attendance a join classrooms c on c.id = a.classroom_id
  where c.host_id = me and a.user_id = p_reader
  order by a.joined_at desc limit 50;
end $$;

revoke execute on function public.author_reader_list(uuid), public.author_guest_totals(uuid),
  public.author_reader_works(uuid), public.author_reader_weeks(uuid), public.author_reader_classes(uuid) from public, anon;
grant execute on function public.author_reader_list(uuid), public.author_guest_totals(uuid),
  public.author_reader_works(uuid), public.author_reader_weeks(uuid), public.author_reader_classes(uuid) to authenticated;

notify pgrst, 'reload schema';
