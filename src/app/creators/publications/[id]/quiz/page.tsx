import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import type { QuizQuestion } from '@/lib/creators/readers';
import { QuizEditor } from './QuizEditor';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Quiz', robots: { index: false } };

export default async function QuizPage({ params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login?redirect=/creators/dashboard');
  const { id } = await params;
  const { data: pub } = await supabase.from('publications').select('id, title, slug, status, author_id').eq('id', id).single();
  if (!pub || pub.author_id !== user.id) redirect('/creators/dashboard');
  const { data: quiz } = await supabase.from('author_quizzes').select('questions').eq('publication_id', id).maybeSingle();
  return <QuizEditor id={id} userId={user.id} slug={pub.slug} title={pub.title} published={pub.status === 'published'} saved={(quiz?.questions as QuizQuestion[]) ?? []} />;
}
