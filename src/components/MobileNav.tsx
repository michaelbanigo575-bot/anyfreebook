'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from './AuthProvider';
import { LanguageSwitcher } from './LanguageSwitcher';
import { SectionSwitch } from './SectionSwitch';
import type { Section } from '@/lib/sections';
import { NotificationList, useNotifications } from './NotificationsBell';
import { CHAT_ENABLED } from '@/lib/chat/types';
import { Badge, totalUnread, unreadLabel, useChatUnread } from '@/components/chat/Unread';

/** Bottom sheet: backdrop, Escape / swipe-down to close, locks page scroll while open. */
function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const [dragY, setDragY] = useState(0);
  const startY = useRef<number | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[70] lg:hidden" role="dialog" aria-modal="true" aria-label={title}>
      <button aria-label="Close" onClick={onClose} className="absolute inset-0 focus-veil animate-fade-in" />
      <div
        className="absolute left-0 right-0 bottom-0 max-h-[88vh] overflow-y-auto rounded-t-3xl bg-[var(--surface)] border-t border-[var(--border)] shadow-2xl animate-slide-up"
        style={{ transform: dragY ? `translateY(${dragY}px)` : undefined, transition: dragY ? 'none' : undefined, paddingBottom: 'calc(1rem + env(safe-area-inset-bottom, 0px))' }}
      >
        {/* Drag handle: swipe down to dismiss */}
        <div
          className="sticky top-0 z-10 bg-[var(--surface)] pt-2.5 pb-2 flex flex-col items-center touch-none"
          onTouchStart={e => { startY.current = e.touches[0].clientY; }}
          onTouchMove={e => { if (startY.current !== null) setDragY(Math.max(0, e.touches[0].clientY - startY.current)); }}
          onTouchEnd={() => { if (dragY > 90) onClose(); setDragY(0); startY.current = null; }}
        >
          <span className="w-10 h-1.5 rounded-full bg-[var(--border)]" />
          <p className="mt-2 text-sm font-bold text-[var(--text)]">{title}</p>
        </div>
        <div className="px-4 pb-2">{children}</div>
      </div>
    </div>
  );
}

const rowClass = 'flex items-center justify-between w-full px-3 py-3.5 text-[15px] font-medium text-[var(--text)] rounded-xl hover:bg-[var(--surface-hover)] active:bg-[var(--surface-hover)] transition-colors text-left';

function Row({ href, children, onClick }: { href: string; children: ReactNode; onClick: () => void }) {
  return (
    <Link href={href} onClick={onClick} className={rowClass}>
      {children}
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" className="text-[var(--text-muted)]" aria-hidden><path d="m9 18 6-6-6-6" /></svg>
    </Link>
  );
}

/** The tabs of the page being looked at; on phones and tablets they live in the Menu. */
function pageViews(pathname: string, query: string) {
  if (pathname === '/feed') {
    const tab = new URLSearchParams(query).get('tab') || 'foryou';
    return [['foryou', 'For you', '/feed'], ['following', 'Following', '/feed?tab=following'], ['live', 'Live', '/feed?tab=live']]
      .map(([id, label, href]) => ({ label, href, on: tab === id }));
  }
  if (['/explore', '/trending', '/new'].includes(pathname)) {
    return [['Categories', '/explore'], ['Trending', '/trending'], ['New', '/new']].map(([label, href]) => ({ label, href, on: pathname === href }));
  }
  return null;
}

/** The "Menu" sheet: big tiles for the main destinations, small links for the rest. */
export function MobileMenuSheet({ section, open, onClose, isDark, onToggleTheme, notices }: { section: Section; open: boolean; onClose: () => void; isDark: boolean; onToggleTheme: () => void; notices: ReturnType<typeof useNotifications> }) {
  const pathname = usePathname();
  const [showNotices, setShowNotices] = useState(false);
  const [query, setQuery] = useState('');
  useEffect(() => { if (open) setQuery(window.location.search); else setShowNotices(false); }, [open]);
  const views = pageViews(pathname, query);
  const tiles = section === 'community'
    ? [
      { label: 'Live classes', href: '/classrooms', emoji: '🎓' },
      { label: 'Find authors', href: '/creators/discover', emoji: '✍️' },
      { label: 'Institutions', href: '/institutions', emoji: '🏛️' },
      { label: 'Publish & Earn', href: '/creators', emoji: '💸' },
    ]
    : [
      { label: 'Audiobooks', href: '/audiobooks', emoji: '🎧' },
      { label: 'Explore', href: '/explore', emoji: '📚' },
      { label: 'Free Guides', href: '/guides', emoji: '📘' },
      { label: 'Search', href: '/search', emoji: '🔎' },
    ];
  const chat = useChatUnread();
  const { user } = useAuth();
  return (
    <Sheet open={open} onClose={onClose} title="Menu">
      <SectionSwitch section={section} inMenu onPick={onClose} />
      {views && (
        <nav aria-label="Views on this page" className="grid grid-cols-3 gap-1 p-1 mb-3 rounded-2xl bg-[var(--bg-secondary)]">
          {views.map(v => <Link key={v.href} href={v.href} onClick={onClose} aria-current={v.on ? 'page' : undefined} className={`flex items-center justify-center min-h-[44px] rounded-xl text-sm font-semibold ${v.on ? 'bg-[var(--primary)] text-white' : 'text-[var(--text-secondary)]'}`}>{v.label}</Link>)}
        </nav>
      )}
      {notices.user && (
        <div className="mb-1">
          <button type="button" aria-expanded={showNotices} className={rowClass}
            onClick={() => { setShowNotices(v => !v); if (!showNotices && notices.unread > 0) notices.markAllRead(); }}>
            <span className="flex items-center gap-2">🔔 Notifications<Badge count={notices.unread} /></span>
            <span aria-hidden className="text-[var(--text-muted)]">{showNotices ? '▴' : '▾'}</span>
          </button>
          {showNotices && <div className="max-h-72 overflow-y-auto rounded-2xl border border-[var(--border-subtle)]"><NotificationList items={notices.items} onPick={onClose} /></div>}
        </div>
      )}
      <Row href="/ai" onClick={onClose}>✨ ANYFREEBOOK AI</Row>
      {CHAT_ENABLED && user && (
        <Row href="/messages" onClick={onClose}><span aria-label={unreadLabel(chat)} className="flex items-center gap-2">💬 Messages and groups<Badge count={totalUnread(chat)} /></span></Row>
      )}
      <div className="grid grid-cols-2 gap-3 mb-3">
        {tiles.map(t => (
          <Link
            key={t.href}
            href={t.href}
            onClick={onClose}
            className="flex flex-col gap-1.5 p-4 rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] active:scale-[0.97] transition-transform"
          >
            <span className="text-2xl" aria-hidden>{t.emoji}</span>
            <span className="text-sm font-bold text-[var(--text)]">{t.label}</span>
          </Link>
        ))}
      </div>
      {section === 'community' && <Row href="/search" onClick={onClose}>🔎 Search books</Row>}
      <Row href="/library" onClick={onClose}>My library</Row>
      <Row href="/study-plan" onClick={onClose}>Study Plan</Row>
      <Row href="/rewards" onClick={onClose}>Rewards</Row>
      <Row href="/settings" onClick={onClose}>Settings</Row>
      <Row href="/settings?tab=links" onClick={onClose}>Help &amp; links</Row>
      <div className="flex items-center justify-between gap-3 mt-3 pt-3 border-t border-[var(--border-subtle)]">
        <LanguageSwitcher compact />
        <button onClick={onToggleTheme} className="px-4 py-2.5 rounded-xl bg-[var(--bg-secondary)] text-sm font-semibold text-[var(--text)] active:scale-95 transition-transform">
          {isDark ? '☀️ Light mode' : '🌙 Dark mode'}
        </button>
      </div>
    </Sheet>
  );
}

const TabIcon = ({ d }: { d: string }) => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>
);

/** Phone bottom bar: Home (feed), Discover, Library, Chat, then Me. Quiet, flat, one accent colour. */
export function MobileBottomNav({ section }: { section: Section }) {
  const chat = useChatUnread();
  const pathname = usePathname();
  const { user, profile, signOut } = useAuth();
  const [meOpen, setMeOpen] = useState(false);
  const close = () => setMeOpen(false);
  const name = profile?.display_name || user?.email || 'Account';

  // Same four tabs everywhere: Home is the social feed, Discover is the book catalogue.
  const tabs: { label: string; href: string; d: string; also?: string[] }[] = [
    { label: 'Home', href: '/feed', d: 'M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z' },
    { label: 'Discover', href: '/', d: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.35-4.35', also: ['/explore', '/search', '/category'] },
    { label: 'Library', href: '/library', d: 'M4 4v16M9 4v16M14 5l5 15' },
    CHAT_ENABLED
      ? { label: 'Chat', href: '/messages', d: 'M21 11.5a8.5 8.5 0 0 1-12.6 7.4L3 21l2.1-5.4A8.5 8.5 0 1 1 21 11.5z' }
      : { label: 'Classes', href: '/classrooms', d: 'M23 7l-7 5 7 5V7zM1 5h13a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H1a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z' },
  ];
  void section;
  const isActive = (href: string) => {
    if (href === '/') return pathname === '/';
    if (href === '/feed' && pathname === '/feed/new') return false;
    return pathname === href || !!pathname?.startsWith(href + '/');
  };
  const tabClass = (active: boolean) =>
    `relative flex flex-col items-center justify-center gap-1 flex-1 h-full text-[11px] font-medium transition-colors ${active ? 'text-[var(--primary)]' : 'text-[var(--text-muted)]'}`;

  if (pathname?.startsWith('/admin')) return null;

  return (
    <>
      <nav aria-label="Main" className="md:hidden fixed bottom-0 left-0 right-0 z-50 bg-[var(--surface)] border-t border-[var(--border-subtle)] safe-area-bottom">
        <div className="flex items-stretch h-16">
          {tabs.map(t => {
            const active = isActive(t.href);
            return (
              <Link key={t.href} href={t.href} aria-current={active ? 'page' : undefined} className={tabClass(active)}>
                <TabIcon d={t.d} />
                {t.href === '/messages' && <Badge count={totalUnread(chat)} className="absolute top-1.5 left-1/2 ml-1" />}
                <span>{t.label}</span>
              </Link>
            );
          })}
          {user ? (
            <button onClick={() => setMeOpen(true)} aria-haspopup="dialog" className={tabClass(meOpen)}>
              <span className="relative w-6 h-6 rounded-full accent-gradient text-xs font-bold flex items-center justify-center">
                {name[0].toUpperCase()}
                {CHAT_ENABLED && <Badge count={totalUnread(chat)} className="absolute -top-2 left-3.5" />}
              </span>
              <span>Me</span>
              {CHAT_ENABLED && totalUnread(chat) > 0 && <span className="sr-only">, {unreadLabel(chat)}</span>}
            </button>
          ) : (
            <Link href="/login" className={tabClass(isActive('/login'))}>
              <TabIcon d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z" />
              <span>Sign in</span>
            </Link>
          )}
        </div>
      </nav>

      <Sheet open={meOpen && !!user} onClose={close} title={name}>
        {user?.email && name !== user.email && <p className="text-xs text-[var(--text-muted)] -mt-1 mb-2 text-center truncate">{user.email}</p>}
        <Row href="/profile" onClick={close}>My profile</Row>
        {CHAT_ENABLED && <Row href="/messages" onClick={close}><span aria-label={unreadLabel(chat)} className="flex items-center gap-2">Messages<Badge count={totalUnread(chat)} /></span></Row>}
        <Row href={profile?.is_creator ? '/creators/dashboard' : '/creators'} onClick={close}>
          {profile?.is_creator ? 'Creator dashboard' : 'Become a creator'}
        </Row>
        <Row href="/classrooms" onClick={close}>My classrooms</Row>
        <Row href="/study-plan" onClick={close}>Study plan</Row>
        <Row href="/settings" onClick={close}>Settings</Row>
        <button
          onClick={() => { close(); void signOut(); }}
          className="w-full mt-3 py-3.5 rounded-xl bg-red-600/10 text-red-600 dark:text-red-400 text-[15px] font-bold active:scale-[0.98] transition-transform"
        >
          Sign out
        </button>
      </Sheet>
    </>
  );
}
