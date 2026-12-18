-- Tester survey from the Android app. One answer per signed-in person or per device.
create table if not exists public.app_survey (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  device_key text,
  device text,
  rating int not null check (rating between 1 and 5),
  worked text,
  broke text,
  created_at timestamptz not null default now()
);

create unique index if not exists app_survey_device_key on public.app_survey (device_key) where device_key is not null;

alter table public.app_survey enable row level security;
-- No policies: only the server (service role) writes and reads it.
