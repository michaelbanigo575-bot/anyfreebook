-- 071: students see a class file only after the host has shown it. The host sees everything.
-- Run after 070. Safe to run twice. Files added before this script stay visible.

do $$
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'class_materials' and column_name = 'shown_at') then
    alter table public.class_materials add column shown_at timestamptz;
    update public.class_materials set shown_at = created_at;
  end if;
end $$;

-- showing something (classrooms.material_url) marks it as shown for good, so students can revise it
create or replace function public.class_material_mark_shown() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.material_url is not null then
    update class_materials m set shown_at = now()
    where m.classroom_id = new.id and m.shown_at is null and m.removed_at is null
      and (m.url = new.material_url
        or (m.kind = 'book' and exists (select 1 from publications p where p.id = m.publication_id
              and new.material_url = coalesce(nullif(p.external_url, ''), '/read/' || p.slug))));
  end if;
  return new;
end $$;
drop trigger if exists trg_class_material_shown on public.classrooms;
create trigger trg_class_material_shown after update of material_url on public.classrooms
  for each row execute procedure public.class_material_mark_shown();

-- whatever is on screen right now counts as shown
update public.class_materials m set shown_at = now() from public.classrooms c
  where c.id = m.classroom_id and c.material_url = m.url and m.shown_at is null;

create or replace function public.class_materials_list(p_classroom uuid)
returns table (id uuid, kind text, title text, url text, size_bytes int, book_slug text, book_file text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select m.id, m.kind, m.title, m.url, m.size_bytes, p.slug, p.external_url, m.created_at
  from class_materials m left join publications p on p.id = m.publication_id and p.status = 'published'
  where m.classroom_id = p_classroom and m.removed_at is null
    and (m.kind <> 'book' or p.id is not null)
    and class_material_may_see(p_classroom, auth.uid())
    and (m.shown_at is not null or class_is_host(p_classroom, auth.uid()))
  order by m.created_at;
$$;

select 'ok' as files_hidden_until_shown;
