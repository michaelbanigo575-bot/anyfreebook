'use client';

import { useEffect, useState } from 'react';

/** How long the class has been running, counted from when the host started it, so latecomers see the same time. */
export function ClassTimer({ since }: { since: string | null | undefined }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const i = setInterval(tick, 1000);
    return () => clearInterval(i);
  }, []);
  if (!since || now === null) return null;
  const s = Math.max(0, Math.floor((now - Date.parse(since)) / 1000));
  if (Number.isNaN(s)) return null;
  const h = Math.floor(s / 3600);
  const two = (n: number) => String(n).padStart(2, '0');
  return (
    <span role="timer" aria-label="Class time" className="tabular-nums">
      {h ? `${h}:${two(Math.floor(s / 60) % 60)}` : Math.floor(s / 60)}:{two(s % 60)}
    </span>
  );
}
