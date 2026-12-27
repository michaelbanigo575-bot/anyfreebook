'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/components/AuthProvider';
import { createClient } from '@/lib/supabase/client';

interface Note { id: string; type: string; title: string; link: string; created_at: string; read_at: string | null }
const FILTERS = [['All', null], ['Teach', ['teach']], ['Study', ['study', 'assignment', 'live_class']], ['Read', ['new_publication', 'new_post', 'author_message', 'welcome']]] as const;

export function InboxClient() {
  const { user, loading } = useAuth();
  const [items, setItems] = useState<Note[] | null>(null);
  const [filter, setFilter] = useState(0);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const { data, error } = await createClient().from('notifications').select('id, type, title, link, created_at, read_at').order('created_at', { ascending: false }).limit(100);
    if (error) setError('Could not load your notifications.');
    setItems((data || []) as Note[]);
  }, []);
  useEffect(() => { if (user) void load(); }, [user, load]);

  const read = async (ids: string[]) => {
    if (!ids.length) return;
    setItems(list => list && list.map(n => (ids.includes(n.id) ? { ...n, read_at: new Date().toISOString() } : n)));
    await createClient().from('notifications').update({ read_at: new Date().toISOString() }).in('id', ids);
  };

  if (!loading && !user) return <div className="content-wrapper py-10 text-center"><Link className="font-bold text-[var(--text)] underline" href="/login?redirect=/inbox">Sign in to see your notifications</Link></div>;
  const types: readonly string[] | null = FILTERS[filter][1];
  const shown = items?.filter(n => !types || types.includes(n.type));
  const unread = shown?.filter(n => !n.read_at).map(n => n.id) || [];

  return (
    <div className="content-wrapper mx-auto max-w-2xl pb-24 pt-2">
      <h1 className="text-xl font-extrabold tracking-tight text-[var(--text)]">Notifications</h1>
      <div className="flex items-center gap-5">
        {FILTERS.map(([label], i) => <button key={label} type="button" aria-pressed={filter === i} onClick={() => setFilter(i)} className={`min-h-[44px] text-sm ${filter === i ? 'font-extrabold text-[#8a6d2f] dark:text-[#cbb27c]' : 'text-[var(--text-muted)]'}`}>{label}</button>)}
        {unread.length > 0 && <button type="button" onClick={() => void read(unread)} className="ml-auto min-h-[44px] text-xs text-[var(--text-muted)]">Mark all read</button>}
      </div>
      {error && <p role="status" className="text-sm text-red-600">{error}</p>}
      {!shown ? <p className="text-xs text-[var(--text-muted)]">Loading…</p> : shown.length === 0 ? <p className="py-4 text-sm text-[var(--text-muted)]">Nothing here yet.</p> : shown.map(n => (
        <Link key={n.id} href={n.link.startsWith('/') && !n.link.startsWith('//') ? n.link : '/inbox'} prefetch={false} onClick={() => { if (!n.read_at) void read([n.id]); }} className="block border-t border-[var(--border-subtle)] py-2.5">
          <span className={`block text-[13.5px] text-[var(--text)] ${n.read_at ? '' : 'font-extrabold'}`}>{n.title}</span>
          <span className="block text-[11px] text-[var(--text-muted)]">{new Date(n.created_at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</span>
        </Link>
      ))}
    </div>
  );
}
