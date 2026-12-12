'use client';

import { useState } from 'react';
import type { ReadDay } from '@/lib/admin/metrics';
import { Sparkline } from '@/components/ui/Sparkline';
import { Bars } from './Bars';

type Day = { day: string; count: number };

const SOURCES = [['publication', 'Publications'], ['feed_post', 'Feed posts'], ['book_search', 'Book search']] as const;
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const n = (v: number) => v.toLocaleString('en-US');
const sum = (days: Day[]) => days.reduce((a, d) => a + d.count, 0);
const date = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-US', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** Change against the period before. Nothing to compare with shows as a dash. */
function Change({ now, before }: { now: number; before: number }) {
  if (!before) return <span className="text-xs text-[var(--text-muted)]">{now ? 'new' : '—'}</span>;
  const pct = Math.round(((now - before) / before) * 100);
  return (
    <span className={`text-xs font-semibold tabular-nums ${pct > 0 ? 'text-[var(--success)]' : pct < 0 ? 'text-[var(--danger)]' : 'text-[var(--text-muted)]'}`}>
      {pct > 0 ? '▲' : pct < 0 ? '▼' : ''} {Math.abs(pct)}%
    </span>
  );
}

function Tile({ label, value, change, sub, spark }: { label: string; value: string; change?: React.ReactNode; sub: string; spark?: number[] }) {
  return (
    <div className="flex min-w-0 flex-col rounded-xl bg-[var(--surface)] p-4">
      <div className="text-xs text-[var(--text-muted)]">{label}</div>
      <div className="flex flex-wrap items-baseline gap-x-2">
        <span className="text-[22px] font-semibold tabular-nums">{value}</span>
        {change}
      </div>
      <div className="text-xs text-[var(--text-muted)]">{sub}</div>
      {spark && <div className="mt-auto pt-2" aria-hidden="true"><Sparkline values={spark} color="var(--primary)" height={28} /></div>}
    </div>
  );
}

const pill = (on: boolean) => `min-h-[36px] rounded-lg px-3 text-xs font-semibold ${on ? 'bg-[var(--primary)] text-[var(--on-primary)]' : 'border border-[var(--border)] text-[var(--text)]'}`;

export function Analytics({ reads, signups, totalUsers, ads }: { reads: ReadDay[]; signups: Day[]; totalUsers: number | null; ads: { views: number; clicks: number } | null }) {
  const [span, setSpan] = useState<7 | 30>(30);
  const [metric, setMetric] = useState<'Reads' | 'Signups'>('Reads');
  const [picked, setPicked] = useState<number | null>(null);

  const split = <T,>(days: T[]) => [days.slice(-span), days.slice(-span * 2, -span)] as const;
  const [readNow, readBefore] = split(reads);
  const [signNow, signBefore] = split(signups);
  const [now, before] = metric === 'Reads' ? [readNow as Day[], readBefore as Day[]] : [signNow, signBefore];

  const max = Math.max(1, ...now.map(d => d.count), ...before.map(d => d.count));
  const at = picked !== null && now[picked] ? picked : null;
  const best = now.reduce<Day | null>((a, d) => (d.count > (a?.count ?? 0) ? d : a), null);

  // average per weekday, over the chosen period
  const week = WEEKDAYS.map((label, i) => {
    const days = now.filter(d => (new Date(`${d.day}T00:00:00Z`).getUTCDay() + 6) % 7 === i);
    return { label, avg: days.length ? sum(days) / days.length : 0 };
  });
  const weekMax = Math.max(1, ...week.map(w => w.avg));

  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">Analytics <span className="font-normal text-[var(--text-muted)]">vs the {span} days before</span></h2>
        <div className="flex flex-none gap-1">
          {([7, 30] as const).map(s => (
            <button key={s} type="button" aria-pressed={span === s} onClick={() => { setSpan(s); setPicked(null); }} className={pill(span === s)}>{s} days</button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="Reads" value={n(sum(readNow))} change={<Change now={sum(readNow)} before={sum(readBefore)} />} sub={`${n(readNow.at(-1)?.count ?? 0)} today`} spark={readNow.map(d => d.count)} />
        <Tile label="New users" value={n(sum(signNow))} change={<Change now={sum(signNow)} before={sum(signBefore)} />} sub={totalUsers === null ? 'total not available' : `${n(totalUsers)} in total`} spark={signNow.map(d => d.count)} />
        <Tile label="Reads per day" value={n(Math.round(sum(readNow) / span))} change={<Change now={sum(readNow)} before={sum(readBefore)} />} sub="average" />
        <Tile label="Ad clicks, 7 days" value={ads ? n(ads.clicks) : '—'} sub={ads?.views ? `${((ads.clicks / ads.views) * 100).toFixed(1)}% of ${n(ads.views)} views` : 'no ad views yet'} />
      </div>

      <section className="rounded-xl bg-[var(--surface)] p-4">
        <header className="mb-1 flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">{metric} by day</h2>
          <div className="flex gap-1">
            {(['Reads', 'Signups'] as const).map(m => (
              <button key={m} type="button" aria-pressed={metric === m} onClick={() => setMetric(m)} className={pill(metric === m)}>{m}</button>
            ))}
          </div>
        </header>
        <p className="mb-3 min-h-[32px] text-xs text-[var(--text-muted)]" aria-live="polite">
          {at !== null
            ? `${date(now[at].day)}: ${n(now[at].count)}. ${span} days earlier: ${n(before[at]?.count ?? 0)}.`
            : best ? `Best day: ${date(best.day)} with ${n(best.count)}. Tap a bar for details.` : 'Nothing in this period yet.'}
        </p>
        <div className="flex h-36 items-end gap-[2px] md:gap-1">
          {now.map((d, i) => (
            <button key={d.day} type="button" aria-label={`${date(d.day)}: ${d.count}`} onClick={() => setPicked(i)} onMouseEnter={() => setPicked(i)} onFocus={() => setPicked(i)}
              className="relative h-full min-w-0 flex-1">
              <span className="absolute inset-x-0 bottom-0 rounded-t-sm bg-[var(--text-muted)] opacity-30" style={{ height: `${((before[i]?.count ?? 0) / max) * 100}%` }} />
              <span className={`absolute inset-x-[20%] bottom-0 min-h-[2px] rounded-t-sm bg-[var(--primary)] ${at !== null && at !== i ? 'opacity-50' : ''}`} style={{ height: `${(d.count / max) * 100}%` }} />
            </button>
          ))}
        </div>
        <div className="mt-1 flex justify-between text-[11px] text-[var(--text-muted)]">
          <span>{now[0] && date(now[0].day)}</span>
          <span><span className="mr-1 inline-block h-2 w-2 bg-[var(--primary)]" />this period <span className="ml-2 mr-1 inline-block h-2 w-2 bg-[var(--text-muted)] opacity-30" />before</span>
          <span>{now.length > 0 && date(now[now.length - 1].day)}</span>
        </div>
      </section>

      <div className="grid items-start gap-3 lg:grid-cols-2">
        <section className="rounded-xl bg-[var(--surface)] p-4">
          <h2 className="mb-3 text-sm font-semibold">Where reads come from</h2>
          <Bars items={SOURCES.map(([key, label]) => {
            const total = (days: ReadDay[]) => days.reduce((a, d) => a + d[key], 0);
            return { label, value: total(readNow), note: <span className="w-14 text-right"><Change now={total(readNow)} before={total(readBefore)} /></span> };
          })} />
        </section>
        <section className="rounded-xl bg-[var(--surface)] p-4">
          <h2 className="mb-3 text-sm font-semibold">{metric} by weekday <span className="font-normal text-[var(--text-muted)]">average</span></h2>
          <div className="flex h-28 gap-2">
            {week.map(w => (
              <div key={w.label} className="flex min-w-0 flex-1 flex-col items-center gap-1" title={`${w.label}: ${w.avg.toFixed(1)}`}>
                <span className="text-[11px] tabular-nums text-[var(--text-muted)]">{w.avg < 10 ? Number(w.avg.toFixed(1)) : n(Math.round(w.avg))}</span>
                <div className="flex w-full flex-1 items-end"><div className="min-h-[2px] w-full rounded-t-sm bg-[var(--primary)]" style={{ height: `${(w.avg / weekMax) * 100}%` }} /></div>
                <span className="text-[11px] text-[var(--text-muted)]">{w.label}</span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </>
  );
}
