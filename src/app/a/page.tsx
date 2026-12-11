import type { Metadata } from 'next';
import { Ledger } from './Ledger';

export const metadata: Metadata = { title: 'My A', description: 'Honour your colleagues and see the honours you have received.', robots: { index: false } };

export default function Page() {
  return <Ledger />;
}
