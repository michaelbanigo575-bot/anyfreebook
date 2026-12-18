import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { BookCover } from '@/components/BookCover';
import { BookStage } from '@/components/BookStage';
import { ShareButton } from '@/components/ShareSheet';
import { Icon } from '@/components/icons';
import { BookGrid } from '@/components/BookGrid';
import { SectionHeader } from '@/components/SectionHeader';
import { getBookBySlug, getBooksByCategory, formatCount, type Book } from '@/lib/data';
import { BookInteractionButtons } from '@/components/BookInteractions';
import { BookReadActions } from '@/components/BookReadActions';
import { bookSchema, breadcrumbSchema } from '@/lib/schema';
import { BookDetailClient } from '@/components/BookDetailClient';
import { resolveBookSource, type SourceTier } from '@/lib/api/resolveSource';
import { AdUnit } from '@/components/AdUnit';
import { getFreeAlternative, getBlogAlternativeSlug } from '@/lib/freeAlternatives';
import { SponsorStrip } from '@/components/Sponsors';

// Book pages are made on the first visit and then cached, not during the release:
// pre-building all of them waits on outside book sites, and one slow site stops the release.
export const revalidate = 86400;
export async function generateStaticParams() {
  return [];
}

export async function generateMetadata(props: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const params = await props.params;
  const book = getBookBySlug(params.slug);
  if (!book) return {};

  const tier = await getSourceTier(book);
  const claim = tier === 'download' ? 'Free Download' : tier === 'borrow' ? 'Borrow Free Online' : 'Where to Find It Free';
  const audioClaim = book.contentType === 'AUDIOBOOK' ? claim.replace('Download', 'Audiobook') : claim;

  return {
    alternates: { canonical: `/book/${params.slug}` },
    // Same wording on every book page and the data comes from other sites, so Google is told to skip it.
    robots: { index: false, follow: true },
    title: `${book.title} by ${book.author} — ${audioClaim}`,
    description: tier === 'download'
      ? `Read or download "${book.title}" by ${book.author} for free in ${book.formats.join(', ')} format. ${book.description}`
      : tier === 'borrow'
      ? `Borrow "${book.title}" by ${book.author} free from Internet Archive's lending library. ${book.description}`
      : `Search legal, open-access sources for "${book.title}" by ${book.author}. ${book.description}`,
    openGraph: {
      title: `${book.title} — ${claim}`,
      description: book.description,
      type: 'book',
      images: [{ url: `/api/og?title=${encodeURIComponent(book.title)}&subtitle=${encodeURIComponent(`by ${book.author} — ${claim}`)}&type=book`, width: 1200, height: 630 }],
    },
  };
}

/** The book's own resolved source tier, without mutating it (used by both metadata and the page body — Next dedupes the underlying fetches). */
async function getSourceTier(book: Book): Promise<SourceTier> {
  if (book.sourceUrl || (book.downloadLinks && book.downloadLinks.length > 0)) return 'download'; // already a verified live-aggregated source
  const resolved = await resolveBookSource(book.title, book.author);
  return resolved?.tier || 'unverified';
}

export default async function BookPage(props: { params: Promise<{ slug: string }> }) {
  const params = await props.params;
  const localBook = getBookBySlug(params.slug);
  if (!localBook) notFound();

  let book = localBook;
  let tier: SourceTier = 'download'; // default: already a verified live-aggregated source
  if (!book.sourceUrl && (!book.downloadLinks || book.downloadLinks.length === 0)) {
    const resolved = await resolveBookSource(book.title, book.author);
    if (resolved) {
      book = { ...book, sourceUrl: resolved.sourceUrl, sourceType: resolved.sourceType, downloadLinks: resolved.downloadLinks };
      tier = resolved.tier;
    } else {
      tier = 'unverified';
    }
  }

  // Previous and next book on the same shelf
  const shelf = getBooksByCategory(book.category.slug);
  const at = shelf.findIndex(b => b.id === book.id);
  const neighbour = (step: number) => {
    if (at < 0 || shelf.length < 2) return null;
    const b = shelf[(at + step + shelf.length) % shelf.length];
    return { slug: b.slug, title: b.title };
  };

  const relatedBooks = getBooksByCategory(book.category.slug)
    .filter(b => b.id !== book.id)
    .slice(0, 6);

  const schemas = [
    bookSchema(book, tier),
    breadcrumbSchema([
      { name: 'Home', path: '/' },
      { name: book.category.name, path: `/category/${book.category.slug}` },
      { name: book.title, path: `/book/${book.slug}` },
    ]),
  ];

  return (
    <>
      {schemas.map((schema, i) => (
        <script key={`schema-${i}`} type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }} />
      ))}

      <div className="content-wrapper py-3 md:py-5">
        {/* Breadcrumb */}
        <nav className="hidden sm:flex items-center gap-2 text-sm text-[var(--text-muted)] mb-8">
          <a href="/" className="hover:text-[var(--text)] transition-colors">Home</a>
          <span>/</span>
          <a href={`/category/${book.category.slug}`} className="hover:text-[var(--text)] transition-colors">{book.category.name}</a>
          <span>/</span>
          <span className="text-[var(--text-secondary)] line-clamp-1">{book.title}</span>
        </nav>

        {/* Book detail */}
        <div className="flex flex-col md:flex-row gap-4 md:gap-12">
          {/* Cover: a stage on phones with the book at a size that leaves room for the title */}
          {/* phones: small cover beside the title, like a store page */}
          <div className="md:hidden flex gap-4 items-start">
            <BookCover title={book.title} author={book.author} coverUrl={book.coverUrl} size="md" flat />
            <div className="min-w-0 flex-1 pt-1">
              <h1 className="text-xl font-display font-bold text-[var(--text)] leading-tight">{book.title}</h1>
              <p className="mt-1 text-sm text-[var(--text-secondary)]">{book.author}</p>
              <p className="mt-1 text-xs text-[var(--text-muted)]">{[book.contentType === 'AUDIOBOOK' ? 'Audiobook' : book.contentType === 'COMIC' ? 'Comic' : 'Book', book.pageCount ? `${book.pageCount} pages` : null, book.publishYear].filter(Boolean).join(' · ')}</p>
              {(book.rating > 0 || book.viewCount > 0) && (
                <p className="mt-1.5 text-xs font-semibold text-[var(--primary)]">{book.rating > 0 ? `★ ${book.rating.toFixed(1)}` : ''}{book.rating > 0 && book.viewCount > 0 ? ' · ' : ''}{book.viewCount > 0 ? `${formatCount(book.viewCount)} readers` : ''}</p>
              )}
            </div>
          </div>
          <div className="hidden md:block md:flex-shrink-0 md:self-start md:w-[340px]">
            <BookStage prev={neighbour(-1)} next={neighbour(1)}>
              <span className="md:hidden"><BookCover title={book.title} author={book.author} coverUrl={book.coverUrl} size="lg" /></span>
              <span className="hidden md:block"><BookCover title={book.title} author={book.author} coverUrl={book.coverUrl} size="xl" /></span>
            </BookStage>
          </div>

          {/* Info */}
          <div className="flex-1 min-w-0">
            {/* Type badge */}
            <div className="hidden md:block">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-[var(--primary-light)] text-[var(--primary)] mb-3">
              {book.contentType === 'AUDIOBOOK' ? '🎧 Audiobook' : book.contentType === 'COMIC' ? '🦸 Comic' : '📚 Book'}
            </span>

            <h1 className="text-2xl md:text-3xl lg:text-4xl font-display font-bold text-[var(--text)] leading-tight">
              {book.title}
            </h1>

            <p className="text-lg text-[var(--text-secondary)] mt-2">
              by <span className="font-medium text-[var(--text)]">{book.author}</span>
            </p>

            {/* Rating */}
            {book.rating > 0 && (
              <div className="flex items-center gap-2 mt-4">
                <div className="flex">
                  {[1, 2, 3, 4, 5].map(star => (
                    <svg key={star} className={`w-5 h-5 ${
                      star <= Math.round(book.rating)
                        ? 'text-amber-400'
                        : 'text-neutral-300 dark:text-neutral-600'
                    }`} fill="currentColor" viewBox="0 0 20 20">
                      <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z"/>
                    </svg>
                  ))}
                </div>
                <span className="text-sm font-medium text-[var(--text)]">{book.rating.toFixed(1)}</span>
                <span className="text-sm text-[var(--text-muted)]">({formatCount(book.ratingCount)} ratings)</span>
              </div>
            )}

            </div>
            {/* Stats bar */}
            <div className="hidden md:flex flex-wrap items-center gap-4 mt-4 text-sm text-[var(--text-muted)]">
              {book.viewCount > 0 && <span>{formatCount(book.viewCount)} reads</span>}
              {book.likeCount > 0 && <span>{formatCount(book.likeCount)} likes</span>}
              {book.pageCount && <span>{book.pageCount} pages</span>}
              {book.publishYear && <span>Published {book.publishYear}</span>}
              <span className="text-[var(--text-secondary)]">{book.language.toUpperCase()}</span>
            </div>

            {/* Read / Download comes first */}
            <BookReadActions book={book} formats={book.formats} />

            {/* Interactions */}
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <BookInteractionButtons
                bookId={book.id}
                likeCount={book.likeCount ?? 0}
                bookTitle={book.title}
                bookAuthor={book.author}
                bookSlug={book.slug}
              />
              <ShareButton path={`/book/${book.slug}`} title={book.title} className="inline-flex items-center gap-2 min-h-[40px] px-4 rounded-full bg-[var(--bg-secondary)] text-sm font-semibold text-[var(--text)]">
                <Icon name="share" size={18} />Share
              </ShareButton>
            </div>

            {/* Description */}
            <details className="group mt-5 p-4 bg-[var(--surface)] rounded-2xl border border-[var(--border-subtle)]">
              <summary className="list-none cursor-pointer">
                <span className="block text-sm font-bold text-[var(--text)] mb-1">About</span>
                <span className="block text-[var(--text-secondary)] leading-relaxed line-clamp-3 group-open:hidden">{book.description}</span>
                <span className="text-sm font-semibold text-[var(--primary)] group-open:hidden">More</span>
              </summary>
              <p className="text-[var(--text-secondary)] leading-relaxed">{book.description}</p>
            </details>

            <div className="mt-6 flex justify-center">
              <AdUnit size="inline" slot={process.env.NEXT_PUBLIC_ADSENSE_SLOT_BOOK} />
            </div>

            {/* Price tag + share + savings */}
            <BookDetailClient bookTitle={book.title} bookAuthor={book.author} />
            {tier === 'download' && (
              <div className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--bg-secondary)]">
                <span className="text-xl font-bold text-[var(--success)]">FREE</span>
                <span className="text-sm text-[var(--text-secondary)]">100% legal, open-access</span>
              </div>
            )}
            {tier === 'borrow' && (
              <div className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--bg-secondary)]">
                <span className="text-sm font-bold text-[var(--text-secondary)]">📚 Available to borrow</span>
                <span className="text-sm text-[var(--text-secondary)]">free at Internet Archive&apos;s lending library</span>
              </div>
            )}
            {tier === 'unverified' && (
              <div className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--bg-secondary)]">
                <span className="text-sm font-bold text-[var(--text-secondary)]">🔍 No verified free copy found</span>
                <span className="text-sm text-[var(--text-secondary)]">search the links below on legitimate catalogs</span>
              </div>
            )}

            {/* Real free alternative — shown whenever we can't offer a verified direct download */}
            {tier !== 'download' && (() => {
              const blogSlug = getBlogAlternativeSlug(book.title);
              const categoryPick = getFreeAlternative(book.category.slug);
              if (!blogSlug && !categoryPick) return null;
              return (
                <div className="mt-4 p-4 rounded-xl border border-[var(--primary)]/30 bg-[var(--primary-light)]">
                  <p className="text-sm font-bold text-[var(--text)] mb-2">📖 Read something free instead</p>
                  {blogSlug ? (
                    <>
                      <p className="text-sm text-[var(--text-secondary)] mb-2">We wrote a guide to real, completely free alternatives that cover the same material.</p>
                      <a href={`/blog/${blogSlug}`} className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--primary)] hover:underline">
                        See free alternatives to {book.title} →
                      </a>
                    </>
                  ) : categoryPick ? (
                    <>
                      <p className="text-sm text-[var(--text-secondary)] mb-2">
                        <span className="font-semibold text-[var(--text)]">{categoryPick.title}</span> ({categoryPick.publisher}) — {categoryPick.note}
                      </p>
                      <a href={categoryPick.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--primary)] hover:underline">
                        Read it free →
                      </a>
                    </>
                  ) : null}
                </div>
              );
            })()}

            {/* Metadata */}
            <dl className="mt-8 grid grid-cols-2 gap-4">
              <MetaItem label="Category" value={book.category.name} />
              <MetaItem label="Language" value={book.language === 'en' ? 'English' : book.language} />
              {book.isbn && <MetaItem label="ISBN" value={book.isbn} />}
              {book.publisher && <MetaItem label="Publisher" value={book.publisher} />}
              {book.narrator && <MetaItem label="Narrator" value={book.narrator} />}
              {book.duration && <MetaItem label="Duration" value={`${Math.floor(book.duration / 3600)}h ${Math.floor((book.duration % 3600) / 60)}m`} />}
            </dl>
          </div>
        </div>

        {/* Related books */}
        {relatedBooks.length > 0 && (
          <section className="mt-8">
            <SectionHeader title={`More ${book.category.name} books`} icon="📖" action={{ label: 'See all', href: `/category/${book.category.slug}` }} />
            <BookGrid books={relatedBooks} layout="carousel" />
          </section>
        )}

        <SponsorStrip offset={3} />
      </div>
    </>
  );
}

function MetaItem({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-[var(--text-muted)] mb-0.5">{label}</dt>
      <dd className="text-sm font-medium text-[var(--text-secondary)]">{value}</dd>
    </div>
  );
}
