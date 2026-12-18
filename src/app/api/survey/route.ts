import { NextResponse } from 'next/server';
import { createClient, createServiceClient } from '@/lib/supabase/server';
import { rateLimitEdge } from '@/lib/rateLimit';

const NO_STORE = { 'Cache-Control': 'no-store' };
const fail = (error: string, status: number) => NextResponse.json({ error }, { status, headers: NO_STORE });
const clip = (v: unknown, n: number) => (typeof v === 'string' ? v.trim().slice(0, n) : '') || null;

/** Saves one tester survey answer. Works signed out, keyed by a random device id. */
export async function POST(request: Request) {
  const ip = request.headers.get('cf-connecting-ip') || request.headers.get('x-forwarded-for') || 'anon';
  if (!(await rateLimitEdge(`survey:${ip}`, 5, 60_000)).ok) return fail('Too many tries. Wait a minute.', 429);

  let body: { rating?: number; worked?: string; broke?: string; device?: string; deviceKey?: string } = {};
  try { body = await request.json(); } catch { /* empty */ }
  const rating = Number(body.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return fail('Pick a star rating.', 400);
  const deviceKey = clip(body.deviceKey, 64);
  if (!deviceKey) return fail('Bad request.', 400);

  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();

  const row = { user_id: user?.id ?? null, device: clip(body.device, 120), rating, worked: clip(body.worked, 1000), broke: clip(body.broke, 1000) };
  const svc = createServiceClient();
  const { data: existing } = await svc.from('app_survey').select('id').eq('device_key', deviceKey).maybeSingle();
  const { error } = existing
    ? await svc.from('app_survey').update(row).eq('id', existing.id)
    : await svc.from('app_survey').insert({ ...row, device_key: deviceKey });
  if (error) return fail('Could not save. Try again.', 500);
  return NextResponse.json({ ok: true }, { headers: NO_STORE });
}
