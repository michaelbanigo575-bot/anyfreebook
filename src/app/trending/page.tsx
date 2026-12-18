import type { Metadata } from 'next';
import { BookGrid } from '@/components/BookGrid';
import { getTrendingBooks } from '@/lib/data';
import { ExploreTabs } from '@/components/ExploreTabs';

export const metadata: Metadata = {
  alternates: { canonical: '/trending' },
  robots: { index: false, follow: true },
  title: 'Trending Free Books — Most Popular This Week',
  description: 'See the most popular free books being read right now. Trending across all categories — technology, medicine, business, science, and more.',
  openGraph: {
    title: 'Trending Free Books — Most Popular This Week',
    description: 'The most popular free books being read right now.',
    images: [{ url: '/api/og?title=Trending+Free+Books&subtitle=Most+Popular+This+Week', width: 1200, height: 630 }],
  },
};

export default function TrendingPage() {
  const books = getTrendingBooks();

  return (
    <div className="content-wrapper py-5">
      <ExploreTabs current="trending" />
      <div className="mb-5">
        <h1 className="text-2xl md:text-4xl font-display font-bold text-[var(--text)]">
          🔥 Trending this week
        </h1>
        <p className="mt-1 text-sm md:text-lg text-[var(--text-secondary)]">
          The most popular free books being read right now.
        </p>
      </div>

      <div className="md:hidden"><BookGrid books={books} layout="list" /></div>
      <div className="hidden md:block"><BookGrid books={books} layout="grid" /></div>
    </div>
  );
}
