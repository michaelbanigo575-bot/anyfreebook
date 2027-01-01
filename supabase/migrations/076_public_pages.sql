-- 076: verification marks, institution public page, partner promotion. Run after 075. Safe to run twice.
insert into public.feature_switches (key, is_on) values ('public_pages', false) on conflict (key) do nothing;

-- partner status is set only by the owner admin (server key)
alter table public.institutions add column if not exists partner_until date;
create or replace function public.guard_partner() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' and auth.uid() is not null then
    if tg_op = 'INSERT' then new.partner_until := null;
    elsif new.partner_until is distinct from old.partner_until then raise exception 'Not allowed';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists trg_guard_partner on public.institutions;
create trigger trg_guard_partner before insert or update on public.institutions for each row execute function public.guard_partner();

create or replace function public.is_partner(p_institution uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from institutions where id = p_institution and verified and partner_until >= current_date)
$$;

-- one announcement per partner, shown only after the owner admin approves it
create table if not exists public.institution_notices (
  institution_id uuid primary key references public.institutions(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 200),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  updated_at timestamptz not null default now()
);
alter table public.institution_notices enable row level security;
revoke insert, update, delete on public.institution_notices from anon, authenticated;
drop policy if exists "notices read" on public.institution_notices;
create policy "notices read" on public.institution_notices for select
  using ((status = 'approved' and public.is_partner(institution_id)) or public.inst_is_admin(institution_id));

create or replace function public.set_institution_notice(p_institution uuid, p_body text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not coalesce(inst_is_admin(p_institution), false) then raise exception 'Not allowed'; end if;
  if not is_partner(p_institution) then raise exception 'Only partner institutions can announce'; end if;
  if coalesce(trim(p_body), '') = '' then delete from institution_notices where institution_id = p_institution; return; end if;
  insert into institution_notices (institution_id, body) values (p_institution, left(trim(p_body), 200))
  on conflict (institution_id) do update set body = excluded.body, status = 'pending', updated_at = now();
end $$;

-- public page visits, counted by day; only the institution's admins read them
create table if not exists public.institution_page_views (
  institution_id uuid not null references public.institutions(id) on delete cascade,
  day date not null default current_date,
  views int not null default 0,
  primary key (institution_id, day)
);
alter table public.institution_page_views enable row level security;
revoke insert, update, delete on public.institution_page_views from anon, authenticated;
drop policy if exists "views read" on public.institution_page_views;
create policy "views read" on public.institution_page_views for select using (public.inst_is_admin(institution_id));

create or replace function public.count_institution_view(p_institution uuid) returns void
language sql security definer set search_path = public as $$
  insert into institution_page_views (institution_id, day, views)
  select id, current_date, 1 from institutions where id = p_institution and verified
  on conflict (institution_id, day) do update set views = institution_page_views.views + 1
$$;

-- what a verified institution shows the public: departments and lecturers, never students or reading
create or replace function public.institution_public(p_institution uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not exists (select 1 from institutions where id = p_institution and verified) then null else jsonb_build_object(
    'departments', coalesce((select jsonb_agg(jsonb_build_object('name', d.name,
        'courses', (select count(*) from courses c where c.department_id = d.id)) order by d.name)
      from departments d where d.institution_id = p_institution), '[]'::jsonb),
    'lecturers', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.display_name, 'handle', p.creator_handle) order by p.display_name)
      from institution_members m join profiles p on p.id = m.profile_id
      where m.institution_id = p_institution and m.role = 'teacher'), '[]'::jsonb)) end
$$;

-- the marks a person has earned; each ends when its reason ends
create or replace function public.public_marks(p_user uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'lecturer_at', coalesce((select jsonb_agg(jsonb_build_object('name', i.name, 'slug', i.slug))
      from institution_members m join institutions i on i.id = m.institution_id and i.verified
      where m.profile_id = p_user and m.role = 'teacher'), '[]'::jsonb),
    'admin_at', coalesce((select jsonb_agg(jsonb_build_object('name', i.name, 'slug', i.slug))
      from institution_members m join institutions i on i.id = m.institution_id and i.verified
      where m.profile_id = p_user and m.role in ('owner', 'admin')), '[]'::jsonb))
$$;

grant execute on function public.is_partner(uuid), public.institution_public(uuid), public.public_marks(uuid), public.count_institution_view(uuid) to anon, authenticated;
revoke all on function public.set_institution_notice(uuid, text) from public, anon;
grant execute on function public.set_institution_notice(uuid, text) to authenticated;
select 'ok' as public_pages;
