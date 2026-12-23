import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { Inbox } from './Inbox';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'From authors', robots: { index: false } };

export default async function FromAuthorsPage() {
  const { data: { user } } = await (await createClient()).auth.getUser();
  if (!user) redirect('/login?redirect=/from-authors');
  return <Inbox />;
}
