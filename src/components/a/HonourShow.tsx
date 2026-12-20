'use client';

import { useEffect } from 'react';
import { Emblem } from './Emblem';
import { chime } from '@/lib/sound';
import { STANDINGS, standing } from '@/lib/a/api';

export interface Shown { key: string; honour: string; title: string; tier: number; sender: string; given: number }
export const SHOW_MS = [0, 3200, 3800, 5000, 6800];

/** An honour conferred in class: engraved in gold, quiet and ceremonial. `calm` keeps it to a corner card. */
export function HonourShow({ item, calm }: { item: Shown; calm: boolean }) {
  const rank = STANDINGS[standing(item.given)][0];
  useEffect(() => { chime(calm ? 1 : item.tier); }, [item.key]); // eslint-disable-line react-hooks/exhaustive-deps
  if (calm) return (
    <div className="a-rise pointer-events-none absolute right-2 top-12 z-40 flex items-center gap-2 rounded-xl border border-[#C9A45C]/50 bg-[#0B1224]/95 px-3 py-2 text-[#F4EBD6]" role="status">
      <Emblem id={item.honour} className="h-8 w-8 text-[#E7C77A]" />
      <span className="text-xs leading-tight"><span className="block font-serif">{item.title}</span><span className="text-[#F4EBD6]/60">{item.sender}</span></span>
    </div>
  );
  const t = item.tier;
  return (
    <div className="a-show pointer-events-none absolute inset-0 z-40 flex flex-col items-center justify-center overflow-hidden text-center text-[#F4EBD6]" role="status" style={{ animationDuration: `${SHOW_MS[t]}ms` }}>
      <div className="absolute inset-0" style={{ background: `radial-gradient(circle at 50% 42%, rgba(30,46,86,${0.86 + t * 0.03}), rgba(5,9,20,${0.9 + t * 0.022}) 70%)` }} />
      {t >= 3 && <div className="a-shaft absolute left-1/2 top-0 h-full w-72 -translate-x-1/2" />}
      <div className="relative h-64 w-64">
        <svg viewBox="0 0 200 200" className="absolute inset-0 h-full w-full text-[#C9A45C]" fill="none" stroke="currentColor" aria-hidden="true">
          <circle cx="100" cy="100" r="74" strokeWidth="1" pathLength={1} className="a-engrave" />
          <circle cx="100" cy="100" r="68" strokeWidth=".4" pathLength={1} className="a-engrave" />
          <circle cx="100" cy="100" r="81" strokeWidth="5" strokeDasharray=".6 7.88" className="a-turn" />
          {t >= 2 && <path className="a-engrave" pathLength={1} strokeWidth="1" d="M100 192C46 188 12 146 14 88M100 192c54-4 88-46 86-104" />}
          {t >= 2 && [100, 120, 140, 160].map((y, i) => [14 + i * i * 3.4, 186 - i * i * 3.4].map((x, side) => (
            <ellipse key={`${y}${side}`} cx={x} cy={y} rx="4" ry="11" fill="currentColor" stroke="none" className="a-leaf" transform={`rotate(${side ? 35 - i * 10 : -35 + i * 10} ${x} ${y})`} style={{ animationDelay: `${0.5 + i * 0.12}s` }} />
          )))}
          {t >= 4 && <g className="a-turn-back" strokeWidth=".5"><ellipse cx="100" cy="100" rx="98" ry="34" /><ellipse cx="100" cy="100" rx="98" ry="34" transform="rotate(60 100 100)" /><ellipse cx="100" cy="100" rx="98" ry="34" transform="rotate(120 100 100)" /></g>}
        </svg>
        <div className="a-glow absolute inset-[27%]"><Emblem id={item.honour} engrave className="h-full w-full text-[#F1D58E]" /></div>
      </div>
      {t >= 3 && Array.from({ length: 22 }, (_, i) => <span key={i} className="a-mote" style={{ left: `${(i * 41) % 100}%`, animationDelay: `${(i % 7) * 0.35}s` }} />)}
      <p className="a-rise relative mt-2 font-serif text-3xl tracking-wide" style={{ animationDelay: '.9s' }}>{item.title}</p>
      <span className="a-rule relative my-2 h-px w-40 bg-[#C9A45C]" />
      <p className="a-rise relative font-serif text-sm italic text-[#F4EBD6]/85" style={{ animationDelay: '1.2s' }}>conferred by {item.sender}</p>
      <p className="a-rise relative mt-1 text-[10px] uppercase tracking-[.35em] text-[#C9A45C]" style={{ animationDelay: '1.4s' }}>{rank}</p>
    </div>
  );
}
