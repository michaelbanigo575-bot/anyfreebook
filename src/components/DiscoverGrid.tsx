'use client';

import { coverSrc } from '@/lib/coverUrl';
import { useRef, useState } from 'react';
import Link from 'next/link';
import type { Book } from '@/lib/data';
import { placeholderGradient } from '@/lib/covers';

/**
 * Discover on phones: four books per screen in a 2×2 grid, swiped SIDEWAYS page by page.
 * The feed scrolls up and down one post at a time, so this looks and moves differently and
 * people can tell they are outside their own community.
 */
export function DiscoverGrid({ books, title = 'Discover' }: { books: Book[]; title?: string }) {
  const pages: Book[][] = [];
  for (let i = 0; i < books.length && pages.length < 8; i += 4) pages.push(books.slice(i, i + 4));
  const box = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);
  if (!pages.length) return null;

  return (
    <section className="md:hidden px-3 pt-2 pb-4" aria-label={title}>
      <div className="mb-2 flex items-center justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-widest text-[var(--text-muted)]">Outside your community</p>
          <h2 className="text-lg font-bold text-[var(--text)]">🧭 {title}</h2>
        </div>
        <Link prefetch={false} href="/trending" className="text-sm font-semibold text-[var(--primary)]">See all</Link>
      </div>

      <div ref={box} onScroll={e => { const el = e.currentTarget; setAt(Math.round(el.scrollLeft / Math.max(1, el.clientWidth))); }}
        className="flex snap-x snap-mandatory overflow-x-auto rounded-2xl" style={{ scrollbarWidth: 'none' }}>
        {pages.map((pg, p) => (
          <div key={p} className="grid w-full flex-none snap-start grid-cols-2 grid-rows-2 gap-2 pr-0.5"
            style={{ height: 'min(calc(100dvh - 15rem), 640px)' }}>
            {pg.map(b => {
              const external = !!b.sourceUrl && !!b.sourceType && b.sourceType !== 'local';
              const href = external ? b.sourceUrl! : `/book/${b.slug}`;
              return (
                <a key={b.id} href={href} {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                  className="group relative flex min-h-0 flex-col overflow-hidden rounded-xl bg-[var(--surface)] ring-1 ring-[var(--border-subtle)]">
                  <div className={`relative min-h-0 flex-1 bg-gradient-to-br ${placeholderGradient(b.title)}`}>
                    {b.coverUrl
                      // eslint-disable-next-line @next/next/no-img-element
                      ? <img src={coverSrc(b.coverUrl)} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
                      : <span className="absolute inset-0 flex items-center justify-center p-2 text-center font-serif text-sm font-bold text-white">{b.title}</span>}
                  </div>
                  <div className="px-2 py-1.5">
                    <p className="truncate text-xs font-semibold text-[var(--text)]">{b.title}</p>
                    <p className="truncate text-[10px] text-[var(--text-muted)]">{b.author}</p>
                  </div>
                </a>
              );
            })}
          </div>
        ))}
      </div>

      {pages.length > 1 && (
        <div className="mt-2 flex justify-center gap-1.5" aria-hidden>
          {pages.map((_, i) => <span key={i} className={`h-1.5 rounded-full transition-all ${i === at ? 'w-5 accent-gradient' : 'w-1.5 bg-[var(--border)]'}`} />)}
        </div>
      )}
    </section>
  );
}
