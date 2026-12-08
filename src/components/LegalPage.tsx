import Link from 'next/link';
import type { ReactNode } from 'react';

export const POLICY_DATE = '27 November 2026';

const POLICIES = [
  { href: '/terms', label: 'Terms of Service' },
  { href: '/privacy', label: 'Privacy Policy' },
  { href: '/community-rules', label: 'Community Rules' },
  { href: '/copyright', label: 'Copyright' },
];

/** The shared layout of the policy pages. */
export function LegalPage({ title, intro, children }: { title: string; intro: ReactNode; children: ReactNode }) {
  return (
    <div className="content-wrapper py-7 max-w-3xl mx-auto">
      <h1 className="text-2xl md:text-3xl font-display font-bold text-[var(--text)]">{title}</h1>
      <p className="mt-2 text-sm text-[var(--text-muted)]">Last updated: {POLICY_DATE}</p>
      <div className="mt-5 space-y-2 md:space-y-6 text-[var(--text-secondary)] leading-relaxed break-words">
        <div className="mb-4 rounded-2xl bg-[var(--bg-secondary)] p-4 text-sm md:bg-transparent md:p-0 md:text-base">{intro}</div>
        {children}
        <nav aria-label="Other policies" className="flex flex-wrap gap-x-4 pt-4 border-t border-[var(--border-subtle)]">
          {POLICIES.map(p => <Link key={p.href} href={p.href} className="inline-flex items-center min-h-[40px] text-sm font-semibold text-[var(--primary)]">{p.label}</Link>)}
        </nav>
      </div>
    </div>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details open className="group border-b border-[var(--border-subtle)] md:border-0">
      <summary className="flex min-h-[48px] cursor-pointer list-none items-center justify-between gap-3 text-base md:text-xl font-display font-semibold text-[var(--text)] md:mb-3 md:cursor-default">
        <h2>{title}</h2>
        <span aria-hidden className="text-[var(--text-muted)] transition-transform group-open:rotate-180 md:hidden">⌄</span>
      </summary>
      <div className="space-y-3 pb-4 text-sm md:text-base">{children}</div>
    </details>
  );
}

export const List = ({ children }: { children: ReactNode }) => <ul className="list-disc pl-6 space-y-1.5">{children}</ul>;

export const Mail = ({ to }: { to: string }) => <a href={`mailto:${to}`} className="text-[var(--primary)] hover:underline break-all">{to}</a>;
