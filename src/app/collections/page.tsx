import Link from 'next/link';
import type { Metadata } from 'next';
import { CollectionGrid } from '@/components/CollectionGrid';
import { getCollections } from '@/lib/data';

export const metadata: Metadata = {
  alternates: { canonical: '/collections' },
  title: 'Curated Collections — Free Book Lists | ANYFREEBOOK',
  description: 'Hand-picked free book collections: programming classics, medical school essentials, philosophy starter packs, and more.',
  openGraph: {
    title: 'Curated Collections — Free Book Lists',
    description: 'Hand-picked free book collections across every profession.',
    images: [{ url: '/api/og?title=Curated+Collections&subtitle=Hand-Picked+Free+Book+Lists', width: 1200, height: 630 }],
  },
};

export default function CollectionsPage() {
  const collections = getCollections();

  return (
    <div className="content-wrapper py-5">
      <div className="mb-5">
        <h1 className="text-2xl md:text-4xl font-display font-bold text-[var(--text)]">
          📚 Curated Collections
        </h1>
        <p className="mt-1 text-sm md:text-lg text-[var(--text-secondary)]">
          Hand-picked reading lists for every profession and interest.
        </p>
      </div>

      {collections[0] && (
        <Link href={`/collection/${collections[0].slug}`} className="mb-5 block rounded-2xl accent-gradient p-5">
          <span className="text-[11px] font-semibold uppercase tracking-widest opacity-90">Featured</span>
          <span className="mt-1 block text-xl font-bold">{collections[0].title}</span>
          <span className="mt-1 block text-sm opacity-90 line-clamp-2">{collections[0].description}</span>
          <span className="mt-3 inline-block rounded-full bg-white/20 px-3 py-1 text-xs font-semibold">{collections[0].bookCount} books →</span>
        </Link>
      )}
      <CollectionGrid collections={collections.slice(1)} />
    </div>
  );
}
