'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { dayLabel, fromAuthors, setMute, type FromAuthor } from '@/lib/creators/readers';

export function Inbox() {
  const [items, setItems] = useState<FromAuthor[] | 'loading' | 'error'>('loading');
  useEffect(() => { fromAuthors().then(setItems).catch(() => setItems('error')); }, []);

  const toggle = async (author: string, muted: boolean) => {
    if (await setMute(author, muted)) setItems(list => Array.isArray(list) ? list.map(i => i.author_id === author ? { ...i, muted } : i) : list);
  };

  return (
    <div className="max-w-2xl mx-auto px-4 py-5">
      <h1 className="text-2xl font-display font-bold">From authors</h1>
      <p className="text-sm text-[var(--text-muted)] mt-1">Messages and reading set by authors whose work you read. Mute anyone you don&rsquo;t want to hear from.</p>
      {items === 'loading' && <p className="mt-6 text-sm text-[var(--text-muted)]">Loading…</p>}
      {items === 'error' && <p role="alert" className="mt-6 text-sm">Couldn&rsquo;t load this. Try again shortly.</p>}
      {Array.isArray(items) && items.length === 0 && <p className="mt-6 text-sm text-[var(--text-muted)]">Nothing yet.</p>}
      {Array.isArray(items) && (
        <ul className="mt-4 space-y-2">
          {items.map((i, n) => (
            <li key={n} className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-[var(--text-muted)]">{i.author} · {dayLabel(i.at)}</span>
                <button onClick={() => toggle(i.author_id, !i.muted)} className="min-h-[44px] px-2 text-xs font-semibold text-[var(--primary)]">{i.muted ? 'Unmute' : 'Mute'}</button>
              </div>
              {i.kind === 'message' ? <p className="text-sm break-words whitespace-pre-wrap">{i.body}</p> : (
                <Link href={i.link!} className="block text-sm">
                  <span className="font-semibold">📖 {i.body}</span>
                  <span className="block text-xs text-[var(--text-muted)]">{i.done ? '✓ Done' : `Read by ${dayLabel(i.due_on)}`}</span>
                </Link>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
