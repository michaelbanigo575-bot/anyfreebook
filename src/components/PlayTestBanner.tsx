'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { cardClass, primaryButtonClass } from '@/lib/ui';
import { storageGet, storageSet } from '@/lib/safeStorage';
import { PLAY_TEST_OPEN } from '@/lib/playTest';

const DISMISS_KEY = 'play-test-dismissed';

// Invites Android visitors to join the Google Play closed test. Hidden until the test links are set.
export function PlayTestBanner() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (!PLAY_TEST_OPEN) return;
    if (!/Android/i.test(navigator.userAgent)) return;
    if (storageGet(DISMISS_KEY)) return;
    setShow(true);
  }, []);

  if (!show) return null;

  const dismiss = () => {
    setShow(false);
    storageSet(DISMISS_KEY, '1');
  };

  return (
    <div className="fixed bottom-[var(--stack-3,9rem)] left-4 right-4 md:left-auto md:right-6 md:w-80 z-40 animate-slide-up">
      <div className={cardClass({ hover: false, padding: 'p-4' }) + ' shadow-2xl'}>
        <div className="flex items-start gap-3">
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-[var(--text)]">Help us test the Android app</p>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Join the Google Play test, keep the app for 14 days and tell us what to fix. It is free.
            </p>
          </div>
          <button onClick={dismiss} aria-label="Dismiss" className="text-[var(--text-muted)] hover:text-[var(--text)] p-1">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 6 6 18M6 6l12 12" /></svg>
          </button>
        </div>
        <Link href="/join-test" onClick={dismiss} className={primaryButtonClass() + ' w-full mt-3 text-center'}>
          Join the test
        </Link>
      </div>
    </div>
  );
}
