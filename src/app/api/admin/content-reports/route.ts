import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin/guard';
import { createServiceClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
const STATUSES = ['open', 'reviewed', 'closed'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });

export async function GET(request: NextRequest) {
  if (!(await requireAdmin())) return reply({ error: 'Not allowed' }, 403);
  const asked = request.nextUrl.searchParams.get('status') || 'open';
  const status = STATUSES.includes(asked) ? asked : 'open';
  const sb = createServiceClient();
  const { data, error } = await sb.from('content_reports').select('*').eq('status', status).order('created_at', { ascending: false }).limit(100);
  if (error) return reply({ error: 'Could not load reports.' }, 500);
  const ids = Array.from(new Set((data || []).flatMap((r: { reporter_id: string | null; reported_id: string | null }) => [r.reporter_id, r.reported_id]).filter(Boolean)));
  const { data: people } = ids.length ? await sb.from('profiles').select('id, display_name').in('id', ids) : { data: [] };
  const names = new Map((people || []).map((p: { id: string; display_name: string | null }) => [p.id, p.display_name || 'Unnamed']));
  return reply({ reports: (data || []).map((r: Record<string, unknown>) => ({
    ...r, reporter_name: names.get(r.reporter_id as string) || 'Deleted account', reported_name: names.get(r.reported_id as string) || 'Deleted account',
  })) });
}

export async function PATCH(request: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) return reply({ error: 'Not allowed' }, 403);
  let b: { id?: string; status?: string; note?: string } = {};
  try { b = await request.json(); } catch { /* empty */ }
  if (!b.id || !UUID.test(b.id) || !b.status || !STATUSES.includes(b.status)) return reply({ error: 'Bad request' }, 400);
  const { error } = await createServiceClient().from('content_reports').update({
    status: b.status, admin_note: String(b.note || '').slice(0, 1000), handled_by: admin.email || 'admin', handled_at: new Date().toISOString(),
  }).eq('id', b.id);
  return error ? reply({ error: 'Could not save.' }, 500) : reply({ ok: true });
}
