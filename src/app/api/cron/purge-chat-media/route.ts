import { cronAuthorized } from '@/lib/cronAuth';
import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

/**
 * Nightly cleanup of chat files and voice notes that are due to go:
 * voice notes 90 days after they were sent, and anything someone removed more than 30 days ago.
 * The database says which are due; this deletes the stored files and then tells the database they are gone.
 * The message stays in the chat and shows "no longer available".
 */
export async function GET(request: NextRequest) {
  if (!cronAuthorized(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  try {
    const sb = createServiceClient();
    let purged = 0;
    // up to 5 rounds of 200 a night; a backlog clears over the following nights
    for (let round = 0; round < 5; round++) {
      const { data, error } = await sb.rpc('chat_media_due', { p_limit: 200 });
      if (error) return NextResponse.json({ error: 'not-ready' }, { status: 500 });
      const due = (Array.isArray(data) ? data : []) as { media_id: string; path: string }[];
      if (!due.length) break;
      const removed = await sb.storage.from('chat-media').remove(due.map(d => d.path));
      if (removed.error) return NextResponse.json({ error: 'storage', purged }, { status: 500 });
      await sb.rpc('chat_media_purged', { p_ids: due.map(d => d.media_id) });
      purged += due.length;
      if (due.length < 200) break;
    }
    // class replays older than their retention time go the same way
    let replays = 0;
    for (let round = 0; round < 3; round++) {
      const { data } = await sb.rpc('class_recording_due', { p_limit: 50 });
      const due = (Array.isArray(data) ? data : []) as { id: string; path: string }[];
      if (!due.length) break;
      const removed = await sb.storage.from('class-recordings').remove(due.map(d => d.path));
      if (removed.error) break;
      await sb.rpc('class_recording_purged', { p_ids: due.map(d => d.id) });
      replays += due.length;
    }
    return NextResponse.json({ ok: true, purged, replays });
  } catch {
    return NextResponse.json({ error: 'failed' }, { status: 500 });
  }
}
