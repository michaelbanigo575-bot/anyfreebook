import { NextRequest } from 'next/server';
import { guard, mySession, reply } from '@/lib/rtc/guard';
import { pullTracks, type Rid } from '@/lib/rtc/sfu';

export const dynamic = 'force-dynamic';
const MAX_PULL = 16;
const RIDS = new Set(['f', 'h', 'q']);

/**
 * Listen to or watch other people. Each wanted track is checked in the database: the other person must be in this
 * same call, not blocked, and (for sound) not muted by a host. Tracks that fail the check are simply left out.
 */
export async function POST(request: NextRequest) {
  const g = await guard(request, 'pull', 90);
  if ('fail' in g) return g.fail;
  const mine = await mySession(g.service, g.call, g.user.id);
  if (!mine) return reply({ error: 'unavailable' }, 403);
  const wanted = (Array.isArray(g.body.tracks) ? g.body.tracks : []).slice(0, MAX_PULL) as { session?: unknown; track?: unknown; rid?: unknown }[];
  const allowed: { session: string; track: string; rid?: Rid }[] = [];
  await Promise.all(wanted.map(async w => {
    const session = typeof w.session === 'string' && w.session.length < 100 ? w.session : '';
    const track = w.track === 'audio' || w.track === 'video' || w.track === 'screen' ? w.track : '';
    if (!session || !track) return;
    const { data } = await g.service.rpc('call_may_pull', { p_call: g.call, p_user: g.user.id, p_session: session, p_track: track });
    if (data === true) allowed.push({ session, track, rid: typeof w.rid === 'string' && RIDS.has(w.rid) ? (w.rid as Rid) : undefined });
  }));
  if (!allowed.length) return reply({ tracks: [], skipped: wanted.length });
  const r = await pullTracks(mine.session, allowed);
  return reply({ ...r.data, skipped: wanted.length - allowed.length }, r.ok ? 200 : 502);
}
