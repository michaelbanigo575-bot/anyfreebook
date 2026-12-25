-- ANYFREEBOOK: written feed posts get the same five reactions as books.
-- Run in Supabase Dashboard -> SQL Editor. TEST PROJECT FIRST. Safe to run twice.

alter table public.feed_post_likes add column if not exists reaction text not null default 'love';
alter table public.feed_post_likes drop constraint if exists feed_post_likes_reaction_check;
alter table public.feed_post_likes add constraint feed_post_likes_reaction_check
  check (reaction in ('love', 'insightful', 'brilliant', 'enjoyed', 'helpful'));

-- Pinning or archiving a group failed with "permission denied": the rule on chat_group_prefs used a
-- function signed-in people may not call. This one only ever answers about the person asking.
create or replace function public.chat_group_is_mine(p_group uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.chat_group_is_member(p_group, auth.uid());
$$;
revoke all on function public.chat_group_is_mine(uuid) from public, anon;
grant execute on function public.chat_group_is_mine(uuid) to authenticated;
drop policy if exists "own group prefs" on public.chat_group_prefs;
create policy "own group prefs" on public.chat_group_prefs for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.chat_group_is_mine(group_id));

select 'ok' as feed_post_reactions;
