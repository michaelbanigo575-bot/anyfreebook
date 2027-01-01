'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { createClient } from '@/lib/supabase/client';
import { CHAT_ENABLED } from '@/lib/chat/types';

const NAV = [
  { href: '/admin', label: 'Home', icon: 'M3 11 12 4l9 7v9H3z' },
  { href: '/admin/people', label: 'People', icon: 'M9 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M17 5a3 3 0 0 1 0 6M22 20a6 6 0 0 0-4-5' },
  { href: '/admin/creators', label: 'Creators', icon: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 20c0-4 4-6 8-6s8 2 8 6' },
  { href: '/admin/institutions', label: 'Schools', icon: 'M3 10 12 5l9 5-9 5zM7 13v5c3 2 7 2 10 0v-5' },
  { href: '/admin/money', label: 'Money', icon: 'M3 7h18v10H3zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z' },
  { href: '/admin/ads', label: 'Ads', icon: 'M3 10v4l13 5V5zM19 9v6' },
  ...(CHAT_ENABLED ? [{ href: '/admin/safety', label: 'Safety', icon: 'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z' }] : []),
  { href: '/admin/system', label: 'System', icon: 'M3 12h4l3-8 4 16 3-8h4' },
];

/** Sidebar on wide screens, bottom bar on phones. */
export function AdminShell({ email, openReports, children }: { email: string; openReports: number; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const title = NAV.find(i => i.href === pathname)?.label || (pathname === '/admin/reddit' ? 'Reddit' : 'Admin');

  const signOut = async () => {
    await fetch('/api/admin/code', { method: 'DELETE' }).catch(() => {});
    await createClient().auth.signOut();
    router.push('/');
    router.refresh();
  };
  const small = 'min-h-[36px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text)] disabled:opacity-50';

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <nav aria-label="Admin" className="fixed inset-x-0 bottom-0 z-40 flex justify-around border-t border-[var(--border)] bg-[var(--surface)] pb-[env(safe-area-inset-bottom)] md:inset-y-0 md:right-auto md:w-52 md:flex-col md:justify-start md:gap-0.5 md:border-r md:border-t-0 md:p-3">
        <div className="hidden px-3 pb-4 pt-1 text-sm font-semibold md:block">AnyFreeBook admin</div>
        {NAV.map(i => {
          const on = pathname === i.href;
          return (
            <Link key={i.href} href={i.href} aria-current={on ? 'page' : undefined}
              className={`relative flex min-h-[56px] flex-1 flex-col items-center justify-center gap-0.5 rounded-lg text-[11px] md:min-h-[40px] md:flex-none md:flex-row md:justify-start md:gap-3 md:px-3 md:text-sm ${on ? 'font-semibold md:bg-[var(--primary-light)]' : ''}`}>
              <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={on ? 'text-[var(--primary)]' : ''}><path d={i.icon} /></svg>
              {i.label}
              {i.href === '/admin/safety' && openReports > 0 && (
                <span className="absolute right-3 top-1 rounded-full bg-[var(--danger)] px-1.5 text-[11px] text-white md:static md:ml-auto">{openReports}</span>
              )}
            </Link>
          );
        })}
        <div className="mt-auto hidden space-y-2 border-t border-[var(--border)] pt-3 md:block">
          <div className="truncate px-3 text-xs text-[var(--text-muted)]" title={email}>{email}</div>
          <Link href="/" className="block px-3 text-xs text-[var(--text-muted)]">← Back to site</Link>
          <button type="button" onClick={signOut} className="px-3 text-xs text-[var(--text-muted)]">Sign out</button>
        </div>
      </nav>

      <div className="md:pl-52">
        <header className="mx-auto flex max-w-[1100px] items-center gap-2 px-4 pt-4 md:px-6">
          <h1 className="flex-1 text-[22px] font-semibold">{title}</h1>
          <Link href="/" className={`${small} flex items-center md:hidden`}>Site</Link>
          <button type="button" disabled={pending} onClick={() => startTransition(() => router.refresh())} className={small}>
            {pending ? 'Refreshing…' : 'Refresh'}
          </button>
        </header>
        <main className="mx-auto max-w-[1100px] space-y-3 px-4 pb-24 pt-4 md:px-6 md:pb-8">{children}</main>
      </div>
    </div>
  );
}
