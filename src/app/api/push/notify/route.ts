import { NextRequest, NextResponse } from 'next/server';
import { createClient, createServiceClient } from '@/lib/supabase/server';
import { rateLimitEdge } from '@/lib/rateLimit';
import { sendPush, vapidKeys, type PushTarget } from '@/lib/push/send';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
/** Pushes sent from one request. A 50-person group is well inside this. */
const MAX_SENDS = 100;
const seen = new Map<string, number>();

/**
 * Called by the sender's own browser right after a chat message goes out: "tell the others".
 * It trusts nothing from the browser except which chat. The server checks that the signed-in person really did just
 * send the latest message there (so nobody can notify on someone else's behalf, or repeat it), then finds who should
 * be told (the database applies blocks, mutes, switches and quiet hours) and sends. The notification says who wrote,
 * never what they wrote.
 */
export async function POST(request: NextRequest) {
  const origin = request.headers.get('origin');
  if (origin) {
    let host = '';
    try { host = new URL(origin).host; } catch { /* treated as foreign */ }
    if (host !== request.headers.get('host')) return reply({ error: 'forbidden' }, 403);
  }
  const { data: { user } } = await (await createClient()).auth.getUser();
  if (!user) return reply({ error: 'sign-in' }, 401);
  if (!(await rateLimitEdge(`push-notify:${user.id}`, 60, 60_000)).ok) return reply({ error: 'slow-down' }, 429);

  const keys = vapidKeys();
  if (!keys) return reply({ sent: 0, reason: 'not-set-up' });

  const b = (await request.json().catch(() => null)) as { kind?: unknown; id?: unknown } | null;
  const kind = b?.kind === 'group' ? 'group' : b?.kind === 'message' ? 'message' : null;
  const id = typeof b?.id === 'string' && UUID.test(b.id) ? b.id : null;
  if (!kind || !id) return reply({ error: 'bad-request' }, 400);

  const sb = createServiceClient();
  // the newest message in that chat must be this person's, and fresh
  const { data: last } = kind === 'group'
    ? await sb.from('chat_group_messages').select('id, created_at').eq('group_id', id).eq('sender_id', user.id).is('deleted_at', null).order('id', { ascending: false }).limit(1).maybeSingle()
    : await sb.from('chat_messages').select('id, created_at').eq('conversation_id', id).eq('sender_id', user.id).order('id', { ascending: false }).limit(1).maybeSingle();
  if (!last || Date.now() - new Date(last.created_at).getTime() > 3 * 60_000) return reply({ sent: 0 });
  // one notification per message, even if the browser asks twice (best effort on each server instance)
  const once = `${kind}:${id}:${last.id}`;
  if (seen.has(once)) return reply({ sent: 0 });
  seen.set(once, Date.now());
  if (seen.size > 2000) for (const [k, t] of Array.from(seen)) if (Date.now() - t > 10 * 60_000) seen.delete(k);

  const { data: targets } = kind === 'group'
    ? await sb.rpc('push_targets_for_group', { p_group: id, p_sender: user.id })
    : await sb.rpc('push_targets_for_message', { p_conversation: id, p_sender: user.id });
  const list = (Array.isArray(targets) ? targets : []).slice(0, MAX_SENDS) as (PushTarget & { sender_name: string; group_name?: string })[];

  let sent = 0;
  await Promise.all(list.map(async t => {
    const name = String(t.sender_name || 'Someone').slice(0, 40);
    const title = kind === 'group' ? `${name} in ${String(t.group_name || 'a group').slice(0, 40)}` : `New message from ${name}`;
    const result = await sendPush(t, { title, body: 'Open ANYFREEBOOK to read it.', url: '/messages', tag: `chat-${id}` }, keys);
    if (result.ok) sent++;
    await sb.rpc('push_result', { p_endpoint: t.endpoint, p_ok: result.ok, p_gone: result.gone });
  }));
  return reply({ sent });
}
