import { NextRequest, NextResponse } from 'next/server';
import { createClient, createServiceClient } from '@/lib/supabase/server';
import { rateLimitEdge } from '@/lib/rateLimit';
import { sfuConfigured } from './sfu';

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });

/** Wrong places stay out; signed-in only; at most `perMinute` calls a minute. Returns the person, or the answer to send back. */
export async function guard(request: NextRequest, name: string, perMinute: number) {
  const origin = request.headers.get('origin');
  if (origin) {
    let host = '';
    try { host = new URL(origin).host; } catch { /* treated as foreign */ }
    if (host !== request.headers.get('host')) return { fail: reply({ error: 'forbidden' }, 403) };
  }
  if (!sfuConfigured()) return { fail: reply({ error: 'not-set-up' }, 503) };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { fail: reply({ error: 'sign-in' }, 401) };
  if (!(await rateLimitEdge(`rtc-${name}:${user.id}`, perMinute, 60_000)).ok) return { fail: reply({ error: 'slow-down' }, 429) };
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const call = typeof body?.call === 'string' && UUID.test(body.call) ? body.call : null;
  if (!body || !call) return { fail: reply({ error: 'bad-request' }, 400) };
  return { user, supabase, service: createServiceClient(), body, call };
}

/** The media-server session this person registered for the call, or null if they may not use it. */
export async function mySession(service: ReturnType<typeof createServiceClient>, call: string, user: string) {
  const { data } = await service.rpc('call_access', { p_call: call, p_user: user });
  const row = Array.isArray(data) ? data[0] : null;
  return row?.sfu_session ? { session: String(row.sfu_session), hostMuted: !!row.host_muted } : null;
}

export const SDP_MAX = 60_000;
export const sdpOf = (v: unknown) => (typeof v === 'string' && v.length > 20 && v.length < SDP_MAX ? v : null);
