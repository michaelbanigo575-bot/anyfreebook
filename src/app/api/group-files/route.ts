import { NextRequest, NextResponse } from 'next/server';
import { createClient, createServiceClient } from '@/lib/supabase/server';
import { rateLimitEdge } from '@/lib/rateLimit';
import { CHAT_ENABLED } from '@/lib/chat/types';
import { looksLike } from '@/lib/chat/files';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });

/** Finishes an upload: reads the first bytes, and shows the file only if they match its type. */
export async function POST(request: NextRequest) {
  if (!CHAT_ENABLED) return reply({ code: 'chat:unavailable' }, 404);
  const origin = request.headers.get('origin');
  if (origin) {
    let host = '';
    try { host = new URL(origin).host; } catch { /* treated as foreign */ }
    if (host !== request.headers.get('host')) return reply({ code: 'chat:unavailable' }, 403);
  }
  const { data: { user } } = await (await createClient()).auth.getUser();
  if (!user) return reply({ code: 'chat:sign-in-required' }, 401);
  if (!(await rateLimitEdge(`file:${user.id}`, 30, 60_000)).ok) return reply({ code: 'chat:slow-down' }, 429);

  const { groupId, fileId } = (await request.json().catch(() => ({}))) as { groupId?: string; fileId?: string };
  if (typeof groupId !== 'string' || typeof fileId !== 'string' || !UUID.test(groupId) || !UUID.test(fileId)) {
    return reply({ code: 'chat:upload-failed' }, 400);
  }
  const sb = createServiceClient();
  const found = await sb.from('chat_group_files').select('path, mime, ready').eq('id', fileId).eq('group_id', groupId).eq('uploader_id', user.id).is('removed_at', null).maybeSingle();
  const file = found.data as { path: string; mime: string; ready: boolean } | null;
  if (!file) return reply({ code: 'chat:not-found' }, 404);
  if (file.ready) return reply({ ok: true });

  const signed = await sb.storage.from('group-files').createSignedUrl(file.path, 30);
  if (!signed.data) return reply({ code: 'chat:upload-failed' }, 400);
  // only the first bytes are fetched, however large the file is
  const res = await fetch(signed.data.signedUrl, { headers: { Range: 'bytes=0-15' }, cache: 'no-store', signal: AbortSignal.timeout(15000) }).catch(() => null);
  if (!res?.ok || !res.body) return reply({ code: 'chat:upload-failed' }, 400);
  const reader = res.body.getReader();
  const head = new Uint8Array(16);
  let have = 0;
  while (have < 16) {
    const { value, done } = await reader.read();
    if (done || !value) break;
    const part = value.subarray(0, 16 - have);
    head.set(part, have);
    have += part.length;
  }
  await reader.cancel().catch(() => {});

  if (!looksLike(file.mime, head)) {
    // it never becomes visible to anyone, so it can be erased
    await sb.storage.from('group-files').remove([file.path]);
    await sb.from('chat_group_files').delete().eq('id', fileId);
    return reply({ code: 'chat:file-content' }, 400);
  }
  const { error } = await sb.rpc('chat_file_finish', { p_group: groupId, p_file: fileId, p_user: user.id });
  if (error) return reply({ code: error.message.match(/chat:[a-z-]+/)?.[0] || 'chat:upload-failed' }, 400);
  return reply({ ok: true });
}
