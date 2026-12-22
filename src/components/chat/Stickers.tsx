'use client';

import { useState } from 'react';
import { EMOJIS, LOVE, STICKERS, recentFirst, remember, stickerCode, type Extra, type Eyes, type Mouth, type Sticker, type StickerKind, type Tone } from '@/lib/chat/stickers';

const INK = '#3b2f4a';
const line = { stroke: INK, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
const TONES: Record<Tone, [string, string]> = {
  yellow: ['#FFDF6B', '#e9bd2c'], green: ['#A8E6BD', '#69c58c'], blue: ['#B3CFFF', '#7ea6ee'],
  pink: ['#FFC4D6', '#ee8fae'], violet: ['#D7C8FF', '#ab93ee'], orange: ['#FFC3A6', '#ee9670'],
};
const eye = (x: number) => <g key={x}><ellipse cx={x} cy="52" rx="6" ry="7" fill={INK} /><circle cx={x + 2} cy="49" r="2.4" fill="#fff" /><circle cx={x - 2} cy="55" r="1.1" fill="#fff" /></g>;
const curve = (d: string, width = 3.2) => <path d={d} fill="none" {...line} strokeWidth={width} />;
const EYES: Record<Eyes, React.ReactNode> = {
  open: <>{eye(38)}{eye(62)}</>,
  shut: curve('M32 53q6-7 12 0M56 53q6-7 12 0'),
  sleep: curve('M32 52q6 5 12 0M56 52q6 5 12 0'),
  star: [38, 62].map(x => <path key={x} d={`M${x} 44l2.4 5.2 5.6.6-4.2 3.8 1.2 5.6-5-2.9-5 2.9 1.2-5.6-4.2-3.8 5.6-.6z`} fill="#FFC531" {...line} strokeWidth="1.6" />),
  wink: <>{eye(38)}{curve('M56 52q6-6 12 0')}</>,
  love: [38, 62].map(x => <path key={x} d={`M${x} 60C${x - 13} 52 ${x - 8} 41 ${x} 48c8-7 13 4 0 12z`} fill="#ff4d6d" {...line} strokeWidth="1.6" />),
};
const MOUTHS: Record<Mouth, React.ReactNode> = {
  smile: curve('M44 64q6 6 12 0', 3),
  joy: <><path d="M42 62q8 15 16 0z" fill={INK} /><path d="M45 69q5-4 10 0q-5 5-10 0z" fill="#ff7b93" /></>,
  o: <ellipse cx="50" cy="66" rx="4" ry="5" fill={INK} />,
  sad: curve('M44 68q6-7 12 0', 3),
  hm: curve('M45 66l10-2', 3),
  kiss: curve('M48 61q8 1 1 5q7 3-1 6', 3),
};
const EXTRAS: Record<Extra, React.ReactNode> = {
  cap: <><path d="M50 4l30 11-30 11-30-11z" fill={INK} /><path d="M36 22v8q14 7 28 0v-8l-14 5z" fill="#54456a" /><path d="M76 17v14" stroke="#FFC531" strokeWidth="2.4" /><circle cx="76" cy="33" r="3.4" fill="#FFC531" /></>,
  glass: <g fill="#fff" fillOpacity=".18" {...line} strokeWidth="3"><circle cx="38" cy="52" r="11" /><circle cx="62" cy="52" r="11" /><path d="M49 52h2M27 50l-7-2M73 50l7-2" /></g>,
  pencil: <g transform="rotate(35 82 68)" {...line} strokeWidth="1.8"><rect x="78" y="46" width="9" height="34" fill="#FFC531" /><path d="M78 80l4.5 10 4.5-10z" fill="#f4d3ae" /><rect x="78" y="40" width="9" height="7" rx="2" fill="#ff8fa3" /></g>,
  bulb: <g {...line} strokeWidth="2"><circle cx="80" cy="18" r="11" fill="#FFE45C" /><path d="M76 29h8v6h-8z" fill="#cfcfd6" /><path d="M80 2v-1M94 8l3-3M97 20h2" /></g>,
  aplus: <g transform="rotate(12 78 24)"><circle cx="78" cy="24" r="17" fill="#fff" {...line} strokeWidth="2.4" /><text x="78" y="31" textAnchor="middle" fontSize="19" fontWeight="700" fill="#e5484d">A+</text></g>,
  cup: <g {...line} strokeWidth="2"><path d="M70 64h20v12q-2 9-10 9t-10-9z" fill="#fff" /><path d="M90 68q9 2 0 9M76 58q-3-5 1-9M84 58q-3-5 1-9" fill="none" /></g>,
  moon: <><path d="M84 6a15 15 0 1011 24a13 13 0 01-11-24z" fill="#FFE45C" {...line} strokeWidth="2" /><text x="60" y="16" fontSize="12" fontWeight="700" fill="#8f9bff">z z</text></>,
  q: <text x="82" y="28" fontSize="28" fontWeight="700" fill="#7ea6ee">?</text>,
  stack: <g {...line} strokeWidth="2"><rect x="68" y="78" width="28" height="8" rx="2" fill="#7fb0ff" /><rect x="71" y="70" width="24" height="8" rx="2" fill="#ff8fa3" /><rect x="69" y="62" width="27" height="8" rx="2" fill="#8fd9a8" /></g>,
  hearts: <g fill="#ff5d7a" {...line} strokeWidth="1.8"><path d="M82 26C68 17 76 6 82 13c6-7 14 4 0 13z" /><path d="M18 30C8 23 13 15 18 20c5-5 10 3 0 10z" /><path d="M93 48C85 42 89 36 93 40c4-4 8 2 0 8z" /></g>,
  rose: <g {...line} strokeWidth="2"><path d="M82 62q3 14-6 26" fill="none" /><path d="M81 76q12-6 12 4q-8 4-12-4z" fill="#69c58c" /><circle cx="82" cy="55" r="11" fill="#ff4d6d" /><path d="M77 54q5-8 10 0q-5 6-8 1q3-4 5-1" fill="none" /></g>,
  heart: <path d="M80 30C62 18 72 4 80 13c8-9 18 5 0 17z" fill="#ff5d7a" {...line} strokeWidth="2" />,
};

/** The little book with a face. */
export function BookFace({ sticker, size }: { sticker: Sticker; size: number }) {
  const [body, spine] = TONES[sticker.tone];
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden>
      <ellipse cx="50" cy="94" rx="26" ry="3.5" fill="#000" opacity=".25" />
      <path d="M38 84v8h-7M62 84v8h7" fill="none" stroke="#54456a" strokeWidth="4" strokeLinecap="round" />
      <rect x="19" y="20" width="62" height="66" rx="17" fill={body} stroke="#fff" strokeWidth="3" />
      <path d="M30 22v62" stroke={spine} strokeWidth="5" />
      <path d="M78 36v44q0 4-4 5" fill="none" stroke="#fff" strokeWidth="3.5" opacity=".8" />
      <path d="M64 84v12l5-4 5 4V82" fill="#e5484d" />
      {EYES[sticker.eyes]}{MOUTHS[sticker.mouth]}
      <ellipse cx="29" cy="63" rx="6" ry="3.6" fill="#ff6f91" opacity=".45" />
      <ellipse cx="71" cy="63" rx="6" ry="3.6" fill="#ff6f91" opacity=".45" />
      {sticker.extras?.map(x => <g key={x}>{EXTRAS[x]}</g>)}
    </svg>
  );
}

/** A sent sticker or emoji, shown without a bubble. */
export function StickerArt({ kind, sticker }: { kind: StickerKind; sticker: Sticker }) {
  return (
    <span role="img" aria-label={`${kind === 'sticker' ? 'Sticker' : 'Emoji'}: ${sticker.label}`} className="inline-flex flex-col items-center">
      <BookFace sticker={sticker} size={kind === 'sticker' ? 132 : 72} />
      {kind !== 'emoji' && <span aria-hidden className="text-[13px] font-semibold text-[var(--text)]">{sticker.label}</span>}
    </span>
  );
}

export function StickerTray({ onPick }: { onPick: (code: string) => void }) {
  const [kind, setKind] = useState<'sticker' | 'love' | 'emoji'>('sticker');
  const [lists] = useState(() => ({ sticker: recentFirst(STICKERS), love: recentFirst(LOVE), emoji: recentFirst(EMOJIS) }));
  return (
    <div className="sheet-pop mb-2 rounded-2xl bg-[var(--surface)] p-2">
      <div className="flex justify-center gap-1">
        {(['sticker', 'love', 'emoji'] as const).map(k => (
          <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}
            className={`min-h-[36px] rounded-full px-4 text-xs font-semibold ${kind === k ? 'bg-[var(--bg-secondary)] text-[var(--text)]' : 'text-[var(--text-muted)]'}`}>
            {k === 'sticker' ? 'Stickers' : k === 'love' ? 'Love' : 'Emojis'}
          </button>
        ))}
      </div>
      <div className={`grid max-h-[40vh] justify-items-center gap-1 overflow-y-auto pt-2 ${kind === 'emoji' ? 'grid-cols-6' : 'grid-cols-4'}`}>
        {lists[kind].map(s => (
          <button key={s.id} type="button" aria-label={s.label} onClick={() => { remember(s.id); onPick(stickerCode(kind === 'emoji' ? 'emoji' : 'sticker', s.id)); }}
            className="flex min-h-[48px] flex-col items-center rounded-xl p-1 transition-transform active:scale-90">
            <BookFace sticker={s} size={kind === 'emoji' ? 46 : 68} />
            {kind !== 'emoji' && <span className="text-[11px] text-[var(--text-muted)]">{s.label}</span>}
          </button>
        ))}
      </div>
    </div>
  );
}
