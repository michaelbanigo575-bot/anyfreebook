'use client';

import { useState } from 'react';
import { recentFirst, remember, stickerCode, type Face, type Sticker, type StickerKind } from '@/lib/chat/stickers';

const eyes = <><circle cx="24" cy="29" r="3" /><circle cx="40" cy="29" r="3" /></>;
const shut = <path d="M20 30q4-5 8 0M36 30q4-5 8 0" fill="none" stroke="#222" strokeWidth="3" />;
const FACES: Record<Face, { eyes: React.ReactNode; mouth: string; open?: boolean }> = {
  smile: { eyes, mouth: 'M25 39q7 6 14 0' },
  joy: { eyes: shut, mouth: 'M23 37q9 14 18 0z', open: true },
  sad: { eyes, mouth: 'M25 43q7-6 14 0' },
  wow: { eyes, mouth: 'M29 42a3.5 4 0 107 0a3.5 4 0 10-7 0', open: true },
  calm: { eyes: shut, mouth: 'M27 40q5 4 10 0' },
  think: { eyes, mouth: 'M27 41l11-2' },
};

/** The little book with a face. */
export function BookFace({ face, color, size }: { face: Face; color: string; size: number }) {
  const f = FACES[face];
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden>
      <rect x="9" y="7" width="46" height="50" rx="16" fill={color} />
      <path d="M18 9v46" stroke="#000" strokeOpacity=".12" strokeWidth="3" />
      <g fill="#222">{f.eyes}</g>
      <path d={f.mouth} fill={f.open ? '#222' : 'none'} stroke="#222" strokeWidth="3" strokeLinecap="round" />
      <circle cx="19" cy="37" r="3.5" fill="#ff5d7a" opacity=".35" />
      <circle cx="45" cy="37" r="3.5" fill="#ff5d7a" opacity=".35" />
    </svg>
  );
}

/** A sent sticker or emoji, shown without a bubble. */
export function StickerArt({ kind, sticker }: { kind: StickerKind; sticker: Sticker }) {
  return (
    <span role="img" aria-label={`${kind === 'sticker' ? 'Sticker' : 'Emoji'}: ${sticker.label}`} className="inline-flex flex-col items-center">
      <BookFace face={sticker.face} color={sticker.color} size={kind === 'sticker' ? 112 : 60} />
      {kind === 'sticker' && <span aria-hidden className="text-[13px] font-semibold text-[var(--text)]">{sticker.label}</span>}
    </span>
  );
}

export function StickerTray({ onPick }: { onPick: (code: string) => void }) {
  const [kind, setKind] = useState<StickerKind>('sticker');
  const [list] = useState(recentFirst);
  return (
    <div className="sheet-pop mb-2 rounded-2xl bg-[var(--surface)] p-2">
      <div className="flex justify-center gap-1">
        {(['sticker', 'emoji'] as const).map(k => (
          <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}
            className={`min-h-[36px] rounded-full px-4 text-xs font-semibold ${kind === k ? 'bg-[var(--bg-secondary)] text-[var(--text)]' : 'text-[var(--text-muted)]'}`}>
            {k === 'sticker' ? 'Stickers' : 'Emojis'}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-4 justify-items-center gap-1 pt-2">
        {list.map(s => (
          <button key={s.id} type="button" aria-label={s.label} onClick={() => { remember(s.id); onPick(stickerCode(kind, s.id)); }}
            className="flex min-h-[48px] flex-col items-center rounded-xl p-1 transition-transform active:scale-90">
            <BookFace face={s.face} color={s.color} size={kind === 'sticker' ? 52 : 38} />
            {kind === 'sticker' && <span className="text-[11px] text-[var(--text-muted)]">{s.label}</span>}
          </button>
        ))}
      </div>
    </div>
  );
}
