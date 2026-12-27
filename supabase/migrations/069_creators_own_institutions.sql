-- 069: only an approved creator can set up an institution. Safe to run twice.
-- Institutions that already exist, and their owners, are not touched.

drop policy if exists "owner creates institution" on public.institutions;
create policy "owner creates institution" on public.institutions
  for insert with check (auth.uid() = owner_id and public.is_approved_creator());

select 'ok' as creators_own_institutions;
