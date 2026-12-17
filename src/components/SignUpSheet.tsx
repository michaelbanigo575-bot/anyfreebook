'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

/** A small sheet from the bottom. It never blocks what the visitor just did — it only offers to keep it. */
export function SignUpSheet({ open, onClose, title, body }: { open: boolean; onClose: () => void; title: string; body: string }) {
  const path = usePathname() || '/';
  const next = encodeURIComponent(path);
  const primary = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    if (!open) return;
    primary.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/50 sm:items-center" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={title} onClick={e => e.stopPropagation()}
        className="w-full max-w-md rounded-t-3xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-xl sm:rounded-3xl">
        <h2 className="text-lg font-bold text-[var(--text)]">{title}</h2>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">{body}</p>
        <Link ref={primary} href={`/login?mode=signup&redirect=${next}`} className="mt-4 flex min-h-[48px] items-center justify-center rounded-full accent-gradient text-sm font-semibold">Create free account</Link>
        <Link href={`/login?redirect=${next}`} className="mt-2 flex min-h-[44px] items-center justify-center rounded-full border border-[var(--border)] text-sm font-medium text-[var(--text)]">I have an account</Link>
        <button type="button" onClick={onClose} className="mt-1 flex min-h-[44px] w-full items-center justify-center text-sm text-[var(--text-muted)]">Not now</button>
      </div>
    </div>
  );
}
