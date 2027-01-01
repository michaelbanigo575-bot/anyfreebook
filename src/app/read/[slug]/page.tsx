import { LiveCover } from '@/components/publish/LiveCover';
import Image from 'next/image';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import Link from 'next/link';
import { getPublicationBySlug, getPublishedChapters } from '@/lib/creators/server';
import { getLiveClassForAuthor } from '@/lib/classrooms/server';
import { getInstitutionById } from '@/lib/institutions/server';
import { PublicationContent } from '@/components/PublicationContent';
import { ReadTracker } from '@/components/ReadTracker';
import { ReadingClock } from '@/components/reader/ReadingClock';
import { AuthorQuiz } from '@/components/AuthorQuiz';
import { ReaderFooterAd } from '@/components/ReaderFooterAd';
import { PublicationInteractions } from '@/components/PublicationInteractions';
import { CommentsSection } from '@/components/CommentsSection';
import { FollowButton } from '@/components/FollowButton';
import { ReaderSurface } from '@/components/ReaderSurface';
import { AiStudyAids } from '@/components/AiStudyAids';
import { DocumentReader } from '@/components/DocumentReader';
import { primaryButtonClass } from '@/lib/ui';
import { SponsorStrip } from '@/components/Sponsors';
import { KeepYourPlace } from '@/components/KeepYourPlace';
import { Time } from '@/components/Time';

export const dynamic = 'force-dynamic';

/**
 * Publication bodies are HTML — a downloadable copy is the plain text of what
 * is published on this page.
 */
function htmlToText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|li|blockquote|tr|pre)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_m, code) => String.fromCharCode(Number(code)))
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const wordsIn = (html?: string | null) => htmlToText(html || '').split(/\s+/).filter(Boolean).length;

/** Data-URL downloads get unwieldy on very long works — keep the file small. */
const TEXT_DOWNLOAD_LIMIT = 150_000;
export async function generateMetadata(props: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const params = await props.params;
  const data = await getPublicationBySlug(params.slug);
  if (!data) return {};
  const { pub, author } = data;
  return {
    alternates: { canonical: `/read/${params.slug}` },
    title: `${pub.title}${author?.display_name ? ' — ' + author.display_name : ''}`,
    description: pub.description || pub.subtitle || `Read "${pub.title}" free on ANYFREEBOOK.`,
    openGraph: {
      title: pub.title,
      description: pub.description || pub.subtitle || '',
      type: 'article',
      images: pub.cover_url ? [{ url: pub.cover_url }] : [{ url: `/api/og?title=${encodeURIComponent(pub.title)}&subtitle=${encodeURIComponent('by ' + (author?.display_name || 'an ANYFREEBOOK author'))}` }],
    },
  };
}

function fmt(n: number) { return n >= 1000 ? (n / 1000).toFixed(1) + 'K' : String(n); }

export default async function ReadPublicationPage(
  props: { params: Promise<{ slug: string }>; searchParams: Promise<{ ch?: string }> }
) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const data = await getPublicationBySlug(params.slug);
  if (!data) notFound();
  const { pub, author } = data;

  const chapters = await getPublishedChapters(pub.id);
  const liveClass = author ? await getLiveClassForAuthor(author.id) : null;
  const institution = pub.institution_id ? await getInstitutionById(pub.institution_id) : null;
  const chParam = parseInt(searchParams.ch || '', 10);
  const activeIdx = chapters.length > 0 && chParam >= 1 && chParam <= chapters.length ? chParam - 1 : null;
  const activeChapter = activeIdx !== null ? chapters[activeIdx] : null;

  const articleSchema = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: pub.title,
    description: pub.description || pub.subtitle || '',
    author: { '@type': 'Person', name: author?.display_name || 'ANYFREEBOOK Author' },
    datePublished: pub.published_at,
    publisher: { '@type': 'Organization', name: 'ANYFREEBOOK' },
  };

  // The whole work as plain text — the body for a single-piece publication,
  // every chapter for a serialised one. The download itself is served by
  // /api/publications/[slug]/download, which can also build an EPUB.
  const plainText = pub.body
    ? htmlToText(pub.body)
    : chapters.map(c => `${c.title}\n\n${htmlToText(c.body || '')}`).join('\n\n').trim();

  return (
    <article className="content-wrapper py-5 max-w-3xl mx-auto">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(articleSchema) }} />
      <ReadTracker slug={pub.slug} title={pub.title} />
      <ReadingClock
        slug={pub.slug}
        paged={!!pub.external_url}
        wordsBefore={activeIdx ? chapters.slice(0, activeIdx).reduce((n, c) => n + wordsIn(c.body), 0) : 0}
        words={wordsIn(activeChapter ? activeChapter.body : pub.body)}
        totalWords={chapters.length ? chapters.reduce((n, c) => n + wordsIn(c.body), 0) : wordsIn(pub.body)}
      />
      <KeepYourPlace />
      <p className="mb-3 text-xs text-[var(--text-muted)]">
        If you&rsquo;re signed in, the author can see your name and reading activity. <Link href="/privacy" className="underline">Privacy</Link>
      </p>

      <nav className="flex items-center gap-2 text-sm text-[var(--text-muted)] mb-6">
        <Link href="/" className="hover:text-[var(--text)]">Home</Link>
        <span>/</span>
        <Link href="/creators/discover" className="hover:text-[var(--text)]">Published</Link>
        <span>/</span>
        <span className="text-[var(--text-secondary)] line-clamp-1">{pub.title}</span>
      </nav>

      <header className="mb-8">
        <div className="flex items-center gap-2 mb-3">
          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[var(--primary-light)] text-[var(--primary)] uppercase">{pub.content_type}</span>
          <span className="text-xs text-[var(--text-muted)]">{pub.category}</span>
        </div>
        <h1 className="text-3xl md:text-4xl font-display font-bold text-[var(--text)] leading-tight">{pub.title}</h1>
        {pub.subtitle && <p className="mt-2 text-lg text-[var(--text-secondary)]">{pub.subtitle}</p>}
        {pub.details?.hook && <p className="mt-2 text-base italic text-[var(--text-secondary)]">{pub.details.hook}</p>}
        {(pub.details?.series || pub.details?.level || pub.details?.language) && (
          <p className="mt-2 text-xs text-[var(--text-muted)]">{[pub.details.series, pub.details.level, pub.details.language].filter(Boolean).join(' · ')}</p>
        )}
        {!!pub.details?.tags?.length && <p className="mt-2 flex flex-wrap gap-1.5 text-xs text-[var(--primary)]">{pub.details.tags.map(t => <span key={t}>#{t}</span>)}</p>}
        {pub.details?.note && <p className="mt-3 whitespace-pre-line rounded-xl border border-[var(--border-subtle)] p-3 text-sm text-[var(--text-secondary)]">{pub.details.note}</p>}

        {/* Author byline (or institution branding when posted on behalf of an org) */}
        <div className="flex items-center gap-3 mt-5 pb-5 border-b border-[var(--border-subtle)]">
          {institution ? (
            <>
              <div className="w-10 h-10 rounded-xl accent-gradient flex items-center justify-center font-bold overflow-hidden">
                {institution.logo_url ? <img src={institution.logo_url} alt="" className="w-full h-full object-cover" /> : (institution.name || 'I').slice(0, 1).toUpperCase()}
              </div>
              <div className="flex-1 min-w-0">
                <Link href={`/institutions/${institution.slug}`} className="text-sm font-semibold text-[var(--text)] hover:text-[var(--primary)]">
                  {institution.name}{institution.verified && <span className="ml-1 text-[var(--primary)]">✓</span>}
                </Link>
                <div className="text-[11px] text-[var(--text-muted)]">
                  {fmt(pub.view_count)} reads · {fmt(pub.read_count)} verified reads
                </div>
                {pub.published_at && <div className="text-[11px] text-[var(--text-muted)]">Published <Time iso={pub.published_at} mode="stamp" />{pub.updated_at && pub.updated_at !== pub.published_at && <> · updated <Time iso={pub.updated_at} mode="stamp" /></>}</div>}
              </div>
            </>
          ) : (
            <>
              <div className="w-10 h-10 rounded-full accent-gradient flex items-center justify-center font-bold">
                {(author?.display_name || 'A').slice(0, 1).toUpperCase()}
              </div>
              <div className="flex-1 min-w-0">
                {author?.creator_handle ? (
                  <Link href={`/author/${author.creator_handle}`} className="text-sm font-semibold text-[var(--text)] hover:text-[var(--primary)]">{author.display_name || 'Author'}</Link>
                ) : (
                  <span className="text-sm font-semibold text-[var(--text)]">{author?.display_name || 'Author'}</span>
                )}
                <div className="text-[11px] text-[var(--text-muted)]">
                  {fmt(author?.follower_count || 0)} readers · {fmt(pub.view_count)} reads · {fmt(pub.read_count)} verified reads
                </div>
                {pub.published_at && <div className="text-[11px] text-[var(--text-muted)]">Published <Time iso={pub.published_at} mode="stamp" />{pub.updated_at && pub.updated_at !== pub.published_at && <> · updated <Time iso={pub.updated_at} mode="stamp" /></>}</div>}
                {liveClass && (
                  <Link href={`/class/${liveClass.room_code}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 mt-1.5 px-2.5 py-0.5 rounded-full bg-red-500 text-[10px] font-bold hover:bg-red-600 transition-colors">
                    <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" /> LIVE — teaching now →
                  </Link>
                )}
              </div>
            </>
          )}
          {!institution && author && <FollowButton authorId={author.id} initialFollowers={author.follower_count || 0} size="sm" />}
        </div>
      </header>

      {pub.details?.cover ? (
        <LiveCover pick={pub.details.cover} title={pub.title} author={author?.display_name || ''} className="mx-auto mb-6 w-52" />
      ) : pub.cover_url && (
        <Image src={pub.cover_url} alt={pub.title} width={800} height={1200} className="mx-auto h-auto w-auto max-w-full rounded-2xl mb-6 max-h-[420px] object-contain" />
      )}

      <AuthorQuiz publicationId={pub.id} slug={pub.slug} />
      <PublicationInteractions
        publicationId={pub.id}
        authorId={pub.author_id}
        initialLikes={pub.like_count}
        initialSaves={pub.save_count || 0}
        commentCount={pub.comment_count || 0}
        title={pub.title}
      />

      {/* The book itself comes first: read it in the Reader, or take a copy */}
      {pub.external_url && (
        <section id="book" className="mb-8">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
            <h2 className="text-base font-bold text-[var(--text)]">Read online or download</h2>
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={`/api/publications/${pub.slug}/download?format=pdf`}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl accent-gradient text-sm font-semibold transition-all"
              >
                ⬇ Download
              </a>
            </div>
          </div>
          <DocumentReader url={pub.external_url} title={pub.title} />
        </section>
      )}

      {/* Chapters TOC */}
      {chapters.length > 0 && (
        <div className="mb-6 rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] p-4">
          <div className="text-xs font-bold uppercase tracking-widest text-[var(--text-muted)] mb-2">
            {chapters.length} chapter{chapters.length !== 1 ?'s' : ''}
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href={`/read/${pub.slug}`}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${activeChapter === null ? 'bg-[var(--primary)] text-white' : 'bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]'}`}
            >
              Overview
            </Link>
            {chapters.map((c, i) => (
              <Link
                key={c.id}
                href={`/read/${pub.slug}?ch=${i + 1}`}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${activeIdx === i ? 'bg-[var(--primary)] text-white' : 'bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]'}`}
              >
                {i + 1}. {c.title.length > 24 ? c.title.slice(0, 22) + '…' : c.title}
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* Reading surface with comfort settings, on a faint darker panel so the text stands out */}
      {!pub.external_url && (
      <div id="text" className="scroll-mt-24 rounded-3xl bg-black/[0.06] dark:bg-black/30 border border-[var(--border-subtle)] px-4 py-6 sm:px-9 sm:py-9">
      <ReaderSurface>
        {activeChapter ? (
          <>
            <h2 className="text-2xl font-display font-bold text-[var(--text)] mb-6">
              Chapter {activeIdx! + 1}: {activeChapter.title}
            </h2>
            {activeChapter.body && <PublicationContent body={activeChapter.body} />}
          </>
        ) : (
          pub.body && <PublicationContent body={pub.body} />
        )}
      </ReaderSurface>
      </div>
      )}

      {/* Chapter prev/next */}
      {chapters.length > 0 && (
        <div className="mt-8 flex items-center justify-between gap-3">
          {activeChapter && activeIdx! > 0 ? (
            <Link href={`/read/${pub.slug}?ch=${activeIdx!}`} className="px-4 py-2.5 rounded-xl border border-[var(--border)] text-sm font-semibold text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] transition-colors">
              ← Ch. {activeIdx!}
            </Link>
          ) : activeChapter ? (
            <Link href={`/read/${pub.slug}`} className="px-4 py-2.5 rounded-xl border border-[var(--border)] text-sm font-semibold text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] transition-colors">
              ← Overview
            </Link>
          ) : <span />}
          {activeIdx === null && chapters.length > 0 ? (
            <Link href={`/read/${pub.slug}?ch=1`} className="px-5 py-2.5 rounded-xl accent-gradient text-sm font-semibold transition-all">
              Start reading — Chapter 1 →
            </Link>
          ) : activeIdx !== null && activeIdx < chapters.length - 1 ? (
            <Link href={`/read/${pub.slug}?ch=${activeIdx + 2}`} className="px-5 py-2.5 rounded-xl accent-gradient text-sm font-semibold transition-all">
              Next: Ch. {activeIdx + 2} →
            </Link>
          ) : <span />}
        </div>
      )}

      {/* Download a copy — this work is published on ANYFREEBOOK to read free */}
      <div className="mt-8 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5">
        <h2 className="text-sm font-bold text-[var(--text)] mb-1">Download</h2>
        <p className="text-xs text-[var(--text-muted)] mb-4">
          {author?.display_name
            ? `Published by ${author.display_name} on ANYFREEBOOK — free to read.`
            :'Published on ANYFREEBOOK — free to read.'}{' '}
          Take a copy with you.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <a
            href={`/api/publications/${pub.slug}/download?format=epub`}
            className={primaryButtonClass()}
          >
            ⬇ Download {pub.external_url && !pub.body ? 'the book' : 'EPUB'}
          </a>
          <a
            href={`/api/publications/${pub.slug}/download?format=txt`}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-[var(--radius-lg)] border border-[var(--border)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] transition-all"
          >
            📄 Download plain text
          </a>
          {pub.external_url && (
            <a
              href={`/api/publications/${pub.slug}/download?format=pdf`}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-[var(--radius-lg)] border border-[var(--border)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] transition-all"
            >
              📕 Download the PDF
            </a>
          )}
          {pub.external_url && (
            <a
              href={pub.external_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-[var(--radius-lg)] border border-[var(--border)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] transition-all"
            >
              📎 Open the attached file
            </a>
          )}
        </div>
      </div>

      {/* AI study aids */}
      <AiStudyAids slug={pub.slug} title={pub.title} />

      {/* Subtle footer ad — this is the revenue the pool shares from. Only
          appears after genuine reading time + scroll, dismissible, never
          inline in the text. */}
      <ReaderFooterAd slot={process.env.NEXT_PUBLIC_ADSENSE_SLOT_BOOK} />

      {/* Author card */}
      {author && (
        <div className="mt-10 p-6 rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)]">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-full accent-gradient flex items-center justify-center text-xl font-bold flex-shrink-0">
              {(author.display_name ||'A').slice(0, 1).toUpperCase()}
            </div>
            <div className="flex-1 min-w-0">
              <div className="font-semibold text-[var(--text)]">{author.display_name || 'Author'}</div>
              <div className="text-[11px] text-[var(--text-muted)]">{fmt(author.follower_count || 0)} readers</div>
              {author.creator_bio && <p className="text-sm text-[var(--text-muted)] mt-1 line-clamp-2">{author.creator_bio}</p>}
            </div>
            <FollowButton authorId={author.id} initialFollowers={author.follower_count || 0} />
          </div>
        </div>
      )}

      <SponsorStrip offset={0} />

      {/* Comments */}
      <CommentsSection publicationId={pub.id} />

      {/* CTA */}
      <div className="mt-8 text-center">
        <p className="text-sm text-[var(--text-muted)]">Are you a writer? </p>
        <Link href="/creators" className="text-sm font-semibold text-[var(--primary)] hover:underline">Publish your own work and earn on ANYFREEBOOK →</Link>
      </div>
    </article>
  );
}
