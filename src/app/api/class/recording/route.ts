import { NextRequest, NextResponse } from 'next/server';
import { createClient, createServiceClient } from '@/lib/supabase/server';
import { rateLimitEdge } from '@/lib/rateLimit';

export const dynamic = 'force-dynamic';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });

/** WebM files start with 1A 45 DF A3; MP4 files have "ftyp" at byte 4. Anything else is not a recording. */
function looksLikeRecording(head: Uint8Array) {
  const webm = head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3;
  const mp4 = head[4] === 0x66 && head[5] === 0x74 && head[6] === 0x79 && head[7] === 0x70;
  return webm || mp4;
}

/** Finishes a recording upload: reads the first bytes, then the database checks the stored size and attaches it to the class. */
export async function POST(request: NextRequest) {
  const origin = request.headers.get('origin');
  if (origin) {
    let host = '';
    try { host = new URL(origin).host; } catch { /* foreign */ }
    if (host !== request.headers.get('host')) return reply({ error: 'forbidden' }, 403);
  }
  const { data: { user } } = await (await createClient()).auth.getUser();
  if (!user) return reply({ error: 'sign-in' }, 401);
  if (!(await rateLimitEdge(`cls-rec:${user.id}`, 10, 60_000)).ok) return reply({ error: 'slow-down' }, 429);
  const b = (await request.json().catch(() => null)) as { id?: unknown } | null;
  const id = typeof b?.id === 'string' && UUID.test(b.id) ? b.id : null;
  if (!id) return reply({ error: 'bad-request' }, 400);

  const sb = createServiceClient();
  const found = await sb.from('class_recordings').select('path, ready').eq('id', id).eq('host_id', user.id).is('removed_at', null).maybeSingle();
  const rec = found.data as { path: string; ready: boolean } | null;
  if (!rec) return reply({ error: 'not-found' }, 404);
  if (rec.ready) return reply({ ok: true });

  const signed = await sb.storage.from('class-recordings').createSignedUrl(rec.path, 30);
  if (!signed.data) return reply({ error: 'upload-failed' }, 400);
  const res = await fetch(signed.data.signedUrl, { headers: { Range: 'bytes=0-15' }, cache: 'no-store', signal: AbortSignal.timeout(15000) }).catch(() => null);
  if (!res?.ok) return reply({ error: 'upload-failed' }, 400);
  const head = new Uint8Array((await res.arrayBuffer()).slice(0, 16));
  if (!looksLikeRecording(head)) {
    await sb.storage.from('class-recordings').remove([rec.path]);
    await sb.from('class_recordings').delete().eq('id', id);
    return reply({ error: 'file-content' }, 400);
  }
  const { error } = await sb.rpc('class_recording_finish', { p_id: id, p_user: user.id });
  return error ? reply({ error: 'upload-failed' }, 400) : reply({ ok: true });
}
