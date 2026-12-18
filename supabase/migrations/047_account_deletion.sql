-- 047: let an account be deleted without hitting a blocking link.
-- A few older columns point at profiles(id) with no delete rule, so removing
-- a user failed. Make each of those columns clear itself (set null) instead.
do $$
declare r record;
begin
  for r in
    select c.conname, c.conrelid::regclass as tbl, a.attname as col
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    where c.contype = 'f'
      and c.confrelid = 'public.profiles'::regclass
      and c.confdeltype = 'a'          -- "no action": blocks the delete
      and array_length(c.conkey, 1) = 1
      and not a.attnotnull
  loop
    execute format('alter table %s drop constraint %I', r.tbl, r.conname);
    execute format('alter table %s add constraint %I foreign key (%I) references public.profiles(id) on delete set null',
                   r.tbl, r.conname, r.col);
  end loop;
end $$;
