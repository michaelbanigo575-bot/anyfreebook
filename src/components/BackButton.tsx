'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { storageGet, storageSet } from '@/lib/safeStorage';

const NAV_COUNT_KEY = 'afb_nav_count';

/** Where to send the user if there's no in-app history to go back to (e.g. they landed here directly). */
function getFallbackPath(pathname: string): string {
  if (pathname.startsWith('/book/')) return '/search';
  if (pathname.startsWith('/category/')) return '/explore';
  if (pathname.startsWith('/collection/')) return '/collections';
  if (pathname.startsWith('/list/')) return '/my-collections';
  if (pathname === '/login' || pathname === '/profile') return '/';
  return '/';
}

export function BackButton({ compact = false }: { compact?: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const [, setNavCount] = useState(0);
  const lastPathRef = useRef<string | null>(null);

  useEffect(() => {
    // only one of the two buttons keeps the count
    if (compact || typeof window === 'undefined') return;
    let count = parseInt(storageGet(NAV_COUNT_KEY, 'session') || '0', 10);
    if (!Number.isFinite(count) || count < 0) count = 0;

    if (lastPathRef.current !== null && lastPathRef.current !== pathname) {
      count += 1;
      storageSet(NAV_COUNT_KEY, String(count), 'session');
    }
    lastPathRef.current = pathname;
    setNavCount(count);
  }, [pathname]);

  if (['/', '/feed', '/explore', '/library'].includes(pathname)) return null;

  const handleBack = () => {
    const navCount = parseInt(storageGet(NAV_COUNT_KEY, 'session') || '0', 10) || 0;
    if (navCount > 0) {
      // Consume one in-app history entry. Without this the counter only ever
      // grows, so a second Back would walk out of the site via the referrer.
      const remaining = navCount - 1;
      storageSet(NAV_COUNT_KEY, String(remaining), 'session');
      setNavCount(remaining);
      router.back();
    } else {
      router.push(getFallbackPath(pathname));
    }
  };

  return (
    compact ? (
      <button type="button" onClick={handleBack} aria-label="Go back" className="-ml-2 flex h-11 w-9 shrink-0 items-center justify-center text-[var(--text)] md:hidden">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m15 18-6-6 6-6" /></svg>
      </button>
    ) : (
    <div className="content-wrapper hidden pt-2 md:block">
      <button
        onClick={handleBack}
        aria-label="Go back"
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium text-[var(--text-secondary)] border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)] transition-colors"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="m15 18-6-6 6-6" />
        </svg>
        Back
      </button>
    </div>
    )
  );
}
