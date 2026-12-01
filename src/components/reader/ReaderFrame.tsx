'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

/**
 * The reader's outer shell. In the page it is a card; "Full screen" turns it into a clean
 * page of its own (the browser's full screen where that works, and a full-window view on
 * phones where it doesn't). Back or Esc leaves it. The bars hide in full screen so the book fills the screen.
 */
export interface FrameApi { immersive: boolean; chrome: boolean; toggleChrome: () => void }

export const barBtn = 'inline-flex h-10 min-w-[40px] items-center justify-center rounded-lg px-2 text-sm font-semibold text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] disabled:opacity-40';

export function ReaderFrame({ title, height, top, bottom, overlay, bg, children }: {
  title?: string;
  height: string;
  /** Buttons for the top bar, beside the full-screen button. */
  top?: ReactNode;
  bottom?: ReactNode;
  /** Sheets and toolbars drawn over the page. */
  overlay?: ReactNode;
  bg?: string;
  children: (api: FrameApi) => ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [immersive, setImmersive] = useState(false);
  const [chrome, setChrome] = useState(true);
  const pushed = useRef(false);

  const resized = () => setTimeout(() => window.dispatchEvent(new Event('resize')), 80);

  const enter = useCallback(() => {
    setImmersive(true); setChrome(true);
    try { history.pushState({ afbReader: 1 }, ''); pushed.current = true; } catch { pushed.current = false; }
    box.current?.requestFullscreen?.().catch(() => { /* the full-window view is enough */ });
    resized();
  }, []);
  const leave = useCallback((fromHistory = false) => {
    setImmersive(false);
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    if (pushed.current && !fromHistory) { pushed.current = false; try { history.back(); } catch { /* ignore */ } }
    pushed.current = false;
    resized();
  }, []);

  useEffect(() => {
    if (!immersive) return;
    const onPop = () => leave(true);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') leave(); };
    const onFs = () => { if (!document.fullscreenElement && pushed.current === false) return; };
    window.addEventListener('popstate', onPop);
    window.addEventListener('keydown', onKey);
    document.addEventListener('fullscreenchange', onFs);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('popstate', onPop); window.removeEventListener('keydown', onKey); document.removeEventListener('fullscreenchange', onFs); document.body.style.overflow = prev; };
  }, [immersive, leave]);

  const api: FrameApi = { immersive, chrome: !immersive || chrome, toggleChrome: () => setChrome(c => !c) };
  const showBars = api.chrome;

  return (
    <div
      ref={box}
      className={immersive ? 'fixed inset-0 z-[80] flex flex-col bg-[var(--bg)]' : 'relative flex flex-col overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)]'}
      style={immersive ? { height: '100dvh', margin: 0 } : undefined}
    >
      <div className={`z-10 flex items-center justify-between gap-1 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-2 transition-all duration-200 ${immersive && !showBars ? 'pointer-events-none absolute inset-x-0 top-0 -translate-y-full opacity-0' : immersive ? 'absolute inset-x-0 top-0 shadow-md' : ''}`}>
        <div className="flex min-w-0 items-center gap-1.5">
          {immersive
            ? <button type="button" onClick={() => leave()} className={barBtn} aria-label="Leave full screen">←</button>
            : <span aria-hidden className="pl-1 text-sm">📖</span>}
          <span className="truncate text-xs font-bold text-[var(--text)]">{immersive && title ? title : 'ANYFREEBOOK Reader'}</span>
        </div>
        <div className="flex shrink-0 items-center">
          {top}
          <button type="button" onClick={() => (immersive ? leave() : enter())} className={`${barBtn} gap-1`} aria-label={immersive ? 'Leave full screen' : 'Full screen'} title={immersive ? 'Leave full screen' : 'Full screen'}>
            {immersive ? '✕' : <><span aria-hidden>⛶</span><span className="text-xs">Full screen</span></>}
          </button>
        </div>
      </div>

      <div className={`relative min-h-0 ${immersive ? 'flex-1' : 'flex-none'}`} style={{ height: immersive ? undefined : height, background: bg }}>
        {children(api)}
        {overlay}
      </div>

      {bottom && (
        <div className={`z-10 border-t border-[var(--border-subtle)] bg-[var(--bg-secondary)] transition-all duration-200 ${immersive ? `absolute inset-x-0 bottom-0 shadow-[0_-4px_12px_rgba(0,0,0,.2)] ${showBars ? '' : 'pointer-events-none translate-y-full opacity-0'}` : ''}`} style={immersive ? { paddingBottom: 'env(safe-area-inset-bottom, 0px)' } : undefined}>
          {bottom}
        </div>
      )}
    </div>
  );
}
