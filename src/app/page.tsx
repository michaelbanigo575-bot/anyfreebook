import { GetAppLink } from '@/components/GetAppLink';
import { SearchBar } from '@/components/SearchBar';
import { HomeFestive } from '@/components/festive/FestiveTouches';
import { BookGrid } from '@/components/BookGrid';
import { DiscoverGrid } from '@/components/DiscoverGrid';
import { HomeCategoryFinder } from '@/components/HomeCategoryFinder';
import { CollectionGrid } from '@/components/CollectionGrid';
import { SectionHeader } from '@/components/SectionHeader';
import { StatBlock } from '@/components/StatBlock';
import { getTrendingBooks, getNewBooks, getAudiobooks, getAllCategories, getCollections } from '@/lib/data';
import { websiteSchema } from '@/lib/schema';
import { getGutenbergPopular } from '@/lib/api/gutenberg';
import { getOpenLibrarySubject } from '@/lib/api/openlibrary';
import { searchGoogleBooks } from '@/lib/api/googlebooks';
import { searchArchive } from '@/lib/api/archive';
import { LiveTrendingSection } from '@/components/LiveTrendingSection';
import { cardClass } from '@/lib/ui';
import { ContinueReading } from '@/components/ContinueReading';
import { ContinueListening } from '@/components/ListenHere';
import { SponsorLine, SponsorTile, SponsorShelf } from '@/components/Sponsors';
import { CATALOGUE, CATALOGUE_SENTENCE } from '@/lib/catalogueStats';
import { SOURCE_REGISTRY } from '@/lib/api/sources';

// Serve the homepage from cache instead of hitting 5 external book APIs on
// every visitor — critical under a traffic spike (a launch post, etc.), where
// uncached external calls would slow the page or get the site rate-limited by
// those APIs.
export const revalidate = 300;

export const metadata = { alternates: { canonical: '/' } };

/**
 * Hard ceiling on how long the homepage may wait for third-party APIs.
 *
 * The adapters themselves abort at 10s, so a slow upstream could hold the
 * homepage open for ~11s. Google's crawler gives up around 10s and records
 * the site as "down or unavailable" — which is what happened to our AdSense
 * review. 3s keeps us comfortably inside that budget: anything slower is
 * dropped and we fall back to the local catalog, which always responds.
 */
const HOMEPAGE_API_BUDGET_MS = 3000;

async function fetchLiveBooks() {
  try {
    // Each call is individually capped at 3s. allSettled means a timeout
    // costs us that one shelf, never the page.
    const withBudget = <T,>(p: Promise<T>): Promise<T> =>
      Promise.race([
        p,
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('homepage api budget exceeded')), HOMEPAGE_API_BUDGET_MS)
        ),
      ]);

    const [gutenberg, openlib, google, archive, fiction] = await Promise.allSettled([
      withBudget(getGutenbergPopular(1)),
      withBudget(getOpenLibrarySubject('popular', 20, 0)),
      withBudget(searchGoogleBooks('bestseller', 0, 20)),
      withBudget(searchArchive('popular books', 1, 20)),
      withBudget(getOpenLibrarySubject('fiction', 20, 0)),
    ]);

    const books = [
      ...(gutenberg.status === 'fulfilled' && gutenberg.value ? gutenberg.value.books.slice(0, 15) : []),
      ...(openlib.status === 'fulfilled' && openlib.value ? openlib.value.books.slice(0, 15) : []),
      ...(google.status === 'fulfilled' && google.value ? google.value.books.slice(0, 15) : []),
      ...(archive.status === 'fulfilled' && archive.value ? archive.value.books.slice(0, 15) : []),
      ...(fiction.status === 'fulfilled' && fiction.value ? fiction.value.books.slice(0, 15) : []),
    ];

    return books;
  } catch {
    return [];
  }
}

export default async function HomePage() {
  const trending = getTrendingBooks();
  const newBooks = getNewBooks();
  const audiobooks = getAudiobooks();
  const categories = getAllCategories();
  const collections = getCollections();

  let liveBooks: any[] = [];
  try {
    liveBooks = await fetchLiveBooks();
  } catch {}

  // Big rotating pool: the grid shows 25 at a time and cycles through all of these every 3s
  const allTrending = [...liveBooks, ...trending].slice(0, 80);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(websiteSchema()) }}
      />

      {/* wide screens: headline on the left, holiday card on the right. Out of season the card is
          not there and the headline takes the whole row. */}
      <div className="flex flex-col lg:mx-auto lg:max-w-[1400px] lg:flex-row-reverse lg:items-center lg:px-8">
      <HomeFestive />

      {/* HERO — no overflow-hidden here: the Category dropdown is absolutely
          positioned inside this section and would be clipped by it. The
          decorative blur layer below has its own overflow-hidden. */}
      <section className="relative pt-5 pb-3 md:pt-7 md:pb-4 lg:min-w-0 lg:flex-1">
        <div className="absolute inset-0 -z-10 overflow-hidden">
          <div className="absolute -top-40 left-1/4 w-[500px] h-[500px] bg-blue-500/8 rounded-full blur-3xl animate-pulse-slow" />
          <div className="absolute -bottom-40 right-1/4 w-[500px] h-[500px] bg-emerald-500/8 rounded-full blur-3xl animate-pulse-slow" style={{ animationDelay: '2s' }} />
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[800px] h-[800px] bg-gradient-radial from-[var(--primary)]/5 to-transparent rounded-full" />
        </div>

        <div className="content-wrapper text-center">
          <div className="hidden md:inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-[var(--primary-light)] border border-[var(--primary)]/20 mb-3 animate-fade-in">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span className="text-[var(--primary)] font-mono text-xs tracking-widest font-semibold">
              {CATALOGUE.liveBooksShort} FREE BOOKS & PAPERS FROM {CATALOGUE.fields} FIELDS
            </span>
          </div>

          <GetAppLink className="mb-2 inline-flex min-h-[44px] items-center font-bold text-[var(--primary)] md:hidden">Get the app ›</GetAppLink>
          <h1 className="hidden md:block text-[28px] sm:text-4xl md:text-5xl xl:text-6xl font-display font-bold text-[var(--text)] leading-[1.1] max-w-3xl mx-auto text-balance animate-slide-up">
            Every profession.{' '}
            <span className="gradient-text">Every free book.</span>
            {' '}One place.
          </h1>

          <p className="hidden md:block mt-3 text-lg text-[var(--text-secondary)] max-w-xl mx-auto leading-relaxed animate-slide-up" style={{ animationDelay: '0.1s' }}>
            The free book aggregator — pulling live from
            Open Library, Project Gutenberg, Google Books, Internet Archive, LibriVox, PubMed Central, and DOAJ.
          </p>

          {/* Main search + Category dropdown side by side */}
          <div className="mt-0 md:mt-5 max-w-2xl mx-auto flex items-stretch gap-2 animate-slide-up" style={{ animationDelay: '0.2s' }}>
            <div className="flex-1 min-w-0">
              <SearchBar />
            </div>
            <HomeCategoryFinder categories={categories} />
          </div>
          <SponsorLine />
        </div>
      </section>
      </div>

      <ContinueReading />
      <ContinueListening />

      {/* Popular picks come early on phones: books before features */}
      <DiscoverGrid books={allTrending} />

      {/* LEARN, TEACH AND EARN — four doors, not eight. The last tile gives way to a sponsor when there is one. */}
      <section className="content-wrapper py-5">
        <SectionHeader title="Learn, teach and earn" icon="🎓" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            { icon: '🎓', title: 'Live Classrooms', desc: 'Join free live classes from authors — video, screen share & chat', href: '/classrooms', badge: 'NEW' },
            { icon: '💸', title: 'Publish & Earn', desc: 'Publish your books & notes free — earn from every verified read', href: '/creators', badge: null },
            { icon: '📝', title: 'WAEC & JAMB Prep', desc: 'Curated official exam-prep resources for Nigerian students', href: '/waec-jamb', badge: 'NEW' },
            { icon: '🤖', title: 'AI Study Aids', desc: 'On-demand AI summary & self-test quiz for any author-published work', href: '/creators/discover', badge: 'NEW' },
          ].map((f, i, all) => {
            const tile = (
            <a key={f.title} href={f.href} className={`relative ${cardClass({ padding: 'p-4' })}`}>
              {f.badge && (
                <span className="absolute top-3 right-3 px-1.5 py-0.5 rounded-full accent-gradient text-[8px] font-bold">{f.badge}</span>
              )}
              <span className="text-2xl">{f.icon}</span>
              <h3 className="text-sm font-bold text-[var(--text)] mt-2">{f.title}</h3>
              <p className="text-[11px] text-[var(--text-muted)] mt-1 leading-relaxed">{f.desc}</p>
            </a>
            );
            return i === all.length - 1 ? <SponsorTile key="sponsor" fallback={tile} /> : tile;
          })}
        </div>
      </section>

      {/* TRENDING — Live from APIs */}
      <section className="content-wrapper py-5">
        <SectionHeader title="Trending now — Live" icon="🔥" action={{ label:'Search more', href: '/search' }} />
        <LiveTrendingSection books={allTrending} />
      </section>

      <SponsorShelf />

      {/* RECENTLY ADDED */}
      <section className="content-wrapper py-5" style={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 420px' }}>
        <SectionHeader title="Just added" icon="✨" action={{ label: 'See all', href: '/new' }} />
        <BookGrid books={newBooks} layout="carousel" />
      </section>

      {/* AUDIOBOOKS */}
      <section className="content-wrapper py-5" style={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 420px' }}>
        <SectionHeader title="Free audiobooks" icon="🎧" action={{ label: 'Browse all', href: '/audiobooks' }} />
        <BookGrid books={audiobooks} layout="shelf" />
      </section>

      {/* CURATED COLLECTIONS */}
      <section className="content-wrapper py-5" style={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 420px' }}>
        <SectionHeader title="Curated collections" icon="📚" />
        <CollectionGrid collections={collections} />
      </section>

      {/* STATS BAR */}
      <section className="bg-[var(--bg-secondary)] py-8 mt-6 border-y border-[var(--border-subtle)]">
        <div className="content-wrapper">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-8 text-center">
            <StatBlock number={CATALOGUE.liveBooksShort} label="Free Books & Papers" />
            <StatBlock number={CATALOGUE.gutenbergTitles} label="Gutenberg Titles" />
            <StatBlock number={String(SOURCE_REGISTRY.length)} label="Live Sources" />
            <StatBlock number="∞" label="Formats" />
          </div>
        </div>
      </section>

      {/* FAQ for SEO */}
      <section className="content-wrapper py-7" style={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 420px' }}>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify({
            '@context': 'https://schema.org',
            '@type': 'FAQPage',
            mainEntity: [
              { '@type': 'Question', name: 'Is ANYFREEBOOK really free?', acceptedAnswer: { '@type': 'Answer', text: 'Yes — browsing, searching and reading are free, with no sign-up and no credit card. Every link goes to a legal, open-access repository. Titles that are still in copyright are marked as such: we link to the publisher or a free library copy instead of calling them free downloads.' }},
              { '@type': 'Question', name: 'How many free books does ANYFREEBOOK have?', acceptedAnswer: { '@type': 'Answer', text: `ANYFREEBOOK ${CATALOGUE_SENTENCE}` }},
              { '@type': 'Question', name: 'What formats are available?', acceptedAnswer: { '@type': 'Answer', text: 'Books are available in PDF, EPUB, MOBI, HTML, and plain text formats. Audiobooks come in MP3 format. The available formats depend on the source repository.' }},
              { '@type': 'Question', name: 'Where do the books come from?', acceptedAnswer: { '@type': 'Answer', text: `ANYFREEBOOK pulls live data from ${SOURCE_REGISTRY.length} open-access sources: ${SOURCE_REGISTRY.map(s => s.label).join(', ')}. Every source is legal, public domain, or openly licensed.` }},
              { '@type': 'Question', name: 'Can I download the books?', acceptedAnswer: { '@type': 'Answer', text: 'It depends on the title. Each book page shows where its copy comes from: a verified public-domain copy you can download, a free borrow from the Internet Archive lending library, or — for a title still in copyright — the publisher and library options, plus a genuinely free alternative in the same subject.' }},
            ],
          }) }}
        />
        <h2 className="text-2xl font-display font-bold text-[var(--text)] mb-6">Frequently asked questions</h2>
        <div className="max-w-3xl space-y-3">
          {[
            { q: 'Is ANYFREEBOOK really free?', a: 'Yes — browsing, searching and reading are free, with no sign-up and no credit card. Every link goes to a legal, open-access repository. Titles still in copyright are marked as such: we link to the publisher or a free library copy instead of calling them free downloads.' },
            { q: 'How many free books are available?', a: `ANYFREEBOOK ${CATALOGUE_SENTENCE}` },
            { q: 'What formats are available?', a: 'Books come in PDF, EPUB, HTML, and plain text. Available formats depend on the source. Each book links to its original source.' },
            { q: 'Where do the books come from?', a: `ANYFREEBOOK pulls live data from ${SOURCE_REGISTRY.length} open-access sources: ${SOURCE_REGISTRY.map(s => s.label).join(', ')}. Every source is legal, public domain, or openly licensed.` },
            { q: 'Can I download the books?', a: 'It depends on the title. Each book page shows where its copy comes from: a verified public-domain copy you can download, a free borrow from the Internet Archive lending library, or — for a title still in copyright — the publisher and library options, plus a genuinely free alternative in the same subject.' },
          ].map(faq => (
            <details key={faq.q} className="group rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] overflow-hidden">
              <summary className="flex items-center justify-between p-4 cursor-pointer text-sm font-medium text-[var(--text)] hover:bg-[var(--surface-hover)] transition-colors">
                {faq.q}
                <svg className="w-4 h-4 text-[var(--text-muted)] transition-transform group-open:rotate-180" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7"/></svg>
              </summary>
              <div className="px-4 pb-4 text-sm text-[var(--text-secondary)] leading-relaxed">{faq.a}</div>
            </details>
          ))}
        </div>
      </section>

      {/* CTA */}
      <section className="content-wrapper py-10 text-center">
        <h2 className="text-2xl md:text-3xl font-display font-bold text-[var(--text)] mb-4">
          Start reading for free today
        </h2>
        <p className="text-[var(--text-secondary)] mb-8 max-w-md mx-auto">
          No sign-up required. No credit card. Search {SOURCE_REGISTRY.length} open-access sources from one place — every result links to its original source.
        </p>
        <a
          href="/search"
          className="inline-flex items-center gap-2 px-8 py-3.5 accent-gradient font-semibold rounded-xl shadow-lg hover:shadow-xl hover:-translate-y-0.5 transition-all duration-300"
        >
          Search the library
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>
        </a>
        <p className="mt-10 pb-16 md:pb-0"><a href="/privacy" className="inline-block px-3 py-2 text-xs text-[var(--text-muted)]">Privacy</a></p>
      </section>
    </>
  );
}
