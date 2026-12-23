'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { dayLabel, duration, guestTotals, readerList, type Reader } from '@/lib/creators/readers';

const WEEK = 7 * 24 * 60 * 60 * 1000;
const FILTERS = [
  { id: 'all', label: 'All', keep: () => true },
  { id: 'quiet', label: 'Not read this week', keep: (r: Reader) => !r.last_read || Date.now() - Date.parse(r.last_read) > WEEK },
  { id: 'halfway', label: 'Not finished', keep: (r: Reader) => r.furthest > 0 && r.furthest < 90 },
  { id: 'liked', label: 'Liked', keep: (r: Reader) => r.liked },
];

export function ReadersClient({ works, initialWork }: { works: { id: string; title: string }[]; initialWork: string }) {
  const [work, setWork] = useState(initialWork);
  const [filter, setFilter] = useState('all');
  const [state, setState] = useState<{ readers: Reader[]; guests: { readers: number; seconds: number } } | 'loading' | 'error'>('loading');

  useEffect(() => {
    let live = true;
    setState('loading');
    Promise.all([readerList(work || null), guestTotals(work || null)])
      .then(([readers, guests]) => { if (live) setState({ readers, guests }); })
      .catch(() => { if (live) setState('error'); });
    return () => { live = false; };
  }, [work]);

  const shown = typeof state === 'object' ? state.readers.filter(FILTERS.find(f => f.id === filter)!.keep) : [];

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
                      Got to {r.furthest}% · last read {dayLabel(r.last_read)}{r.liked ? ' · ❤️' : ''}{r.comments ? ` · 💬 ${r.comments}` : ''}
                    </span>
                  </span>
                  <span className="text-right text-sm font-bold whitespace-nowrap">{duration(r.seconds)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
