import type { ReactNode } from 'react';

export const authField = 'w-full px-4 py-3 rounded-full bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-[var(--text)] text-[16px] sm:text-sm outline-none focus:ring-2 focus:ring-[var(--primary)] focus:border-transparent placeholder:text-[var(--text-muted)]';
export const authButton = 'flex w-full items-center justify-center py-3 rounded-full accent-gradient font-semibold shadow-md disabled:opacity-60';

export function AuthCard({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  return (
    <div className="content-wrapper py-8 flex items-center justify-center min-h-[70vh]">
      <div className="w-full max-w-md text-center">
        <h1 className="text-2xl font-display font-bold text-[var(--text)]">{title}</h1>
        <p className="mt-2 mb-6 text-sm text-[var(--text-muted)]">{text}</p>
        <div className="space-y-3">{children}</div>
      </div>
    </div>
  );
}
