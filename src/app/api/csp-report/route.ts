import { NextRequest, NextResponse } from 'next/server';
import { rateLimitEdge, clientIp } from '@/lib/rateLimit';
import { createServiceClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

/** Browsers send a note here when a page breaks the (report-only) Content-Security-Policy. Stored with the other client errors. */
export async function POST(request: NextRequest) {
  const rl = await rateLimitEdge(`csp:${clientIp(request.headers)}`, 20, 60_000);
  if (!rl.ok) return new NextResponse(null, { status: 429 });
  const raw = await request.text().catch(() => '');
  if (!raw || raw.length > 4000) return new NextResponse(null, { status: 204 });
  try {
    const sb = createServiceClient();
    await sb.from('client_errors').insert({
      message: `CSP: ${raw.slice(0, 450)}`,
      stack: null,
      url: null,
      user_agent: (request.headers.get('user-agent') || '').slice(0, 300),
    });
  } catch { /* never break the page over logging */ }
  return new NextResponse(null, { status: 204 });
}
