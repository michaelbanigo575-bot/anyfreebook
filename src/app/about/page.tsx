import type { Metadata } from 'next';
import { StatBlock } from '@/components/StatBlock';
import { CATALOGUE } from '@/lib/catalogueStats';

export const metadata: Metadata = {
  alternates: { canonical: '/about' },
  title: 'About ANYFREEBOOK — Our Mission',
  description: 'ANYFREEBOOK is a free book aggregator that pulls live results from open-access sources. Learn about our mission to make knowledge accessible to everyone.',
};

export default function AboutPage() {
  return (
    <div className="content-wrapper py-5">
      <div className="max-w-3xl mx-auto">
        <h1 className="text-2xl md:text-4xl font-display font-bold text-[var(--text)] text-center">
          Making knowledge free for{' '}
          <span className="gradient-text">everyone</span>
        </h1>

        <p className="mt-3 md:mt-6 text-base md:text-lg text-[var(--text-secondary)] text-center leading-relaxed">
          ANYFREEBOOK aggregates free, legal books from {CATALOGUE.sources} open-access sources
          worldwide — {CATALOGUE.liveBooks} books and papers across {CATALOGUE.fields} fields and
          professions. Our mission is simple: no one should be priced out of knowledge.        </p>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 md:gap-8 text-center my-6 md:my-16 py-5 md:py-7 accent-gradient rounded-2xl [&_*]:!text-inherit">
          <StatBlock number={CATALOGUE.liveBooksShort} label="Free Books & Papers" />
          <StatBlock number={CATALOGUE.gutenbergTitles} label="Gutenberg Titles" />
          <StatBlock number={CATALOGUE.categories} label="Categories" />
          <StatBlock number={CATALOGUE.fields} label="Fields & professions" />
        </div>

        <div className="space-y-8">
          <section>
            <h2 className="text-xl font-display font-bold text-[var(--text)] mb-3">Our sources</h2>
            <p className="text-[var(--text-secondary)] leading-relaxed">
              Every book on ANYFREEBOOK comes from verified, legal sources. We aggregate from
              Project Gutenberg, Open Library, Internet Archive, MIT OpenCourseWare, OpenStax,
              government repositories, Creative Commons publishers, and 30+ other open-access
              libraries worldwide.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-display font-bold text-[var(--text)] mb-3">How it works</h2>
            <p className="text-[var(--text-secondary)] leading-relaxed">
              Our scrapers continuously discover new free books across the internet. We normalize
              metadata, generate consistent covers, verify legal status, and organize everything
              by profession and subject. The result is a single, beautiful interface for the
              world&apos;s free knowledge.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-display font-bold text-[var(--text)] mb-3">100% free, forever</h2>
            <p className="text-[var(--text-secondary)] leading-relaxed">
              ANYFREEBOOK will always be free. We believe education is a right, not a privilege.
              No paywalls, no premium tiers, no &ldquo;sign up to download&rdquo; tricks.
              Just free books.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
