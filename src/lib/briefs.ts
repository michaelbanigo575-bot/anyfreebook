import { createClient } from '@/lib/supabase/client';
import { uploadCoverImage, uploadTutorialVideo } from '@/lib/creators/client';

export type Brief = {
  id: string; author_id: string; kind: 'text' | 'photo' | 'video'; body: string;
  media_url: string | null; target_url: string | null; created_at: string;
  author: { display_name: string | null; creator_handle: string | null; avatar_url: string | null } | null;
};

export const BRIEF_REACTIONS: [string, string, string][] = [
  ['love', '❤️', 'Love'], ['wow', '😮', 'Wow'], ['insightful', '💡', 'Insightful'],
  ['brilliant', '✨', 'Brilliant'], ['enjoyed', '😊', 'Enjoyed'], ['helpful', '👍', 'Helpful'],
];

const DAY = 24 * 60 * 60 * 1000;

/** Briefs from the last 24 hours, oldest first, without people you blocked or Briefs you reported. */
export async function liveBriefs(userId?: string) {
  const sb = createClient();
  const { data, error } = await sb.from('briefs')
    .select('id, author_id, kind, body, media_url, target_url, created_at, author:profiles!briefs_author_id_fkey(display_name, creator_handle, avatar_url)')
    .gt('created_at', new Date(Date.now() - DAY).toISOString())
    .order('created_at', { ascending: false }).limit(150);
  if (error) return { briefs: [] as Brief[], seen: new Set<string>(), mine: new Map<string, string>(), followed: new Set<string>() };
  let briefs = ((data || []) as unknown as Brief[]).reverse();
  const seen = new Set<string>(), mine = new Map<string, string>(), followed = new Set<string>();
  if (userId && briefs.length) {
    const [v, f, b, r] = await Promise.all([
      sb.from('brief_views').select('brief_id, reaction').eq('viewer_id', userId).in('brief_id', briefs.map(x => x.id)),
      sb.from('author_follows').select('author_id').eq('follower_id', userId).limit(500),
      sb.from('chat_blocks').select('blocked_id').eq('blocker_id', userId).limit(2000),
      sb.from('content_reports').select('ref_id').eq('reporter_id', userId).eq('kind', 'brief').limit(500),
    ]);
    for (const x of v.data || []) { seen.add(x.brief_id); if (x.reaction) mine.set(x.brief_id, x.reaction); }
    for (const x of f.data || []) followed.add(x.author_id);
    const blocked = new Set((b.data || []).map(x => x.blocked_id));
    const reported = new Set((r.data || []).map(x => x.ref_id));
    briefs = briefs.filter(x => !blocked.has(x.author_id) && !reported.has(x.id));
  }
  return { briefs, seen, mine, followed };
}

export async function markBrief(briefId: string, userId: string, change: { reaction?: string; opened?: boolean } = {}) {
  await createClient().from('brief_views').upsert(
    { brief_id: briefId, viewer_id: userId, ...change },
    { onConflict: 'brief_id,viewer_id', ignoreDuplicates: !Object.keys(change).length },
  );
}

/** Only the author gets rows back here. */
export async function briefNumbers(briefId: string) {
  const { data } = await createClient().from('brief_views').select('reaction, opened').eq('brief_id', briefId).limit(5000);
  const rows = data || [];
  return {
    views: rows.length,
    opened: rows.filter(x => x.opened).length,
    reactions: BRIEF_REACTIONS.map(([id, emoji]) => [emoji, rows.filter(x => x.reaction === id).length] as const).filter(x => x[1]),
  };
}

export async function deleteBrief(id: string) {
  const { error } = await createClient().from('briefs').delete().eq('id', id);
  return error ? 'Could not delete. Try again.' : null;
}

export async function createBrief(input: { body?: string; kind?: Brief['kind']; mediaUrl?: string | null; targetUrl?: string | null }) {
  const sb = createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return 'Sign in first.';
  const { error } = await sb.from('briefs').insert({
    author_id: user.id, kind: input.mediaUrl ? input.kind || 'photo' : 'text', body: (input.body || '').trim().slice(0, 500),
    media_url: input.mediaUrl || null, target_url: input.targetUrl || null,
  });
  // P0001 is one of our own rules (daily limit, paused), worth showing as written
  return error ? (error.code === 'P0001' ? error.message : 'Could not share the Brief. Try again.') : null;
}

export async function uploadBriefMedia(file: File) {
  const video = file.type.startsWith('video/');
  const up = video ? await uploadTutorialVideo(file) : await uploadCoverImage(file);
  return { ...up, kind: (video ? 'video' : 'photo') as Brief['kind'] };
}
