import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import {
  ADMIN_COOKIE, ADMIN_SESSION_SECONDS, adminCodeConfigured, codeMatches, makeAdminCookieValue, requireAdminIdentity,
} from '@/lib/admin/guard';
import { rateLimitEdge } from '@/lib/rateLimit';

const NO_STORE = { 'Cache-Control': 'no-store' };

/** Checks the admin access code. Only a signed-in admin can try, and only a few times a minute. */
export async function POST(request: Request) {
  const admin = await requireAdminIdentity();
  if (!admin) return NextResponse.json({ error: 'Not allowed.' }, { status: 403, headers: NO_STORE });
  if (!adminCodeConfigured()) {
    return NextResponse.json({ error: 'No access code is set on the server yet.' }, { status: 503, headers: NO_STORE });
  }

  const limit = await rateLimitEdge(`admin-code:${admin.id}`, 5, 60_000);
  if (!limit.ok) {
    return NextResponse.json({ error: 'Too many tries. Wait a minute and try again.' }, { status: 429, headers: NO_STORE });
  }

  let code = '';
  try { code = String((await request.json()).code ?? '').trim(); } catch { /* empty body */ }
  if (!code || code.length > 64 || !(await codeMatches(code))) {
    return NextResponse.json({ error: 'That code is not right.' }, { status: 401, headers: NO_STORE });
  }

  (await cookies()).set(ADMIN_COOKIE, await makeAdminCookieValue(admin.id), {
    httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict', path: '/', maxAge: ADMIN_SESSION_SECONDS,
  });
  return NextResponse.json({ ok: true }, { headers: NO_STORE });
}

/** Locks the admin area again. */
export async function DELETE() {
  (await cookies()).delete(ADMIN_COOKIE);
  return NextResponse.json({ ok: true }, { headers: NO_STORE });
}
