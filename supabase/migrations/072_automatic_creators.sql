-- 072: anyone with a confirmed email becomes a creator at once, with limits for 14 days,
-- and posts reported by 3 people are held for review. Run after 071. Safe to run twice.

alter table public.profiles add column if not exists posting_paused boolean not null default false;
alter table public.feed_posts add column if not exists held boolean not null default false;
alter table public.publications add column if not exists held boolean not null default false;
alter table public.briefs add column if not exists held boolean not null default false;

-- ------------------------------------------------------------ becoming a creator
create or replace function public.apply_creator(p_name text, p_about text, p_link text) returns text as $$
declare v_status text; v_handle text; v_name text := trim(p_name);
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if exists (select 1 from profiles where id = auth.uid() and is_creator) then return 'approved'; end if;
  if not exists (select 1 from auth.users where id = auth.uid() and email_confirmed_at is not null) then
    raise exception 'Confirm your email first';
  end if;
  select status into v_status from creator_applications where user_id = auth.uid();
  -- someone you declined still waits for you
  v_status := case when v_status = 'rejected' then 'pending' else 'approved' end;
  insert into creator_applications (user_id, name, about, link, status, decided_at)
  values (auth.uid(), v_name, trim(p_about), nullif(trim(p_link), ''), v_status, case when v_status = 'approved' then now() end)
  on conflict (user_id) do update set name = excluded.name, about = excluded.about, link = excluded.link,
    status = excluded.status, reason = null, created_at = now(), decided_at = excluded.decided_at;
  if v_status = 'approved' then
    v_handle := coalesce(nullif(trim(both '-' from regexp_replace(lower(v_name), '[^a-z0-9]+', '-', 'g')), ''), 'author');
    if exists (select 1 from profiles where creator_handle = v_handle and id <> auth.uid()) then
      v_handle := v_handle || '-' || left(auth.uid()::text, 4);
    end if;
    update profiles set is_creator = true, creator_handle = coalesce(creator_handle, v_handle), creator_joined_at = now() where id = auth.uid();
  end if;
  return v_status;
end; $$ language plpgsql security definer set search_path = public;
revoke all on function public.apply_creator(text, text, text) from public, anon;
grant execute on function public.apply_creator(text, text, text) to authenticated;

-- people may not switch themselves on, unpause themselves or age their own account
create or replace function public.guard_creator_flag() returns trigger as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      if new.is_creator then raise exception 'Use Become a creator'; end if;
      new.posting_paused := false; new.creator_joined_at := null;
    elsif (new.is_creator and old.is_creator is distinct from true)
       or new.posting_paused is distinct from old.posting_paused
       or new.creator_joined_at is distinct from old.creator_joined_at then
      raise exception 'Not allowed';
    end if;
  end if;
  return new;
end; $$ language plpgsql;

create or replace function public.is_new_creator() returns boolean as $$
  select coalesce((select creator_joined_at > now() - interval '14 days' from profiles where id = auth.uid()), false);
$$ language sql security definer set search_path = public stable;

create or replace function public.is_posting_paused() returns boolean as $$
  select coalesce((select posting_paused from profiles where id = auth.uid()), false);
$$ language sql security definer set search_path = public stable;

-- ------------------------------------------------------------ daily limits
-- A separate record, so deleting and posting again does not reset the count.
create table if not exists public.post_log (
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('brief', 'work')),
  ref_id uuid not null,
  at timestamptz not null default now(),
  primary key (kind, ref_id)
);
create index if not exists idx_post_log_user on public.post_log(user_id, at desc);
alter table public.post_log enable row level security;
revoke all on public.post_log from anon, authenticated;

create or replace function public.log_post(p_kind text, p_ref uuid) returns void as $$
declare v_max int;
begin
  if public.is_posting_paused() then raise exception 'Posting is paused while a report is checked'; end if;
  if exists (select 1 from post_log where kind = p_kind and ref_id = p_ref) then return; end if;
  v_max := case when p_kind = 'brief' then case when public.is_new_creator() then 3 else 20 end
                else case when public.is_new_creator() then 1 else 10 end end;
  perform pg_advisory_xact_lock(hashtext(auth.uid()::text));
  if (select count(*) from post_log where user_id = auth.uid() and kind = p_kind and at > now() - interval '24 hours') >= v_max then
    raise exception 'Daily limit reached: % a day for now', v_max;
  end if;
  insert into post_log (user_id, kind, ref_id) values (auth.uid(), p_kind, p_ref);
end; $$ language plpgsql security definer set search_path = public;

create or replace function public.limit_posts() returns trigger as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_table_name = 'briefs' then
      new.held := false;
      perform public.log_post('brief', new.id);
    else
      if tg_op = 'INSERT' then new.held := false;
      elsif old.held or new.held then raise exception 'This is being checked after reports';
      end if;
      if new.status = 'published' and (tg_op = 'INSERT' or old.status is distinct from 'published') then
        perform public.log_post('work', new.id);
      end if;
    end if;
  end if;
  return new;
end; $$ language plpgsql;
drop trigger if exists trg_limit_posts on public.briefs;
create trigger trg_limit_posts before insert on public.briefs for each row execute procedure public.limit_posts();
drop trigger if exists trg_limit_posts on public.feed_posts;
create trigger trg_limit_posts before insert or update on public.feed_posts for each row execute procedure public.limit_posts();
drop trigger if exists trg_limit_posts on public.publications;
create trigger trg_limit_posts before insert or update on public.publications for each row execute procedure public.limit_posts();
grant execute on function public.log_post(text, uuid) to authenticated;

-- new and paused creators hold no public classes
create or replace function public.creators_host() returns trigger as $$
begin
  if current_user in ('authenticated', 'anon') and new.course_id is null
     and (tg_op = 'INSERT' or new.course_id is distinct from old.course_id
          or new.visibility is distinct from old.visibility
          or (new.status = 'live' and old.status is distinct from 'live')) then
    if not public.is_approved_creator() then raise exception 'Only creators can hold this class'; end if;
    if public.is_posting_paused() then raise exception 'Posting is paused while a report is checked'; end if;
    if new.visibility = 'public' and public.is_new_creator() then
      raise exception 'Public classes open 14 days after you become a creator';
    end if;
  end if;
  return new;
end; $$ language plpgsql;
drop trigger if exists trg_creators_host on public.classrooms;
create trigger trg_creators_host before insert or update of course_id, status, visibility on public.classrooms
  for each row execute procedure public.creators_host();

drop policy if exists "read briefs" on public.briefs;
create policy "read briefs" on public.briefs for select
  using (author_id = auth.uid() or (not held and created_at > now() - interval '24 hours'));

-- ------------------------------------------------------------ 3 reports hold a post
create or replace function public.hold_reported() returns trigger as $$
declare v_owner uuid; v_boss uuid;
begin
  if new.kind not in ('post', 'publication', 'brief') then return new; end if;
  -- only accounts older than a week count, so fresh fake accounts cannot take a post down
  if (select count(distinct r.reporter_id) from content_reports r join auth.users u on u.id = r.reporter_id
      where r.kind = new.kind and r.ref_id = new.ref_id and r.status = 'open' and u.created_at < now() - interval '7 days') < 3 then
    return new;
  end if;
  if new.kind = 'post' then
    update feed_posts set held = true, status = 'removed' where id = new.ref_id and not held and status = 'published' returning author_id into v_owner;
  elsif new.kind = 'publication' then
    update publications set held = true, status = 'removed' where id = new.ref_id and not held and status = 'published' returning author_id into v_owner;
  else
    update briefs set held = true where id = new.ref_id and not held returning author_id into v_owner;
  end if;
  if v_owner is null then return new; end if;
  update profiles set posting_paused = true where id = v_owner;
  insert into notifications (user_id, type, title, link)
  values (v_owner, 'welcome', 'A post of yours was reported and is being checked. Posting is paused.', '/creators/dashboard');
  select id into v_boss from auth.users where lower(email) = 'michaelbanigo575@gmail.com' and email_confirmed_at is not null;
  if v_boss is not null and exists (select 1 from profiles where id = v_boss) then
    insert into notifications (user_id, type, title, link) values (v_boss, 'welcome', 'A reported post is waiting for you', '/admin/creators');
  end if;
  return new;
end; $$ language plpgsql security definer set search_path = public;
drop trigger if exists trg_hold_reported on public.content_reports;
create trigger trg_hold_reported after insert on public.content_reports for each row execute procedure public.hold_reported();

create or replace function public.review_held(p_kind text, p_id uuid, p_restore boolean) returns void as $$
declare v_owner uuid;
begin
  if p_kind = 'post' then
    update feed_posts set held = not p_restore, status = case when p_restore then 'published' else 'removed' end where id = p_id and held returning author_id into v_owner;
  elsif p_kind = 'publication' then
    update publications set held = not p_restore, status = case when p_restore then 'published' else 'removed' end where id = p_id and held returning author_id into v_owner;
  elsif p_kind = 'brief' then
    update briefs set held = not p_restore where id = p_id and held returning author_id into v_owner;
  end if;
  if v_owner is null then raise exception 'Nothing held'; end if;
  update content_reports set status = 'closed', handled_at = now() where kind = p_kind and ref_id = p_id;
  -- removing starts the 14 days of limits again
  if not p_restore then update profiles set creator_joined_at = now() where id = v_owner; end if;
  if not exists (select 1 from content_reports r where r.reported_id = v_owner and r.status = 'open' and (
       exists (select 1 from feed_posts f where f.id = r.ref_id and f.held)
    or exists (select 1 from publications p where p.id = r.ref_id and p.held)
    or exists (select 1 from briefs b where b.id = r.ref_id and b.held))) then
    update profiles set posting_paused = false where id = v_owner;
  end if;
  insert into notifications (user_id, type, title, link) values (v_owner, 'welcome',
    case when p_restore then 'Your post is back. It was checked and is fine.' else 'A post of yours was removed after checking.' end, '/creators/dashboard');
end; $$ language plpgsql security definer set search_path = public;
revoke all on function public.review_held(text, uuid, boolean) from public, anon, authenticated;
grant execute on function public.review_held(text, uuid, boolean) to service_role;

-- anyone already waiting gets in under the new rule
update public.profiles p set is_creator = true, creator_joined_at = now(),
    creator_handle = coalesce(p.creator_handle, 'author-' || left(p.id::text, 8))
  from public.creator_applications a, auth.users u
  where a.user_id = p.id and u.id = p.id and a.status = 'pending' and u.email_confirmed_at is not null;
update public.creator_applications a set status = 'approved', decided_at = now()
  where a.status = 'pending' and exists (select 1 from public.profiles p where p.id = a.user_id and p.is_creator);

select 'ok' as automatic_creators;
