'use client';

import { useEffect, useRef } from 'react';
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
