-- 057: institutions, stage 1. Departments, heads, courses, students, safer invites and roles.
-- Run in Supabase Dashboard → SQL Editor. Safe to run twice.

-- 1. Only ANYFREEBOOK (the server key) may verify an institution or move its ownership.
create or replace function public.guard_institution() returns trigger as $$
begin
  if coalesce(auth.role(), '') in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      new.verified := false;
    elsif new.verified is distinct from old.verified or new.owner_id is distinct from old.owner_id then
      raise exception 'Only ANYFREEBOOK can change this';
    end if;
  end if;
  return new;
end; $$ language plpgsql;
drop trigger if exists trg_guard_institution on public.institutions;
create trigger trg_guard_institution before insert or update on public.institutions
  for each row execute procedure public.guard_institution();

-- 2. The owner row cannot be created for someone else, changed or removed by another person.
create or replace function public.guard_institution_owner() returns trigger as $$
declare v_owner uuid;
begin
  if coalesce(auth.role(), '') not in ('authenticated', 'anon') then
    return coalesce(new, old);
  end if;
  select owner_id into v_owner from public.institutions
    where id = coalesce(new.institution_id, old.institution_id);
  if v_owner is null then return coalesce(new, old); end if; -- institution is being deleted
  if tg_op = 'DELETE' then
    if old.profile_id = v_owner then raise exception 'The owner cannot be removed'; end if;
    return old;
  end if;
  if tg_op = 'UPDATE' and old.profile_id = v_owner and (new.role <> 'owner' or new.profile_id <> old.profile_id) then
    raise exception 'The owner''s role cannot be changed';
  end if;
  if new.role = 'owner' and new.profile_id <> v_owner then
    raise exception 'There is only one owner';
  end if;
  return new;
end; $$ language plpgsql security definer set search_path = public;
drop trigger if exists trg_guard_institution_owner on public.institution_members;
create trigger trg_guard_institution_owner before insert or update or delete on public.institution_members
  for each row execute procedure public.guard_institution_owner();

-- 3. Structure.
create table if not exists public.departments (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  name text not null check (char_length(name) between 2 and 80),
  head_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index if not exists departments_name_once on public.departments(institution_id, lower(name));

create table if not exists public.department_lecturers (
  department_id uuid not null references public.departments(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  primary key (department_id, profile_id)
);

create table if not exists public.courses (
  id uuid primary key default gen_random_uuid(),
  department_id uuid not null references public.departments(id) on delete cascade,
  code text not null check (char_length(code) between 2 and 20),
  title text not null check (char_length(title) between 2 and 120),
  lecturer_id uuid references public.profiles(id) on delete set null,
  join_code text not null unique default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
  created_at timestamptz not null default now()
);
create index if not exists idx_courses_department on public.courses(department_id);

create table if not exists public.course_students (
  course_id uuid not null references public.courses(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  full_name text not null,
  matric text not null,
  status text not null default 'pending' check (status in ('active', 'pending')),
  joined_at timestamptz not null default now(),
  primary key (course_id, profile_id)
);
create index if not exists idx_course_students_profile on public.course_students(profile_id);

-- The school's own list of matric numbers, used to check who joins.
create table if not exists public.institution_roster (
  institution_id uuid not null references public.institutions(id) on delete cascade,
  matric text not null,
  full_name text,
  primary key (institution_id, matric)
);

-- 4. Who may do what. security definer so the policies below never loop into each other.
create or replace function public.inst_is_admin(p_institution uuid) returns boolean as $$
  select exists (select 1 from institutions where id = p_institution and owner_id = auth.uid())
      or exists (select 1 from institution_members where institution_id = p_institution
                 and profile_id = auth.uid() and role in ('owner', 'admin'));
$$ language sql stable security definer set search_path = public;

create or replace function public.inst_is_member(p_institution uuid) returns boolean as $$
  select exists (select 1 from institution_members where institution_id = p_institution and profile_id = auth.uid());
$$ language sql stable security definer set search_path = public;

create or replace function public.dept_can_manage(p_department uuid) returns boolean as $$
  select exists (select 1 from departments d where d.id = p_department
                 and (d.head_id = auth.uid() or public.inst_is_admin(d.institution_id)));
$$ language sql stable security definer set search_path = public;

create or replace function public.course_can_teach(p_course uuid) returns boolean as $$
  select exists (select 1 from courses c where c.id = p_course
                 and (c.lecturer_id = auth.uid() or public.dept_can_manage(c.department_id)));
$$ language sql stable security definer set search_path = public;

create or replace function public.course_is_mine(p_course uuid) returns boolean as $$
  select exists (select 1 from course_students where course_id = p_course and profile_id = auth.uid());
$$ language sql stable security definer set search_path = public;

alter table public.departments enable row level security;
alter table public.department_lecturers enable row level security;
alter table public.courses enable row level security;
alter table public.course_students enable row level security;
alter table public.institution_roster enable row level security;

drop policy if exists "departments read" on public.departments;
create policy "departments read" on public.departments for select using (public.inst_is_member(institution_id));
drop policy if exists "departments add" on public.departments;
create policy "departments add" on public.departments for insert with check (
  public.inst_is_admin(institution_id)
  and exists (select 1 from public.institutions i where i.id = institution_id and i.verified));
drop policy if exists "departments change" on public.departments;
create policy "departments change" on public.departments for update
  using (public.inst_is_admin(institution_id)) with check (public.inst_is_admin(institution_id));
drop policy if exists "departments remove" on public.departments;
create policy "departments remove" on public.departments for delete using (public.inst_is_admin(institution_id));

drop policy if exists "lecturers read" on public.department_lecturers;
create policy "lecturers read" on public.department_lecturers for select using (
  exists (select 1 from public.departments d where d.id = department_id and public.inst_is_member(d.institution_id)));
drop policy if exists "lecturers add" on public.department_lecturers;
create policy "lecturers add" on public.department_lecturers for insert with check (
  public.dept_can_manage(department_id)
  and exists (select 1 from public.departments d join public.institution_members m on m.institution_id = d.institution_id
              where d.id = department_id and m.profile_id = department_lecturers.profile_id and m.role <> 'student'));
drop policy if exists "lecturers remove" on public.department_lecturers;
create policy "lecturers remove" on public.department_lecturers for delete using (public.dept_can_manage(department_id));

drop policy if exists "courses read" on public.courses;
create policy "courses read" on public.courses for select using (
  lecturer_id = auth.uid() or public.dept_can_manage(department_id) or public.course_is_mine(id));
drop policy if exists "courses add" on public.courses;
create policy "courses add" on public.courses for insert with check (public.dept_can_manage(department_id));
drop policy if exists "courses change" on public.courses;
create policy "courses change" on public.courses for update
  using (public.dept_can_manage(department_id)) with check (public.dept_can_manage(department_id));
drop policy if exists "courses remove" on public.courses;
create policy "courses remove" on public.courses for delete using (public.dept_can_manage(department_id));

-- Students are added only by join_course() below.
drop policy if exists "course students read" on public.course_students;
create policy "course students read" on public.course_students for select using (
  profile_id = auth.uid() or public.course_can_teach(course_id));
drop policy if exists "course students approve" on public.course_students;
create policy "course students approve" on public.course_students for update
  using (public.course_can_teach(course_id)) with check (public.course_can_teach(course_id));
drop policy if exists "course students remove" on public.course_students;
create policy "course students remove" on public.course_students for delete using (
  profile_id = auth.uid() or public.course_can_teach(course_id));

drop policy if exists "roster admin" on public.institution_roster;
create policy "roster admin" on public.institution_roster for all
  using (public.inst_is_admin(institution_id)) with check (public.inst_is_admin(institution_id));

-- Someone removed from the school, or made a student, loses their staff places.
create or replace function public.clear_staff_places() returns trigger as $$
begin
  if tg_op = 'DELETE' or new.role = 'student' then
    update departments set head_id = null where institution_id = old.institution_id and head_id = old.profile_id;
    delete from department_lecturers l using departments d
      where l.department_id = d.id and d.institution_id = old.institution_id and l.profile_id = old.profile_id;
    update courses c set lecturer_id = null from departments d
      where c.department_id = d.id and d.institution_id = old.institution_id and c.lecturer_id = old.profile_id;
  end if;
  return null;
end; $$ language plpgsql security definer set search_path = public;
drop trigger if exists trg_clear_staff_places on public.institution_members;
create trigger trg_clear_staff_places after update or delete on public.institution_members
  for each row execute procedure public.clear_staff_places();

-- A lecturer may approve a student, and change nothing else about them.
revoke update on public.course_students from authenticated, anon;
grant update (status) on public.course_students to authenticated;

-- 5. Invites: no longer readable by everyone; staff links work once and expire.
alter table public.institution_invites add column if not exists department_id uuid references public.departments(id) on delete cascade;
alter table public.institution_invites add column if not exists used_by uuid references public.profiles(id) on delete set null;
alter table public.institution_invites add column if not exists used_at timestamptz;
alter table public.institution_invites alter column expires_at set default (now() + interval '7 days');
alter table public.institution_invites drop constraint if exists institution_invites_role_check;
alter table public.institution_invites add constraint institution_invites_role_check
  check (role in ('admin', 'teacher', 'student', 'head'));

drop policy if exists "invites readable" on public.institution_invites;
create policy "invites readable" on public.institution_invites for select using (
  public.inst_is_admin(institution_id) or created_by = auth.uid());
drop policy if exists "admins create invites" on public.institution_invites;
create policy "admins create invites" on public.institution_invites for insert with check (
  created_by = auth.uid() and (
    (public.inst_is_admin(institution_id) and (department_id is null or public.dept_can_manage(department_id)))
    -- a head may invite lecturers to their own department, nothing more
    or (role = 'teacher' and department_id is not null and public.dept_can_manage(department_id)
        and exists (select 1 from public.departments d where d.id = department_id and d.institution_id = institution_invites.institution_id))
  )
  and (role <> 'head' or (department_id is not null and public.inst_is_admin(institution_id)))
);

create or replace function public.invite_preview(p_token text)
returns table (institution text, slug text, role text, department text, usable boolean) as $$
  select i.name, i.slug, v.role, d.name,
         (v.expires_at is null or v.expires_at > now()) and (v.role = 'student' or v.used_at is null or v.used_by = auth.uid())
  from institution_invites v
  join institutions i on i.id = v.institution_id
  left join departments d on d.id = v.department_id
  where v.token = p_token and auth.uid() is not null;
$$ language sql stable security definer set search_path = public;

create or replace function public.redeem_institution_invite(p_token text) returns text as $$
declare v public.institution_invites%rowtype; v_role text; v_slug text;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into v from institution_invites where token = p_token for update;
  if not found or (v.expires_at is not null and v.expires_at < now()) then
    raise exception 'This invite link is invalid or has expired';
  end if;
  select slug into v_slug from institutions where id = v.institution_id;
  if v.role <> 'student' and v.used_at is not null then
    if v.used_by = auth.uid() then return v_slug; end if;
    raise exception 'This invite link has already been used';
  end if;

  v_role := case when v.role = 'head' then 'teacher' else v.role end;
  insert into institution_members (institution_id, profile_id, role) values (v.institution_id, auth.uid(), v_role)
  on conflict (institution_id, profile_id) do update set role = excluded.role
    where institution_members.role = 'student'
       or (institution_members.role = 'teacher' and excluded.role = 'admin');

  if v.department_id is not null and v.role in ('head', 'teacher') then
    insert into department_lecturers (department_id, profile_id) values (v.department_id, auth.uid()) on conflict do nothing;
    if v.role = 'head' then update departments set head_id = auth.uid() where id = v.department_id; end if;
  end if;

  if v.role <> 'student' then update institution_invites set used_by = auth.uid(), used_at = now() where id = v.id; end if;
  return v_slug;
end; $$ language plpgsql security definer set search_path = public;

-- 6. A student joins a course with its class code. Matching the school's list lets them straight in.
create or replace function public.join_course(p_code text, p_name text, p_matric text)
returns table (course text, institution text, status text) as $$
#variable_conflict use_column
declare c record; v_matric text := upper(trim(p_matric)); v_name text := trim(p_name); v_status text; v_current text;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if char_length(v_name) < 2 or char_length(v_name) > 100 or char_length(v_matric) < 3 or char_length(v_matric) > 40 then
    raise exception 'Enter your full name and matric number';
  end if;
  select co.id, co.code, co.title, i.id as institution_id, i.name as institution_name into c
  from courses co join departments d on d.id = co.department_id join institutions i on i.id = d.institution_id
  where co.join_code = upper(trim(p_code));
  if not found then raise exception 'No class has that code'; end if;

  v_status := case
    when exists (select 1 from institution_roster r where r.institution_id = c.institution_id and upper(trim(r.matric)) = v_matric)
     and not exists (select 1 from course_students s join courses co on co.id = s.course_id join departments d on d.id = co.department_id
                     where d.institution_id = c.institution_id and s.matric = v_matric and s.profile_id <> auth.uid())
    then 'active' else 'pending' end;

  insert into institution_members (institution_id, profile_id, role) values (c.institution_id, auth.uid(), 'student')
  on conflict (institution_id, profile_id) do nothing;
  insert into course_students (course_id, profile_id, full_name, matric, status)
  values (c.id, auth.uid(), v_name, v_matric, v_status)
  on conflict (course_id, profile_id) do nothing;
  select s.status into v_current from course_students s where s.course_id = c.id and s.profile_id = auth.uid();

  return query select (c.code || ' · ' || c.title)::text, c.institution_name::text, v_current::text;
end; $$ language plpgsql security definer set search_path = public;

revoke all on function public.invite_preview(text), public.redeem_institution_invite(text), public.join_course(text, text, text) from public, anon;
grant execute on function public.invite_preview(text), public.redeem_institution_invite(text), public.join_course(text, text, text) to authenticated;

notify pgrst, 'reload schema';
select 'ok' as institution_stage_1;
