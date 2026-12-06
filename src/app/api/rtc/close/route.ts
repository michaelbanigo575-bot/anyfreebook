import { NextRequest } from 'next/server';
import { guard, mySession, reply } from '@/lib/rtc/guard';
import { closeTracks } from '@/lib/rtc/sfu';

export const dynamic = 'force-dynamic';

/** Stop sending or receiving some tracks (turning the camera off, or no longer watching someone). */
export async function POST(request: NextRequest) {
  const g = await guard(request, 'close', 90);
  if ('fail' in g) return g.fail;
  const mine = await mySession(g.service, g.call, g.user.id);
  if (!mine) return reply({ error: 'unavailable' }, 403);
  const mids = (Array.isArray(g.body.mids) ? g.body.mids : []).slice(0, 16).map(String).filter(m => /^[0-9]{1,3}$/.test(m));
  if (!mids.length) return reply({ error: 'bad-request' }, 400);
  const r = await closeTracks(mine.session, mids);
  return reply(r.data, r.ok ? 200 : 502);
}
