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
  return reply({ requests: rows });
}

export async function PATCH(request: NextRequest) {
  if (!(await requireAdmin())) return reply({ error: 'Not allowed' }, 403);
  let b: { id?: string; approve?: boolean; reason?: string } = {};
  try { b = await request.json(); } catch { /* empty */ }
  if (!b.id || !UUID.test(b.id) || typeof b.approve !== 'boolean') return reply({ error: 'Bad request' }, 400);
  const { error } = await createServiceClient().rpc('decide_creator', { p_user: b.id, p_approve: b.approve, p_reason: String(b.reason || '').slice(0, 300) || null });
  return error ? reply({ error: 'Could not save.' }, 500) : reply({ ok: true });
}
