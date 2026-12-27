import type { Metadata } from 'next';
import { ContinueListening } from '@/components/ListenHere';
import { BookGrid } from '@/components/BookGrid';
import { getAudiobooks } from '@/lib/data';
import { searchLibrivox } from '@/lib/api/librivox';
import { searchArchiveAudio } from '@/lib/api/archive';
import { SponsorStrip } from '@/components/Sponsors';

export const revalidate = 3600;

export const metadata: Metadata = {
  alternates: { canonical: '/audiobooks' },
  title: 'Free Audiobooks — Public-Domain Audio from LibriVox & Archive',
  description: 'Listen to free public-domain audiobooks from LibriVox and the Internet Archive. Bestsellers, classics, and textbooks in MP3 format. No sign-up required.',
  openGraph: {
    title: 'Free Audiobooks — LibriVox & Internet Archive',
    description: 'Free public-domain audiobooks from LibriVox and the Internet Archive.',
    images: [{ url: '/api/og?title=Free+Audiobooks&subtitle=Free%20Public-Domain%20Audiobooks', width: 1200, height: 630 }],
  },
};

export default async function AudiobooksPage() {
  const curated = getAudiobooks();

  const [librivox, iaAudio] = await Promise.allSettled([
    searchLibrivox('popular', 15),
    searchArchiveAudio('audiobook OR lecture OR podcast', 1, 15),
  ]);

  const live = [
    ...(librivox.status === 'fulfilled' ? librivox.value.books : []),
    ...(iaAudio.status === 'fulfilled' ? iaAudio.value.books : []),
  ];

  const seen = new Set(curated.map(b => b.title.toLowerCase().trim()));
  const audiobooks = [...curated];
  for (const b of live) {
    const key = b.title.toLowerCase().trim();
    if (!seen.has(key)) { seen.add(key); audiobooks.push(b); }
  }

  return (
    <div className="content-wrapper py-5">
      <div className="mb-4 md:mb-5">
        <div className="md:rounded-2xl md:p-12 md:bg-[var(--bg-secondary)] md:border md:border-[var(--border-subtle)]">
          <span className="hidden md:block text-5xl mb-2">🎧</span>
          <h1 className="text-xl md:text-4xl font-display font-bold text-[var(--text)]">
            Free Audiobooks
          </h1>
          <p className="mt-1 text-[13px] line-clamp-2 md:line-clamp-none md:text-lg text-[var(--text-secondary)] max-w-2xl">
            Listen to free public-domain audiobooks from LibriVox and the Internet Archive. Bestsellers, classics, and textbooks — all legal and free to listen to.
          </p>
        </div>
      </div>

      <div className="-mx-4 md:mx-0"><ContinueListening /></div>
      <BookGrid books={audiobooks} layout="grid" />

      <SponsorStrip offset={2} />
    </div>
  );
}
