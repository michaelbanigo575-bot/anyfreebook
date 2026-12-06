import { NextRequest } from 'next/server';
import { guard, mySession, reply } from '@/lib/rtc/guard';
import { updateTracks, type Rid } from '@/lib/rtc/sfu';

export const dynamic = 'force-dynamic';
const RIDS = new Set(['f', 'h', 'q']);

/** Change how big a picture I receive from someone (the active speaker gets a bigger one). Only affects my own subscriptions. */
export async function POST(request: NextRequest) {
  const g = await guard(request, 'update', 40);
  if ('fail' in g) return g.fail;
  const mine = await mySession(g.service, g.call, g.user.id);
  if (!mine) return reply({ error: 'unavailable' }, 403);
  const items = (Array.isArray(g.body.items) ? g.body.items : []).slice(0, 8).map(t => ({ mid: String((t as { mid?: unknown }).mid ?? ''), rid: String((t as { rid?: unknown }).rid ?? '') }))
    .filter(t => /^[0-9]{1,3}$/.test(t.mid) && RIDS.has(t.rid)) as { mid: string; rid: Rid }[];
  if (!items.length) return reply({ error: 'bad-request' }, 400);
  const r = await updateTracks(mine.session, items);
  return reply(r.data, r.ok ? 200 : 502);
}
