-- 068_security_hardening.sql
--
-- Security upgrade, 2026-12-26. Safe to run more than once.
-- Run on the TEST project first, check the app, then on live.
--
-- 1. Pin the search path of every SECURITY DEFINER function written without one.
--    A definer function runs with its owner's rights; without a fixed search_path a
--    user who can create objects in another schema on the path could make it call
--    their own function or table instead. Pinning it closes that door.
-- 2. Nobody can add rows to `referrals` from the browser. The old policy let any
--    visitor insert a referral row for anyone (it only feeds the admin leaderboard
--    today, but it would be a fraud vector the day referrals earn rewards).
--    Referral rows are written by the sign-up trigger, which bypasses RLS.

do $$
declare
  sigs text[] := array[
    'public.add_institution_owner_member()',
    'public.bump_classroom_session_counts()',
    'public.bump_comment_count()',
    'public.bump_follower_count()',
    'public.bump_institution_member_count()',
    'public.bump_like_count()',
    'public.bump_save_count()',
    'public.handle_new_user()',
    'public.increment_feed_view(uuid)',
    'public.increment_pub_view(text)',
    'public.record_pub_read(text, text, int, int, uuid, int, boolean)'
  ];
  s text;
begin
  foreach s in array sigs loop
    if to_regprocedure(s) is not null then
      execute format('alter function %s set search_path = public, pg_temp', s);
    else
      raise notice 'skipped (not found): %', s;
    end if;
  end loop;
end $$;

drop policy if exists "system inserts referrals" on public.referrals;
