'use client';

import type { ReactNode } from 'react';

export const tone = (pct: number) => (pct >= 55 ? '#5ef0c1' : pct >= 35 ? '#ffc861' : '#ff7d8a');
export const hoursText = (seconds: number) => (seconds >= 36000 ? `${Math.round(seconds / 3600)} h` : `${(seconds / 3600).toFixed(1)} h`);

export function Row({ title, sub, pct, value, color, onClick }: { title: ReactNode; sub?: ReactNode; pct?: number; value?: ReactNode; color?: string; onClick?: () => void }) {
  const inner = (
    <>
      <span className="min-w-0 break-words">{title}{sub && <small>{sub}</small>}</span>
      {pct !== undefined && <span className="dash-bar block"><i style={{ width: `${Math.min(100, pct)}%` }} /></span>}
      <span style={{ color }}>{value}</span>
    </>
  );
  const cls = pct === undefined ? 'dash-row wide' : 'dash-row';
  return onClick ? <button type="button" className={cls} onClick={onClick}>{inner}</button> : <div className={cls}>{inner}</div>;
}

export function Stats({ items }: { items: { value: ReactNode; label: string; onClick?: () => void }[] }) {
  return (
    <div className="dash-stats">
      {items.map(s => <button key={s.label} type="button" onClick={s.onClick} disabled={!s.onClick}><b>{s.value}</b><span>{s.label}</span></button>)}
    </div>
  );
}

/** Read hours, oldest first. */
export function Chart({ points }: { points: { label: string; hours: number }[] }) {
  const W = 360, n = points.length, max = Math.max(...points.map(p => p.hours), 0.1);
  const x = (i: number) => 22 + (i * (W - 44)) / (n - 1 || 1);
  const y = (v: number) => 92 - (v / max) * 66;
  const path = points.map((p, i) => {
    if (!i) return `M${x(0)} ${y(p.hours)}`;
    const c = (x(i) + x(i - 1)) / 2;
    return `C${c} ${y(points[i - 1].hours)} ${c} ${y(p.hours)} ${x(i)} ${y(p.hours)}`;
  }).join('');
  return (
    <svg viewBox={`0 0 ${W} 118`} className="mt-2 w-full max-w-[640px]" role="img" aria-label={points.map(p => `${p.label}: ${p.hours} hours`).join(', ')}>
      <path d={`${path}L${x(n - 1)} 98L${x(0)} 98Z`} fill="#9d8cff22" />
      <path d={path} className="dash-line" pathLength={1} fill="none" stroke="#5ef0c1" strokeWidth="2.5" strokeLinecap="round" />
      {points.map((p, i) => (
        <g key={p.label + i}>
          <circle cx={x(i)} cy={y(p.hours)} r="3.5" fill={p.hours === max ? '#ffc861' : '#5ef0c1'} />
          <text x={x(i)} y={y(p.hours) - 9} textAnchor="middle" fontSize="10" fontWeight="700" fill="currentColor">{p.hours}</text>
          <text x={x(i)} y="114" textAnchor="middle" fontSize="10" fill="#8e93bd">{p.label}</text>
        </g>
      ))}
    </svg>
  );
}

/** A spreadsheet file; cells that a spreadsheet would run as a formula are made plain text. */
export function downloadCsv(name: string, rows: (string | number | null)[][]) {
  const cell = (v: string | number | null) => {
    const s = String(v ?? '');
    return `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
  };
  const url = URL.createObjectURL(new Blob(['\ufeff' + rows.map(r => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv' }));
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  URL.revokeObjectURL(url);
}
