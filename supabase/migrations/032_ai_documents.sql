-- 032_ai_documents.sql — limits for long documents in ANYFREEBOOK AI. Run after 031. Safe to re-run.
begin;

alter table public.ai_limits add column if not exists docs_per_user_per_day int not null default 1;
alter table public.ai_limits add column if not exists docs_everyone_per_day int not null default 20;

-- only counts are kept: nothing of what was asked or written
create table if not exists public.ai_documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  day date not null,
  sections int not null,
  calls int not null default 0,
  written int not null default 0
);
create index if not exists idx_ai_documents_day on public.ai_documents(day, user_id);
alter table public.ai_documents enable row level security;
revoke all on public.ai_documents from anon, authenticated;

create or replace function public.ai_doc_start(p_user uuid, p_sections int)
returns uuid language plpgsql security definer set search_path = public as $$
declare l ai_limits; v_day date := (now() at time zone 'utc')::date; v_id uuid;
begin
  if p_sections < 2 or p_sections > 10 then raise exception 'ai:failed'; end if;
  select * into l from ai_limits;
  perform pg_advisory_xact_lock(hashtext('ai:usage'));
  -- a document that produced nothing doesn't use up the day, but repeated starts are still limited
  if (select count(*) from ai_documents where user_id = p_user and day = v_day and written > 0) >= l.docs_per_user_per_day
     or (select count(*) from ai_documents where user_id = p_user and day = v_day) >= l.docs_per_user_per_day + 2 then
    raise exception 'ai:doc-limit';
  end if;
  if (select count(*) from ai_documents where day = v_day) >= l.docs_everyone_per_day then raise exception 'ai:app-limit'; end if;
  insert into ai_documents (user_id, day, sections) values (p_user, v_day, p_sections) returning id into v_id;
  return v_id;
end $$;

-- One attempt at one section. A few spare attempts cover dropped connections.
create or replace function public.ai_doc_call(p_user uuid, p_doc uuid, p_index int)
returns void language plpgsql security definer set search_path = public as $$
declare d ai_documents;
begin
  select * into d from ai_documents where id = p_doc and user_id = p_user for update;
  if not found or d.day < (now() at time zone 'utc')::date - 1 then raise exception 'ai:doc-expired'; end if;
  if p_index < 0 or p_index >= d.sections or d.calls >= d.sections + 4 or d.written >= d.sections then
    raise exception 'ai:doc-used';
  end if;
  update ai_documents set calls = calls + 1 where id = p_doc;
end $$;

create or replace function public.ai_doc_written(p_user uuid, p_doc uuid)
returns void language sql security definer set search_path = public as $$
  update ai_documents set written = least(written + 1, sections) where id = p_doc and user_id = p_user;
$$;

revoke all on function public.ai_doc_start(uuid, int), public.ai_doc_call(uuid, uuid, int), public.ai_doc_written(uuid, uuid) from public, anon, authenticated;
grant execute on function public.ai_doc_start(uuid, int), public.ai_doc_call(uuid, uuid, int), public.ai_doc_written(uuid, uuid) to service_role;

commit;
