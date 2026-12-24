import { NextRequest, NextResponse } from 'next/server';
import { COVER_HOSTS } from '@/lib/coverUrl';

export const dynamic = 'force-dynamic';

const KEEP = 'public, max-age=2592000, s-maxage=2592000';

/** A book cover from a slow outside library, kept at our edge so the next reader gets it quickly. */
export async function GET(request: NextRequest) {
  let target: URL;
  try { target = new URL(request.nextUrl.searchParams.get('u') || ''); } catch { return new NextResponse(null, { status: 400 }); }
  if (target.protocol !== 'https:' || !COVER_HOSTS.includes(target.hostname)) return new NextResponse(null, { status: 400 });

  const edge = (globalThis as unknown as { caches?: { default?: Cache } }).caches?.default;
  const key = new Request(request.url);
  const kept = await edge?.match(key);
  if (kept) return kept;

  try {
    const res = await fetch(target, { signal: AbortSignal.timeout(8000) });
    const type = res.headers.get('content-type') || '';
    if (!res.ok || !/^image\/(jpeg|png|webp|gif)/.test(type)) throw new Error('no picture');
    const bytes = await res.arrayBuffer();
    if (bytes.byteLength > 1_500_000) throw new Error('too big');
    const out = new NextResponse(bytes, { headers: { 'Content-Type': type, 'Cache-Control': KEEP, 'X-Content-Type-Options': 'nosniff' } });
    await edge?.put(key, out.clone());
    return out;
  } catch {
    // the browser then tries the library itself
    return NextResponse.redirect(target, 302);
  }
}
