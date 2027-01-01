import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin/guard';
import { createServiceClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });

export async function GET() {
  if (!(await requireAdmin())) return reply({ error: 'Not allowed' }, 403);
  const sb = createServiceClient();
  const { data, error } = await sb.from('institutions').select('*')
    .order('verified').order('created_at', { ascending: false }).limit(200);
  if (error) return reply({ error: 'Could not load institutions.' }, 500);
  const { data: notices } = await sb.from('institution_notices').select('institution_id, body, status');
  const rows = await Promise.all(((data || []) as { id: string; owner_id: string }[]).map(async i => ({ ...i, notice: (notices || []).find((n: { institution_id: string }) => n.institution_id === i.id) || null, owner_email: (await sb.auth.admin.getUserById(i.owner_id)).data.user?.email || '' })));
  return reply({ institutions: rows });
}

export async function PATCH(request: NextRequest) {
  if (!(await requireAdmin())) return reply({ error: 'Not allowed' }, 403);
  let b: { id?: string; verified?: boolean; partner?: boolean; notice?: string } = {};
  try { b = await request.json(); } catch { /* empty */ }
  if (!b.id || !UUID.test(b.id)) return reply({ error: 'Bad request' }, 400);
  const sb = createServiceClient();
  let result;
  if (typeof b.verified === 'boolean') result = await sb.from('institutions').update({ verified: b.verified }).eq('id', b.id);
  // a partnership runs for a year from the day it is switched on
  else if (typeof b.partner === 'boolean') result = await sb.from('institutions').update({ partner_until: b.partner ? new Date(Date.now() + 365 * 86_400_000).toISOString().slice(0, 10) : null }).eq('id', b.id);
  else if (b.notice === 'approved' || b.notice === 'rejected') result = await sb.from('institution_notices').update({ status: b.notice }).eq('institution_id', b.id);
  else return reply({ error: 'Bad request' }, 400);
  const { error } = result;
  return error ? reply({ error: 'Could not save.' }, 500) : reply({ ok: true });
}
