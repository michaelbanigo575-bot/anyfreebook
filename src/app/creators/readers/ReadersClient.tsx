'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { dayLabel, duration, guestTotals, readerList, scores, type Reader } from '@/lib/creators/readers';
import { FollowUp } from './FollowUp';

const WEEK = 7 * 24 * 60 * 60 * 1000;
const FILTERS = [
  { id: 'all', label: 'All', keep: () => true },
  { id: 'quiet', label: 'Not read this week', keep: (r: Reader) => !r.last_read || Date.now() - Date.parse(r.last_read) > WEEK },
  { id: 'halfway', label: 'Not finished', keep: (r: Reader) => r.furthest > 0 && r.furthest < 90 },
  { id: 'liked', label: 'Liked', keep: (r: Reader) => r.liked },
  { id: 'low', label: 'Scored low', keep: (r: Reader, s?: Score) => !!s && s.latest_pct < 50 },
];
type Score = { first_pct: number; latest_pct: number };

function download(rows: (string | number)[][]) {
  // a leading = + - @ would run as a formula in a spreadsheet
  const cell = (v: string | number) => `"${String(v).replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`;
  const url = URL.createObjectURL(new Blob(['\uFEFF' + rows.map(r => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: 'readers.csv' });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ReadersClient({ works, initialWork }: { works: { id: string; title: string }[]; initialWork: string }) {
  const [work, setWork] = useState(initialWork);
  const [filter, setFilter] = useState('all');
  const [sort, setSort] = useState<'time' | 'score' | 'improved'>('time');
  const [marks, setMarks] = useState<Record<string, Score>>({});

  useEffect(() => {
    let live = true;
    setMarks({});
    scores(work || null).then(s => { if (live) setMarks(Object.fromEntries(s.map(x => [x.reader_id, x]))); }).catch(() => {});
    return () => { live = false; };
  }, [work]);
  const [state, setState] = useState<{ readers: Reader[]; guests: { readers: number; seconds: number } } | 'loading' | 'error'>('loading');

  useEffect(() => {
    let live = true;
    setState('loading');
    Promise.all([readerList(work || null), guestTotals(work || null)])
      .then(([readers, guests]) => { if (live) setState({ readers, guests }); })
      .catch(() => { if (live) setState('error'); });
    return () => { live = false; };
  }, [work]);

  const value = (r: Reader) => {
    const s = marks[r.reader_id];
    return sort === 'time' ? r.seconds : !s ? -101 : sort === 'score' ? s.latest_pct : s.latest_pct - s.first_pct;
  };
  const keep = FILTERS.find(f => f.id === filter)!.keep;
  const shown = typeof state === 'object' ? state.readers.filter(r => keep(r, marks[r.reader_id])).sort((a, b) => value(b) - value(a)) : [];

  return (
    <div className="max-w-2xl mx-auto px-4 py-5">
      <Link href="/creators/dashboard" className="text-sm text-[var(--primary)]">← Dashboard</Link>
      <h1 className="text-2xl font-display font-bold mt-2">Your readers</h1>
      <p className="text-sm text-[var(--text-muted)] mt-1">Use this to teach and support your readers. Don&rsquo;t share or publish it.</p>

      <select value={work} onChange={e => setWork(e.target.value)} aria-label="Which work"
        className="mt-4 w-full min-h-[44px] rounded-xl bg-[var(--surface)] border border-[var(--border-subtle)] px-3 text-sm">
        <option value="">All your works</option>
        {works.map(w => <option key={w.id} value={w.id}>{w.title}</option>)}
      </select>

      <div className="flex gap-2 overflow-x-auto mt-3 pb-1">
        {FILTERS.map(f => (
          <button key={f.id} onClick={() => setFilter(f.id)} aria-pressed={filter === f.id}
            className={`min-h-[44px] whitespace-nowrap rounded-full border px-4 text-sm ${filter === f.id ? 'accent-gradient border-transparent font-bold' : 'border-[var(--border-subtle)]'}`}>
            {f.label}
          </button>
        ))}
      </div>

      {state === 'loading' && <p className="mt-6 text-sm text-[var(--text-muted)]">Loading…</p>}
      {state === 'error' && <p role="alert" className="mt-6 text-sm">Couldn&rsquo;t load your readers. Try again shortly.</p>}
      {typeof state === 'object' && (
        <>
          <p className="mt-3 text-xs text-[var(--text-muted)]">
            {shown.length} signed-in · {state.guests.readers} signed-out ({duration(state.guests.seconds)})
          </p>
          <div className="mt-2 flex flex-wrap gap-2 print:hidden">
            <select value={sort} onChange={e => setSort(e.target.value as typeof sort)} aria-label="Order" className="min-h-[44px] rounded-xl bg-[var(--surface)] border border-[var(--border-subtle)] px-3 text-sm">
              <option value="time">Most reading time</option>
              <option value="score">Best quiz score</option>
              <option value="improved">Most improved</option>
            </select>
            <button disabled={!shown.length} className="min-h-[44px] rounded-xl border border-[var(--border-subtle)] px-3 text-sm font-semibold disabled:opacity-40"
              onClick={() => download([['Name', 'Seconds read', 'Time read', 'Furthest %', 'Last read', 'Liked', 'Comments', 'First score %', 'Latest score %'],
                ...shown.map(r => [r.name, r.seconds, duration(r.seconds), r.furthest, r.last_read?.slice(0, 10) ?? '', r.liked ? 'yes' : '', r.comments, marks[r.reader_id]?.first_pct ?? '', marks[r.reader_id]?.latest_pct ?? ''])])}>
              Spreadsheet
            </button>
            <button onClick={() => window.print()} className="min-h-[44px] rounded-xl border border-[var(--border-subtle)] px-3 text-sm font-semibold">Print or PDF</button>
          </div>
          {shown.length === 0 && <p className="mt-6 text-sm text-[var(--text-muted)]">No readers here yet. Reading time counts from the day reader tracking started.</p>}
          <ul className="mt-3 space-y-2">
            {shown.map(r => (
              <li key={r.reader_id}>
                <Link href={`/creators/readers/${r.reader_id}`} className="flex items-center gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-3">
                  <span className="h-10 w-10 flex-shrink-0 overflow-hidden rounded-full bg-[var(--bg-secondary)] flex items-center justify-center font-bold">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {r.avatar ? <img src={r.avatar} alt="" className="h-full w-full object-cover" /> : r.name.slice(0, 1).toUpperCase()}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{r.name}</span>
                    <span className="block text-xs text-[var(--text-muted)]">
                      Got to {r.furthest}%{marks[r.reader_id] ? ` · quiz ${marks[r.reader_id].latest_pct}%` : ''} · last read {dayLabel(r.last_read)}{r.liked ? ' · ❤️' : ''}{r.comments ? ` · 💬 ${r.comments}` : ''}
                    </span>
                  </span>
                  <span className="text-right text-sm font-bold whitespace-nowrap">{duration(r.seconds)}</span>
                </Link>
              </li>
            ))}
          </ul>
          <div className="print:hidden"><FollowUp readers={shown.map(r => r.reader_id)} work={work} /></div>
        </>
      )}
    </div>
  );
}
