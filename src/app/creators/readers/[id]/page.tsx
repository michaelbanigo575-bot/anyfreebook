import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { ReaderClient } from './ReaderClient';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Reader', robots: { index: false } };

export default async function ReaderPage({ params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login?redirect=/creators/readers');
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) redirect('/creators/readers');
  return <ReaderClient id={id} />;
}
