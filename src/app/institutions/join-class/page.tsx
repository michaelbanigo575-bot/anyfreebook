import type { Metadata } from 'next';
import { JoinClass } from './JoinClass';

export const metadata: Metadata = { title: 'Join your class', robots: { index: false } };

export default async function JoinClassPage(props: { searchParams?: Promise<{ code?: string }> }) {
  const code = (await props.searchParams)?.code || '';
  return <JoinClass initialCode={code.slice(0, 12)} />;
}
