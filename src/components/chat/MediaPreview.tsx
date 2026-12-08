'use client';

import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { Icon } from '@/components/icons';

// the PDF reader is only loaded when someone actually opens a preview
const DocumentReader = dynamic(() => import('@/components/DocumentReader').then(m => m.DocumentReader), {
  ssr: false,
  loading: () => <p className="p-6 text-center text-sm text-[var(--text-muted)]" role="status">Opening…</p>,
});

/**
 * A shared picture or PDF opened over the chat, so nobody is thrown out to another tab.
 * PDFs open in the ANYFREEBOOK Reader (swipe, full screen, notes). Esc or the close button comes back to the chat.
 */
export function PreviewModal({ title, url, kind, onClose }: { title: string; url: string; kind: 'image' | 'pdf'; onClose: () => void }) {
  const close = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    close.current?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    document.addEventListener('keydown', key);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', key); document.body.style.overflow = overflow; before?.focus?.(); };
  }, [onClose]);

  const btn = 'flex h-11 min-w-[44px] items-center justify-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-[var(--text)] hover:bg-[var(--surface-hover)]';
  return (
    <div role="dialog" aria-modal="true" aria-label={`Preview of ${title}`} className="fixed inset-0 z-[90] flex flex-col bg-[var(--bg)]" style={{ height: '100dvh' }}>
      <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3">
        <p className="min-w-0 flex-1 truncate py-3 text-sm font-bold text-[var(--text)]">{title}</p>
        <a href={url} target="_blank" rel="noopener noreferrer" className={btn} aria-label="Open in a new tab"><Icon name="external" size={18} /><span className="hidden sm:inline">New tab</span></a>
        <button ref={close} type="button" onClick={onClose} className={btn} aria-label="Close preview"><Icon name="close" size={20} /></button>
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        {kind === 'image' ? (
          <div className="flex min-h-full items-center justify-center bg-black/90 p-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={url} alt={title} className="max-h-[calc(100dvh-80px)] max-w-full object-contain" />
          </div>
        ) : (
          <div className="p-2"><DocumentReader url={url} title={title} mode="pdf" height="calc(100dvh - 96px)" /></div>
        )}
      </div>
    </div>
  );
}

/**
 * A photo or video opened full screen, Instagram-style: black backdrop, grows in from the chat,
 * pinch or double-tap to zoom a photo, drag down to close. Save and share sit at the bottom.
 */
export function MediaViewer({ title, url, kind, onClose }: { title: string; url: string; kind: 'image' | 'video'; onClose: () => void }) {
  const close = useRef<HTMLButtonElement>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [drag, setDrag] = useState(0);
  const touch = useRef<{ x: number; y: number; d: number; z: number; px: number; py: number } | null>(null);
  const lastTap = useRef(0);
  const [touching, setTouching] = useState(false);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    close.current?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    document.addEventListener('keydown', key);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', key); document.body.style.overflow = overflow; before?.focus?.(); };
  }, [onClose]);

  const dist = (t: React.TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  const onStart = (e: React.TouchEvent) => {
    const t = e.touches;
    setTouching(true);
    touch.current = { x: t[0].clientX, y: t[0].clientY, d: t.length > 1 ? dist(t) : 0, z: zoom, px: pan.x, py: pan.y };
  };
  const onMove = (e: React.TouchEvent) => {
    const s = touch.current; if (!s) return;
    const t = e.touches;
    if (t.length > 1 && s.d && kind === 'image') { setZoom(Math.min(4, Math.max(1, s.z * dist(t) / s.d))); return; }
    const dx = t[0].clientX - s.x, dy = t[0].clientY - s.y;
    if (zoom > 1) setPan({ x: s.px + dx, y: s.py + dy });
    else if (dy > 0) setDrag(dy);
  };
  const onEnd = () => {
    touch.current = null; setTouching(false);
    if (drag > 120) { onClose(); return; }
    setDrag(0);
    if (zoom <= 1.02) { setZoom(1); setPan({ x: 0, y: 0 }); }
  };
  const onTap = () => {
    if (kind !== 'image') return;
    const now = Date.now();
    if (now - lastTap.current < 300) { if (zoom > 1) { setZoom(1); setPan({ x: 0, y: 0 }); } else setZoom(2.5); lastTap.current = 0; }
    else lastTap.current = now;
  };
  const share = async () => {
    try {
      const blob = await (await fetch(url)).blob();
      const file = new File([blob], title, { type: blob.type });
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title });
      else window.open(url, '_blank', 'noopener');
    } catch { /* they closed the share sheet */ }
  };

  const fade = Math.max(0.35, 1 - drag / 400);
  const btn = 'flex h-11 w-11 items-center justify-center rounded-full text-white hover:bg-white/15';
  return (
    <div role="dialog" aria-modal="true" aria-label={title} className="viewer-in fixed inset-0 z-[90] flex flex-col text-white"
      style={{ height: '100dvh', background: `rgba(0,0,0,${fade})` }}>
      <div className="flex items-center gap-2 px-2 pt-[env(safe-area-inset-top)]" style={{ opacity: drag ? 0 : 1 }}>
        <button ref={close} type="button" onClick={onClose} className={btn} aria-label="Close"><Icon name="close" size={22} /></button>
        <p className="min-w-0 flex-1 truncate text-sm font-semibold">{title}</p>
      </div>
      <div className="flex min-h-0 flex-1 touch-none items-center justify-center overflow-hidden"
        onTouchStart={onStart} onTouchMove={onMove} onTouchEnd={onEnd} onClick={onTap}>
        <div style={{ transform: `translate(${pan.x}px, ${pan.y + drag}px) scale(${zoom * (1 - drag / 1500)})`, transition: touching ? 'none' : 'transform .25s cubic-bezier(.2,1,.3,1)' }}>
          {kind === 'image'
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={url} alt={title} draggable={false} className="max-h-[calc(100dvh-140px)] max-w-[100vw] select-none object-contain" />
            // eslint-disable-next-line jsx-a11y/media-has-caption
            : <video src={url} controls autoPlay playsInline className="max-h-[calc(100dvh-140px)] max-w-[100vw]" />}
        </div>
      </div>
      <div className="flex justify-center gap-6 pb-[calc(12px+env(safe-area-inset-bottom))] pt-2" style={{ opacity: drag ? 0 : 1 }}>
        <a href={url} download={title} className={btn} aria-label="Save"><Icon name="download" size={22} /></a>
        <button type="button" onClick={() => void share()} className={btn} aria-label="Share"><Icon name="share" size={22} /></button>
      </div>
    </div>
  );
}
