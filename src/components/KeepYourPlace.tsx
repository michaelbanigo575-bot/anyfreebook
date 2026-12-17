'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from './AuthProvider';
import { storageGet, storageSet } from '@/lib/safeStorage';

const KEY = 'afb-keep-place-until';
const AFTER_MS = 3 * 60 * 1000;
const QUIET_DAYS = 7;

/** After a few minutes of reading, once a week, offer to keep the place. Never over the text, always dismissible. */
export function KeepYourPlace() {
  const { user, loading } = useAuth();
  const path = usePathname() || '/';
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (loading || user) return;
    const until = Number(storageGet(KEY) || 0);
    if (until > Date.now()) return;
    const t = setTimeout(() => setShow(true), AFTER_MS);
    return () => clearTimeout(t);
  }, [loading, user]);

  const quiet = () => { storageSet(KEY, String(Date.now() + QUIET_DAYS * 86400000)); setShow(false); };
  if (!show || user) return null;
  const next = encodeURIComponent(path);
  return (
    <div role="status" className="fixed inset-x-3 bottom-[calc(76px+env(safe-area-inset-bottom))] z-[60] mx-auto max-w-md rounded-2xl border border-[var(--primary)]/30 bg-[var(--surface)] p-3.5 shadow-lg md:bottom-5">
      <p className="text-sm font-semibold text-[var(--text)]">Keep your place</p>
      <p className="mt-0.5 text-xs text-[var(--text-secondary)]">Create a free account to pick up here on any phone.</p>
      <div className="mt-2.5 flex items-center gap-3">
        <Link href={`/login?mode=signup&redirect=${next}`} onClick={quiet} className="inline-flex min-h-[40px] items-center rounded-full accent-gradient px-4 text-xs font-semibold">Create account</Link>
        <button type="button" onClick={quiet} className="min-h-[40px] text-xs font-medium text-[var(--text-muted)]">Later</button>
      </div>
    </div>
  );
}
