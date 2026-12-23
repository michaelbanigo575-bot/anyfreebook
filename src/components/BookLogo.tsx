'use client';

import { useEffect, useId, useMemo, useRef } from 'react';
import { bookLogoPages, bookLogoSvg, flipAt } from '@/lib/brand/bookLogo';

/**
 * The ANYFREEBOOK logo. It reads the user's theme (--gradient-start and
 * --gradient-end), so it repaints with the theme, custom ones included.
 *  - `animated`: pages flip, the book floats, the ribbon sways (opening and loading screens)
 *  - `detail="mark"`: simplified for small sizes such as the header
 */
export default function BookLogo({
  size = 32, animated = false, detail = 'full', tile = true, className = '',
}: { size?: number; animated?: boolean; detail?: 'full' | 'mark'; tile?: boolean; className?: string }) {
  const uid = 'bk' + useId().replace(/[^a-zA-Z0-9]/g, '');
  const host = useRef<HTMLSpanElement>(null);
  const html = useMemo(
    () => bookLogoSvg({ uid, detail, animated, tile, spread: 0.5 }),
    [uid, detail, animated, tile],
  );

  useEffect(() => {
    if (!animated) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let raf = 0;
    const t0 = performance.now();
    const loop = (now: number) => {
      const [spread, dir] = flipAt(now - t0);
      const r = bookLogoPages({ uid, detail, spread, dir });
      const g = document.getElementById(`${uid}fp`);
      const d = document.getElementById(`${uid}fd`);
      if (g && d) { g.innerHTML = r.svg; d.innerHTML = r.defs; }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [animated, uid, detail]);

  return (
    <span
      ref={host}
      aria-hidden
      className={`inline-block shrink-0 ${className}`}
      style={{ width: size, height: size }}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
