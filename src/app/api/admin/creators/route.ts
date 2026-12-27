import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin/guard';
import { createServiceClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });

export async function GET() {
  if (!(await requireAdmin())) return reply({ error: 'Not allowed' }, 403);
  const sb = createServiceClient();
  const { data, error } = await sb.from('creator_applications').select('user_id, name, about, link, created_at').eq('status', 'pending').order('created_at').limit(100);
  if (error) return reply({ error: 'Could not load requests.' }, 500);
  const rows = await Promise.all(((data || []) as { user_id: string }[]).map(async r => ({ ...r, email: (await sb.auth.admin.getUserById(r.user_id)).data.user?.email || '' })));
  const [posts, works, briefs] = await Promise.all([
    sb.from('feed_posts').select('id, title').eq('held', true).limit(100),
    sb.from('publications').select('id, title').eq('held', true).limit(100),
    sb.from('briefs').select('id, body, media_url').eq('held', true).limit(100),
  ]);
  type Row = { id: string; title?: string; body?: string; media_url?: string };
  const held = [
    ...((posts.data || []) as Row[]).map(x => ({ kind: 'post', id: x.id, text: x.title })),
    ...((works.data || []) as Row[]).map(x => ({ kind: 'publication', id: x.id, text: x.title })),
    ...((briefs.data || []) as Row[]).map(x => ({ kind: 'brief', id: x.id, text: x.body || x.media_url })),
  ];
  // once decided, its reports are closed and it leaves this list
  const open = (held.length ? (await sb.from('content_reports').select('ref_id').eq('status', 'open').in('ref_id', held.map(h => h.id))).data || [] : []) as { ref_id: string }[];
  return reply({ requests: rows, held: held.filter(h => open.some(o => o.ref_id === h.id)) });
}

export async function PATCH(request: NextRequest) {
  if (!(await requireAdmin())) return reply({ error: 'Not allowed' }, 403);
  let b: { id?: string; approve?: boolean; reason?: string; kind?: string } = {};
  try { b = await request.json(); } catch { /* empty */ }
  if (!b.id || !UUID.test(b.id) || typeof b.approve !== 'boolean') return reply({ error: 'Bad request' }, 400);
  if (b.kind) {
    const { error: e } = await createServiceClient().rpc('review_held', { p_kind: b.kind, p_id: b.id, p_restore: b.approve });
    return e ? reply({ error: 'Could not save.' }, 500) : reply({ ok: true });
  }
  const { error } = await createServiceClient().rpc('decide_creator', { p_user: b.id, p_approve: b.approve, p_reason: String(b.reason || '').slice(0, 300) || null });
  return error ? reply({ error: 'Could not save.' }, 500) : reply({ ok: true });
}
