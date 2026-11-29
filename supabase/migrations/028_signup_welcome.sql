-- Welcome at sign-up. Run after 027_official_name.sql.
--
-- 1. Every new account gets one notification (the bell) linking to the welcome page and rules.
-- 2. Each account is asked ONCE whether it is 18 or over. Saying yes turns chat on, which also sends
--    the welcome direct message if it is switched on. Saying no is remembered, so it is not asked
--    again. Nobody's age is assumed.

alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in ('live_class', 'new_publication', 'new_post', 'welcome'));

create or replace function public.notify_welcome()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- a notification problem must never stop someone signing up
  begin
    insert into notifications (user_id, type, title, link)
      values (new.id, 'welcome', 'Welcome to ANYFREEBOOK! See what you can do here and our community rules.', '/welcome');
  exception when others then
    raise warning 'welcome notification not created: %', sqlerrm;
  end;
  return null;
end $$;
drop trigger if exists notify_welcome on public.profiles;
create trigger notify_welcome after insert on public.profiles for each row execute function public.notify_welcome();

create table if not exists public.chat_age_answers (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  adult boolean not null,
  answered_at timestamptz not null default now()
);
alter table public.chat_age_answers enable row level security;
revoke all on public.chat_age_answers from anon, authenticated;

-- Should this person be asked now? Not if they have answered, already use chat, or chat is closed to them.
create or replace function public.chat_should_ask_age()
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null
    and exists (select 1 from profiles where id = auth.uid())
    and not exists (select 1 from chat_age_answers where user_id = auth.uid())
    and not exists (select 1 from chat_settings where user_id = auth.uid())
    and chat_allowed(auth.uid());
$$;

create or replace function public.chat_answer_age(p_is_adult boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'chat:sign-in-required'; end if;
  if p_is_adult is null then raise exception 'chat:unavailable'; end if;
  if p_is_adult then perform chat_enable(true); end if;
  insert into chat_age_answers (user_id, adult) values (auth.uid(), p_is_adult)
    on conflict (user_id) do update set adult = excluded.adult, answered_at = now();
end $$;

revoke all on function public.notify_welcome(), public.chat_should_ask_age(), public.chat_answer_age(boolean)
  from public, anon, authenticated;
grant execute on function public.chat_should_ask_age(), public.chat_answer_age(boolean) to authenticated;
