import { createClient } from '@/lib/supabase/server';

/** What the signed-in person has blocked or reported, so those items can be left out of a page. */
export async function getHiddenForMe() {
  const blocked = new Set<string>();
  const reported = new Set<string>();
  try {
    const sb = await createClient();
    const { data: { user } } = await sb.auth.getUser();
    if (!user) return { blocked, reported };
    const [b, r] = await Promise.all([
      sb.from('chat_blocks').select('blocked_id').eq('blocker_id', user.id).limit(2000),
      sb.from('content_reports').select('kind, ref_id').eq('reporter_id', user.id).limit(2000),
    ]);
    for (const x of (b.data || []) as { blocked_id: string }[]) blocked.add(x.blocked_id);
    for (const x of (r.data || []) as { kind: string; ref_id: string }[]) reported.add(`${x.kind}:${x.ref_id}`);
  } catch { /* nothing hidden if the lookup fails */ }
  return { blocked, reported };
}
