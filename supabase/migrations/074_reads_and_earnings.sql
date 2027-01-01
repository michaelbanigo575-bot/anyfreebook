-- 074: verified reads, school and public money, balances, withdrawals and institution-appointed
-- creators. Run after 073. Safe to run twice. Nothing changes on screen until the pages use it.
-- Money is kept in kobo (100 kobo = NGN 1).

-- ------------------------------------------------------------ settings
create table if not exists public.money_settings (
  id boolean primary key default true check (id),
  student_fee_kobo int not null default 5000,      -- NGN 50 a student a month
  free_students int not null default 100,
  school_lecturer_pct int not null default 50,
  public_creator_pct int not null default 40,
  withdraw_min_kobo bigint not null default 1500000 -- NGN 15,000 (to confirm)
);
insert into public.money_settings (id) values (true) on conflict do nothing;
alter table public.money_settings enable row level security;
drop policy if exists "settings are public" on public.money_settings;
create policy "settings are public" on public.money_settings for select using (true);

-- ------------------------------------------------------------ verified reads
-- A read is 30% of the work, 20 seconds or more on each page counted, 60 seconds at least, 2 a day.
alter table public.publications add column if not exists page_count int not null default 0;

-- page_count is set only by the reading clock
create or replace function public.guard_counts() returns trigger as $$
declare k text; n jsonb; o jsonb;
begin
  if current_user in ('authenticated', 'anon') and pg_trigger_depth() = 1 then
    n := to_jsonb(new);
    if tg_op = 'UPDATE' then o := to_jsonb(old); end if;
    foreach k in array array['view_count', 'like_count', 'comment_count', 'save_count', 'read_count', 'total_read_seconds', 'page_count'] loop
      if n ? k then
        n := jsonb_set(n, array[k], case when tg_op = 'UPDATE' then coalesce(o -> k, '0') else '0'::jsonb end);
      end if;
    end loop;
    new := jsonb_populate_record(new, n);
  end if;
  return new;
end; $$ language plpgsql;
create table if not exists public.reading_clock (
  reader_id uuid primary key references public.profiles(id) on delete cascade,
  publication_id uuid not null, last_ping timestamptz not null
);
create table if not exists public.page_reads (
  reader_id uuid not null references public.profiles(id) on delete cascade,
  publication_id uuid not null references public.publications(id) on delete cascade,
  day date not null default current_date, turn smallint not null, page int not null,
  seconds int not null default 0,
  primary key (reader_id, publication_id, day, turn, page)
);
create table if not exists public.verified_reads (
  reader_id uuid not null references public.profiles(id) on delete cascade,
  publication_id uuid not null references public.publications(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  day date not null default current_date, turn smallint not null check (turn in (1, 2)),
  pot text not null check (pot in ('school', 'public')),
  institution_id uuid references public.institutions(id) on delete set null,
  at timestamptz not null default now(),
  primary key (reader_id, publication_id, day, turn)
);
create index if not exists idx_vreads_month on public.verified_reads(day, pot, institution_id);
create index if not exists idx_vreads_author on public.verified_reads(author_id, day);
alter table public.reading_clock enable row level security;
alter table public.page_reads enable row level security;
alter table public.verified_reads enable row level security;
revoke all on public.reading_clock, public.page_reads, public.verified_reads from anon, authenticated;

create or replace function public.teaches_at(p_user uuid, p_inst uuid) returns boolean as $$
  select exists (select 1 from departments d where d.institution_id = p_inst and (
       d.head_id = p_user
    or exists (select 1 from department_lecturers l where l.department_id = d.id and l.profile_id = p_user)
    or exists (select 1 from courses c where c.department_id = d.id and c.lecturer_id = p_user)));
$$ language sql security definer set search_path = public stable;
revoke all on function public.teaches_at(uuid, uuid) from public, anon, authenticated;

-- The reader page calls this about every 10 seconds while the page is on screen. The server does the
-- timing: at most 15 seconds are credited per call, and one person reads one thing at a time.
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
  if v_turn > 2 then return jsonb_build_object('today', 2); end if;

  insert into page_reads as r (reader_id, publication_id, turn, page, seconds) values (me, w.id, v_turn, p_page, v_add)
  on conflict (reader_id, publication_id, day, turn, page) do update set seconds = r.seconds + excluded.seconds;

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

-- ------------------------------------------------------------ money
create table if not exists public.school_payments (
  institution_id uuid not null references public.institutions(id) on delete restrict,
  month date not null check (extract(day from month) = 1),
  amount_kobo bigint not null check (amount_kobo >= 0),
  recorded_at timestamptz not null default now(),
  primary key (institution_id, month)
);
create table if not exists public.public_income (
  month date primary key check (extract(day from month) = 1),
  amount_kobo bigint not null check (amount_kobo >= 0),
  recorded_at timestamptz not null default now()
);
create table if not exists public.pot_carry (
  pot text primary key, amount_kobo bigint not null default 0   -- 'public' or an institution id
);
create table if not exists public.month_closes (month date primary key, closed_at timestamptz not null default now());
-- balances are the sum of these lines; lines are never edited
create table if not exists public.earning_lines (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete restrict,
  month date not null, source text not null check (source in ('school', 'public', 'withdrawal', 'returned')),
  institution_id uuid references public.institutions(id) on delete set null,
  reads int not null default 0, amount_kobo bigint not null, at timestamptz not null default now()
);
create index if not exists idx_earning_user on public.earning_lines(user_id);
create table if not exists public.withdrawals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete restrict,
  amount_kobo bigint not null check (amount_kobo > 0),
  status text not null default 'requested' check (status in ('requested', 'paid', 'refused')),
  at timestamptz not null default now(), decided_at timestamptz
);
create unique index if not exists one_open_withdrawal on public.withdrawals(user_id) where status = 'requested';
alter table public.school_payments enable row level security;
alter table public.public_income enable row level security;
alter table public.pot_carry enable row level security;
alter table public.month_closes enable row level security;
alter table public.earning_lines enable row level security;
alter table public.withdrawals enable row level security;
revoke all on public.public_income, public.pot_carry, public.month_closes from anon, authenticated;
revoke insert, update, delete on public.school_payments, public.earning_lines, public.withdrawals from anon, authenticated;
drop policy if exists "institution sees its payments" on public.school_payments;
create policy "institution sees its payments" on public.school_payments for select using (public.inst_is_admin(institution_id));
drop policy if exists "creator sees own earnings" on public.earning_lines;
create policy "creator sees own earnings" on public.earning_lines for select using (user_id = auth.uid() and public.is_approved_creator());
drop policy if exists "creator sees own withdrawals" on public.withdrawals;
create policy "creator sees own withdrawals" on public.withdrawals for select using (user_id = auth.uid() and public.is_approved_creator());

create or replace function public.institution_fee(p_inst uuid) returns bigint as $$
begin
  if not (public.inst_is_admin(p_inst) or coalesce(auth.role(), '') = 'service_role') then return null; end if;
  return (select greatest(0, count(distinct s.profile_id) - m.free_students) * m.student_fee_kobo
    from money_settings m
    left join departments d on d.institution_id = p_inst
    left join courses c on c.department_id = d.id
    left join course_students s on s.course_id = c.id and s.status = 'active'
    group by m.free_students, m.student_fee_kobo);
end; $$ language plpgsql security definer set search_path = public stable;
revoke all on function public.institution_fee(uuid) from public, anon;
grant execute on function public.institution_fee(uuid) to authenticated, service_role;

-- shares one pot among creators by their verified reads; what is left over carries on
create or replace function public.split_pot(p_month date, p_key text, p_money bigint, p_inst uuid) returns void as $$
declare v_total bigint; v_pot bigint; v_paid bigint := 0;
begin
  v_pot := p_money + coalesce((select amount_kobo from pot_carry where pot = p_key), 0);
  select count(*) into v_total from verified_reads v join profiles p on p.id = v.author_id and p.is_creator
    where v.day >= p_month and v.day < p_month + interval '1 month'
      and v.pot = case when p_inst is null then 'public' else 'school' end
      and (p_inst is null or v.institution_id = p_inst);
  if v_total > 0 and v_pot > 0 then
    with shares as (
      select v.author_id, count(*) n from verified_reads v join profiles p on p.id = v.author_id and p.is_creator
      where v.day >= p_month and v.day < p_month + interval '1 month'
        and v.pot = case when p_inst is null then 'public' else 'school' end
        and (p_inst is null or v.institution_id = p_inst)
      group by v.author_id
    ), lines as (
      insert into earning_lines (user_id, month, source, institution_id, reads, amount_kobo)
      select author_id, p_month, case when p_inst is null then 'public' else 'school' end, p_inst, n, v_pot * n / v_total from shares
      returning amount_kobo
    ) select coalesce(sum(amount_kobo), 0) into v_paid from lines;
  end if;
  insert into pot_carry (pot, amount_kobo) values (p_key, v_pot - v_paid)
  on conflict (pot) do update set amount_kobo = excluded.amount_kobo;
end; $$ language plpgsql security definer set search_path = public;
revoke all on function public.split_pot(date, text, bigint, uuid) from public, anon, authenticated;

create or replace function public.close_month(p_month date) returns void as $$
declare s money_settings%rowtype; r record;
begin
  if p_month <> date_trunc('month', p_month)::date then raise exception 'Use the first day of the month'; end if;
  if p_month + interval '1 month' > current_date then raise exception 'That month is not over'; end if;
  insert into month_closes (month) values (p_month);  -- fails if closed already
  select * into s from money_settings;
  for r in
    select i.id, coalesce(p.amount_kobo, 0) paid from institutions i
    left join school_payments p on p.institution_id = i.id and p.month = p_month
    where p.amount_kobo > 0 or exists (select 1 from pot_carry c where c.pot = i.id::text and c.amount_kobo > 0)
  loop
    perform public.split_pot(p_month, r.id::text, r.paid * s.school_lecturer_pct / 100, r.id);
  end loop;
  perform public.split_pot(p_month, 'public',
    coalesce((select amount_kobo from public_income where month = p_month), 0) * s.public_creator_pct / 100, null);
end; $$ language plpgsql security definer set search_path = public;
revoke all on function public.close_month(date) from public, anon, authenticated;
grant execute on function public.close_month(date) to service_role;

create or replace function public.request_withdrawal() returns bigint as $$
declare me uuid := auth.uid(); v_bal bigint; v_min bigint;
begin
  if me is null or not public.is_approved_creator() then raise exception 'Only verified creators can withdraw'; end if;
  perform pg_advisory_xact_lock(hashtext('money' || me::text));
  if not exists (select 1 from school_payments p join institutions i on i.id = p.institution_id and i.verified
                 where p.month >= date_trunc('month', current_date) - interval '2 months' and p.amount_kobo > 0
                   and public.teaches_at(me, i.id)) then
    raise exception 'Join a paying institution to withdraw';
  end if;
  select coalesce(sum(amount_kobo), 0) into v_bal from earning_lines where user_id = me;
  select withdraw_min_kobo into v_min from money_settings;
  if v_bal < v_min then raise exception 'You can withdraw from NGN %', v_min / 100; end if;
  insert into withdrawals (user_id, amount_kobo) values (me, v_bal);
  insert into earning_lines (user_id, month, source, amount_kobo) values (me, date_trunc('month', current_date), 'withdrawal', -v_bal);
  return v_bal;
end; $$ language plpgsql security definer set search_path = public;
revoke all on function public.request_withdrawal() from public, anon;
grant execute on function public.request_withdrawal() to authenticated;

create or replace function public.decide_withdrawal(p_id uuid, p_paid boolean) returns void as $$
declare w withdrawals%rowtype;
begin
  update withdrawals set status = case when p_paid then 'paid' else 'refused' end, decided_at = now()
    where id = p_id and status = 'requested' returning * into w;
  if not found then raise exception 'Nothing to decide'; end if;
  if not p_paid then
    insert into earning_lines (user_id, month, source, amount_kobo) values (w.user_id, date_trunc('month', current_date), 'returned', w.amount_kobo);
  end if;
end; $$ language plpgsql security definer set search_path = public;
revoke all on function public.decide_withdrawal(uuid, boolean) from public, anon, authenticated;
grant execute on function public.decide_withdrawal(uuid, boolean) to service_role;

-- ------------------------------------------------------------ progress to creator
-- Shown as bars. The bar is not enforced yet: it switches on when everyone can post.
create or replace function public.creator_progress() returns jsonb as $$
  select jsonb_build_object(
    'readers', (select count(*) from author_follows where author_id = auth.uid()),
    'reads', (select coalesce(sum(view_count), 0) from publications where author_id = auth.uid())
           + (select coalesce(sum(view_count), 0) from feed_posts where author_id = auth.uid()),
    'verified', (select count(distinct (reader_id, publication_id)) from verified_reads where author_id = auth.uid()),
    'days', (select extract(day from now() - created_at)::int from auth.users where id = auth.uid()),
    'need', jsonb_build_object('readers', 100, 'reads', 5000, 'verified', 300, 'days', 30),
    'rising', jsonb_build_object('readers', 50, 'reads', 2500, 'days', 30));
$$ language sql security definer set search_path = public stable;
revoke all on function public.creator_progress() from public, anon;
grant execute on function public.creator_progress() to authenticated;

-- ------------------------------------------------------------ institution-appointed creators
alter table public.profiles add column if not exists creator_via text;
create table if not exists public.creator_appointments (
  id bigint generated always as identity primary key,
  institution_id uuid not null references public.institutions(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  at timestamptz not null default now(), by_user uuid, ended_at timestamptz
);
create unique index if not exists one_live_appointment on public.creator_appointments(institution_id, user_id) where ended_at is null;
alter table public.creator_appointments enable row level security;
revoke insert, update, delete on public.creator_appointments from anon, authenticated;
drop policy if exists "institution sees appointments" on public.creator_appointments;
create policy "institution sees appointments" on public.creator_appointments for select using (user_id = auth.uid() or public.inst_is_admin(institution_id));

create or replace function public.guard_creator_flag() returns trigger as $$
begin
  if current_user in ('authenticated', 'anon') then
    if new.is_creator and (tg_op = 'INSERT' or old.is_creator is distinct from true) then
      raise exception 'Becoming a creator needs approval';
    end if;
    if tg_op = 'INSERT' then new.creator_via := null;
    elsif new.creator_via is distinct from old.creator_via then raise exception 'Not allowed';
    end if;
  end if;
  return new;
end; $$ language plpgsql;

create or replace function public.sync_appointment(p_inst uuid, p_user uuid) returns void as $$
declare v_in boolean;
begin
  if p_inst is null or p_user is null or not exists (select 1 from profiles where id = p_user) then return; end if;
  v_in := public.teaches_at(p_user, p_inst) and exists (select 1 from institutions where id = p_inst and verified);
  if v_in then
    if (select count(*) from creator_appointments where institution_id = p_inst and ended_at is null) >= 50 then return; end if;
    insert into creator_appointments (institution_id, user_id, by_user) values (p_inst, p_user, auth.uid()) on conflict do nothing;
    update profiles set is_creator = true, creator_via = 'institution', creator_joined_at = now(),
      creator_handle = coalesce(creator_handle, 'author-' || left(p_user::text, 8)) where id = p_user and not coalesce(is_creator, false);
  else
    update creator_appointments set ended_at = now() where institution_id = p_inst and user_id = p_user and ended_at is null;
    update profiles set is_creator = false, creator_via = null where id = p_user and creator_via = 'institution'
      and not exists (select 1 from creator_appointments where user_id = p_user and ended_at is null);
  end if;
end; $$ language plpgsql security definer set search_path = public;
revoke all on function public.sync_appointment(uuid, uuid) from public, anon, authenticated;

create or replace function public.appointments_changed() returns trigger as $$
declare n jsonb := case when tg_op = 'DELETE' then null else to_jsonb(new) end;
  o jsonb := case when tg_op = 'INSERT' then null else to_jsonb(old) end; j jsonb; v_inst uuid;
begin
  foreach j in array array[n, o] loop
    if j is null then continue; end if;
    if tg_table_name = 'departments' then
      perform public.sync_appointment((j ->> 'institution_id')::uuid, (j ->> 'head_id')::uuid);
    else
      select institution_id into v_inst from departments where id = (j ->> 'department_id')::uuid;
      perform public.sync_appointment(v_inst, coalesce(j ->> 'profile_id', j ->> 'lecturer_id')::uuid);
    end if;
  end loop;
  return null;
end; $$ language plpgsql security definer set search_path = public;
drop trigger if exists trg_appoint on public.departments;
create trigger trg_appoint after insert or update of head_id or delete on public.departments for each row execute procedure public.appointments_changed();
drop trigger if exists trg_appoint on public.department_lecturers;
create trigger trg_appoint after insert or delete on public.department_lecturers for each row execute procedure public.appointments_changed();
drop trigger if exists trg_appoint on public.courses;
create trigger trg_appoint after insert or update of lecturer_id or delete on public.courses for each row execute procedure public.appointments_changed();

-- deleting an account (or institution) must still work
alter table public.earning_lines drop constraint if exists earning_lines_user_id_fkey;
alter table public.earning_lines add constraint earning_lines_user_id_fkey foreign key (user_id) references public.profiles(id) on delete cascade;
alter table public.withdrawals drop constraint if exists withdrawals_user_id_fkey;
alter table public.withdrawals add constraint withdrawals_user_id_fkey foreign key (user_id) references public.profiles(id) on delete cascade;
alter table public.school_payments drop constraint if exists school_payments_institution_id_fkey;
alter table public.school_payments add constraint school_payments_institution_id_fkey foreign key (institution_id) references public.institutions(id) on delete cascade;

notify pgrst, 'reload schema';
select 'ok' as reads_and_earnings;
