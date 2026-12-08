import type { Metadata } from 'next';
import Link from 'next/link';
import { CHAT_ENABLED } from '@/lib/chat/types';

export const metadata: Metadata = {
  title: 'Welcome — ANYFREEBOOK',
  description: 'What you can do on ANYFREEBOOK, and our community rules.',
};

const THINGS = [
  { icon: '🔎', text: 'Find free books and academic papers', href: '/search' },
  { icon: '🎧', text: 'Explore audiobooks', href: '/audiobooks' },
  { icon: '🔖', text: 'Save books to your Library', href: '/library' },
  { icon: '✍️', text: 'Publish your own work as an author', href: '/creators' },
  { icon: '🎓', text: 'Explore live classes', href: '/classrooms' },
  ...(CHAT_ENABLED ? [
    { icon: '💬', text: 'Message readers and authors (18+)', href: '/messages' },
    { icon: '👥', text: 'Study together in groups (18+)', href: '/messages/groups' },
  ] : []),
];

const INTERESTS: [string, string][] = [
  ['Medicine', 'medicine'], ['Law', 'law'], ['Novels', 'novel'], ['WAEC / JAMB', 'WAEC JAMB'],
  ['Technology', 'programming'], ['Business', 'business'], ['History', 'history'], ['Science', 'science'],
  ['Engineering', 'engineering'], ['Poetry', 'poetry'],
];

const RULES = [
  'Be kind and respectful.',
  'Share only material you’re allowed to share.',
  'Never share passwords, bank details or private information.',
  'Don’t share leaked exam papers or help others cheat.',
  'Use Report or Block if something is wrong.',
];

export default function WelcomePage() {
  return (
    <div className="content-wrapper py-6 max-w-2xl mx-auto">
      <h1 className="text-2xl md:text-3xl font-display font-bold text-[var(--text)]">📚 Welcome to ANYFREEBOOK</h1>
      <p className="mt-2 text-[var(--text-secondary)]">A place to read, learn and study together.</p>

      <h2 className="mt-6 text-xl font-display font-semibold text-[var(--text)]">Pick what you like</h2>
      <p className="mt-1 text-sm text-[var(--text-muted)]">Tap a subject to see free books in it.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {INTERESTS.map(([label, q]) => (
          <Link key={label} href={`/search?q=${encodeURIComponent(q)}`} className="min-h-[40px] inline-flex items-center rounded-full bg-[var(--bg-secondary)] px-4 text-sm font-semibold text-[var(--text)] ring-1 ring-[var(--border-subtle)] hover:ring-[var(--primary)]">{label}</Link>
        ))}
      </div>

      <h2 className="mt-6 text-xl font-display font-semibold text-[var(--text)]">What you can do</h2>
      <ul className="mt-2 space-y-2">
        {THINGS.map(t => (
          <li key={t.href}>
            <Link href={t.href} className="premium-card flex items-center gap-3 min-h-[52px] px-4 rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] text-sm font-semibold text-[var(--text)]">
              <span aria-hidden className="text-xl">{t.icon}</span>{t.text}
            </Link>
          </li>
        ))}
      </ul>

      <h2 className="mt-6 text-xl font-display font-semibold text-[var(--text)]">Our rules, in short</h2>
      <ul className="mt-2 list-disc pl-6 space-y-1.5 text-[var(--text-secondary)]">
        {RULES.map(r => <li key={r}>{r}</li>)}
      </ul>
      <p className="mt-3 text-sm text-[var(--text-secondary)]">
        Read the full <Link href="/community-rules" className="text-[var(--primary)] underline">Community Rules</Link>, <Link href="/terms" className="text-[var(--primary)] underline">Terms</Link> and <Link href="/privacy" className="text-[var(--primary)] underline">Privacy Policy</Link>.
      </p>
      <p className="mt-5 font-semibold text-[var(--text)]">Happy studying! 💙</p>
    </div>
  );
}
