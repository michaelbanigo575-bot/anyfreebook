-- 066: a reader cannot start a class that was made before approval was required, and students get one
-- "live now" alert, not two. Run after 065. Safe to run twice.

create or replace function public.creators_host() returns trigger as $$
begin
  if current_user in ('authenticated', 'anon') and new.course_id is null and not public.is_approved_creator()
     and (tg_op = 'INSERT' or new.course_id is distinct from old.course_id
          or (new.status = 'live' and old.status is distinct from 'live')) then
    raise exception 'Only creators can hold this class';
  end if;
  return new;
end; $$ language plpgsql;
drop trigger if exists trg_creators_host on public.classrooms;
create trigger trg_creators_host before insert or update of course_id, status on public.classrooms
  for each row execute procedure public.creators_host();

-- 062 already tells students when a course class goes live
drop trigger if exists trg_tell_course_live on public.classrooms;
drop function if exists public.tell_course_live();

select 'ok' as readers_cannot_go_live;
