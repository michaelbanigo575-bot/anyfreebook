'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/components/AuthProvider';
import { useNow } from '@/lib/useNow';
import { Badge } from '@/components/chat/Unread';

interface Notification {
  id: string;
  type: 'live_class' | 'new_publication' | 'new_post' | 'welcome';
  title: string;
  link: string;
  created_at: string;
  read_at: string | null;
}

const TYPE_ICON: Record<string, string> = { live_class: '🔴', new_publication: '📖', new_post: '📰', welcome: '👋' };

/** `now` comes from useNow() so the first client render matches the server HTML. */
function timeAgo(iso: string, now: number | null): string {
  if (now === null) return '';
  const diff = now - new Date(iso).getTime();
  const min = Math.floor(diff / 60000);
  if (min < 1) return 'now';
  if (min < 60) return `${min}m`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h`;
  return `${Math.floor(hr / 24)}d`;
}

export function useNotifications() {
  const { user } = useAuth();
  const [items, setItems] = useState<Notification[]>([]);
  const [unread, setUnread] = useState(0);

  const load = useCallback(async () => {
    if (!user) return;
    const sb = createClient();
    const { data } = await sb
      .from('notifications')
      .select('id, type, title, link, created_at, read_at')
      .order('created_at', { ascending: false })
      .limit(15);
    const list = (data as Notification[]) || [];
    setItems(list);
    setUnread(list.filter(n => !n.read_at).length);
  }, [user]);

  // Initial load + live inserts
  useEffect(() => {
    if (!user) return;
    load().catch(() => {});
    const sb = createClient();
    const channel = sb
      .channel(`notif-${user.id}-${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${user.id}` },
        payload => {
          setItems(prev => [payload.new as Notification, ...prev].slice(0, 15));
          setUnread(u => u + 1);
        })
      .subscribe();
    return () => { sb.removeChannel(channel); };
  }, [user, load]);

  const markAllRead = useCallback(async () => {
    if (!user) return;
    // Wrapped so a failure can never surface as an unhandled rejection from a click.
    try {
      const sb = createClient();
      const { error } = await sb.from('notifications').update({ read_at: new Date().toISOString() }).is('read_at', null).eq('user_id', user.id);
      if (error) return;
      setUnread(0);
      setItems(prev => prev.map(n => ({ ...n, read_at: n.read_at || new Date().toISOString() })));
    } catch {
      // Leave the unread badge as-is; the next open retries the write.
    }
  }, [user]);

  return { user, items: user ? items : [], unread: user ? unread : 0, markAllRead };
}

export function NotificationList({ items, onPick }: { items: Notification[]; onPick: () => void }) {
  const now = useNow();
  if (items.length === 0) return <p className="text-xs text-[var(--text-muted)] text-center py-5">Nothing yet — follow authors to hear when they publish or go live.</p>;
  return (
    <>
      {items.map(n => (
        <Link key={n.id} href={n.link} onClick={onPick} className="flex items-start gap-3 px-4 py-3 hover:bg-[var(--surface-hover)] transition-colors border-b border-[var(--border-subtle)] last:border-0">
          <span className="text-lg flex-shrink-0">{TYPE_ICON[n.type] || '🔔'}</span>
          <span className="flex-1 min-w-0">
            <span className="block text-[13px] text-[var(--text)] leading-snug">{n.title}</span>
            <span className="block text-[10px] text-[var(--text-muted)] mt-0.5">{timeAgo(n.created_at, now)} ago</span>
          </span>
        </Link>
      ))}
    </>
  );
}

export function NotificationsBell() {
  const { user, items, unread, markAllRead } = useNotifications();
  const [open, setOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, [open]);

  const toggleOpen = () => {
    setOpen(!open);
    if (!open && unread > 0) markAllRead();
  };

  if (!user) return null;

  return (
    <div className="relative" ref={panelRef}>
      <button
        onClick={toggleOpen}
        aria-label={`Notifications${unread > 0 ? ` (${unread} unread)` : ''}`}
        className="relative p-2 rounded-lg hover:bg-[var(--surface-hover)] transition-colors text-[var(--text-secondary)]"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
          <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
        <Badge count={unread} className="absolute -top-1 -right-1 motion-safe:animate-[badge-pop_0.6s_ease-in-out_3]" />
      </button>

      {open && (
        <div className="fixed inset-x-3 top-14 md:absolute md:inset-x-auto md:right-0 md:top-full md:mt-2 md:w-80 rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-2xl z-[70] overflow-hidden">
          <div className="px-4 py-3 border-b border-[var(--border-subtle)]">
            <h3 className="text-sm font-bold text-[var(--text)]">Notifications</h3>
          </div>
          <div className="max-h-[60vh] md:max-h-96 overflow-y-auto overscroll-contain">
            <NotificationList items={items} onPick={() => setOpen(false)} />
          </div>
        </div>
      )}
    </div>
  );
}
