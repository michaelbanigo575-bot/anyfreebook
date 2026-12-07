'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';

export const FEED_PER_KEY = 'anyfreebook-feed-per';
export type FeedPer = 1 | 2 | 3;
export function readFeedPer(): FeedPer {
  if (typeof window === 'undefined') return 1;
  const n = Number(localStorage.getItem(FEED_PER_KEY));
  return n === 2 || n === 3 ? n : 1;
}

/**
 * Phones: the feed scrolls like TikTok, snapping one card (or 2 or 3, from Settings) per screen.
 * The next card always peeks in at the bottom so people can see there is more.
 * Larger screens keep the normal list.
 */
export function FeedSnap({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [per, setPer] = useState<FeedPer>(1);
  const [height, setHeight] = useState<number | null>(null);

  useEffect(() => {
    setPer(readFeedPer());
    const onStore = (e: StorageEvent) => { if (e.key === FEED_PER_KEY) setPer(readFeedPer()); };
    window.addEventListener('storage', onStore);
    return () => window.removeEventListener('storage', onStore);
  }, []);

  // fill the screen from where the feed starts down to the bottom bar
  useEffect(() => {
    const fit = () => {
      const el = box.current; if (!el) return;
      const nav = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nav-h')) * 16 || 64;
      const top = el.getBoundingClientRect().top + window.scrollY;
      setHeight(Math.max(320, window.innerHeight - top - nav - 8));
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);

  return (
    <div ref={box} data-per={per} className="feed-snap lg:space-y-5"
      style={height ? ({ '--feed-h': `${height}px` } as React.CSSProperties) : undefined}>
      {children}
    </div>
  );
}

/** Settings → Appearance: how many feed cards fit on one phone screen. */
export function FeedPerSetting() {
  const [per, setPer] = useState<FeedPer>(1);
  useEffect(() => setPer(readFeedPer()), []);
  const choose = (n: FeedPer) => { setPer(n); localStorage.setItem(FEED_PER_KEY, String(n)); };
  return (
    <div className="flex items-center justify-between gap-3 py-3">
      <div>
        <p className="text-sm font-medium text-[var(--text)]">Books per screen</p>
        <p className="text-xs text-[var(--text-muted)]">How many posts fit on one phone screen in the feed</p>
      </div>
      <div role="radiogroup" aria-label="Books per screen" className="flex rounded-full bg-[var(--bg-secondary)] p-0.5">
        {([1, 2, 3] as FeedPer[]).map(n => (
          <button key={n} type="button" role="radio" aria-checked={per === n} onClick={() => choose(n)}
            className={`min-h-[36px] min-w-[40px] rounded-full text-sm font-semibold ${per === n ? 'accent-gradient' : 'text-[var(--text-secondary)]'}`}>{n}</button>
        ))}
      </div>
    </div>
  );
}
