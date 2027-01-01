'use client';

import { Suspense } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';

const TABS = [['discover', 'Discover', '/'], ['community', 'Community', '/feed?tab=community'], ['foryou', 'For you', '/feed'], ['learn', 'Learn', '/feed?tab=learn'], ['following', 'Following', '/feed?tab=following'], ['live', 'Live', '/feed?tab=live']] as const;

/** The six home views in one row: on phones only on the home pages, on computers everywhere. */
export function HomeTabs() {
  return <Suspense fallback={<Row on="" />}><Current /></Suspense>;
}

function Current() {
  const pathname = usePathname();
  const tab = useSearchParams().get('tab');
  const on = pathname === '/' ? 'discover' : pathname === '/feed' ? (tab === 'following' || tab === 'live' || tab === 'community' || tab === 'learn' ? tab : 'foryou') : '';
  return <Row on={on} />;
}

function Row({ on }: { on: string }) {
  const pathname = usePathname();
  const home = pathname === '/' || pathname === '/feed';
  return (
    <nav aria-label="Home views" className={`${home ? 'flex' : 'hidden lg:flex'} mx-auto w-full overflow-x-auto no-scrollbar lg:max-w-xl lg:pb-2`}>
      {TABS.map(([id, label, href]) => (
        <Link prefetch={false} key={id} href={href} aria-current={on === id ? 'page' : undefined}
          className={`relative flex h-10 flex-auto shrink-0 items-center justify-center whitespace-nowrap px-1 text-[12px] min-[400px]:px-1.5 min-[400px]:text-[13px] sm:text-sm ${on === id ? 'font-bold text-[var(--text)]' : 'font-medium text-[var(--text-muted)] hover:text-[var(--text)]'}`}>
          {label}
          {on === id && <span className="tab-ind accent-gradient absolute bottom-0.5 h-[3px] w-7 rounded-full" />}
        </Link>
      ))}
    </nav>
  );
}
