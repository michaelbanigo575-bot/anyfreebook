import { NextRequest, NextResponse } from 'next/server';
import { createClient, createServiceClient } from '@/lib/supabase/server';
import { rateLimitEdge, clientIp } from '@/lib/rateLimit';

export const dynamic = 'force-dynamic';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The replay of a class. The database says who may watch; we hand the browser a short-lived link to the stored file. */
export async function GET(request: NextRequest) {
  const c = request.nextUrl.searchParams.get('c') || '';
  if (!UUID.test(c)) return NextResponse.json({ error: 'bad-request' }, { status: 400 });
  const { data: { user } } = await (await createClient()).auth.getUser();
  if (!(await rateLimitEdge(`cls-replay:${user?.id ?? clientIp(request.headers)}`, 60, 60_000)).ok) return NextResponse.json({ error: 'slow-down' }, { status: 429 });
  const sb = createServiceClient();
  const { data: path } = await sb.rpc('class_recording_for', { p_classroom: c, p_user: user?.id ?? null });
  if (typeof path !== 'string') return NextResponse.json({ error: 'not-found' }, { status: 404 });
  const signed = await sb.storage.from('class-recordings').createSignedUrl(path, 3 * 3600);
  if (!signed.data) return NextResponse.json({ error: 'not-found' }, { status: 404 });
  return NextResponse.redirect(signed.data.signedUrl, { status: 302, headers: { 'Cache-Control': 'private, no-store' } });
}
