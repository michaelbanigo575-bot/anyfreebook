import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

type Preview = { url: string; site: string; title: string; text: string; image: string | null };
const cache = new Map<string, { at: number; data: Preview | null }>();
const hits = new Map<string, number[]>();

/** Plain public web addresses only: no logins in the address, no odd ports, no local or private machines. */
function safe(raw: string): URL | null {
  let u: URL;
  try { u = new URL(raw); } catch { return null; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  if (u.username || u.password || (u.port && u.port !== '80' && u.port !== '443')) return null;
  const h = u.hostname.toLowerCase();
  if (!h.includes('.') || h.endsWith('.local') || h.endsWith('.internal') || h === 'localhost') return null;
  if (/^[\d.]+$/.test(h) || h.includes(':') || h.startsWith('[')) return null; // no bare IP addresses
  return u;
}

const decode = (s: string) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
function meta(html: string, names: string[]): string {
  for (const n of names) {
    const m = html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${n}["'][^>]*content=["']([^"']*)["']`, 'i'))
      || html.match(new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${n}["']`, 'i'));
    if (m?.[1]) return decode(m[1]);
  }
  return '';
}

/** A title, line of text and picture for a link in a chat message. Signed-in people only, 30 a minute. */
export async function GET(request: NextRequest) {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: 'sign-in' }, { status: 401 });
  const now = Date.now();
  const mine = (hits.get(user.id) || []).filter(t => now - t < 60_000);
  if (mine.length >= 30) return NextResponse.json({ error: 'slow-down' }, { status: 429 });
  hits.set(user.id, [...mine, now]);

  const u = safe(request.nextUrl.searchParams.get('url') || '');
  if (!u) return NextResponse.json({ preview: null });
  const key = u.toString();
  const hit = cache.get(key);
  if (hit && now - hit.at < 6 * 3600_000) return NextResponse.json({ preview: hit.data }, { headers: { 'Cache-Control': 'private, max-age=3600' } });

  let data: Preview | null = null;
  try {
    const res = await fetch(key, {
      redirect: 'follow', signal: AbortSignal.timeout(5000),
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; ANYFREEBOOK-LinkPreview/1.0)', Accept: 'text/html' },
    });
    const final = safe(res.url || key);
    if (res.ok && final && (res.headers.get('content-type') || '').includes('text/html')) {
      // only the top of the page is read
      const reader = res.body?.getReader();
      let html = '';
      if (reader) {
        const dec = new TextDecoder();
        while (html.length < 200_000) { const { done, value } = await reader.read(); if (done) break; html += dec.decode(value, { stream: true }); if (/<\/head>/i.test(html)) break; }
        void reader.cancel().catch(() => undefined);
      }
      const title = meta(html, ['og:title', 'twitter:title']) || decode(html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1] || '');
      let image = meta(html, ['og:image', 'og:image:url', 'twitter:image']);
      try { image = image ? new URL(image, final).toString() : ''; } catch { image = ''; }
      if (title) data = {
        url: final.toString(), site: meta(html, ['og:site_name']) || final.hostname.replace(/^www\./, ''),
        title: title.slice(0, 140), text: meta(html, ['og:description', 'description', 'twitter:description']).slice(0, 220),
        image: image.startsWith('https://') ? image : null,
      };
    }
  } catch { /* no preview */ }
  cache.set(key, { at: now, data });
  if (cache.size > 2000) cache.delete(cache.keys().next().value!);
  return NextResponse.json({ preview: data }, { headers: { 'Cache-Control': 'private, max-age=3600' } });
}
