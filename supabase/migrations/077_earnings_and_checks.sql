-- 077: earnings screens, held (suspicious) reads and month close. Run after 076. Safe to run twice.
insert into public.feature_switches (key, is_on) values ('earnings', false) on conflict (key) do nothing;

-- ------------------------------------------------------------ suspicious reads are held
-- A person's verified reads beyond 20 in one day earn nothing until the owner admin releases them.
alter table public.verified_reads add column if not exists held boolean not null default false;
create or replace function public.hold_suspicious_read() returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.held := (select count(*) from verified_reads where reader_id = new.reader_id and day = new.day) >= 20;
  return new;
end $$;
drop trigger if exists trg_hold_read on public.verified_reads;
create trigger trg_hold_read before insert on public.verified_reads for each row execute function public.hold_suspicious_read();

create or replace function public.split_pot(p_month date, p_key text, p_money bigint, p_inst uuid) returns void as $$
declare v_total bigint; v_pot bigint; v_paid bigint := 0;
begin
  v_pot := p_money + coalesce((select amount_kobo from pot_carry where pot = p_key), 0);
  select count(*) into v_total from verified_reads v join profiles p on p.id = v.author_id and p.is_creator
    where not v.held and v.day >= p_month and v.day < p_month + interval '1 month'
      and v.pot = case when p_inst is null then 'public' else 'school' end
      and (p_inst is null or v.institution_id = p_inst);
  if v_total > 0 and v_pot > 0 then
    with shares as (
      select v.author_id, count(*) n from verified_reads v join profiles p on p.id = v.author_id and p.is_creator
      where not v.held and v.day >= p_month and v.day < p_month + interval '1 month'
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

-- money recorded after its month was closed would never be shared, so it is refused
create or replace function public.refuse_closed_month() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from month_closes where month = new.month) then raise exception 'That month is already closed'; end if;
  return new;
end $$;
drop trigger if exists trg_closed_month on public.school_payments;
create trigger trg_closed_month before insert or update on public.school_payments for each row execute function public.refuse_closed_month();
drop trigger if exists trg_closed_month on public.public_income;
create trigger trg_closed_month before insert or update on public.public_income for each row execute function public.refuse_closed_month();

-- ------------------------------------------------------------ what a creator sees
create or replace function public.creator_money() returns jsonb language sql stable security definer set search_path = public as $$
  select case when not public.is_approved_creator() then null else jsonb_build_object(
    'balance', (select coalesce(sum(amount_kobo), 0) from earning_lines where user_id = auth.uid()),
    'minimum', (select withdraw_min_kobo from money_settings),
    'paying_school', exists (select 1 from school_payments p join institutions i on i.id = p.institution_id and i.verified
        where p.month >= date_trunc('month', current_date) - interval '2 months' and p.amount_kobo > 0
          and public.teaches_at(auth.uid(), i.id)),
    'reads_this_month', (select count(*) from verified_reads where author_id = auth.uid() and not held and day >= date_trunc('month', current_date)),
    'open', exists (select 1 from withdrawals where user_id = auth.uid() and status = 'requested'),
    'lines', coalesce((select jsonb_agg(x) from (select e.month, e.source, e.reads, e.amount_kobo, i.name as school
        from earning_lines e left join institutions i on i.id = e.institution_id
        where e.user_id = auth.uid() order by e.id desc limit 24) x), '[]'::jsonb)) end
$$;
revoke all on function public.creator_money() from public, anon;
grant execute on function public.creator_money() to authenticated;

-- ------------------------------------------------------------ what a school sees
create or replace function public.institution_billing(p_institution uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select case when not coalesce(public.inst_is_admin(p_institution), false) then null else jsonb_build_object(
    'students', (select count(distinct s.profile_id) from course_students s join courses c on c.id = s.course_id
        join departments d on d.id = c.department_id where d.institution_id = p_institution and s.status = 'active'),
    'free_students', (select free_students from money_settings),
    'fee', (select student_fee_kobo from money_settings),
    'due', public.institution_fee(p_institution),
    'payments', coalesce((select jsonb_agg(x) from (select month, amount_kobo from school_payments
        where institution_id = p_institution order by month desc limit 24) x), '[]'::jsonb)) end
$$;
revoke all on function public.institution_billing(uuid) from public, anon;
grant execute on function public.institution_billing(uuid) to authenticated;

-- ------------------------------------------------------------ automatic month close
-- On the 10th, the month before is closed, but only if money was recorded for it.
create or replace function public.auto_close_month() returns void language plpgsql security definer set search_path = public as $$
declare m date := (date_trunc('month', current_date) - interval '1 month')::date;
begin
  if not exists (select 1 from month_closes where month = m)
     and (exists (select 1 from school_payments where month = m) or exists (select 1 from public_income where month = m)) then
    perform public.close_month(m);
  end if;
end $$;
revoke all on function public.auto_close_month() from public, anon, authenticated;
do $$
begin
  create extension if not exists pg_cron;
  perform cron.schedule('close-month', '0 3 10 * *', 'select public.auto_close_month()');
exception when others then raise notice 'Automatic close is not available here: %', sqlerrm;
end $$;

select 'ok' as earnings, exists (select 1 from pg_extension where extname = 'pg_cron') as automatic_close;
