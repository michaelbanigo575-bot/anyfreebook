import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin/guard';
import { createServiceClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });

export async function GET() {
  if (!(await requireAdmin())) return reply({ error: 'Not allowed' }, 403);
  const sb = createServiceClient();
  const { data, error } = await sb.from('institutions').select('id, name, slug, type, country, website, verified, owner_id, created_at')
    .order('verified').order('created_at', { ascending: false }).limit(200);
  if (error) return reply({ error: 'Could not load institutions.' }, 500);
  const rows = await Promise.all(((data || []) as { owner_id: string }[]).map(async i => ({ ...i, owner_email: (await sb.auth.admin.getUserById(i.owner_id)).data.user?.email || '' })));
  return reply({ institutions: rows });
}

export async function PATCH(request: NextRequest) {
  if (!(await requireAdmin())) return reply({ error: 'Not allowed' }, 403);
  let b: { id?: string; verified?: boolean } = {};
  try { b = await request.json(); } catch { /* empty */ }
  if (!b.id || !UUID.test(b.id) || typeof b.verified !== 'boolean') return reply({ error: 'Bad request' }, 400);
  const { error } = await createServiceClient().from('institutions').update({ verified: b.verified }).eq('id', b.id);
  return error ? reply({ error: 'Could not save.' }, 500) : reply({ ok: true });
}
