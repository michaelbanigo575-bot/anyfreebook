'use client';

import { useEffect, useState } from 'react';
import { DOODLES, Doodle } from './Doodles';

const MESSAGES = [
  'Wishing you joyful holidays and a shelf full of good stories.',
  'May your December be warm, bright and full of discovery.',
  'The best gift grows when you share it. Share a free book today.',
  'Rest, read and recharge. You’ve earned it.',
  'To every student, teacher and author: thank you for learning with us.',
  'A new year is a new chapter. Make yours a great one.',
];

/** The headline greeting follows the calendar on the reader's own device. */
export function greetingFor(date: Date): string {
  const m = date.getMonth(), d = date.getDate();
  if (m === 0 && d === 1) return 'HAPPY NEW YEAR';
  if (m === 11 && d >= 24 && d <= 26) return 'MERRY CHRISTMAS';
  if (m === 11 && d >= 27) return 'HAPPY NEW YEAR IN ADVANCE';
  return 'SEASON’S GREETINGS';
}

/** Time left until midnight on 1 January, or null on New Year's Day itself. */
export function untilNewYear(now: Date) {
  if (now.getMonth() === 0 && now.getDate() === 1) return null;
  const year = now.getFullYear() + 1;
  const s = Math.max(0, Math.floor((new Date(year, 0, 1).getTime() - now.getTime()) / 1000));
  return { year, parts: [['Days', Math.floor(s / 86400)], ['Hours', Math.floor(s / 3600) % 24], ['Mins', Math.floor(s / 60) % 60], ['Secs', s % 60]] as [string, number][] };
}

const SECONDS_EACH = 7;

export function FestiveHero() {
  const [at, setAt] = useState(0);
  const [paused, setPaused] = useState(false);
  // set only in the browser, so the server's clock never shows
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    setNow(new Date());
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) setPaused(true);
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (paused) return;
    const t = setTimeout(() => setAt(n => (n + 1) % DOODLES.length), SECONDS_EACH * 1000);
    return () => clearTimeout(t);
  }, [at, paused]);

  const left = now && untilNewYear(now);

  return (
    <section aria-label="Holiday greetings" className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface)] p-2 shadow-lg">
      <div key={DOODLES[at].id} className="afb-fade"><Doodle id={DOODLES[at].id} greeting={now ? greetingFor(now) : undefined} /></div>

      <p key={at} className="afb-fade flex min-h-[44px] items-center justify-center px-3 pt-2 text-center text-sm font-semibold text-[var(--text)]">{MESSAGES[at]}</p>

      {left && (
        <div className="px-1 py-2">
          <p className="mb-1.5 text-center text-[11px] font-bold uppercase tracking-widest text-[var(--text-muted)]">Countdown to {left.year}</p>
          <div role="timer" aria-label={`${left.parts[0][1]} days until ${left.year}`} className="mx-auto grid max-w-sm grid-cols-4 gap-2">
            {left.parts.map(([label, value]) => (
              <div key={label} aria-hidden className="rounded-xl bg-[var(--bg-secondary)] py-1.5 text-center">
                <span className="block text-xl font-bold tabular-nums text-[var(--primary)]">{String(value).padStart(2, '0')}</span>
                <span className="block text-[10px] font-semibold text-[var(--text-muted)]">{label}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="flex items-center justify-center">
        <button type="button" onClick={() => setPaused(p => !p)} aria-label={paused ? 'Play the changing designs' : 'Pause the changing designs'} className="h-10 w-10 text-sm text-[var(--text-muted)]">{paused ? '▶' : '❚❚'}</button>
        {DOODLES.map((d, i) => (
          <button key={d.id} type="button" onClick={() => { setAt(i); setPaused(true); }} aria-label={`Show ${d.name}`} aria-current={i === at || undefined} className="flex h-10 w-7 items-center justify-center">
            <span className={`h-2 rounded-full transition-all ${i === at ? 'w-5 bg-[var(--primary)]' : 'w-2 bg-[var(--border)]'}`} />
          </button>
        ))}
      </div>
    </section>
  );
}
