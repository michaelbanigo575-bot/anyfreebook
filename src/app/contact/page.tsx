import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  alternates: { canonical: '/contact' },
  title: 'Contact ANYFREEBOOK',
  description: 'How to reach ANYFREEBOOK about privacy, copyright and legal questions.',
};

const CONTACTS = [
  { title: 'Copyright and legal', text: 'Takedown requests, rights questions and anything about our terms.', email: 'legal@anyfreebook.com' },
  { title: 'Privacy', text: 'Your data, your account, or asking us to delete something.', email: 'privacy@anyfreebook.com' },
];

export default function ContactPage() {
  return (
    <div className="content-wrapper py-5 max-w-2xl mx-auto">
      <h1 className="text-2xl md:text-3xl font-display font-bold text-[var(--text)]">Contact us</h1>
      <p className="mt-2 text-[var(--text-secondary)]">
        Many answers are in the <Link href="/faq" className="text-[var(--primary)] font-semibold">FAQ</Link>. For anything else, write to us.
      </p>
      <div className="mt-4 space-y-3">
        {CONTACTS.map(c => (
          <section key={c.email} className="rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] p-4">
            <h2 className="text-base font-bold text-[var(--text)]">✉️ {c.title}</h2>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">{c.text}</p>
            <a href={`mailto:${c.email}`} className="mt-3 flex min-h-[44px] items-center justify-center rounded-full accent-gradient px-4 text-sm font-semibold break-all">Email {c.email}</a>
          </section>
        ))}
      </div>
    </div>
  );
}
