'use client';

import { Suspense, createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { useSearchParams } from 'next/navigation';
import dynamic from 'next/dynamic';

type Active = { id: string; video: boolean; title: string };
const KEY = 'afb_call';
const Ctx = createContext<{ active: Active | null; open: (a: Active) => void; ended: number }>({ active: null, open: () => {}, ended: 0 });
export const useCallHost = () => useContext(Ctx);

/** Opens a call from a "tap to answer" notification link (?answer=<call id>). */
function AnswerFromLink({ open }: { open: (a: Active) => void }) {
  const params = useSearchParams();
  const id = params.get('answer');
  useEffect(() => {
    if (id && /^[0-9a-f-]{36}$/i.test(id)) {
      open({ id, video: params.get('video') === '1', title: 'Call' });
      const u = new URL(window.location.href); u.searchParams.delete('answer'); u.searchParams.delete('video');
      window.history.replaceState(null, '', u.pathname + u.search);
    }
  }, [id, params, open]);
  return null;
}

/**
 * One call for the whole app. It lives above the pages, so moving around the site keeps the call going
 * (as a small bubble), and a refresh puts you straight back in, because the call is remembered for this tab.
 * Only the red button ends it.
 */
// The call screen and everything behind it is kept out of every page's download; it is fetched
// quietly once a signed-in page has settled, so it is ready before anyone taps Call.
const loadCallScreen = () => import('@/components/chat/CallScreen');
const CallScreen = dynamic(() => loadCallScreen().then(m => m.CallScreen), {
  ssr: false,
  loading: () => <div role="status" className="fixed inset-0 z-[100] flex items-center justify-center bg-black text-sm text-white">Connecting…</div>,
});

export function CallHost({ children }: { children: ReactNode }) {
  useEffect(() => { const t = setTimeout(() => void loadCallScreen(), 3000); return () => clearTimeout(t); }, []);
  const [active, setActive] = useState<Active | null>(null);
  const [ended, setEnded] = useState(0);

  useEffect(() => {
    try { const a = JSON.parse(sessionStorage.getItem(KEY) || 'null'); if (a?.id) setActive(a); } catch { /* nothing saved */ }
  }, []);

  const open = useCallback((a: Active) => {
    setActive(a);
    try { sessionStorage.setItem(KEY, JSON.stringify(a)); } catch { /* private mode */ }
  }, []);
  const close = useCallback(() => {
    setActive(null); setEnded(n => n + 1);
    try { sessionStorage.removeItem(KEY); } catch { /* private mode */ }
  }, []);

  return (
    <Ctx.Provider value={{ active, open, ended }}>
      {children}
      <AnswerFromLinkSafe open={open} />
      {active && <CallScreen key={active.id} callId={active.id} video={active.video} title={active.title} onClose={close} />}
    </Ctx.Provider>
  );
}

function AnswerFromLinkSafe({ open }: { open: (a: Active) => void }) {
  return <Suspense fallback={null}><AnswerFromLink open={open} /></Suspense>;
}
