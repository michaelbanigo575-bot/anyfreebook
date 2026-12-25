'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/components/AuthProvider';
import { enablePush, needsHomeScreen, pushSupported } from '@/lib/push/client';

const KEY = 'anyfreebook_asked_notify';
const WHERE = /^\/(messages|inbox|classrooms|institutions)/;

/** One quiet request to turn alerts on, where alerts matter. "Not now" is remembered for two weeks. */
export function AskNotify() {
  const { user } = useAuth();
  const pathname = usePathname();
  const [show, setShow] = useState(false);
  const [iphone, setIphone] = useState(false);

  useEffect(() => {
    setShow(false);
    if (!user || !WHERE.test(pathname || '')) return;
    try { if (Date.now() - Number(localStorage.getItem(KEY) || 0) < 14 * 86_400_000) return; } catch { return; }
    const home = needsHomeScreen();
    if (!home && (!pushSupported() || Notification.permission !== 'default')) return;
    setIphone(home);
    const t = setTimeout(() => setShow(true), 4000);
    return () => clearTimeout(t);
  }, [user, pathname]);

  if (!show) return null;
  const later = () => { try { localStorage.setItem(KEY, String(Date.now())); } catch { /* storage blocked */ } setShow(false); };

  return (
    <div role="dialog" aria-label="Turn on notifications" className="sheet-up fixed inset-x-3 bottom-[calc(76px+env(safe-area-inset-bottom))] z-[60] mx-auto max-w-sm rounded-2xl bg-[var(--surface)] p-4 shadow-2xl">
      <p className="text-[17px] font-extrabold text-[var(--text)]">Don&apos;t miss a message</p>
      <p className="mt-1 text-[13px] text-[var(--text-muted)]">
        {iphone ? 'On iPhone, tap Share, then Add to Home Screen, and open ANYFREEBOOK from there to turn alerts on.'
          : 'Get told when someone writes, your class goes live or your school posts.'}
      </p>
      <div className="mt-2 flex gap-7">
        {!iphone && <button type="button" onClick={() => { later(); void enablePush(); }} className="min-h-[44px] text-[15px] font-extrabold text-[#b8933f]">Turn on</button>}
        <button type="button" onClick={later} className="min-h-[44px] text-[15px] font-bold text-[var(--text-muted)]">{iphone ? 'Got it' : 'Not now'}</button>
      </div>
    </div>
  );
}
