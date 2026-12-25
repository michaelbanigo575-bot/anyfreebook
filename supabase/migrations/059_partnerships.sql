-- 059: partnerships between verified institutions. Run after 057. Safe to run twice.
-- Partners share chosen books and classes. No student, mark or lecturer data crosses over.

create table if not exists public.institution_partnerships (
  id uuid primary key default gen_random_uuid(),
  from_id uuid not null references public.institutions(id) on delete cascade,
  to_id uuid not null references public.institutions(id) on delete cascade,
  status text not null default 'requested' check (status in ('requested', 'active', 'declined', 'ended')),
  message text check (char_length(message) <= 500),
  months int not null default 12 check (months between 1 and 36),
  ends_at timestamptz,
  created_at timestamptz not null default now(),
  check (from_id <> to_id)
);
-- one live request or partnership per pair, whichever side asked
create unique index if not exists partnership_one_live on public.institution_partnerships
  (least(from_id, to_id), greatest(from_id, to_id)) where status in ('requested', 'active');

create table if not exists public.partnership_items (
  id uuid primary key default gen_random_uuid(),
  partnership_id uuid not null references public.institution_partnerships(id) on delete cascade,
  institution_id uuid not null references public.institutions(id) on delete cascade, -- who shares it
  publication_id uuid references public.publications(id) on delete cascade,
  classroom_id uuid references public.classrooms(id) on delete cascade,
  created_at timestamptz not null default now(),
  check ((publication_id is null) <> (classroom_id is null))
);
create unique index if not exists partnership_item_once on public.partnership_items
  (partnership_id, coalesce(publication_id, classroom_id));

create or replace function public.partnership_live(p_id uuid) returns boolean as $$
  select exists (select 1 from institution_partnerships where id = p_id and status = 'active' and ends_at > now());
$$ language sql stable security definer set search_path = public;

alter table public.institution_partnerships enable row level security;
alter table public.partnership_items enable row level security;

-- Running partnerships are public; requests are seen only by the two sides' administrators.
drop policy if exists "partnerships read" on public.institution_partnerships;
create policy "partnerships read" on public.institution_partnerships for select using (
  (status = 'active' and ends_at > now()) or public.inst_is_admin(from_id) or public.inst_is_admin(to_id));
-- changes go through the functions below

drop policy if exists "items read" on public.partnership_items;
create policy "items read" on public.partnership_items for select using (
  exists (select 1 from public.institution_partnerships p where p.id = partnership_id
          and public.partnership_live(p.id)
          and (public.inst_is_member(p.from_id) or public.inst_is_member(p.to_id))));
drop policy if exists "items share" on public.partnership_items;
create policy "items share" on public.partnership_items for insert with check (
  public.inst_is_admin(institution_id) and public.partnership_live(partnership_id)
  and exists (select 1 from public.institution_partnerships p where p.id = partnership_id and institution_id in (p.from_id, p.to_id))
  and (publication_id is null or exists (select 1 from public.publications b where b.id = publication_id and b.status = 'published'))
  -- only the school's own classes can be shared
  and (classroom_id is null or exists (select 1 from public.classrooms c where c.id = classroom_id
       and c.institution_id = partnership_items.institution_id)));
drop policy if exists "items remove" on public.partnership_items;
create policy "items remove" on public.partnership_items for delete using (public.inst_is_admin(institution_id));

create or replace function public.request_partnership(p_from uuid, p_to uuid, p_message text, p_months int) returns uuid as $$
declare v_id uuid;
begin
  if not public.inst_is_admin(p_from) then raise exception 'Only an administrator can do this'; end if;
  if (select count(*) from institutions where id in (p_from, p_to) and verified) <> 2 then
    raise exception 'Both institutions must be verified';
  end if;
  -- an expired partnership makes way for a new one
  update institution_partnerships set status = 'ended'
    where status = 'active' and ends_at <= now() and least(from_id, to_id) = least(p_from, p_to) and greatest(from_id, to_id) = greatest(p_from, p_to);
  insert into institution_partnerships (from_id, to_id, message, months)
  values (p_from, p_to, nullif(trim(p_message), ''), coalesce(p_months, 12)) returning id into v_id;
  return v_id;
exception when unique_violation then
  raise exception 'There is already a request or partnership with this institution';
end; $$ language plpgsql security definer set search_path = public;

create or replace function public.answer_partnership(p_id uuid, p_accept boolean) returns void as $$
declare p institution_partnerships%rowtype;
begin
  select * into p from institution_partnerships where id = p_id and status = 'requested' for update;
  if not found or not public.inst_is_admin(p.to_id) then raise exception 'Not yours to answer'; end if;
  update institution_partnerships set status = case when p_accept then 'active' else 'declined' end,
    ends_at = case when p_accept then now() + make_interval(months => p.months) end where id = p_id;
end; $$ language plpgsql security definer set search_path = public;

create or replace function public.end_partnership(p_id uuid) returns void as $$
begin
  update institution_partnerships set status = 'ended'
  where id = p_id and status in ('requested', 'active') and (public.inst_is_admin(from_id) or public.inst_is_admin(to_id));
  if not found then raise exception 'Not yours to end'; end if;
end; $$ language plpgsql security definer set search_path = public;

revoke all on function public.request_partnership(uuid, uuid, text, int), public.answer_partnership(uuid, boolean), public.end_partnership(uuid) from public, anon;
grant execute on function public.request_partnership(uuid, uuid, text, int), public.answer_partnership(uuid, boolean), public.end_partnership(uuid) to authenticated;

notify pgrst, 'reload schema';
select 'ok' as partnerships;
