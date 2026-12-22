import { NextRequest, NextResponse } from 'next/server';
import { createClient, createServiceClient } from '@/lib/supabase/server';
import { rateLimitEdge } from '@/lib/rateLimit';
import { readAsk } from '@/lib/ai/assistant';
import { askModel } from '@/lib/ai/gemini';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });

export async function POST(request: NextRequest) {
  const origin = request.headers.get('origin');
  if (origin) {
    let host = '';
    try { host = new URL(origin).host; } catch { /* treated as foreign */ }
    if (host !== request.headers.get('host')) return reply({ code: 'ai:failed' }, 403);
  }
  const { data: { user } } = await (await createClient()).auth.getUser();
  if (!user) return reply({ code: 'ai:sign-in' }, 401);
  if (!(await rateLimitEdge(`ai-assistant:${user.id}`, 8, 60_000)).ok) return reply({ code: 'ai:slow-down' }, 429);

  if (Number(request.headers.get('content-length') || 0) > 400_000) return reply({ code: 'ai:too-long' }, 413);
  const ask = readAsk(await request.json().catch(() => null));
  if (typeof ask === 'string') return reply({ code: ask }, 400);

  const keys = { atlas: process.env.ATLAS_API_KEY, gemini: process.env.GEMINI_API_KEY };
  if (!keys.atlas && !keys.gemini) return reply({ code: 'ai:not-ready' }, 503);

  const sb = createServiceClient();
  // the turn is taken before the AI is called; without a working limit nothing is spent
  const turn = await sb.rpc('ai_take', { p_user: user.id });
  if (turn.error) {
    const code = turn.error.message.match(/ai:[a-z-]+/)?.[0];
    return reply({ code: code || 'ai:not-ready' }, code ? 429 : 503);
  }

  const answer = await askModel(ask, keys).catch(() => null);
  if (!answer) {
    await sb.rpc('ai_give_back', { p_user: user.id });
    return reply({ code: 'ai:failed' }, 502);
  }
  return reply({ reply: answer, left: turn.data as number });
}
