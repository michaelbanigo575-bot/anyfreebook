import Link from 'next/link';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Post', robots: { index: false } };

const CHOICES = [
  ['/creators/brief', 'Brief', 'A quick word, photo or video in your ring for 24 hours'],
  ['/creators/new', 'Book or document', 'Books, research, handouts and novels'],
  ['/feed/new', 'Update or tutorial', 'An article, video or file in the feed'],
];

/** The one place posting starts. */
export default function PostPage() {
  return (
    <div className="mx-auto max-w-md px-4 py-6">
      <h1 className="mb-4 text-2xl font-display font-bold text-[var(--text)]">Post</h1>
      {CHOICES.map(([href, title, hint]) => (
        <Link key={href} href={href} className="block border-b border-[var(--border-subtle)] py-4">
          <span className="block text-lg font-extrabold text-[var(--text)]">{title}</span>
          <span className="block text-sm text-[var(--text-muted)]">{hint}</span>
        </Link>
      ))}
    </div>
  );
}
