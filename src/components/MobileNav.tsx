'use client';

import { GetAppLink } from '@/components/GetAppLink';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from './AuthProvider';
import { useIsAdmin } from './useIsAdmin';
import { LanguageSwitcher } from './LanguageSwitcher';
import { Icon, type IconName } from '@/components/icons';
import { CHAT_ENABLED } from '@/lib/chat/types';
import { Badge, totalUnread, unreadLabel, useChatUnread } from '@/components/chat/Unread';

/** Bottom sheet: backdrop, Escape / swipe-down to close, locks page scroll while open. */
function Sheet({ open, onClose, title, half, children }: { open: boolean; onClose: () => void; title: string; half?: boolean; children: ReactNode }) {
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
        className={`absolute left-0 right-0 bottom-0 ${half ? 'max-h-[62vh]' : 'max-h-[88vh]'} overflow-y-auto rounded-t-3xl bg-[var(--surface)] border-t border-[var(--border)] shadow-2xl animate-slide-up`}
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

/** The tabs of the page being looked at; on phones and tablets they live in the Menu. */
function pageViews(pathname: string) {
  if (['/explore', '/trending', '/new'].includes(pathname)) {
    return [['Categories', '/explore'], ['Trending', '/trending'], ['New', '/new']].map(([label, href]) => ({ label, href, on: pathname === href }));
  }
  return null;
}

const OPEN_MENU = 'anyfreebook:menu';
export const onOpenMenu = (fn: () => void) => { window.addEventListener(OPEN_MENU, fn); return () => window.removeEventListener(OPEN_MENU, fn); };

type Item = [string, string, IconName];
/** One plain list. Books are on the Library tab and classes on Home, so they are not repeated here. */
function menuItems(creator: boolean): Item[] {
  return [
    ['/cbt', 'CBT', 'check'], ['/study-plan', 'Study plan', 'clock'], ['/ai', 'AI tutor', 'sparkles'], ['/rewards', 'Rewards', 'star'],
    ['/institutions/join-class', 'Join with a code', 'link'],
    // creators run classes and institutions from the Studio; everyone else still needs a way to reach their school
    creator ? ['/creators/dashboard', 'Creator Studio', 'send'] : ['/institutions', 'My school', 'folder'],
    ['/settings', 'Settings', 'gear'], ['/settings?tab=links', 'Help and links', 'info'],
  ];
}

/** The "Menu" sheet: who you are, then one list, over about half the screen. */
export function MobileMenuSheet({ open, onClose, isDark, onToggleTheme }: { open: boolean; onClose: () => void; isDark: boolean; onToggleTheme: () => void }) {
  const pathname = usePathname();
  const views = pageViews(pathname);
  const { user, profile } = useAuth();
  const isAdmin = useIsAdmin();
  const name = profile?.display_name || user?.email?.split('@')[0] || '';
  const creator = !!profile?.is_creator;
  const item = 'flex min-h-[48px] items-center gap-3.5 text-[15px] font-semibold text-[var(--text)] active:opacity-60';
  return (
    <Sheet open={open} onClose={onClose} title="Menu" half>
      <Link prefetch={false} href={user ? '/profile' : '/login'} onClick={onClose} className="mb-1 flex min-w-0 items-center gap-3 py-1">
        <span className="accent-gradient flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-base font-bold">{(name || 'A')[0].toUpperCase()}</span>
        <span className="min-w-0">
          <span className="block truncate text-base font-bold text-[var(--text)]">{user ? name : 'Sign in'}</span>
          <span className="block truncate text-xs text-[var(--text-muted)]">{user ? 'View your profile' : 'Save books, chat and join classes'}</span>
        </span>
      </Link>

      {views && (
        <nav aria-label="Views on this page" className="grid grid-cols-3 gap-1 p-1 mb-2 rounded-2xl bg-[var(--bg-secondary)]">
          {views.map(v => <Link prefetch={false} key={v.href} href={v.href} onClick={onClose} aria-current={v.on ? 'page' : undefined} className={`flex items-center justify-center min-h-[40px] rounded-xl text-sm font-semibold ${v.on ? 'bg-[var(--surface)] text-[var(--text)]' : 'text-[var(--text-muted)]'}`}>{v.label}</Link>)}
        </nav>
      )}

      <nav aria-label="Menu">
        <GetAppLink onClick={onClose} className={item}><span className="text-[#b8933f]"><Icon name="download" size={21} /></span>Get the app</GetAppLink>
        {isAdmin && <Link prefetch={false} href="/admin" onClick={onClose} className={item}><span className="text-[#b8933f]"><Icon name="chart" size={21} /></span>Admin dashboard</Link>}
        {menuItems(creator).map(([href, label, icon]) => (
          <Link prefetch={false} key={href} href={href} onClick={onClose} className={item}>
            <span className="text-[#b8933f]"><Icon name={icon} size={21} /></span>{label}
          </Link>
        ))}
        {!creator && (
          <Link prefetch={false} href="/creators" onClick={onClose} className={item}>
            <span className="text-[#b8933f]"><Icon name="send" size={21} /></span>Become a creator
          </Link>
        )}
      </nav>

      <div className="flex items-center justify-between gap-3 mt-3">
        <LanguageSwitcher compact />
        <button onClick={onToggleTheme} className="min-h-[44px] px-4 rounded-full bg-[var(--bg-secondary)] text-sm font-semibold text-[var(--text)] active:scale-95 transition-transform">
          {isDark ? '☀️ Light mode' : '🌙 Dark mode'}
        </button>
      </div>
    </Sheet>
  );
}

/** What the + button makes. Publishing and teaching are only offered to creators. */
function CreateSheet({ open, onClose, creator }: { open: boolean; onClose: () => void; creator: boolean }) {
  // posting, publishing and teaching are for approved creators; the database enforces it
  const items: [string, string, string, IconName][] = [
    ...(creator ? [['/feed/new', 'Write a post', 'Text, picture, video or file', 'edit'] as [string, string, string, IconName]] : []),
    ...(CHAT_ENABLED ? [['/messages', 'New group', 'Start a study group in Chat', 'users'] as [string, string, string, IconName]] : []),
    ...(creator
      ? [['/classrooms/new', 'Start a class', 'Teach live', 'video'], ['/creators/dashboard', 'Publish a book', 'From your Creator Studio', 'book']] as [string, string, string, IconName][]
      : [['/creators', 'Become a creator', 'Publish books and teach. Needs approval.', 'send'] as [string, string, string, IconName]]),
  ];
  return (
    <Sheet open={open} onClose={onClose} title="Create" half>
      {items.map(([href, label, about, icon]) => (
        <Link prefetch={false} key={href} href={href} onClick={onClose} className="flex min-h-[56px] items-center gap-3.5 active:opacity-60">
          <span className="text-[#b8933f]"><Icon name={icon} size={22} /></span>
          <span>
            <span className="block text-[15px] font-bold text-[var(--text)]">{label}</span>
            <span className="block text-[12px] text-[var(--text-muted)]">{about}</span>
          </span>
        </Link>
      ))}
    </Sheet>
  );
}

/** Pages that bring their own bottom bar. */
export const hasOwnBottomBar = (pathname: string | null) =>
  !!pathname && (pathname.startsWith('/admin') || pathname.startsWith('/messages') || /^\/institutions\/(courses\/|[^/]+\/dashboard)/.test(pathname));

const TabIcon = ({ d }: { d: string }) => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>
);

/** Phone bottom bar: Home, Library, Create, Chat, Menu. Quiet, flat, one accent colour. */
export function MobileBottomNav() {
  const chat = useChatUnread();
  const pathname = usePathname();
  const { user, profile } = useAuth();
  const [creating, setCreating] = useState(false);
  const closeCreate = useCallback(() => setCreating(false), []);

  const isActive = (href: string) => {
    if (href === '/feed' && pathname === '/feed/new') return false;
    return pathname === href || !!pathname?.startsWith(href + '/');
  };
  const tabClass = (active: boolean) =>
    `relative flex flex-col items-center justify-center gap-1 flex-1 h-full text-[11px] font-medium transition-colors ${active ? 'text-[var(--primary)]' : 'text-[var(--text-muted)]'}`;
  const tab = (href: string, label: string, d: string, on = isActive(href), badge?: ReactNode) => (
    <Link href={href} aria-current={on ? 'page' : undefined} className={tabClass(on)}>
      <TabIcon d={d} />{badge}<span>{label}</span>
    </Link>
  );

  if (hasOwnBottomBar(pathname)) return null;

  return (
    <>
      <nav aria-label="Main" className="md:hidden fixed bottom-0 left-0 right-0 z-50 bg-[var(--surface)] border-t border-[var(--border-subtle)] safe-area-bottom">
        <div className="flex items-stretch h-16">
          {tab('/feed', 'Home', 'M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z', isActive('/feed') || pathname === '/')}
          {tab('/library', 'Library', 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z')}
          {user ? (
            <button type="button" onClick={() => setCreating(true)} aria-haspopup="dialog" aria-label="Create" className={tabClass(false)}>
              <span className="accent-gradient flex h-10 w-10 items-center justify-center rounded-full"><TabIcon d="M12 5v14M5 12h14" /></span>
            </button>
          ) : (
            tab('/login', 'Sign in', 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z')
          )}
          {CHAT_ENABLED
            ? tab('/messages', 'Chat', 'M21 11.5a8.5 8.5 0 0 1-12.6 7.4L3 21l2.1-5.4A8.5 8.5 0 1 1 21 11.5z', isActive('/messages'),
                <><Badge count={totalUnread(chat)} className="absolute top-1.5 left-1/2 ml-1" />{totalUnread(chat) > 0 && <span className="sr-only">{unreadLabel(chat)}</span>}</>)
            : tab('/classrooms', 'Live', 'M23 7l-7 5 7 5V7zM1 5h13a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H1a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z')}
          <button type="button" onClick={() => window.dispatchEvent(new Event(OPEN_MENU))} aria-haspopup="dialog" className={tabClass(false)}>
            <TabIcon d="M4 6h16M4 12h16M4 18h16" />
            <span>Menu</span>
          </button>
        </div>
      </nav>
      <CreateSheet open={creating} onClose={closeCreate} creator={!!profile?.is_creator} />
    </>
  );
}
