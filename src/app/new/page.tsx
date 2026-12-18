import type { Metadata } from 'next';
import { BookGrid } from '@/components/BookGrid';
import { getNewBooks } from '@/lib/data';
import { ExploreTabs } from '@/components/ExploreTabs';

export const metadata: Metadata = {
  alternates: { canonical: '/new' },
  robots: { index: false, follow: true },
  title: 'New Arrivals — Latest Free Books | ANYFREEBOOK',
  description: 'Discover the latest free books just added to ANYFREEBOOK. Fresh titles across every profession and genre.',
  openGraph: {
    title: 'New Arrivals — Latest Free Books',
    description: 'Fresh free books just added to ANYFREEBOOK.',
    images: [{ url: '/api/og?title=New+Arrivals&subtitle=Latest+Free+Books', width: 1200, height: 630 }],
  },
};

export default function NewArrivalsPage() {
  const books = getNewBooks();

  return (
    <div className="content-wrapper py-5">
      <ExploreTabs current="new" />
      <div className="mb-5">
        <h1 className="text-2xl md:text-4xl font-display font-bold text-[var(--text)]">
          ✨ New Arrivals
        </h1>
        <p className="mt-1 text-sm md:text-lg text-[var(--text-secondary)]">
          The latest free books just added to our library.
        </p>
      </div>

      <div className="md:hidden"><BookGrid books={books} layout="list" /></div>
      <div className="hidden md:block"><BookGrid books={books} layout="grid" /></div>
    </div>
  );
}
