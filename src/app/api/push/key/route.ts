import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

/** The public half of the notification key. It is meant to be public: the browser needs it to ask for notifications. */
export function GET() {
  const key = process.env.VAPID_PUBLIC_KEY;
  if (!key) return NextResponse.json({ error: 'not-set-up' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  return NextResponse.json({ key }, { headers: { 'Cache-Control': 'public, max-age=3600' } });
}
