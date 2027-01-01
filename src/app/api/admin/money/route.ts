import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin/guard';
import { createServiceClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])-01$/;
const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });

export async function GET() {
  if (!(await requireAdmin())) return reply({ error: 'Not allowed' }, 403);
  const sb = createServiceClient();
  const [schools, payments, closes, withdrawals, held] = await Promise.all([
    sb.from('institutions').select('id, name').eq('verified', true).order('name').limit(500),
    sb.from('school_payments').select('institution_id, month, amount_kobo').order('month', { ascending: false }).limit(50),
    sb.from('month_closes').select('month').order('month', { ascending: false }).limit(12),
    sb.from('withdrawals').select('id, user_id, amount_kobo, at').eq('status', 'requested').order('at').limit(100),
    sb.from('verified_reads').select('reader_id', { count: 'exact', head: true }).eq('held', true),
  ]);
  if (payments.error || held.error) return reply({ error: 'Could not load. Has the earnings script been run?' }, 500);
  const asked = await Promise.all(((withdrawals.data || []) as { id: string; user_id: string; amount_kobo: number; at: string }[]).map(async w => ({ ...w, email: (await sb.auth.admin.getUserById(w.user_id)).data.user?.email || '' })));
  return reply({ schools: schools.data || [], payments: payments.data || [], closed: ((closes.data || []) as { month: string }[]).map(c => c.month), withdrawals: asked, held: held.count || 0 });
}

export async function POST(request: NextRequest) {
  if (!(await requireAdmin())) return reply({ error: 'Not allowed' }, 403);
  let b: { action?: string; institution?: string; month?: string; naira?: number; id?: string; paid?: boolean } = {};
  try { b = await request.json(); } catch { /* empty */ }
  const sb = createServiceClient();
  const money = typeof b.naira === 'number' && b.naira >= 0 && b.naira < 1e10;
  const month = !!b.month && MONTH.test(b.month);
  let result;
  if (b.action === 'payment' && month && money && b.institution && UUID.test(b.institution))
    result = await sb.from('school_payments').upsert({ institution_id: b.institution, month: b.month, amount_kobo: Math.round(b.naira! * 100) });
  else if (b.action === 'income' && month && money)
    result = await sb.from('public_income').upsert({ month: b.month, amount_kobo: Math.round(b.naira! * 100) });
  else if (b.action === 'close' && month) result = await sb.rpc('close_month', { p_month: b.month });
  else if (b.action === 'decide' && b.id && UUID.test(b.id) && typeof b.paid === 'boolean') result = await sb.rpc('decide_withdrawal', { p_id: b.id, p_paid: b.paid });
  else if (b.action === 'release') result = await sb.from('verified_reads').update({ held: false }).eq('held', true);
  else return reply({ error: 'Bad request' }, 400);
  // these messages come from our own functions and are safe for the owner to read
  return result.error ? reply({ error: result.error.message }, 400) : reply({ ok: true });
}
