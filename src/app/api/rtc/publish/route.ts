import { NextRequest } from 'next/server';
import { guard, mySession, reply, sdpOf } from '@/lib/rtc/guard';
import { publishTracks } from '@/lib/rtc/sfu';

export const dynamic = 'force-dynamic';
const NAMES = new Set(['audio', 'video', 'screen']);

/** Send my microphone, camera or screen to the media server. Only the three known track names are accepted. */
export async function POST(request: NextRequest) {
  const g = await guard(request, 'publish', 60);
  if ('fail' in g) return g.fail;
  const mine = await mySession(g.service, g.call, g.user.id);
  if (!mine) return reply({ error: 'unavailable' }, 403);
  const sdp = sdpOf(g.body.sdp);
  const raw = Array.isArray(g.body.tracks) ? g.body.tracks : [];
  const tracks = raw.slice(0, 3).map(t => ({ mid: String((t as { mid?: unknown }).mid ?? ''), trackName: String((t as { trackName?: unknown }).trackName ?? '') }));
  if (!sdp || !tracks.length || tracks.some(t => !/^[0-9]{1,3}$/.test(t.mid) || !NAMES.has(t.trackName))) return reply({ error: 'bad-request' }, 400);
  const r = await publishTracks(mine.session, sdp, tracks);
  return reply(r.data, r.ok ? 200 : 502);
}
