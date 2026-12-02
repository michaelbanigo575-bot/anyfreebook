import { NextRequest, NextResponse } from 'next/server';
import { rateLimitEdge, clientIp } from '@/lib/rateLimit';

export const dynamic = 'force-dynamic';

/**
 * The chapters of one audiobook, with the web address of each MP3.
 *   /api/audiobook?id=lv-123              LibriVox book number 123
 *   /api/audiobook?id=ia-audio-<name>     an Internet Archive item
 * Only archive.org audio addresses are passed on, so the player can never be pointed somewhere else.
 */

interface Chapter { title: string; url: string; seconds: number }

const json = (body: object, status = 200, cache = false) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': cache ? 'public, max-age=300, s-maxage=3600' : 'private, no-store' } });

const secondsOf = (v: unknown): number => {
  if (typeof v === 'number') return Math.round(v);
  const s = String(v ?? '').trim();
  if (!s) return 0;
  if (s.includes(':')) return s.split(':').reduce((t, p) => t * 60 + (Number(p) || 0), 0);
  return Math.round(Number(s) || 0);
};

const safeAudio = (u: unknown): string | null => {
  try {
    const url = new URL(String(u));
    return url.protocol === 'https:' && (url.hostname === 'archive.org' || url.hostname.endsWith('.archive.org')) ? url.toString() : null;
  } catch { return null; }
};

const natural = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });

async function librivox(id: string) {
  const res = await fetch(`https://librivox.org/api/feed/audiobooks?id=${id}&extended=1&format=json`, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) return null;
  const data = await res.json() as { books?: { title?: string; authors?: { first_name?: string; last_name?: string }[]; sections?: { section_number?: string; title?: string; listen_url?: string; playtime?: string }[] }[] };
  const b = data.books?.[0];
  if (!b) return null;
  const chapters: Chapter[] = [];
  for (const s of (b.sections || []).slice().sort((x, y) => Number(x.section_number) - Number(y.section_number)).slice(0, 400)) {
    const url = safeAudio(s.listen_url);
    if (url) chapters.push({ title: (s.title || `Chapter ${chapters.length + 1}`).trim().slice(0, 140), url, seconds: secondsOf(s.playtime) });
  }
  const author = (b.authors || []).map(a => [a.first_name, a.last_name].map(x => (x || '').trim()).filter(Boolean).join(' ')).filter(Boolean).join(', ');
  return { title: b.title || 'Audiobook', author: author || 'Unknown', chapters };
}

async function archive(item: string) {
  const res = await fetch(`https://archive.org/metadata/${encodeURIComponent(item)}`, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) return null;
  const data = await res.json() as { metadata?: { title?: string; creator?: string | string[] }; files?: { name: string; format?: string; length?: string; title?: string }[] };
  const mp3 = (data.files || []).filter(f => /\.mp3$/i.test(f.name));
  // the same recording is stored in several qualities; keep the lightest set that exists
  const pick = ['64Kbps MP3', 'VBR MP3', '128Kbps MP3'].map(fmt => mp3.filter(f => f.format === fmt)).find(g => g.length) || mp3;
  const chapters: Chapter[] = pick.sort((a, b) => natural(a.name, b.name)).slice(0, 400).flatMap((f, i) => {
    const url = safeAudio(`https://archive.org/download/${encodeURIComponent(item)}/${encodeURIComponent(f.name)}`);
    return url ? [{ title: (f.title || `Part ${i + 1}`).trim().slice(0, 140), url, seconds: secondsOf(f.length) }] : [];
  });
  const creator = data.metadata?.creator;
  return { title: data.metadata?.title || item, author: (Array.isArray(creator) ? creator.join(', ') : creator) || 'Unknown', chapters };
}

export async function GET(request: NextRequest) {
  const limit = await rateLimitEdge(`audiobook:${clientIp(request.headers)}`, 30, 60_000);
  if (!limit.ok) return json({ error: 'Too many requests. Try again shortly.' }, 429);

  const id = request.nextUrl.searchParams.get('id') || '';
  try {
    let book = null;
    const lv = id.match(/^lv-(\d{1,8})$/);
    const ia = id.match(/^ia-audio-([A-Za-z0-9._-]{1,120})$/);
    if (lv) book = await librivox(lv[1]);
    else if (ia) book = await archive(ia[1]);
    else return json({ error: 'Unknown audiobook.' }, 400);
    if (!book || !book.chapters.length) return json({ error: 'No audio found for this book.' }, 404);
    return json({ id, ...book }, 200, true);
  } catch {
    return json({ error: 'The audio source did not answer. Try again.' }, 502);
  }
}
