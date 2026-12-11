-- 045: "A", the scholarly honour. Amounts are whole thousandths of an A (1 unit = 0.001 A = NGN 10).
-- Stage one has no money in it: each account gets a free weekly grant to give away. What is received
-- is recorded as merit and cannot be spent again, so A cannot be passed in circles to inflate it.

create table if not exists public.a_config (
  id boolean primary key default true check (id),
  weekly_grant int not null default 100,      -- 0.100 A a week
  ngn_per_unit numeric not null default 10,
  ngn_per_usd numeric not null default 1400   -- edit as the rate moves; used only to show a dollar figure
);
insert into public.a_config (id) values (true) on conflict do nothing;

create table if not exists public.a_honours (
  id text primary key, title text not null, units int not null check (units > 0), tier int not null, sort int not null
);
insert into public.a_honours (id, title, units, tier, sort) values
  ('nod','Nod of Approval',1,1,1), ('margin','Margin Note',2,1,2), ('inkwell','Inkwell',3,1,3),
  ('bookmark','Silk Bookmark',5,1,4), ('footnote','Footnote',6,1,5), ('quill','Quill',8,1,6),
  ('citation','Citation',10,2,7), ('compass','Compass',15,2,8), ('lens','Magnifying Lens',20,2,9),
  ('hourglass','Hourglass',30,2,10), ('nib','Gold Nib',50,2,11), ('mortarboard','Mortarboard',80,2,12),
  ('lamp','Study Lamp',100,3,13), ('globe','Globe',150,3,14), ('medal','Medal of Merit',200,3,15),
  ('atom','Discovery',250,3,16), ('scroll','Diploma',300,3,17), ('column','Pillar of Learning',400,3,18),
  ('owl','Owl of Wisdom',800,4,19), ('telescope','Observatory',1000,4,20), ('helix','Breakthrough',1200,4,21),
  ('library','The Great Library',1500,4,22), ('laurel','Laurel Crown',2000,4,23), ('orrery','The Cosmos',3000,4,24)
on conflict (id) do update set title = excluded.title, units = excluded.units, tier = excluded.tier, sort = excluded.sort;

create table if not exists public.a_wallets (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  balance bigint not null default 0 check (balance >= 0),
  given bigint not null default 0,
  received bigint not null default 0,
  granted_week date
);

create table if not exists public.a_ledger (
  id uuid primary key default gen_random_uuid(),
  from_user uuid not null references public.profiles(id) on delete cascade,
  to_user uuid not null references public.profiles(id) on delete cascade,
  units int not null check (units > 0),
  honour text references public.a_honours(id),
  classroom_id uuid references public.classrooms(id) on delete set null,
  note text,
  created_at timestamptz not null default clock_timestamp()
);
create index if not exists a_ledger_to on public.a_ledger (to_user, created_at desc);
create index if not exists a_ledger_from on public.a_ledger (from_user, created_at desc);
create index if not exists a_ledger_class on public.a_ledger (classroom_id, created_at);

-- the teacher's choice for how honours appear to the whole class
create table if not exists public.a_class_settings (
  classroom_id uuid primary key references public.classrooms(id) on delete cascade,
  mode text not null default 'full' check (mode in ('full','calm','later','off'))
);

alter table public.a_config enable row level security;
alter table public.a_honours enable row level security;
alter table public.a_wallets enable row level security;
alter table public.a_ledger enable row level security;
alter table public.a_class_settings enable row level security;
-- no policies: everything goes through the functions below
revoke all on public.a_config, public.a_honours, public.a_wallets, public.a_ledger, public.a_class_settings from anon, authenticated;

create or replace function public.a_me()
returns table (balance bigint, given bigint, received bigint, weekly_grant int, ngn_per_unit numeric, ngn_per_usd numeric)
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); wk date := date_trunc('week', now())::date; g int;
begin
  if me is null then raise exception 'a:sign-in'; end if;
  select c.weekly_grant into g from a_config c;
  insert into a_wallets (user_id) values (me) on conflict do nothing;
  -- the grant tops the wallet up; unused grants do not pile up
  update a_wallets w set balance = greatest(w.balance, g), granted_week = wk
    where w.user_id = me and w.granted_week is distinct from wk;
  return query select w.balance, w.given, w.received, c.weekly_grant, c.ngn_per_unit, c.ngn_per_usd
    from a_wallets w, a_config c where w.user_id = me;
end $$;

create or replace function public.a_honour_list()
returns table (id text, title text, units int, tier int)
language sql stable security definer set search_path = public as $$
  select h.id, h.title, h.units, h.tier from a_honours h order by h.sort;
$$;

-- one way to move A: an honour at its listed price, or a plain share of any size
create or replace function public.a_transfer(p_to uuid, p_units int, p_honour text, p_classroom uuid, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); amount int := p_units; n int;
begin
  if me is null then raise exception 'a:sign-in'; end if;
  if p_to is null or p_to = me then raise exception 'a:self'; end if;
  if not exists (select 1 from profiles p where p.id = p_to) then raise exception 'a:no-one'; end if;
  if p_honour is not null then
    select h.units into amount from a_honours h where h.id = p_honour;
  end if;
  if amount is null or amount < 1 or amount > 100000 then raise exception 'a:amount'; end if;
  perform a_me();
  select count(*) into n from a_ledger l where l.from_user = me and l.created_at > now() - interval '1 minute';
  if n >= 20 then raise exception 'a:slow-down'; end if;
  update a_wallets w set balance = w.balance - amount, given = w.given + amount where w.user_id = me and w.balance >= amount;
  if not found then raise exception 'a:not-enough'; end if;
  insert into a_wallets (user_id, received) values (p_to, amount)
    on conflict (user_id) do update set received = a_wallets.received + excluded.received;
  insert into a_ledger (from_user, to_user, units, honour, classroom_id, note)
    values (me, p_to, amount, p_honour, p_classroom, nullif(left(btrim(coalesce(p_note, '')), 140), ''));
end $$;

create or replace function public.a_share(p_handle text, p_units int, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare who uuid;
begin
  select p.id into who from profiles p where lower(p.creator_handle) = lower(btrim(ltrim(btrim(p_handle), '@')));
  if who is null then raise exception 'a:no-one'; end if;
  perform a_transfer(who, p_units, null, null, p_note);
end $$;

create or replace function public.a_honour_host(p_classroom uuid, p_honour text)
returns void language plpgsql security definer set search_path = public as $$
declare host uuid;
begin
  select c.host_id into host from classrooms c where c.id = p_classroom and c.status = 'live';
  if host is null or auth.uid() is null or not class_may_view(p_classroom, auth.uid()) then raise exception 'a:class'; end if;
  perform a_transfer(host, null, p_honour, p_classroom, null);
end $$;

create or replace function public.a_class_mode(p_classroom uuid, p_mode text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not class_is_host(p_classroom, auth.uid()) then raise exception 'a:class'; end if;
  insert into a_class_settings (classroom_id, mode) values (p_classroom, p_mode)
    on conflict (classroom_id) do update set mode = excluded.mode;
end $$;

-- what the class has been sent since a moment, plus the teacher's setting (always one row at least)
create or replace function public.a_class_feed(p_classroom uuid, p_after timestamptz)
returns table (mode text, id uuid, honour text, sender text, sender_given bigint, sent_at timestamptz, server_now timestamptz)
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not class_may_view(p_classroom, auth.uid()) then raise exception 'a:class'; end if;
  return query
    with m as (select coalesce((select s.mode from a_class_settings s where s.classroom_id = p_classroom), 'full') as mode)
    select m.mode, e.id, e.honour, e.sender, e.given, e.created_at, clock_timestamp()
    from m left join lateral (
      select l.id, l.honour, coalesce(p.display_name::text, p.creator_handle::text, 'Reader') as sender, w.given, l.created_at
      from a_ledger l join profiles p on p.id = l.from_user join a_wallets w on w.user_id = l.from_user
      where l.classroom_id = p_classroom and l.honour is not null and l.created_at > coalesce(p_after, now())
      order by l.created_at limit 30
    ) e on true;
end $$;

create or replace function public.a_history()
returns table (id uuid, incoming boolean, other_name text, units int, title text, note text, sent_at timestamptz)
language sql stable security definer set search_path = public as $$
  select l.id, l.to_user = auth.uid(), coalesce(p.display_name::text, p.creator_handle::text, 'Reader'), l.units, h.title, l.note, l.created_at
  from a_ledger l
  join profiles p on p.id = case when l.to_user = auth.uid() then l.from_user else l.to_user end
  left join a_honours h on h.id = l.honour
  where l.to_user = auth.uid() or l.from_user = auth.uid()
  order by l.created_at desc limit 50;
$$;

revoke execute on function public.a_me(), public.a_honour_list(), public.a_transfer(uuid, int, text, uuid, text),
  public.a_share(text, int, text), public.a_honour_host(uuid, text), public.a_class_mode(uuid, text),
  public.a_class_feed(uuid, timestamptz), public.a_history() from public, anon, authenticated;
grant execute on function public.a_me(), public.a_share(text, int, text), public.a_honour_host(uuid, text),
  public.a_class_mode(uuid, text), public.a_class_feed(uuid, timestamptz), public.a_history() to authenticated;
grant execute on function public.a_honour_list() to anon, authenticated;

notify pgrst, 'reload schema';
