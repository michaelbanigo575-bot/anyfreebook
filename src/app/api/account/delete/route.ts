import { NextResponse } from 'next/server';
import { createClient, createServiceClient } from '@/lib/supabase/server';
import { rateLimitEdge } from '@/lib/rateLimit';

const NO_STORE = { 'Cache-Control': 'no-store' };

/** Permanently deletes the signed-in user's account. The person must type DELETE to confirm. */
export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Sign in first.' }, { status: 401, headers: NO_STORE });

  const limit = await rateLimitEdge(`delete-account:${user.id}`, 3, 60_000);
  if (!limit.ok) return NextResponse.json({ error: 'Too many tries. Wait a minute.' }, { status: 429, headers: NO_STORE });

  let confirm = '';
  try { confirm = String((await request.json()).confirm ?? '').trim(); } catch { /* empty body */ }
  if (confirm !== 'DELETE') {
    return NextResponse.json({ error: 'Type DELETE to confirm.' }, { status: 400, headers: NO_STORE });
  }

  const { error } = await createServiceClient().auth.admin.deleteUser(user.id);
  if (error) {
    return NextResponse.json({ error: 'We could not delete the account. Please try again or email us.' }, { status: 500, headers: NO_STORE });
  }
  await supabase.auth.signOut().catch(() => {});
  return NextResponse.json({ ok: true }, { headers: NO_STORE });
}
