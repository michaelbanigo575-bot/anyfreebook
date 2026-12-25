import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { rateLimitEdge } from '@/lib/rateLimit';
import { fileText } from '@/lib/ai/bookText';
import { readPhoto } from '@/lib/ai/gemini';
import { createServiceClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
const MAX = 8 * 1024 * 1024;

/** Pulls the text out of a Word, PowerPoint, EPUB or text file, or a photo of notes. The upload is not kept. */
export async function POST(request: NextRequest) {
  const { data: { user } } = await (await createClient()).auth.getUser();
  if (!user) return reply({ error: 'Sign in first.' }, 401);
  if (!(await rateLimitEdge(`material-text:${user.id}`, 20, 60_000)).ok) return reply({ error: 'Wait a minute, then try again.' }, 429);
  if (Number(request.headers.get('content-length') || 0) > MAX) return reply({ error: 'That file is over 8 MB.' }, 413);
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.length > MAX) return reply({ error: 'That file is over 8 MB.' }, 413);
  const type = request.headers.get('content-type') || '';
  if (type.startsWith('image/')) {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(type) || bytes.length > 3 * 1024 * 1024) return reply({ error: 'That photo could not be used.' }, 415);
    // photo reading costs AI money, so it counts against the daily limit
    const service = createServiceClient();
    const turn = await service.rpc('ai_take', { p_user: user.id });
    if (turn.error) return reply({ error: 'Photo reading is not available right now. Type or paste the notes.' }, 429);
    const words = await readPhoto(Buffer.from(bytes).toString('base64'), type, { atlas: process.env.ATLAS_API_KEY, gemini: process.env.GEMINI_API_KEY });
    if (!words) {
      await service.rpc('ai_give_back', { p_user: user.id });
      return reply({ error: 'Could not read that photo. Take it again in good light, or type the notes.' }, 422);
    }
    return reply({ text: words.slice(0, 400_000) });
  }
  const text = await fileText(bytes);
  if (!text) return reply({ error: 'Could not read that file. Use Word, PowerPoint or text, or paste the notes.' }, 415);
  return reply({ text: text.slice(0, 400_000) });
}
