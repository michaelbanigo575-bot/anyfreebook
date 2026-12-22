'use client';

import { useEffect, useRef, useState } from 'react';

// Google's Noto Animated Emoji (CC BY 4.0): the face itself laughs, cries, winks. Only a few hundred
// emojis have one; the rest keep the simple movement.
const art = new Map<string, Promise<object | null>>();
const load = (code: string) => fetch(`https://fonts.gstatic.com/s/e/notoemoji/latest/${code}/lottie.json`).then(r => (r.ok ? r.json() as Promise<object> : null));
function artFor(emoji: string): Promise<object | null> {
  let found = art.get(emoji);
  if (!found) {
    const full = [...emoji].map(c => c.codePointAt(0)!.toString(16)).join('_');
    const bare = full.replace(/_fe0f/g, '');
    found = load(full).then(a => a ?? (bare === full ? null : load(bare))).catch(() => { art.delete(emoji); return null; });
    art.set(emoji, found);
  }
  return found;
}
// readers on data saver, or who turned movement off, keep the still emoji
const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches || !!(navigator as { connection?: { saveData?: boolean } }).connection?.saveData;

/** Acts three times, then rests. `fallback` shows until the art arrives, or for good if there is none. */
export function ActingEmoji({ emoji, fallback }: { emoji: string; fallback: React.ReactNode }) {
  const box = useRef<HTMLSpanElement>(null);
  const [state, setState] = useState<'waiting' | 'acting' | 'done'>('waiting');
  useEffect(() => {
    if (still()) return;
    let off = false;
    let player: { destroy(): void; addEventListener(name: 'complete', done: () => void): unknown } | undefined;
    void Promise.all([artFor(emoji), import('lottie-web/build/player/lottie_light')]).then(([data, lottie]) => {
      if (off || !data || !box.current) return;
      setState('acting');
      // the player changes what it is given, so it gets its own copy
      player = lottie.default.loadAnimation({ container: box.current, renderer: 'svg', loop: 2, autoplay: true, animationData: structuredClone(data) });
      // the art's last frame is often a plain face, so it rests on the real emoji instead
      player.addEventListener('complete', () => { player?.destroy(); player = undefined; setState('done'); });
    }).catch(() => {});
    return () => { off = true; player?.destroy(); };
  }, [emoji]);
  return (
    <span role="img" aria-label={emoji} className="relative inline-block align-middle">
      <span ref={box} aria-hidden className={state === 'acting' ? 'block h-[62px] w-[62px]' : 'hidden'} />
      {state === 'waiting' ? fallback : state === 'done' ? emoji : null}
    </span>
  );
}
