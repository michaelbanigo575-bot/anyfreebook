'use client';

import { useEffect, useRef, useState } from 'react';
import { FocusPopup } from '@/components/ShareSheet';
import { shownText } from '@/lib/chat/stickers';

export const QUICK = ['❤️', '😂', '🔥', '👏', '😮', '🙏'] as const;
type Reaction = { emoji: string; total: number; mine: boolean };

/** Tap opens options, double-tap sends a heart, swipe right replies. Keyboard users press Enter for options. */
export function useBubbleGestures(on: { tap: () => void; double: () => void; swipe: () => void }) {
  const start = useRef<{ x: number; y: number } | null>(null);
  const moved = useRef(false);
  const far = useRef(0);
  const lastTap = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [dx, setDx] = useState(0);
  const reset = () => { start.current = null; far.current = 0; setDx(0); };
  return {
    style: dx ? { transform: `translateX(${dx}px)`, transition: 'none' } : undefined,
    dx,
    handlers: {
      onPointerDown: (e: React.PointerEvent) => { start.current = { x: e.clientX, y: e.clientY }; moved.current = false; far.current = 0; },
      onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
        if (!start.current) return;
        const x = e.clientX - start.current.x, y = Math.abs(e.clientY - start.current.y);
        if (Math.abs(x) > 10 || y > 10) moved.current = true;
        if (far.current || (x > 8 && x > y * 1.4)) {
          // keep hearing the finger even after it slides off the bubble
          if (!far.current) e.currentTarget.setPointerCapture(e.pointerId);
          far.current = Math.max(1, Math.min(x, 80));
          setDx(far.current);
        }
      },
      onPointerUp: () => {
        if (!start.current) return;
        const was = far.current;
        reset();
        if (was > 55) { navigator.vibrate?.(10); on.swipe(); return; }
        if (moved.current) return;
        const now = Date.now();
        if (now - lastTap.current < 280) {
          if (timer.current) clearTimeout(timer.current);
          lastTap.current = 0; navigator.vibrate?.(12); on.double(); return;
        }
        lastTap.current = now;
        timer.current = setTimeout(on.tap, 280);
      },
      onPointerCancel: reset,
      onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); on.tap(); } },
    },
  };
}

export function ReactionPills({ reactions, mine, onToggle }: { reactions?: Reaction[]; mine: boolean; onToggle: (r: Reaction) => void }) {
  if (!reactions?.length) return null;
  return (
    <div className={`-mt-2 mb-1 flex gap-1 ${mine ? 'justify-end pr-2' : 'pl-2'} relative z-[1]`}>
      {reactions.map(r => (
        <button key={r.emoji} type="button" onClick={() => onToggle(r)} aria-pressed={r.mine}
          aria-label={`${r.emoji} ${r.total}${r.mine ? ', yours. Remove' : ''}`}
          className={`react-pill min-h-[32px] min-w-[36px] rounded-full border px-2 text-[14px] ${r.mine ? 'border-[var(--primary)] bg-[var(--primary-light)]' : 'border-[var(--border-subtle)] bg-[var(--surface)]'} text-[var(--text)]`}>
          {r.emoji}{r.total > 1 ? ` ${r.total}` : ''}
        </button>
      ))}
    </div>
  );
}

export function MessageSheet({ preview, canReact, canEdit, canDelete, onReact, onReply, onCopy, onEdit, onDelete, onClose }: {
  preview: string; canReact: boolean; canEdit: boolean; canDelete: boolean;
  onReact: (emoji: string) => void; onReply: () => void; onCopy: () => void; onEdit: () => void; onDelete: () => void; onClose: () => void;
}) {
  const row = 'flex w-full min-h-[48px] items-center gap-3 rounded-xl px-3 text-left text-[15px] text-[var(--text)] hover:bg-[var(--surface-hover)]';
  return (
    <FocusPopup label="Message options" onClose={onClose}>
      <p className="mb-3 line-clamp-3 rounded-xl bg-[var(--bg-secondary)] px-3 py-2 text-sm text-[var(--text-secondary)]">{preview}</p>
      {canReact && (
        <div className="sheet-pop mb-3 flex justify-between rounded-full border border-[var(--border-subtle)] bg-[var(--surface)] px-2 py-1">
          {QUICK.map(e => (
            <button key={e} type="button" onClick={() => onReact(e)} aria-label={`React ${e}`} className="react-pick h-11 w-11 text-2xl">{e}</button>
          ))}
        </div>
      )}
      <button type="button" onClick={onReply} className={row}><span aria-hidden>↩</span>Reply</button>
      <button type="button" onClick={onCopy} className={row}><span aria-hidden>⧉</span>Copy</button>
      {canEdit && <button type="button" onClick={onEdit} className={row}><span aria-hidden>✎</span>Edit</button>}
      {canDelete && <button type="button" onClick={onDelete} className={`${row} text-red-600`}><span aria-hidden>🗑</span>Delete</button>}
    </FocusPopup>
  );
}

const URL_RE = /\bhttps?:\/\/[^\s<>"')\]]+/i;
const previews = new Map<string, Promise<LinkInfo | null>>();
type LinkInfo = { url: string; site: string; title: string; text: string; image: string | null };

/** The first web address in a message, or null. */
export const firstLink = (body: string) => body.match(URL_RE)?.[0]?.replace(/[.,!?;:]+$/, '') || null;

/** A preview card under a message with a link. The site's name is always shown, so nobody is fooled about where it goes. */
export function LinkCard({ body, mine }: { body: string; mine: boolean }) {
  const link = firstLink(body);
  const [info, setInfo] = useState<LinkInfo | null>(null);
  useEffect(() => {
    if (!link) return;
    let alive = true;
    if (!previews.has(link)) previews.set(link, fetch(`/api/link-preview?url=${encodeURIComponent(link)}`).then(r => r.json()).then(j => j.preview ?? null).catch(() => null));
    void previews.get(link)!.then(p => { if (alive) setInfo(p); });
    return () => { alive = false; };
  }, [link]);
  if (!link || !info) return null;
  return (
    <a href={info.url} target="_blank" rel="noopener noreferrer nofollow ugc" onPointerDown={e => e.stopPropagation()} onPointerUp={e => e.stopPropagation()}
      onKeyDown={e => e.stopPropagation()} aria-label={`${info.title}, opens ${info.site} in a new tab`}
      className={`media-tile mt-1 block max-w-[260px] overflow-hidden rounded-xl border-l-[3px] text-left ${mine ? 'border-white/80 bg-white/15' : 'border-[var(--primary)] bg-[var(--bg-secondary)]'}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {info.image && <img src={info.image} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-32 w-full object-cover" onError={e => { e.currentTarget.style.display = 'none'; }} />}
      <span className="block px-2.5 py-2">
        <span className={`block text-[11px] font-semibold uppercase tracking-wide ${mine ? 'text-white/80' : 'text-[var(--primary)]'}`}>{info.site}</span>
        <span className="block text-sm font-semibold leading-snug line-clamp-2">{info.title}</span>
        {info.text && <span className="mt-0.5 block text-xs leading-snug opacity-80 line-clamp-2">{info.text}</span>}
      </span>
    </a>
  );
}

/**
 * Find words in the loaded messages of a chat. Up and down step through the matches, newest first;
 * the matching bubble is scrolled to and flashes.
 */
export function ChatSearch({ items, prefix, onClose }: { items: { id: number; body: string }[]; prefix: string; onClose: () => void }) {
  const [q, setQ] = useState('');
  const [at, setAt] = useState(0);
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => { box.current?.focus(); }, []);
  const needle = q.trim().toLowerCase();
  const hits = needle.length < 2 ? [] : items.filter(m => shownText(m.body).toLowerCase().includes(needle)).map(m => m.id).reverse();
  useEffect(() => {
    document.querySelectorAll('.search-hit').forEach(el => el.classList.remove('search-hit'));
    const id = hits[at];
    if (id == null) return;
    const el = document.getElementById(`${prefix}${id}`);
    if (!el) return;
    el.classList.add('search-hit');
    el.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
  }, [needle, at, hits.length]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => document.querySelectorAll('.search-hit').forEach(el => el.classList.remove('search-hit')), []);
  const step = (d: number) => hits.length && setAt(a => (a + d + hits.length) % hits.length);
  const btn = 'flex h-10 w-10 items-center justify-center rounded-full text-lg text-[var(--text)] hover:bg-[var(--surface-hover)] disabled:opacity-30';
  return (
    <div className="sheet-pop flex items-center gap-1 border-b border-[var(--border-subtle)] bg-[var(--surface)] px-2 py-1.5" role="search">
      <input ref={box} type="search" value={q} onChange={e => { setQ(e.target.value); setAt(0); }} placeholder="Search this chat" aria-label="Search this chat"
        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); step(e.shiftKey ? -1 : 1); } if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); onClose(); } }}
        className="min-w-0 flex-1 rounded-full bg-[var(--bg-secondary)] px-4 py-2 text-[15px] text-[var(--text)] outline-none" />
      <span className="min-w-[52px] text-center text-xs tabular-nums text-[var(--text-muted)]" aria-live="polite">{needle.length < 2 ? '' : hits.length ? `${at + 1} of ${hits.length}` : 'None'}</span>
      <button type="button" className={btn} disabled={!hits.length} onClick={() => step(1)} aria-label="Older match">↑</button>
      <button type="button" className={btn} disabled={!hits.length} onClick={() => step(-1)} aria-label="Newer match">↓</button>
      <button type="button" className={btn} onClick={onClose} aria-label="Close search">✕</button>
    </div>
  );
}
