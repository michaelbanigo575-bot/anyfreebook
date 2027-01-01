-- 073: safety fixes. Run after 071. Safe to run twice.

-- 1. Nobody sets their own view, like, comment, save or read counts.
-- Only direct requests are held back; the count triggers run one level deeper.
create or replace function public.guard_counts() returns trigger as $$
declare k text; n jsonb; o jsonb;
begin
  if current_user in ('authenticated', 'anon') and pg_trigger_depth() = 1 then
    n := to_jsonb(new);
    if tg_op = 'UPDATE' then o := to_jsonb(old); end if;
    foreach k in array array['view_count', 'like_count', 'comment_count', 'save_count', 'read_count', 'total_read_seconds'] loop
      if n ? k then
        n := jsonb_set(n, array[k], case when tg_op = 'UPDATE' then coalesce(o -> k, '0') else '0'::jsonb end);
      end if;
    end loop;
    new := jsonb_populate_record(new, n);
  end if;
  return new;
end; $$ language plpgsql;
drop trigger if exists trg_guard_counts on public.feed_posts;
create trigger trg_guard_counts before insert or update on public.feed_posts for each row execute procedure public.guard_counts();
drop trigger if exists trg_guard_counts on public.publications;
create trigger trg_guard_counts before insert or update on public.publications for each row execute procedure public.guard_counts();

-- 2. A person counts once a day per item. Guests: at most 5 per network address per item per day,
-- because a whole campus can share one address.
create table if not exists public.view_seen (
  kind text not null, ref text not null, who text not null, ip text not null default '',
  day date not null default current_date,
  primary key (kind, ref, who, day)
);
create index if not exists idx_view_seen_ip on public.view_seen(kind, ref, ip, day);
alter table public.view_seen enable row level security;
revoke all on public.view_seen from anon, authenticated;

create or replace function public.seen_ok(p_kind text, p_ref text, p_who text) returns text as $$
declare h json := nullif(current_setting('request.headers', true), '')::json;
  v_ip text := md5(coalesce(h ->> 'cf-connecting-ip', trim(regexp_replace(coalesce(h ->> 'x-forwarded-for', ''), '^.*,', ''))));
  v_who text := coalesce(auth.uid()::text, p_who);
begin
  if v_who is not null and exists (select 1 from view_seen where kind = p_kind and ref = p_ref and who = v_who and day = current_date) then
    return 'again';
  end if;
  if auth.uid() is null and (select count(*) from view_seen where kind = p_kind and ref = p_ref and ip = v_ip and day = current_date) >= 5 then
    return 'full';
  end if;
  insert into view_seen (kind, ref, who, ip) values (p_kind, p_ref, coalesce(v_who, gen_random_uuid()::text), v_ip)
  on conflict do nothing;
  return 'new';
end; $$ language plpgsql security definer set search_path = public;
revoke all on function public.seen_ok(text, text, text) from public, anon, authenticated;

create or replace function public.increment_feed_view(post_id uuid) returns void as $$
begin
  if not exists (select 1 from feed_posts f where f.id = post_id and f.status = 'published') then return; end if;
  if public.seen_ok('post', post_id::text, null) <> 'new' then return; end if;
  update feed_posts set view_count = view_count + 1 where id = post_id;
  insert into view_events (source, ref_id) values ('feed_post', post_id::text);
end; $$ language plpgsql security definer set search_path = public;

create or replace function public.increment_pub_view(pub_slug text) returns void as $$
declare v_id uuid;
begin
  select id into v_id from publications where slug = pub_slug and status = 'published';
  if v_id is null or public.seen_ok('pub', v_id::text, null) <> 'new' then return; end if;
  update publications set view_count = view_count + 1 where id = v_id;
  insert into view_events (source, ref_id) values ('publication', v_id::text);
end; $$ language plpgsql security definer set search_path = public;

drop policy if exists "anyone logs view events" on public.view_events;

do $$ begin
  if not exists (select 1 from pg_proc where proname = 'record_pub_read_raw' and pronamespace = 'public'::regnamespace) then
    alter function public.record_pub_read(text, text, int, int, uuid, int, boolean) rename to record_pub_read_raw;
  end if;
end $$;
revoke all on function public.record_pub_read_raw(text, text, int, int, uuid, int, boolean) from public, anon, authenticated;
create or replace function public.record_pub_read(
  p_slug text, p_session text, p_seconds int, p_scroll int, p_reader uuid default null,
  p_add int default 0, p_shared boolean default false
) returns void as $$
begin
  if public.seen_ok('read', p_slug, coalesce(auth.uid()::text, p_session)) = 'full' then return; end if;
  perform public.record_pub_read_raw(p_slug, p_session, p_seconds, p_scroll, p_reader, p_add, p_shared);
end; $$ language plpgsql security definer set search_path = public;
grant execute on function public.record_pub_read(text, text, int, int, uuid, int, boolean) to anon, authenticated;

-- 3. Only public classes can be listed. Others are seen by the people they are for.
create or replace function public.class_listed(c_id uuid, c_host uuid, c_course uuid, c_vis text, c_inst uuid) returns boolean as $$
  select (c_course is null and c_vis = 'public')
    or (auth.uid() is not null and (
         c_host = auth.uid()
      or public.class_may_join(c_id, null)
      or exists (select 1 from institution_members m where m.institution_id = c_inst and m.profile_id = auth.uid())
      or exists (select 1 from partnership_items pi
                 join institution_partnerships p on p.id = pi.partnership_id
                 join institution_members m on m.institution_id in (p.from_id, p.to_id)
                 where pi.classroom_id = c_id and m.profile_id = auth.uid())));
$$ language sql security definer set search_path = public stable;
drop policy if exists "classrooms readable" on public.classrooms;
create policy "classrooms readable" on public.classrooms for select
  using (host_id = auth.uid() or public.class_listed(id, host_id, course_id, visibility, institution_id));

-- 5. Only signed-in people see who attended.
drop policy if exists "attendance readable" on public.classroom_attendance;
create policy "attendance readable" on public.classroom_attendance for select
  using (auth.uid() is not null and (user_id = auth.uid() or public.can_view_classroom_people(classroom_id)));

notify pgrst, 'reload schema';
select 'ok' as safety_fixes;
