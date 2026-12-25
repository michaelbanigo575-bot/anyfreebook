import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { rateLimitEdge } from '@/lib/rateLimit';
import { fileText } from '@/lib/ai/bookText';

export const dynamic = 'force-dynamic';
const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
const MAX = 8 * 1024 * 1024;

/** Pulls the text out of a Word, PowerPoint, EPUB or text file. The file itself is not kept. */
export async function POST(request: NextRequest) {
  const { data: { user } } = await (await createClient()).auth.getUser();
  if (!user) return reply({ error: 'Sign in first.' }, 401);
  if (!(await rateLimitEdge(`material-text:${user.id}`, 20, 60_000)).ok) return reply({ error: 'Wait a minute, then try again.' }, 429);
  if (Number(request.headers.get('content-length') || 0) > MAX) return reply({ error: 'That file is over 8 MB.' }, 413);
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.length > MAX) return reply({ error: 'That file is over 8 MB.' }, 413);
  const text = await fileText(bytes);
  if (!text) return reply({ error: 'Could not read that file. Use Word, PowerPoint or text, or paste the notes. PDFs are not read yet.' }, 415);
  return reply({ text: text.slice(0, 400_000) });
}
