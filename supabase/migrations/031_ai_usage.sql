-- 031_ai_usage.sql — daily limits for ANYFREEBOOK AI, so costs can't run away.
-- Run BEFORE deploying the code that uses it. Safe to re-run.
begin;

create table if not exists public.ai_limits (
  id boolean primary key default true check (id),
  per_user_per_day int not null default 15,
  everyone_per_day int not null default 300
);
insert into public.ai_limits (id) values (true) on conflict (id) do nothing;

-- one row per person per day: only a count. What people type is not stored.
create table if not exists public.ai_usage (
  user_id uuid not null references public.profiles(id) on delete cascade,
  day date not null,
  used int not null default 0,
  primary key (user_id, day)
);
alter table public.ai_limits enable row level security;
alter table public.ai_usage enable row level security;
revoke all on public.ai_limits, public.ai_usage from anon, authenticated;

-- Takes one turn and returns how many this person has left today. Server only.
create or replace function public.ai_take(p_user uuid)
returns int language plpgsql security definer set search_path = public as $$
declare l ai_limits; v_day date := (now() at time zone 'utc')::date; v_used int; v_all bigint;
begin
  select * into l from ai_limits;
  -- one at a time, so many requests at once cannot slip past a limit
  perform pg_advisory_xact_lock(hashtext('ai:usage'));
  select coalesce(sum(used), 0) into v_all from ai_usage where day = v_day;
  if v_all >= l.everyone_per_day then raise exception 'ai:app-limit'; end if;
  select used into v_used from ai_usage where user_id = p_user and day = v_day;
  if coalesce(v_used, 0) >= l.per_user_per_day then raise exception 'ai:daily-limit'; end if;
  insert into ai_usage (user_id, day, used) values (p_user, v_day, 1)
    on conflict (user_id, day) do update set used = ai_usage.used + 1;
  return l.per_user_per_day - coalesce(v_used, 0) - 1;
end $$;

-- A turn that produced nothing is handed back.
create or replace function public.ai_give_back(p_user uuid)
returns void language sql security definer set search_path = public as $$
  update ai_usage set used = greatest(used - 1, 0) where user_id = p_user and day = (now() at time zone 'utc')::date;
$$;

revoke all on function public.ai_take(uuid), public.ai_give_back(uuid) from public, anon, authenticated;
grant execute on function public.ai_take(uuid), public.ai_give_back(uuid) to service_role;

commit;
