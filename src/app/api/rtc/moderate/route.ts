import { NextRequest } from 'next/server';
import { guard, reply, UUID } from '@/lib/rtc/guard';

export const dynamic = 'force-dynamic';
const ACTIONS = new Set(['mute', 'unmute', 'remove', 'lower_hand']);

/**
 * A host mutes, un-mutes or removes someone, or lowers their hand. The database checks the host really is in charge
 * of this call. Everyone's screen follows the roll call, so a removed or muted person drops out for everybody.
 */
export async function POST(request: NextRequest) {
  const g = await guard(request, 'moderate', 60);
  if ('fail' in g) return g.fail;
  const target = typeof g.body.target === 'string' && UUID.test(g.body.target) ? g.body.target : null;
  const action = typeof g.body.action === 'string' && ACTIONS.has(g.body.action) ? g.body.action : null;
  if (!target || !action) return reply({ error: 'bad-request' }, 400);
  const { error } = await g.service.rpc('call_moderate', { p_call: g.call, p_actor: g.user.id, p_target: target, p_action: action });
  return error ? reply({ error: 'unavailable' }, 403) : reply({ ok: true });
}
