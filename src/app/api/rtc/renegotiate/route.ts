import { NextRequest } from 'next/server';
import { guard, mySession, reply, sdpOf } from '@/lib/rtc/guard';
import { renegotiate } from '@/lib/rtc/sfu';

export const dynamic = 'force-dynamic';

/** The browser's answer to the media server's offer, after pulling tracks. */
export async function POST(request: NextRequest) {
  const g = await guard(request, 'reneg', 90);
  if ('fail' in g) return g.fail;
  const mine = await mySession(g.service, g.call, g.user.id);
  const sdp = sdpOf(g.body.sdp);
  if (!mine || !sdp) return reply({ error: mine ? 'bad-request' : 'unavailable' }, mine ? 400 : 403);
  const r = await renegotiate(mine.session, sdp);
  return reply(r.data, r.ok ? 200 : 502);
}
