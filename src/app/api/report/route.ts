import { NextResponse } from 'next/server';
import { createClient, createServiceClient } from '@/lib/supabase/server';
import { rateLimitEdge } from '@/lib/rateLimit';
import { REPORT_KINDS, REPORT_REASONS, type ReportKind } from '@/lib/reportTypes';

const NO_STORE = { 'Cache-Control': 'no-store' };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fail = (error: string, status: number) => NextResponse.json({ error }, { status, headers: NO_STORE });

/** Finds who made the reported item and keeps a copy of it. */
async function lookup(kind: ReportKind, id: string, userId: string) {
  const sb = createServiceClient();
  if (kind === 'post') {
    const { data } = await sb.from('feed_posts').select('author_id, title, body').eq('id', id).maybeSingle();
    return data ? { owner: data.author_id as string, copy: `${data.title}\n\n${data.body || ''}` } : null;
  }
  if (kind === 'brief') {
    const { data } = await sb.from('briefs').select('author_id, body, media_url').eq('id', id).maybeSingle();
    return data ? { owner: data.author_id as string, copy: `${data.body}\n\n${data.media_url || ''}` } : null;
  }
  if (kind === 'publication') {
    const { data } = await sb.from('publications').select('author_id, title, description, slug').eq('id', id).maybeSingle();
    return data ? { owner: data.author_id as string, copy: `${data.title} (/read/${data.slug})\n\n${data.description || ''}` } : null;
  }
  if (kind === 'comment') {
    const { data } = await sb.from('publication_comments').select('user_id, body').eq('id', id).maybeSingle();
    if (data) return { owner: data.user_id as string, copy: data.body as string };
    const post = await sb.from('feed_post_comments').select('user_id, body').eq('id', id).maybeSingle();
    return post.data ? { owner: post.data.user_id as string, copy: post.data.body as string } : null;
  }
  if (kind === 'author_message') {
    // only the person it was sent to can report it, so nobody else's message can be copied
    const { data } = await sb.from('author_messages').select('author_id, body').eq('id', id).eq('reader_id', userId).maybeSingle();
    return data ? { owner: data.author_id as string, copy: data.body as string } : null;
  }
  const { data } = await sb.from('classrooms').select('host_id, title, description, room_code').eq('id', id).maybeSingle();
  return data ? { owner: data.host_id as string, copy: `${data.title} (/class/${data.room_code})\n\n${data.description || ''}` } : null;
}

/** Records a report. The person who reported it will no longer see the item. */
export async function POST(request: Request) {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return fail('Sign in to report.', 401);
  if (!(await rateLimitEdge(`report:${user.id}`, 10, 60_000)).ok) return fail('Too many reports. Wait a minute.', 429);

  let body: { kind?: string; id?: string; reason?: string; details?: string } = {};
  try { body = await request.json(); } catch { /* empty */ }
  const kind = body.kind as ReportKind;
  if (!REPORT_KINDS.includes(kind) || !body.id || !UUID.test(body.id)) return fail('Not found.', 400);
  if (!REPORT_REASONS.some(r => r.id === body.reason)) return fail('Pick a reason.', 400);

  const found = await lookup(kind, body.id, user.id);
  if (!found) return fail('That item no longer exists.', 404);
  if (found.owner === user.id) return fail('You cannot report your own content.', 400);

  const { error } = await createServiceClient().from('content_reports').insert({
    reporter_id: user.id, reported_id: found.owner, kind, ref_id: body.id, reason: body.reason,
    details: String(body.details || '').slice(0, 1000), snapshot: found.copy.slice(0, 4000),
  });
  // A repeat report of the same item is fine: it is already recorded.
  if (error && error.code !== '23505') return fail('Could not send the report. Try again.', 500);
  return NextResponse.json({ ok: true }, { headers: NO_STORE });
}
