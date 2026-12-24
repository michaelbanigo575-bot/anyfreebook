'use client';

import { useRef, useState } from 'react';
import { COVER_SETS, type CoverPick } from '@/lib/covers-lib/library';
import { LiveCover } from './LiveCover';

export type CoverChoice =
  | { kind: 'auto' }
  | { kind: 'keep'; url: string }
  | { kind: 'design'; pick: CoverPick }
  | { kind: 'own'; src: string; zoom: number; x: number; y: number };

const chip = 'min-h-[40px] flex-shrink-0 rounded-full border px-3 text-xs font-semibold';

export function CoverStudio({ choice, onChange, title, author, suggested }: {
  choice: CoverChoice; onChange: (c: CoverChoice) => void; title: string; author: string; suggested: number;
}) {
  const [set, setSet] = useState(choice.kind === 'design' ? choice.pick.k : suggested);
  const [error, setError] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const drag = useRef<{ px: number; py: number } | null>(null);
  const pick = choice.kind === 'design' ? choice.pick : { k: suggested, i: 0 };

  const own = (f: File | undefined) => {
    if (!f) return;
    if (!f.type.startsWith('image/') || f.size > 10 * 1024 * 1024) { setError('Choose a picture up to 10 MB.'); return; }
    setError('');
    onChange({ kind: 'own', src: URL.createObjectURL(f), zoom: 1, x: 0.5, y: 0.5 });
  };
  const clamp = (n: number) => Math.min(1, Math.max(0, n));

  return (
    <div className="space-y-3">
      <div className="mx-auto w-40">
        {choice.kind === 'own' ? (
          <div className="relative aspect-[2/3] touch-none overflow-hidden rounded-lg cursor-move"
            onPointerDown={e => { drag.current = { px: e.clientX, py: e.clientY }; e.currentTarget.setPointerCapture(e.pointerId); }}
            onPointerUp={() => { drag.current = null; }}
            onPointerMove={e => {
              if (!drag.current) return;
              const dx = (e.clientX - drag.current.px) / 160, dy = (e.clientY - drag.current.py) / 240;
              drag.current = { px: e.clientX, py: e.clientY };
              onChange({ ...choice, x: clamp(choice.x - dx), y: clamp(choice.y - dy) });
            }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={choice.src} alt="Your cover" draggable={false} className="h-full w-full object-cover"
              style={{ objectPosition: `${choice.x * 100}% ${choice.y * 100}%`, transform: `scale(${choice.zoom})`, transformOrigin: `${choice.x * 100}% ${choice.y * 100}%` }} />
          </div>
        ) : choice.kind === 'keep' ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={choice.url} alt="Current cover" className="aspect-[2/3] w-full rounded-lg object-cover" />
        ) : (
          <LiveCover pick={pick} title={title} author={author} />
        )}
      </div>
      {choice.kind === 'own' && (
        <label className="block text-xs text-[var(--text-muted)]">Drag the picture to place it. Zoom:
          <input type="range" min="1" max="2.5" step="0.05" value={choice.zoom} onChange={e => onChange({ ...choice, zoom: Number(e.target.value) })} className="w-full" />
        </label>
      )}
      <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={e => own(e.target.files?.[0])} />
      <button type="button" onClick={() => file.current?.click()} className="w-full min-h-[44px] rounded-xl border border-[var(--border)] text-sm font-semibold">🖼 Upload my own cover</button>
      {error && <p role="alert" className="text-xs text-red-500">{error}</p>}

      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {COVER_SETS.map((s, k) => (
          <button key={s.name} type="button" onClick={() => setSet(k)} aria-pressed={set === k}
            className={`${chip} ${set === k ? 'border-[var(--primary)] text-[var(--primary)]' : 'border-[var(--border-subtle)] text-[var(--text-muted)]'}`}>{s.name}</button>
        ))}
      </div>
      <p className="text-xs text-[var(--text-muted)]">{COVER_SETS[set].about}{set === suggested ? ' · suggested for your book' : ''}</p>
      <div className="grid grid-cols-3 gap-2">
        {[0, 1, 2, 3, 4, 5].map(i => {
          const on = choice.kind !== 'own' && choice.kind !== 'keep' && pick.k === set && pick.i === i;
          return (
            <button key={i} type="button" onClick={() => onChange({ kind: 'design', pick: { k: set, i } })} aria-pressed={on} aria-label={`Design ${i + 1}`}
              className={`rounded-lg ${on ? 'ring-2 ring-[var(--primary)] ring-offset-2 ring-offset-[var(--bg)]' : ''}`}>
              <LiveCover pick={{ k: set, i }} title={title} author={author} />
            </button>
          );
        })}
      </div>
    </div>
  );
}
