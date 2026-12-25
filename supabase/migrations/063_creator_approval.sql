-- 063: becoming a creator needs approval, and only creators publish or hold public classes. Run after 062.
-- Safe to run twice. People who are creators already stay creators.

create table if not exists public.creator_applications (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  name text not null check (char_length(name) between 2 and 60),
  about text not null check (char_length(about) between 20 and 1000),
  link text check (char_length(link) <= 300),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reason text check (char_length(reason) <= 300),
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
alter table public.creator_applications enable row level security;
drop policy if exists "own application" on public.creator_applications;
create policy "own application" on public.creator_applications for select using (user_id = auth.uid());

create or replace function public.apply_creator(p_name text, p_about text, p_link text) returns text as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if exists (select 1 from profiles where id = auth.uid() and is_creator) then return 'approved'; end if;
  insert into creator_applications (user_id, name, about, link) values (auth.uid(), trim(p_name), trim(p_about), nullif(trim(p_link), ''))
  on conflict (user_id) do update set name = excluded.name, about = excluded.about, link = excluded.link,
    status = 'pending', reason = null, created_at = now(), decided_at = null
  where creator_applications.status <> 'approved';
  return 'pending';
end; $$ language plpgsql security definer set search_path = public;

-- Only the server (an admin) decides.
create or replace function public.decide_creator(p_user uuid, p_approve boolean, p_reason text default null) returns void as $$
declare a creator_applications%rowtype; v_handle text;
begin
  select * into a from creator_applications where user_id = p_user for update;
  if not found then raise exception 'No request'; end if;
  update creator_applications set status = case when p_approve then 'approved' else 'rejected' end,
    reason = left(p_reason, 300), decided_at = now() where user_id = p_user;
  if p_approve then
    v_handle := coalesce(nullif(trim(both '-' from regexp_replace(lower(a.name), '[^a-z0-9]+', '-', 'g')), ''), 'author');
    if exists (select 1 from profiles where creator_handle = v_handle and id <> p_user) then
      v_handle := v_handle || '-' || left(p_user::text, 4);
    end if;
    update profiles set is_creator = true, creator_handle = coalesce(creator_handle, v_handle), creator_joined_at = now() where id = p_user;
  end if;
  insert into notifications (user_id, type, title, link) values (p_user, 'welcome',
    case when p_approve then 'You are now a creator. You can publish and hold classes.' else 'Your creator request was not approved.' end,
    '/creators/dashboard');
end; $$ language plpgsql security definer set search_path = public;
revoke all on function public.decide_creator(uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.decide_creator(uuid, boolean, text) to service_role;
revoke all on function public.apply_creator(text, text, text) from public, anon;
grant execute on function public.apply_creator(text, text, text) to authenticated;

-- ------------------------------------------------------------ enforcement
-- Nobody switches themselves on. current_user is 'authenticated' or 'anon' only for direct requests;
-- decide_creator and server jobs run as other roles.
create or replace function public.guard_creator_flag() returns trigger as $$
begin
  if current_user in ('authenticated', 'anon') and new.is_creator
     and (tg_op = 'INSERT' or old.is_creator is distinct from true) then
    raise exception 'Becoming a creator needs approval';
  end if;
  return new;
end; $$ language plpgsql;
drop trigger if exists trg_guard_creator_flag on public.profiles;
create trigger trg_guard_creator_flag before insert or update on public.profiles for each row execute procedure public.guard_creator_flag();

create or replace function public.is_approved_creator() returns boolean as $$
  select exists (select 1 from profiles where id = auth.uid() and is_creator);
$$ language sql security definer set search_path = public stable;

create or replace function public.creators_only() returns trigger as $$
begin
  if current_user in ('authenticated', 'anon') and not public.is_approved_creator() then
    raise exception 'Only creators can publish';
  end if;
  return new;
end; $$ language plpgsql;
drop trigger if exists trg_creators_only on public.publications;
create trigger trg_creators_only before insert on public.publications for each row execute procedure public.creators_only();
drop trigger if exists trg_creators_only on public.feed_posts;
create trigger trg_creators_only before insert on public.feed_posts for each row execute procedure public.creators_only();

-- A class needs a creator, unless it is for a course the host may teach (062 checks that).
create or replace function public.creators_host() returns trigger as $$
begin
  if current_user in ('authenticated', 'anon') and new.course_id is null and not public.is_approved_creator() then
    raise exception 'Only creators can hold this class';
  end if;
  return new;
end; $$ language plpgsql;
drop trigger if exists trg_creators_host on public.classrooms;
create trigger trg_creators_host before insert or update of course_id on public.classrooms for each row execute procedure public.creators_host();

notify pgrst, 'reload schema';
select 'ok' as creator_approval;
