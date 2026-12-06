import { NextRequest } from 'next/server';
import { guard, reply } from '@/lib/rtc/guard';
import { newSession } from '@/lib/rtc/sfu';

export const dynamic = 'force-dynamic';

/** Join an open call: the database decides (chat rules, blocks, size limit), then the server opens this person's media session. */
export async function POST(request: NextRequest) {
  const g = await guard(request, 'join', 20);
  if ('fail' in g) return g.fail;
  const { data, error } = await g.supabase.rpc('call_join', { p_call: g.call });
  if (error) return reply({ error: error.message.replace(/^.*chat:/, '') || 'unavailable' }, 403);
  const info = Array.isArray(data) ? data[0] : null;
  if (!info) return reply({ error: 'unavailable' }, 403);
  const made = await newSession();
  const session = made.data.sessionId;
  if (!made.ok || !session) {
    await g.supabase.rpc('call_leave', { p_call: g.call });
    return reply({ error: 'media-busy' }, 503);
  }
  const reg = await g.service.rpc('call_register', { p_call: g.call, p_user: g.user.id, p_session: session });
  if (reg.error) return reply({ error: 'unavailable' }, 403);
  return reply({ session, host: !!info.is_host, max: info.max_people, video: !!info.video, group: !!info.group_call });
}
