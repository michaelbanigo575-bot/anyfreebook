import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { CourseTabs } from './CourseTabs';
import { CourseLinks } from './CourseLinks';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Class', robots: { index: false } };

export default async function CoursePage(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect(`/login?redirect=/institutions/courses/${id}`);
  const { data: course } = await sb.from('courses').select('id, code, title, join_code, lecturer_id').eq('id', id).maybeSingle();
  if (!course) notFound();
  const { data: lecturer } = course.lecturer_id
    ? await sb.from('profiles').select('id, display_name, creator_handle').eq('id', course.lecturer_id).maybeSingle()
    : { data: null };
  const { data: teaches } = await sb.rpc('course_can_teach', { p_course: id });

  return (
    <div className="content-wrapper mx-auto max-w-2xl pb-24 pt-2 md:pb-8">
      <Link href="/institutions/join-class" className="inline-flex min-h-[44px] items-center text-[10px] uppercase tracking-widest text-[var(--text-muted)]">‹ My classes · {course.code}</Link>
      <h1 className="text-3xl font-extrabold leading-tight tracking-tight text-[var(--text)]">{course.title}</h1>
      <CourseLinks courseId={id} code={course.code} joinCode={course.join_code} userId={user.id} teaches={!!teaches}
        lecturer={lecturer ? { id: lecturer.id, name: lecturer.display_name || 'the lecturer', handle: lecturer.creator_handle } : null} />
      <CourseTabs courseId={id} userId={user.id} teaches={!!teaches} />
    </div>
  );
}
