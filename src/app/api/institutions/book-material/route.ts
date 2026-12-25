import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { rateLimitEdge } from '@/lib/rateLimit';
import { readBookFile } from '@/lib/ai/bookText';

export const dynamic = 'force-dynamic';
const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Copies the words of the lecturer's OWN book into a course's exam materials. */
export async function POST(request: NextRequest) {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return reply({ error: 'Sign in first.' }, 401);
  if (!(await rateLimitEdge(`book-material:${user.id}`, 6, 60_000)).ok) return reply({ error: 'Wait a minute, then try again.' }, 429);
  const b = (await request.json().catch(() => null)) as { courseId?: string; publicationId?: string } | null;
  if (!b?.courseId || !b.publicationId || !UUID.test(b.courseId) || !UUID.test(b.publicationId)) return reply({ error: 'Bad request.' }, 400);
  const { data: allowed } = await sb.rpc('course_can_teach', { p_course: b.courseId });
  if (!allowed) return reply({ error: 'Not allowed.' }, 403);
  const { data: pub } = await sb.from('publications').select('title, body, external_url').eq('id', b.publicationId).eq('author_id', user.id).maybeSingle();
  if (!pub) return reply({ error: 'You can only use your own books for exams.' }, 403);
  const file = pub.external_url ? await readBookFile(pub.external_url) : null;
  const text = ((file?.kind === 'text' ? file.text : pub.body) || '').trim();
  if (text.length < 100) return reply({ error: 'The text of this book could not be read. Add the pages as notes instead.' }, 415);
  const { error } = await sb.from('course_materials').insert({ course_id: b.courseId, title: String(pub.title).slice(0, 160), body: text.slice(0, 400_000), created_by: user.id });
  if (error) return reply({ error: 'Could not save it.' }, 500);
  return reply({ ok: true });
}
