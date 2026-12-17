'use client';

import { FestiveHero } from './FestiveHero';
import { useFestive } from './season';
import './doodles.css';

/** The holiday card at the top of Home. */
export function HomeFestive() {
  const { show } = useFestive();
  if (!show) return null;
  // on a wide screen it sits beside the headline (see app/page.tsx), so the words show without scrolling
  return <div className="content-wrapper order-2 pt-3 lg:order-none lg:m-0 lg:w-[26rem] lg:shrink-0 lg:p-0 xl:w-[30rem]"><div className="max-w-2xl mx-auto"><FestiveHero /></div></div>;
}

/** A Santa hat and three small lights on the header's book icon. Takes no extra room. */
export function LogoFestive() {
  const { show } = useFestive();
  if (!show) return null;
  return (
    <svg aria-hidden viewBox="0 0 32 32" className="pointer-events-none absolute inset-0 h-8 w-8 overflow-visible">
      <g transform="rotate(-14 8 4)">
        <path d="M-2 4Q4-11 17-6Q10-3 11 4Z" fill="#d62839" />
        <rect x="-4" y="2" width="18" height="5" rx="2.5" fill="#fff" />
        <circle cx="17" cy="-5" r="3" fill="#fff" />
      </g>
      {['#ffd166', '#ef476f', '#06d6a0'].map((c, i) => <circle key={c} className="afb-bulb" style={{ animationDelay: `${i * 0.5}s`, color: c }} cx={7 + i * 9} cy="35" r="2.2" fill={c} />)}
    </svg>
  );
}

/** The off switch, shown in Settings during the season. */
export function FestiveSetting() {
  const { season, wanted, setWanted } = useFestive();
  if (!season) return null;
  return (
    <label className="flex min-h-[48px] cursor-pointer items-center justify-between gap-3">
      <span>
        <span className="block text-sm font-semibold text-[var(--text)]">🎄 Festive look</span>
        <span className="block text-xs text-[var(--text-muted)]">Holiday doodles, greetings and countdown on this device</span>
      </span>
      <input type="checkbox" role="switch" checked={wanted} onChange={e => setWanted(e.target.checked)} className="h-5 w-5 shrink-0 accent-[var(--primary)]" />
    </label>
  );
}
