import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { ReadersClient } from './ReadersClient';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Your readers', robots: { index: false } };

export default async function ReadersPage({ searchParams }: { searchParams: Promise<{ work?: string }> }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login?redirect=/creators/readers');
  const { data: works } = await supabase.from('publications').select('id, title').eq('author_id', user.id).order('created_at', { ascending: false });
  const { work } = await searchParams;
  return <ReadersClient works={works ?? []} initialWork={works?.some(w => w.id === work) ? work! : ''} />;
}
