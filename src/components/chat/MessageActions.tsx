'use client';

import { useRef, useState } from 'react';
import { FocusPopup } from '@/components/ShareSheet';

export const QUICK = ['❤️', '😂', '🔥', '👏', '😮', '🙏'] as const;
type Reaction = { emoji: string; total: number; mine: boolean };

/** Tap opens options, double-tap sends a heart, swipe right replies. Keyboard users press Enter for options. */
export function useBubbleGestures(on: { tap: () => void; double: () => void; swipe: () => void }) {
  const start = useRef<{ x: number; y: number } | null>(null);
  const lastTap = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [dx, setDx] = useState(0);
  return {
    style: dx ? { transform: `translateX(${dx}px)`, transition: 'none' } : undefined,
    dx,
    handlers: {
      onPointerDown: (e: React.PointerEvent) => { start.current = { x: e.clientX, y: e.clientY }; },
      onPointerMove: (e: React.PointerEvent) => {
        if (!start.current) return;
        const x = e.clientX - start.current.x, y = Math.abs(e.clientY - start.current.y);
        if (x > 6 && y < 30) setDx(Math.min(x, 80));
      },
      onPointerUp: () => {
        const was = dx; start.current = null; setDx(0);
        if (was > 55) { navigator.vibrate?.(10); on.swipe(); return; }
        if (was > 6) return;
        const now = Date.now();
        if (now - lastTap.current < 280) {
          if (timer.current) clearTimeout(timer.current);
          lastTap.current = 0; navigator.vibrate?.(12); on.double(); return;
        }
        lastTap.current = now;
        timer.current = setTimeout(on.tap, 280);
      },
      onPointerCancel: () => { start.current = null; setDx(0); },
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
