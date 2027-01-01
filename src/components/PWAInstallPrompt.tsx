'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useInstall } from '@/lib/install';
import { storageGet, storageSet } from '@/lib/safeStorage';

const DISMISS_KEY = 'get-app-closed';
const WEEK = 7 * 86_400_000;

/** The one invitation to install. Closed, it stays away for a week. */
export function PWAInstallPrompt() {
  const pathname = usePathname();
  const { installed, device, canPrompt, install } = useInstall();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    // the service worker is needed for offline pages whether or not anyone installs
    if (!('serviceWorker' in navigator)) return;
    // in development a caching worker serves stale files, so it is kept out
    if (process.env.NODE_ENV === 'development') void navigator.serviceWorker.getRegistrations().then(rs => rs.forEach(r => r.unregister()));
    else navigator.serviceWorker.register('/sw.js').catch(() => {});
  }, []);

  useEffect(() => {
    if (Date.now() - Number(storageGet(DISMISS_KEY) || 0) < WEEK) return;
    // let people see the page first
    const timer = setTimeout(() => setOpen(true), 8000);
    return () => clearTimeout(timer);
  }, []);

  // phones always; a computer only when its browser offers to install
  if (!open || installed || pathname === '/app' || pathname?.startsWith('/read/') || (device === 'computer' && !canPrompt)) return null;

  const close = () => { setOpen(false); storageSet(DISMISS_KEY, String(Date.now())); };
  const act = 'inline-flex min-h-[44px] shrink-0 items-center px-2 font-bold text-[var(--primary)]';

  return (
    <div role="region" aria-label="Get the app" className="fixed bottom-[var(--stack-3,9rem)] left-3 right-3 z-40 flex animate-slide-up items-center gap-2 rounded-2xl bg-[var(--surface)] py-1 pl-4 pr-1 shadow-2xl md:left-auto md:right-6 md:w-96">
      <p className="min-w-0 flex-1 text-sm font-semibold text-[var(--text)]">ANYFREEBOOK works better as an app</p>
      {canPrompt ? <button type="button" onClick={() => void install()} className={act}>Install</button> : <Link href="/app" onClick={close} className={act}>Get it</Link>}
      <button type="button" onClick={close} aria-label="Close" className="flex h-11 w-9 shrink-0 items-center justify-center text-[var(--text-muted)]">✕</button>
    </div>
  );
}
