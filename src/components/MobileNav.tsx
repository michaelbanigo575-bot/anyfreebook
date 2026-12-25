'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from './AuthProvider';
import { useIsAdmin } from './useIsAdmin';
import { LanguageSwitcher } from './LanguageSwitcher';
import { Icon, type IconName } from '@/components/icons';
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
    <Link prefetch={false} href={href} onClick={onClick} className={rowClass}>
      {children}
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" className="text-[var(--text-muted)]" aria-hidden><path d="m9 18 6-6-6-6" /></svg>
    </Link>
  );
}

/** The tabs of the page being looked at; on phones and tablets they live in the Menu. */
function pageViews(pathname: string) {
  if (['/explore', '/trending', '/new'].includes(pathname)) {
    return [['Categories', '/explore'], ['Trending', '/trending'], ['New', '/new']].map(([label, href]) => ({ label, href, on: pathname === href }));
  }
  return null;
}

/** One square in the menu's grid: an icon over a short name. */
function Tile({ href, icon, label, onClick, tag, badge }: { href: string; icon: IconName; label: string; onClick: () => void; tag?: string; badge?: number }) {
  return (
    <Link prefetch={false} href={href} onClick={onClick} className="relative flex min-h-[84px] flex-col items-center justify-center gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-1 text-center active:scale-95 transition-transform">
      <span className="text-[var(--primary)]"><Icon name={icon} size={24} /></span>
      <span className="text-[12px] font-semibold leading-tight text-[var(--text)]">{label}</span>
      {tag && <span className="absolute right-1 top-1 rounded-full bg-[#C9A45C] px-1.5 text-[9px] font-bold uppercase text-[#0B1224]">{tag}</span>}
      {!!badge && <Badge count={badge} className="absolute right-2 top-2" />}
    </Link>
  );
}

const Group = ({ title, children }: { title: string; children: ReactNode }) => (
  <section aria-label={title} className="mb-4">
    <h2 className="mb-2 px-1 text-[11px] font-bold uppercase tracking-[.18em] text-[var(--text-muted)]">{title}</h2>
    <div className="grid grid-cols-3 gap-2">{children}</div>
  </section>
);

/** The "Menu" sheet: who you are, then everything in three short groups. */
export function MobileMenuSheet({ open, onClose, isDark, onToggleTheme, notices }: { open: boolean; onClose: () => void; isDark: boolean; onToggleTheme: () => void; notices: ReturnType<typeof useNotifications> }) {
  const pathname = usePathname();
  const [showNotices, setShowNotices] = useState(false);
  useEffect(() => { if (!open) setShowNotices(false); }, [open]);
  const views = pageViews(pathname);
  const chat = useChatUnread();
  const { user, profile } = useAuth();
  const isAdmin = useIsAdmin();
  const name = profile?.display_name || user?.email?.split('@')[0] || '';
  const round = 'relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-secondary)] text-[var(--text)]';
  return (
    <Sheet open={open} onClose={onClose} title="Menu">
      {/* who you are, and your notices */}
      <div className="mb-3 flex items-center gap-3">
        <Link prefetch={false} href={user ? '/profile' : '/login'} onClick={onClose} className="flex min-w-0 flex-1 items-center gap-3">
          <span className="accent-gradient flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-lg font-bold">{(name || 'A')[0].toUpperCase()}</span>
          <span className="min-w-0">
            <span className="block truncate text-base font-bold text-[var(--text)]">{user ? name : 'Sign in'}</span>
            <span className="block truncate text-xs text-[var(--text-muted)]">{user ? 'View your profile' : 'Save books, chat and join classes'}</span>
          </span>
        </Link>
        {notices.user && (
          <button type="button" aria-expanded={showNotices} aria-label={`Notifications, ${notices.unread} unread`} className={round}
            onClick={() => { setShowNotices(v => !v); if (!showNotices && notices.unread > 0) notices.markAllRead(); }}>
            🔔<Badge count={notices.unread} className="absolute -right-1 -top-1" />
          </button>
        )}
      </div>
      {isAdmin && <Link prefetch={false} href="/admin" onClick={onClose} className="accent-gradient mb-3 flex min-h-[48px] items-center justify-center rounded-full text-sm font-bold">Admin dashboard</Link>}
      {showNotices && <div className="mb-3 max-h-72 overflow-y-auto rounded-2xl border border-[var(--border-subtle)]"><NotificationList items={notices.items} onPick={onClose} /></div>}

      <Link prefetch={false} href="/search" onClick={onClose} className="mb-3 flex min-h-[48px] items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-4 text-sm text-[var(--text-muted)]">
        <TabIcon d="M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.35-4.35" />Search books and authors
      </Link>

      {views && (
        <nav aria-label="Views on this page" className="grid grid-cols-3 gap-1 p-1 mb-4 rounded-2xl bg-[var(--bg-secondary)]">
          {views.map(v => <Link prefetch={false} key={v.href} href={v.href} onClick={onClose} aria-current={v.on ? 'page' : undefined} className={`flex items-center justify-center min-h-[40px] rounded-xl text-sm font-semibold ${v.on ? 'bg-[var(--primary)] text-white' : 'text-[var(--text-secondary)]'}`}>{v.label}</Link>)}
        </nav>
      )}

      <Group title="Read">
        <Tile href="/explore" icon="book" label="Explore" onClick={onClose} />
        <Tile href="/audiobooks" icon="headphones" label="Audiobooks" onClick={onClose} />
        <Tile href="/guides" icon="file" label="Free guides" onClick={onClose} />
        <Tile href="/library" icon="bookmark" label="My library" onClick={onClose} />
        <Tile href="/study-plan" icon="layout" label="Study plan" onClick={onClose} />
        <Tile href="/from-authors" icon="send" label="From authors" onClick={onClose} />
        <Tile href="/cbt" icon="monitor" label="CBT practice" onClick={onClose} />
        <Tile href="/ai" icon="sparkles" label="AI tutor" onClick={onClose} />
      </Group>
      <Group title="Learn together">
        <Tile href="/classrooms" icon="video" label="Live classes" onClick={onClose} />
        {CHAT_ENABLED && user && <Tile href="/messages" icon="comment" label="Messages" onClick={onClose} badge={totalUnread(chat)} />}
        <Tile href="/creators/discover" icon="users" label="Find authors" onClick={onClose} />
        <Tile href="/institutions" icon="folder" label="Institutions" onClick={onClose} />
      </Group>
      <Group title="Teach and publish">
        <Tile href={profile?.is_creator ? '/creators/dashboard' : '/creators'} icon="send" label={profile?.is_creator ? 'My studio' : 'Publish'} onClick={onClose} />
        <Tile href="/a" icon="bulb" label="My A" onClick={onClose} tag="Soon" />
        <Tile href="/rewards" icon="heart" label="Rewards" onClick={onClose} />
      </Group>

      <div className="rounded-2xl border border-[var(--border-subtle)]">
        <Row href="/settings" onClick={onClose}>Settings</Row>
        <Row href="/settings?tab=links" onClick={onClose}>Help and links</Row>
      </div>
      <div className="flex items-center justify-between gap-3 mt-3">
        <LanguageSwitcher compact />
        <button onClick={onToggleTheme} className="min-h-[44px] px-4 rounded-full bg-[var(--bg-secondary)] text-sm font-semibold text-[var(--text)] active:scale-95 transition-transform">
          {isDark ? '☀️ Light mode' : '🌙 Dark mode'}
        </button>
      </div>
    </Sheet>
  );
}

const TabIcon = ({ d }: { d: string }) => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>
);

/** Phone bottom bar: Home (feed), Classes, Inbox, Chat, then Me. Quiet, flat, one accent colour. */
export function MobileBottomNav() {
  const chat = useChatUnread();
  const notices = useNotifications();
  const pathname = usePathname();
  const { user, profile, signOut } = useAuth();
  const [meOpen, setMeOpen] = useState(false);
  const isAdmin = useIsAdmin();
  const close = () => setMeOpen(false);
  const name = profile?.display_name || user?.email || 'Account';

  // Home holds Discover, For you, Following and Live as tabs at the top.
  const tabs: { label: string; href: string; d: string; also?: string[] }[] = [
    { label: 'Home', href: '/feed', d: 'M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z', also: ['/'] },
    { label: 'Classes', href: '/institutions/join-class', d: 'M2 9l10-5 10 5-10 5zM6 11.5V16c0 1.5 3 3 6 3s6-1.5 6-3v-4.5', also: ['/classrooms'] },
    { label: 'Inbox', href: '/inbox', d: 'M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0' },
    CHAT_ENABLED
      ? { label: 'Chat', href: '/messages', d: 'M21 11.5a8.5 8.5 0 0 1-12.6 7.4L3 21l2.1-5.4A8.5 8.5 0 1 1 21 11.5z' }
      : { label: 'Live', href: '/classrooms', d: 'M23 7l-7 5 7 5V7zM1 5h13a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H1a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z' },
  ];
  const isActive = (href: string) => {
    if (href === '/') return pathname === '/';
    if (href === '/feed' && pathname === '/feed/new') return false;
    return pathname === href || !!pathname?.startsWith(href + '/');
  };
  const tabClass = (active: boolean) =>
    `relative flex flex-col items-center justify-center gap-1 flex-1 h-full text-[11px] font-medium transition-colors ${active ? 'text-[var(--primary)]' : 'text-[var(--text-muted)]'}`;

  // these pages bring their own bottom bar
  if (pathname?.startsWith('/admin') || pathname?.startsWith('/messages') || /^\/institutions\/(courses\/|[^/]+\/dashboard)/.test(pathname || '')) return null;

  return (
    <>
      <nav aria-label="Main" className="md:hidden fixed bottom-0 left-0 right-0 z-50 bg-[var(--surface)] border-t border-[var(--border-subtle)] safe-area-bottom">
        <div className="flex items-stretch h-16">
          {tabs.map(t => {
            const active = isActive(t.href) || !!t.also?.includes(pathname);
            return (
              <Link key={t.href} href={t.href} aria-current={active ? 'page' : undefined} className={tabClass(active)}>
                <TabIcon d={t.d} />
                {t.href === '/messages' && <Badge count={totalUnread(chat)} className="absolute top-1.5 left-1/2 ml-1" />}
                {t.href === '/inbox' && <Badge count={notices.unread} className="absolute top-1.5 left-1/2 ml-1" />}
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
        {isAdmin && <Row href="/admin" onClick={close}>Admin dashboard</Row>}
        <Row href="/profile" onClick={close}>My profile</Row>
        <Row href="/library" onClick={close}>My library</Row>
        {profile?.is_creator && <Row href="/feed/new" onClick={close}>Write a post</Row>}
        {CHAT_ENABLED && <Row href="/messages" onClick={close}><span aria-label={unreadLabel(chat)} className="flex items-center gap-2">Messages<Badge count={totalUnread(chat)} /></span></Row>}
        <Row href={profile?.is_creator ? '/creators/dashboard' : '/creators'} onClick={close}>
          {profile?.is_creator ? 'Creator dashboard' : 'Become a creator'}
        </Row>
        <Row href="/classrooms" onClick={close}>My classrooms</Row>
<Row href="/from-authors" onClick={close}>From authors</Row>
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
