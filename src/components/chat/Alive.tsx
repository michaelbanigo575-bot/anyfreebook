'use client';

import { useState } from 'react';
import type { Sticker } from '@/lib/chat/stickers';

export type Effect = 'pop' | 'beat' | 'shake' | 'droop' | 'zoom' | 'wave' | 'party' | 'fire' | 'float';
const BITS: Record<Effect, readonly string[]> = {
  pop: ['✨', '✨'], beat: ['❤️', '💕', '💖'], shake: ['😂', '😂'], droop: ['💧', '💧'], zoom: ['⭐', '✨', '💥'],
  wave: ['👋'], party: ['🎉', '🎊', '✨', '🎈'], fire: ['🔥', '🔥', '🔥'], float: ['💤', '💤'],
};

export function stickerEffect(s: Sticker): Effect {
  const byMood: Partial<Record<NonNullable<Sticker['mood']>, Effect>> = { hi: 'wave', haha: 'shake', love: 'beat', sad: 'droop', wow: 'zoom', party: 'party', night: 'float', hype: 'zoom' };
  if (s.mood) return byMood[s.mood] ?? 'pop';
  if (s.eyes === 'love' || s.extras?.some(x => x === 'heart' || x === 'hearts' || x === 'rose')) return 'beat';
  if (s.extras?.includes('cap') || s.extras?.includes('aplus')) return 'party';
  if (s.mouth === 'joy') return 'shake';
  if (s.mouth === 'sad') return 'droop';
  return s.eyes === 'sleep' ? 'float' : 'pop';
}

export function emojiEffect(text: string): Effect {
  if (/[❤🧡💛💚💙💜🖤🤍🤎🩷🩵🩶💕💞💓💗💖💘💝😍🥰😘💋🌹💐🫶]/u.test(text)) return 'beat';
  if (/[😂🤣😆😹]/u.test(text)) return 'shake';
  if (/[😢😭😔🥺😞💔🥲😪]/u.test(text)) return 'droop';
  if (/[🎉🎊🥳🎂🎈🏆🎓🥇]/u.test(text)) return 'party';
  if (/[🔥💯]/u.test(text)) return 'fire';
  if (/[👋🤚🖐✋]/u.test(text)) return 'wave';
  if (/[😴💤🌙🥱]/u.test(text)) return 'float';
  if (/[😮😲🤯😱🤩⭐🌟✨⚡]/u.test(text)) return 'zoom';
  return 'pop';
}

// when each one started, so the copy that replaces a "Sending…" one carries on instead of starting over
const started = new Map<string, number>();

/** Plays a short animation once when something is sent or arrives. Tapping does not replay it. */
export function Alive({ id, effect, play, children }: { id: string; effect: Effect; play?: boolean; children: React.ReactNode }) {
  const [elapsed] = useState(() => {
    if (!play) return null;
    const now = Date.now(), was = started.get(id);
    if (was && now - was < 2500) return now - was;
    started.set(id, now);
    return 0;
  });
  if (elapsed === null) return <span className="inline-block">{children}</span>;
  const delay = (ms: number) => ({ animationDelay: `${ms - elapsed}ms` });
  return (
    <span className="relative inline-block">
      <span className={`fx fx-${effect}`} style={delay(0)}>{children}</span>
      <span aria-hidden className="pointer-events-none absolute inset-0">
        {BITS[effect].map((b, i) => (
          <span key={i} className="fx-bit" style={{ left: `${8 + ((i * 29) % 80)}%`, ...delay(120 + i * 140) }}>{b}</span>
        ))}
      </span>
    </span>
  );
}
