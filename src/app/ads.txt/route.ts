import { NextResponse } from 'next/server';
import { ADSENSE_CLIENT } from '@/lib/adsense';

export async function GET() {
  const pubId = ADSENSE_CLIENT.replace('ca-pub-', 'pub-');
  const body = `google.com, ${pubId}, DIRECT, f08c47fec0942fa0`;

  return new NextResponse(body, { status: 200, headers: { 'Content-Type': 'text/plain' } });
}
