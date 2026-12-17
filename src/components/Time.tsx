'use client';

import { useEffect, useState } from 'react';
import { ago, chatTime, dateAndClock, exactTime, postTime, stamp, utcStamp } from '@/lib/time';

type Mode = 'post' | 'ago' | 'chat' | 'when' | 'stamp';

const WRITE: Record<Mode, (iso: string, now: Date) => string> = {
  post: postTime, ago, chat: chatTime, when: dateAndClock, stamp: (iso) => stamp(iso),
};

/**
 * A time that is always exact and always in the reader's own zone. The first paint is in UTC so
 * the server page and the browser agree; it switches to local time as soon as the page is live,
 * and keeps "5 min ago" fresh. Hover or long-press for the full moment with seconds.
 */
export function Time({ iso, mode = 'post', className }: { iso: string | null | undefined; mode?: Mode; className?: string }) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    if (mode !== 'post' && mode !== 'ago') return;
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, [mode]);

  if (!iso || Number.isNaN(new Date(iso).getTime())) return null;
  return <time dateTime={iso} title={now ? exactTime(iso) : utcStamp(iso)} className={className}>{now ? WRITE[mode](iso, now) : utcStamp(iso)}</time>;
}
