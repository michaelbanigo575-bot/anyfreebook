import type { Metadata } from 'next';
import { Ledger } from './Ledger';
import { Emblem } from '@/components/a/Emblem';
import { A_OPEN } from '@/lib/a/api';

export const metadata: Metadata = { title: 'My A', description: 'Honour your colleagues and see the honours you have received.', robots: { index: false } };

export default function Page() {
  if (A_OPEN) return <Ledger />;
  return (
    <div className="content-wrapper mx-auto max-w-xl py-8">
      <div className="rounded-2xl border border-[#C9A45C]/25 bg-[#0B1224] p-8 text-center text-[#F4EBD6]">
        <Emblem id="laurel" className="mx-auto h-20 w-20 text-[#E7C77A]" />
        <p className="mt-4 text-[10px] uppercase tracking-[.35em] text-[#C9A45C]">Coming soon</p>
        <h1 className="mt-1 font-serif text-3xl">A, the scholarly honour</h1>
        <p className="mt-3 text-sm text-[#F4EBD6]/70">Soon you will be able to honour your teachers and colleagues, and build your academic standing.</p>
      </div>
    </div>
  );
}
