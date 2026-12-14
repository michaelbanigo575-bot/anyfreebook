import { NextRequest, NextResponse } from 'next/server';
import { createClient, createServiceClient } from '@/lib/supabase/server';
import { rateLimitEdge } from '@/lib/rateLimit';
import { MAX_MINUTES, OPEN_LEVELS, SUBJECTS } from '@/lib/cbt/shared';

export const dynamic = 'force-dynamic';

const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: NextRequest) {
  const origin = request.headers.get('origin');
  if (origin) {
    let host = '';
    try { host = new URL(origin).host; } catch { /* treated as foreign */ }
    if (host !== request.headers.get('host')) return reply({ code: 'cbt:failed' }, 403);
  }
  if (Number(request.headers.get('content-length') || 0) > 20_000) return reply({ code: 'cbt:bad-request' }, 413);
  const body = await request.json().catch(() => null);
  const action = body?.action;

  const { data: { user } } = await (await createClient()).auth.getUser();
  // which subjects have questions is not secret; everything else needs an account
  if (action !== 'bank') {
    if (!user) return reply({ code: 'cbt:sign-in' }, 401);
    if (!(await rateLimitEdge(`cbt:${user.id}`, 12, 60_000)).ok) return reply({ code: 'cbt:slow-down' }, 429);
  }

  let fn = '';
  let args: Record<string, unknown> = {};
  if (action === 'bank') fn = 'cbt_bank';
  else if (action === 'start') {
    const subjects = Array.isArray(body.subjects) ? body.subjects.filter((s: unknown) => SUBJECTS.includes(s as string)) : [];
    if (!OPEN_LEVELS.includes(Number(body.level)) || Number(body.minutes) > MAX_MINUTES) return reply({ code: 'cbt:bad-request' }, 400);
    fn = 'cbt_start';
    args = { p_user: user!.id, p_subjects: subjects, p_level: Math.trunc(Number(body.level)) || 0, p_minutes: Math.trunc(Number(body.minutes)) || 0, p_timed: body.timed !== false };
  } else if (action === 'submit' && UUID.test(String(body.id))) {
    fn = 'cbt_submit';
    args = { p_user: user!.id, p_attempt: body.id, p_answers: body.answers && typeof body.answers === 'object' ? body.answers : {} };
  } else if (action === 'report' && Number.isSafeInteger(body.question)) {
    fn = 'cbt_report';
    args = { p_user: user!.id, p_question: body.question };
  } else return reply({ code: 'cbt:bad-request' }, 400);

  const { data, error } = await createServiceClient().rpc(fn, args);
  if (error) {
    const code = error.message.match(/cbt:[a-z-]+/)?.[0];
    if (!code) console.error('[cbt]', fn, error.code);
    return reply({ code: code || 'cbt:not-ready' }, code ? 400 : 503);
  }
  return reply({ data });
}
