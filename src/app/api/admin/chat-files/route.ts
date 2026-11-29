import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin/guard';
import { createServiceClient } from '@/lib/supabase/server';
import { CHAT_ENABLED } from '@/lib/chat/types';
import { FILE_PATH } from '@/lib/chat/files';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });

/** For the site admin dealing with a report: get a reported file, or hide it from its group. */
export async function POST(request: NextRequest) {
  if (!CHAT_ENABLED) return reply({ error: 'Not found' }, 404);
  const admin = await requireAdmin();
  if (!admin) return reply({ error: 'Not allowed' }, 403);
  const origin = request.headers.get('origin');
  if (origin) {
    let host = '';
    try { host = new URL(origin).host; } catch { /* treated as foreign */ }
    if (host !== request.headers.get('host')) return reply({ error: 'Not allowed' }, 403);
  }
  const { path, action } = (await request.json().catch(() => ({}))) as { path?: string; action?: string };
  if (typeof path !== 'string' || !FILE_PATH.test(path) || (action !== 'link' && action !== 'hide')) return reply({ error: 'Bad request' }, 400);
  const sb = createServiceClient();
  // only files that a report actually names
  const reports = await sb.from('chat_reports').select('evidence').eq('group_id', path.split('/')[0]).limit(1000);
  const named = (reports.data as { evidence: { body?: string }[] }[] | null)?.some(r => r.evidence?.some(m => m.body?.endsWith(`(stored as ${path})`)));
  if (!named) return reply({ error: 'No report names this file.' }, 404);
  if (action === 'link') {
    const signed = await sb.storage.from('group-files').createSignedUrl(path, 60, { download: true });
    return signed.data ? reply({ url: signed.data.signedUrl }) : reply({ error: 'The file could not be found.' }, 404);
  }
  const { data, error } = await sb.from('chat_group_files').update({ removed_at: new Date().toISOString() }).eq('path', path).is('removed_at', null).select('id');
  if (error) return reply({ error: 'Could not hide the file.' }, 500);
  return data?.length ? reply({ ok: true }) : reply({ error: 'This file is already hidden.' }, 409);
}
