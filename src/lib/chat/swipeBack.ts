'use client';

import { useRef } from 'react';

/** On phones, dragging an open chat to the left leaves it. Dragging a message right still replies. */
export function useSwipeBack(onBack: () => void) {
  const start = useRef<{ x: number; y: number; id: number } | null>(null);
  const dx = useRef(0);
  const move = (el: HTMLElement, x: number) => {
    el.style.transition = x ? 'none' : 'transform .2s ease-out';
    el.style.transform = x ? `translateX(${x}px)` : '';
  };
  const end = (e: React.PointerEvent<HTMLElement>, leave: boolean) => {
    if (start.current?.id !== e.pointerId) return;
    start.current = null;
    const el = e.currentTarget, far = dx.current < -100;
    dx.current = 0;
    if (leave && far) {
      el.style.transition = 'transform .18s ease-out';
      el.style.transform = 'translateX(-100%)';
      setTimeout(onBack, 180);
    } else if (el.style.transform) move(el, 0);
  };
  return {
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      const t = e.target as HTMLElement;
      // not from typing boxes, buttons, players, or anything open on top of the chat
      if (e.pointerType === 'mouse' || window.innerWidth >= 768 || !e.currentTarget.contains(t)
        || t.closest('input,textarea,button,a,audio,video,form,[role="dialog"]')) return;
      start.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
      dx.current = 0;
    },
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
      const s = start.current;
      if (s?.id !== e.pointerId) return;
      const x = e.clientX - s.x, y = Math.abs(e.clientY - s.y);
      if (!dx.current) {
        if (x > 12 || y > 24) { start.current = null; return; }
        if (x > -12 || -x < y * 1.4) return;
      }
      dx.current = Math.min(x, -1);
      move(e.currentTarget, dx.current);
    },
    onPointerUp: (e: React.PointerEvent<HTMLElement>) => end(e, true),
    onPointerCancel: (e: React.PointerEvent<HTMLElement>) => end(e, false),
  };
}
