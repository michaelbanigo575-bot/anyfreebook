-- 048: report posts, comments, books and classes. Blocking reuses chat_blocks.
create table if not exists public.content_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid references public.profiles(id) on delete set null,
  reported_id uuid references public.profiles(id) on delete set null,
  kind text not null check (kind in ('post', 'publication', 'comment', 'class')),
  ref_id uuid not null,
  reason text not null check (reason in ('spam', 'harassment', 'sexual', 'copyright', 'other')),
  details text not null default '' check (char_length(details) <= 1000),
  -- a copy of the content, so the evidence survives if it is deleted
  snapshot text not null default '' check (char_length(snapshot) <= 4000),
  status text not null default 'open' check (status in ('open', 'reviewed', 'closed')),
  handled_by text,
  handled_at timestamptz,
  admin_note text not null default '' check (char_length(admin_note) <= 1000),
  created_at timestamptz not null default now()
);
create unique index if not exists uq_content_reports_once on public.content_reports(reporter_id, kind, ref_id);
create index if not exists idx_content_reports_open on public.content_reports(status, created_at desc);

alter table public.content_reports enable row level security;
-- People can see only their own reports (so reported items stay hidden for them). Only the server writes.
revoke all on public.content_reports from anon, authenticated;
grant select on public.content_reports to authenticated;
drop policy if exists "own content reports" on public.content_reports;
create policy "own content reports" on public.content_reports for select to authenticated
  using (reporter_id = auth.uid());
