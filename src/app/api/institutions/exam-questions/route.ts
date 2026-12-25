import { NextRequest, NextResponse } from 'next/server';
import { createClient, createServiceClient } from '@/lib/supabase/server';
import { rateLimitEdge } from '@/lib/rateLimit';
import { askBest } from '@/lib/ai/gemini';
import { fitToModel } from '@/lib/ai/bookText';
import { checkExamQuestions, examPrompt } from '@/lib/ai/examQuestions';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Writes up to 15 draft questions for one exam. The database rules decide who may: they are read and saved as the lecturer. */
export async function POST(request: NextRequest) {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return reply({ error: 'Sign in first.' }, 401);
  if (!(await rateLimitEdge(`exam-questions:${user.id}`, 10, 60_000)).ok) return reply({ error: 'Wait a minute, then try again.' }, 429);
  const b = (await request.json().catch(() => null)) as { examId?: string; count?: number; topics?: string } | null;
  if (!b?.examId || !UUID.test(b.examId)) return reply({ error: 'Bad request.' }, 400);
  const count = Math.min(15, Math.max(1, Math.round(Number(b.count) || 10)));
  const topics = String(b.topics || '').trim().slice(0, 500);

  const { data: exam } = await sb.from('mock_exams').select('id, course_id').eq('id', b.examId).maybeSingle();
  if (!exam) return reply({ error: 'Exam not found.' }, 404);
  const { data: allowed } = await sb.rpc('course_can_teach', { p_course: exam.course_id });
  if (!allowed) return reply({ error: 'Not allowed.' }, 403);
  const [{ data: materials }, { data: existing }] = await Promise.all([
    sb.from('course_materials').select('title, body').eq('course_id', exam.course_id).order('created_at'),
    sb.from('exam_questions').select('question').eq('exam_id', exam.id).limit(300),
  ]);
  if (!materials?.length) return reply({ error: 'Add course materials first.' }, 400);

  const keys = { atlas: process.env.ATLAS_API_KEY, gemini: process.env.GEMINI_API_KEY };
  if (!keys.atlas && !keys.gemini) return reply({ error: 'Question writing is not set up yet.' }, 503);
  const service = createServiceClient();
  const turn = await service.rpc('ai_take', { p_user: user.id });
  if (turn.error) {
    return /ai:(daily|app)-limit/.test(turn.error.message)
      ? reply({ error: 'The daily AI limit is reached. Try again tomorrow, or type questions yourself.' }, 429)
      : reply({ error: 'Question writing is not available right now. You can type questions yourself.' }, 503);
  }

  const share = Math.floor(120_000 / materials.length);
  const prompt = examPrompt((materials as { title: string; body: string }[]).map(m => ({ title: m.title, body: fitToModel(m.body, share) })),
    count, topics, ((existing || []) as { question: string }[]).map(q => q.question));
  const questions = await askBest(prompt, keys, checkExamQuestions);
  if (!questions) {
    await service.rpc('ai_give_back', { p_user: user.id });
    return reply({ error: 'Could not write questions just now. Try again.' }, 502);
  }
  const { error } = await sb.from('exam_questions').insert(questions.slice(0, count).map(q => ({ ...q, exam_id: exam.id })));
  if (error) return reply({ error: 'Could not save the questions.' }, 500);
  return reply({ added: Math.min(count, questions.length) });
}
