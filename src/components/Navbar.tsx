'use client';

import { GetAppLink } from '@/components/GetAppLink';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { SearchBar } from './SearchBar';
import { useAuth } from './AuthProvider';
import { NotificationsBell, useNotifications } from './NotificationsBell';
import { CategoryMenu } from './CategoryMenu';
import { LanguageSwitcher } from './LanguageSwitcher';
import { useTheme } from './ThemeProvider';
import { MoreMenu, AccountMenu } from './NavMenus';
import { MobileMenuSheet, MobileBottomNav, hasOwnBottomBar, onOpenMenu } from './MobileNav';
import { AskNotify } from './AskNotify';
import { BackButton } from './BackButton';
import { LogoFestive } from './festive/FestiveTouches';
import BookLogo from './BookLogo';

import { Badge, totalUnread, useChatUnread } from '@/components/chat/Unread';
import { useSection } from './SectionSwitch';
import { HomeTabs } from './HomeTabs';
import { CHAT_ENABLED } from '@/lib/chat/types';
import { ChatUnreadProvider } from '@/components/chat/Unread';
import { HeaderMessages } from '@/components/chat/HeaderMessages';

export function Navbar() {
  const pathname = usePathname();
  const { user, profile } = useAuth();
  const section = useSection();
  const notices = useNotifications();
  useEffect(() => onOpenMenu(() => setMobileMenuOpen(true)), []);
  // one red count on Menu for everything still unread
  const waiting = notices.unread + totalUnread(useChatUnread());
  const [scrolled, setScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { isDark, setTheme, isCustom } = useTheme();

  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 20);
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const toggleTheme = () => {
    // A custom gradient has no light/dark pair — fall back to the light theme.
    if (isCustom) {
      setTheme('light');
      return;
    }
    setTheme(isDark ? 'light' : 'dark');
  };

  if (pathname?.startsWith('/admin')) return null;

  // Desktop shows the section's main links; everything else lives under "More"
  const primaryLinks = section === 'community'
    ? [{ label: 'Feed', href: '/feed' }, { label: 'Classes', href: '/classrooms' }, { label: 'Institutions', href: '/institutions' }, { label: 'Publish & Earn', href: '/creators' }]
    : [{ label: 'Explore', href: '/explore' }, { label: 'Audiobooks', href: '/audiobooks' }];
  const moreLinks = [
    { label: '✨ ANYFREEBOOK AI', href: '/ai' },
    ...(section === 'community' ? [{ label: 'Find authors', href: '/creators/discover' }] : []),
    ...(CHAT_ENABLED ? [{ label: 'Messages', href: '/messages' }] : []),
    { label: 'My library', href: '/library' },
    { label: 'Study Plan', href: '/study-plan' },
    { label: 'CBT practice', href: '/cbt' },
    { label: 'Rewards', href: '/rewards' },
  ];

  return (
    <ChatUnreadProvider>
      <header
        className={`ocean-header 
          fixed top-0 left-0 right-0 z-50 transition-all duration-300
          ${scrolled
            ? 'glass shadow-md border-b border-[var(--border-subtle)]'
            : 'bg-transparent'
          }
        `}
      >
        <div className="content-wrapper">
          <div className="flex items-center justify-between h-14 md:h-16">
            {/* Logo */}
            <div className="flex items-center gap-1">
            <BackButton compact />
            <Link prefetch={false} href="/" className="flex items-center gap-2 flex-shrink-0">
              <div className="relative w-8 h-8">
                <BookLogo size={32} detail="mark" />
                <LogoFestive />
              </div>
              <span className="font-display font-bold text-lg tracking-tight text-[var(--text)]">
                ANY<span className="gradient-text">FREE</span>BOOK
              </span>
            </Link>
            </div>

            {/* Desktop nav links */}
            <nav className="hidden lg:flex items-center gap-0.5 xl:gap-1">
              {primaryLinks.map(link => {
                const active = pathname === link.href || pathname?.startsWith(link.href +'/');
                return (
                  <Link prefetch={false}
                    key={link.href}
                    href={link.href}
                    aria-current={active ? 'page' : undefined}
                    className={`px-2.5 xl:px-3 py-2 text-sm font-medium whitespace-nowrap rounded-lg transition-colors ${
                      active
                        ? 'text-[var(--text)] bg-[var(--surface-hover)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text)] hover:bg-[var(--surface-hover)]'
                    }`}
                  >
                    {link.label}
                  </Link>
                );
              })}
              {section === 'discover' && <CategoryMenu />}
              <MoreMenu links={moreLinks} />
            </nav>

            {/* Desktop search + actions */}
            <div className="hidden lg:flex items-center gap-1.5 xl:gap-3 ml-auto">
              <div className="hidden xl:block w-64 2xl:w-72">
                <SearchBar compact />
              </div>
              <Link prefetch={false} href="/search" aria-label="Search" className="xl:hidden p-2 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text)] hover:bg-[var(--surface-hover)] transition-colors">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
              </Link>
              <GetAppLink className="whitespace-nowrap text-sm font-semibold text-[var(--primary)]" />
              <LanguageSwitcher compact />
              <button
                onClick={toggleTheme}
                className="p-2 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text)] hover:bg-[var(--surface-hover)] transition-colors"
                aria-label="Toggle theme"
              >
                {isDark ? (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>
                  </svg>
                ) : (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>
                  </svg>
                )}
              </button>
              <HeaderMessages />
              <NotificationsBell />
              {user ? (
                <AccountMenu />
              ) : (
                <Link prefetch={false}
                  href="/login"
                  className="px-4 py-2 whitespace-nowrap rounded-lg accent-gradient text-sm font-semibold transition-all"
                >
                  Sign In
                </Link>
              )}
            </div>

            {/* Phone / tablet: search and notifications (the AI is in the Menu). The Menu is on the bottom bar (up here where there is none). */}
            <div className="flex lg:hidden items-center gap-0.5 sm:gap-1.5 ml-auto">
              <GetAppLink className="flex h-11 w-9 flex-col items-center justify-center rounded-xl text-[var(--primary)] hover:bg-[var(--surface-hover)]">
                <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 3v12m0 0-5-5m5 5 5-5M5 21h14" /></svg>
                <span className="text-[11px] font-bold leading-tight">App</span>
                <span className="sr-only">Get the app</span>
              </GetAppLink>
              <Link prefetch={false} href="/search" aria-label="Search" className="flex h-11 w-10 items-center justify-center rounded-xl text-[var(--text)] hover:bg-[var(--surface-hover)]">
                <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
              </Link>
              {user && (
                <Link prefetch={false} href="/profile" aria-label="Your profile" className="accent-gradient mr-0.5 hidden rounded-full p-[2px] sm:block">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--surface)] text-sm font-bold text-[var(--text)]">
                    {(profile?.display_name || user.email || '?')[0].toUpperCase()}
                  </span>
                </Link>
              )}
              {user && (
                <Link prefetch={false} href="/inbox" aria-label={notices.unread > 0 ? `Notifications, ${notices.unread} unread` : 'Notifications'} className="relative flex h-11 w-10 items-center justify-center rounded-xl text-[var(--text)] hover:bg-[var(--surface-hover)]">
                  <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0" /></svg>
                  <Badge count={notices.unread} className="absolute -top-0.5 right-0" />
                </Link>
              )}
            </div>
            <button
              onClick={() => setMobileMenuOpen(true)}
              className={`${hasOwnBottomBar(pathname) ? 'flex' : 'hidden md:flex'} lg:hidden relative shrink-0 ml-1 sm:ml-1.5 h-11 px-3 sm:px-3.5 rounded-xl bg-[var(--bg-secondary)] text-sm font-bold text-[var(--text)] items-center gap-1.5`}
              aria-label={waiting > 0 ? `Open menu, ${waiting} unread` : 'Open menu'}
              aria-haspopup="dialog"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d="M4 7h16"/><path d="M4 12h16"/><path d="M4 17h10"/></svg>
              <span className="hidden sm:inline">Menu</span>
              <Badge count={waiting} className="absolute -top-1.5 -right-1.5" />
            </button>
          </div>
          <HomeTabs />
        </div>
      </header>

      <MobileMenuSheet open={mobileMenuOpen} onClose={() => setMobileMenuOpen(false)} isDark={isDark} onToggleTheme={toggleTheme} />
      <MobileBottomNav />
      <AskNotify />

      {/* Spacer for fixed navbar */}
      {/* header row (56/64px); the home tabs add a row on home pages, and on large screens everywhere */}
      <div className={pathname === '/' || pathname === '/feed' ? 'h-24 md:h-[104px] lg:h-28' : 'h-14 md:h-16 lg:h-28'} />
    </ChatUnreadProvider>
  );
}
