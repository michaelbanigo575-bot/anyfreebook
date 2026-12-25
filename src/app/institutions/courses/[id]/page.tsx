import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { TeachExams } from './TeachExams';
import { StudentExams } from './StudentExams';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Mock exams', robots: { index: false } };

export default async function CoursePage(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect(`/login?redirect=/institutions/courses/${id}`);
  const { data: course } = await sb.from('courses').select('id, code, title').eq('id', id).maybeSingle();
  if (!course) notFound();
  const { data: teaches } = await sb.rpc('course_can_teach', { p_course: id });

  return (
    <div className="content-wrapper mx-auto max-w-2xl py-6">
      <p className="text-sm text-[var(--text-muted)]">{course.code} · {course.title}</p>
      <h1 className="mb-5 text-2xl font-semibold text-[var(--text)]">Mock exams</h1>
      {teaches ? <TeachExams courseId={id} userId={user.id} /> : <StudentExams courseId={id} />}
    </div>
  );
}
