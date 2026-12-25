import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase/server';
import { rateLimitEdge } from '@/lib/rateLimit';
import { sendPush, vapidKeys, type PushTarget } from '@/lib/push/send';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });

/**
 * Called by the database when alerts land in people's inboxes: "send these to their phones".
 * It needs no password because it can only send an alert that already exists, to its own owner, once:
 * the database claims each one as it hands it over, and ignores anything read or older than ten minutes.
 */
export async function POST(request: NextRequest) {
  const from = request.headers.get('cf-connecting-ip') || request.headers.get('x-forwarded-for') || 'unknown';
  if (!(await rateLimitEdge(`push-inbox:${from}`, 300, 60_000)).ok) return reply({ error: 'slow-down' }, 429);
  const keys = vapidKeys();
  if (!keys) return reply({ sent: 0, reason: 'not-set-up' });

  const b = (await request.json().catch(() => null)) as { ids?: unknown } | null;
  const ids = Array.isArray(b?.ids) ? b.ids.filter((i): i is string => typeof i === 'string' && UUID.test(i)).slice(0, 20) : [];
  if (!ids.length) return reply({ error: 'bad-request' }, 400);

  const sb = createServiceClient();
  const { data } = await sb.rpc('push_targets_for_notices', { p_ids: ids });
  const list = (Array.isArray(data) ? data : []).slice(0, 100) as (PushTarget & { notice_id: string; title: string; link: string })[];
  let sent = 0;
  await Promise.all(list.map(async t => {
    const result = await sendPush(t, { title: 'ANYFREEBOOK', body: String(t.title).slice(0, 140), url: t.link.startsWith('/') ? t.link : '/inbox', tag: `n-${t.notice_id}` }, keys);
    if (result.ok) sent++;
    await sb.rpc('push_result', { p_endpoint: t.endpoint, p_ok: result.ok, p_gone: result.gone });
  }));
  return reply({ sent });
}
