import React from 'react';

/** Flat card. The admin follows the site theme through the CSS variables. */
export function Card({ title, action, className = '', children }: { title?: React.ReactNode; action?: React.ReactNode; className?: string; children: React.ReactNode }) {
  return (
    <section className={`rounded-xl bg-[var(--surface)] p-4 ${className}`}>
      {title && (
        <header className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-[var(--text)]">{title}</h2>
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

export type Tone = 'ok' | 'warn' | 'bad' | 'off';
const TONE: Record<Tone, string> = { ok: 'bg-[var(--success)]', warn: 'bg-amber-500', bad: 'bg-[var(--danger)]', off: 'bg-[var(--text-muted)]' };

export function Dot({ tone, label }: { tone: Tone; label: string }) {
  return <span role="img" aria-label={label} title={label} className={`h-2 w-2 flex-none rounded-full ${TONE[tone]}`} />;
}

export function Stat({ label, value, sub }: { label: string; value: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <div className="rounded-xl bg-[var(--surface)] p-4">
      <div className="text-xs text-[var(--text-muted)]">{label}</div>
      <div className="text-[22px] font-semibold text-[var(--text)]">{value}</div>
      {sub && <div className="text-xs text-[var(--text-muted)]">{sub}</div>}
    </div>
  );
}

/** One line in a list: something on the left, title and small print, something on the right. */
export function Row({ lead, title, sub, end }: { lead?: React.ReactNode; title: React.ReactNode; sub?: React.ReactNode; end?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 border-t border-[var(--border-subtle)] py-2.5">
      {lead}
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm text-[var(--text)]">{title}</div>
        {sub && <div className="truncate text-xs text-[var(--text-muted)]">{sub}</div>}
      </div>
      {end && <div className="flex-none text-xs text-[var(--text-muted)]">{end}</div>}
    </div>
  );
}

export function Avatar({ text }: { text: string }) {
  return <span className="grid h-8 w-8 flex-none place-items-center rounded-full bg-[var(--surface-hover)] text-xs font-semibold text-[var(--text)]">{text.slice(0, 1).toUpperCase()}</span>;
}

export const Empty = ({ children }: { children: React.ReactNode }) => <p className="py-3 text-sm text-[var(--text-muted)]">{children}</p>;

/** Distance from now, in short form. */
export function relTime(iso: string | number | null | undefined): string {
  if (!iso) return '—';
  const t = typeof iso === 'string' ? Date.parse(iso) : iso;
  if (!t || Number.isNaN(t)) return '—';
  const min = Math.round(Math.abs(Date.now() - t) / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min}m ago`;
  const hr = Math.round(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const d = Math.round(hr / 24);
  return d < 30 ? `${d}d ago` : `${Math.round(d / 30)}mo ago`;
}
