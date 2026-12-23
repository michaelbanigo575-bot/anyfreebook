'use client';

import { useEffect, useRef } from 'react';
import { recordView, recordRead } from '@/lib/creators/client';
import { saveReading } from '@/lib/continueReading';

/**
 * Tracks a genuine read: time-on-page + max scroll depth. Sends the raw view
 * once, then periodically flushes engagement. The DB marks it "verified" at
 * >=30s and >=50% scroll — that's what drives creator payouts, so bot/skim
 * traffic doesn't inflate earnings.
 */
export function ReadTracker({ slug, title }: { slug: string; title: string }) {
  const startRef = useRef(Date.now());
  const maxScrollRef = useRef(0);
  const activeSecRef = useRef(0);
  const lastTickRef = useRef(Date.now());
  const sentVerifiedRef = useRef(false);
  const sentSecRef = useRef(0);

  useEffect(() => {
    recordView(slug);

    const computeScroll = () => {
      const doc = document.documentElement;
      const scrollable = doc.scrollHeight - doc.clientHeight;
      const pct = scrollable <= 0 ? 100 : Math.min(100, Math.round((doc.scrollTop / scrollable) * 100));
      if (pct > maxScrollRef.current) maxScrollRef.current = pct;
    };
    computeScroll();
    // each save carries the whole visit so far and the seconds added since the last one
    const send = () => {
      const added = Math.floor(activeSecRef.current - sentSecRef.current);
      sentSecRef.current += added;
      recordRead(slug, activeSecRef.current, maxScrollRef.current, added);
    };
    // Remember the place on this device, for "Continue reading" and the Library
    const keepPlace = () => saveReading(`/read/${slug}`, title, maxScrollRef.current);
    keepPlace();
    window.addEventListener('scroll', computeScroll, { passive: true });

    // Count only active (visible) seconds
    const tick = setInterval(() => {
      if (document.visibilityState === 'visible') {
        activeSecRef.current += (Date.now() - lastTickRef.current) / 1000;
      }
      lastTickRef.current = Date.now();

      // Flush a verified read as soon as thresholds are met (once), then keep updating on unload
      if (!sentVerifiedRef.current && activeSecRef.current >= 30 && maxScrollRef.current >= 50) {
        sentVerifiedRef.current = true;
        send();
      }
    }, 1000);

    const flush = () => {
      keepPlace();
      send();
    };
    const onHide = () => { if (document.visibilityState === 'hidden') flush(); };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', flush);

    return () => {
      window.removeEventListener('scroll', computeScroll);
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', flush);
      clearInterval(tick);
      flush();
    };
  }, [slug, title]);

  return null;
}
