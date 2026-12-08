import { NextRequest } from 'next/server';
import { guard, reply } from '@/lib/rtc/guard';
import { sendPush, vapidKeys, type PushTarget } from '@/lib/push/send';

export const dynamic = 'force-dynamic';
const MAX_SENDS = 100;
const seen = new Map<string, number>();

/** "Someone is calling": tells the other person, or the group members, that a call the caller just started is open. */
export async function POST(request: NextRequest) {
  const g = await guard(request, 'notify', 10);
  if ('fail' in g) return g.fail;
  const keys = vapidKeys();
  if (!keys) return reply({ sent: 0, reason: 'not-set-up' });
  if (seen.has(g.call)) return reply({ sent: 0 });
  seen.set(g.call, Date.now());
  if (seen.size > 500) for (const [k, t] of Array.from(seen)) if (Date.now() - t > 10 * 60_000) seen.delete(k);
  const { data } = await g.service.rpc('push_targets_for_call', { p_call: g.call, p_caller: g.user.id });
  const list = (Array.isArray(data) ? data : []).slice(0, MAX_SENDS) as (PushTarget & { caller_name: string; group_name?: string | null; video?: boolean })[];
  let sent = 0;
  await Promise.all(list.map(async t => {
    const name = String(t.caller_name || 'Someone').slice(0, 40);
    const what = t.video ? 'video call' : 'call';
    const title = t.group_name ? `${name} started a ${what} in ${String(t.group_name).slice(0, 40)}` : `${name} is calling`;
    const result = await sendPush(t, { title, body: t.group_name ? 'Tap to join.' : 'Tap to answer.', url: `/messages?answer=${g.call}${t.video ? '&video=1' : ''}`, tag: `call-${g.call}`, call: !t.group_name }, keys);
    if (result.ok) sent++;
    await g.service.rpc('push_result', { p_endpoint: t.endpoint, p_ok: result.ok, p_gone: result.gone });
  }));
  return reply({ sent });
}
