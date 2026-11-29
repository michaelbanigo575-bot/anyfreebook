import type { Visual } from '@/lib/ai/longDoc';

/**
 * Graphs and diagrams drawn by the app from checked data, so they are sharp in a PDF and cost
 * nothing extra. All text is placed as page text, never as HTML.
 */
const COLOURS = ['#0e7490', '#2563eb', '#7c3aed', '#c2410c', '#15803d', '#be123c', '#a16207', '#475569'];
const num = (n: number) => n.toLocaleString('en-GB', { maximumFractionDigits: 2 });
const box = 'rounded-lg border-2 px-3 py-2 text-sm text-center break-words';

function Bars({ v }: { v: Extract<Visual, { values: number[] }> }) {
  const max = Math.max(...v.values);
  return (
    <div className="space-y-2">
      {v.labels.map((l, i) => (
        <div key={i}>
          <div className="flex justify-between gap-2 text-xs"><span className="break-words">{l}</span><span className="font-bold shrink-0">{num(v.values[i])} {v.unit}</span></div>
          <svg viewBox="0 0 100 5" preserveAspectRatio="none" className="w-full h-3" aria-hidden><rect width="100" height="5" fill="#94a3b833" /><rect width={(v.values[i] / max) * 100} height="5" fill={COLOURS[i % 8]} /></svg>
        </div>
      ))}
    </div>
  );
}

function Line({ v }: { v: Extract<Visual, { values: number[] }> }) {
  const max = Math.max(...v.values);
  const at = (i: number) => ({ x: 20 + (i * 360) / (v.values.length - 1), y: 150 - (v.values[i] / max) * 130 });
  return (
    <>
      <svg viewBox="0 0 400 165" className="w-full" aria-hidden>
        <path d="M20 10V150H390" fill="none" stroke="#94a3b8" />
        <polyline points={v.values.map((_, i) => `${at(i).x},${at(i).y}`).join(' ')} fill="none" stroke={COLOURS[0]} strokeWidth="3" />
        {v.values.map((_, i) => <g key={i}><circle cx={at(i).x} cy={at(i).y} r="9" fill={COLOURS[0]} /><text x={at(i).x} y={at(i).y + 3.5} textAnchor="middle" fontSize="10" fill="#fff">{i + 1}</text></g>)}
      </svg>
      <ol className="grid grid-cols-2 gap-x-3 text-xs">{v.labels.map((l, i) => <li key={i}>{i + 1}. {l}: <b>{num(v.values[i])} {v.unit}</b></li>)}</ol>
    </>
  );
}

function Pie({ v }: { v: Extract<Visual, { values: number[] }> }) {
  const total = v.values.reduce((a, b) => a + b, 0);
  let before = 0;
  return (
    <div className="flex flex-wrap items-center justify-center gap-4">
      <svg viewBox="0 0 42 42" className="w-40 h-40 -rotate-90" aria-hidden>
        {v.values.map((n, i) => {
          const share = (n / total) * 100;
          const ring = <circle key={i} cx="21" cy="21" r="15.9155" fill="none" stroke={COLOURS[i % 8]} strokeWidth="10" strokeDasharray={`${share} ${100 - share}`} strokeDashoffset={-before} />;
          before += share;
          return ring;
        })}
      </svg>
      <ul className="text-xs space-y-1">{v.labels.map((l, i) => <li key={i} className="flex items-center gap-2"><svg width="10" height="10" aria-hidden><rect width="10" height="10" fill={COLOURS[i % 8]} /></svg>{l}: <b>{num(v.values[i])} {v.unit}</b></li>)}</ul>
    </div>
  );
}

function Steps({ v }: { v: Extract<Visual, { steps: string[] }> }) {
  if (v.kind === 'timeline') {
    return <ol className="border-l-4 border-cyan-700 ml-2 space-y-3">{v.steps.map((s, i) => <li key={i} className="pl-4 text-sm relative"><span aria-hidden className="absolute -left-[9px] top-1.5 w-3.5 h-3.5 rounded-full bg-cyan-700" />{s}</li>)}</ol>;
  }
  return (
    <ol className="flex flex-col items-center gap-1">
      {v.steps.map((s, i) => (
        <li key={i} className="flex flex-col items-center gap-1 w-full max-w-sm">
          <div className={`${box} w-full`} style={{ borderColor: COLOURS[i % 8] }}>{s}</div>
          {i < v.steps.length - 1 && <span aria-hidden className="text-lg leading-none">↓</span>}
        </li>
      ))}
      {v.kind === 'cycle' && <li className="text-xs font-bold">↻ then back to the start</li>}
    </ol>
  );
}

export function DocVisual({ visual: v }: { visual: Visual }) {
  const invented = 'fromMaterial' in v && !v.fromMaterial && (v.kind !== 'table' || v.rows.flat().some(c => /\d/.test(c)));
  return (
    <figure className="doc-figure rounded-xl border border-[var(--border)] p-3 space-y-2">
      <figcaption className="text-sm font-bold">{v.title}</figcaption>
      {invented && <p className="text-xs font-bold text-amber-600">⚠ Illustrative only. These figures are not from your notes and are not real data.</p>}
      {'steps' in v ? <Steps v={v} /> : v.kind === 'table' ? (
        <div className="overflow-x-auto"><table className="w-full text-xs border-collapse">
          <thead><tr>{v.columns.map((c, i) => <th key={i} className="border border-[var(--border)] p-1.5 text-left">{c}</th>)}</tr></thead>
          <tbody>{v.rows.map((r, i) => <tr key={i}>{r.map((c, n) => <td key={n} className="border border-[var(--border)] p-1.5 align-top">{c}</td>)}</tr>)}</tbody>
        </table></div>
      ) : v.kind === 'bar' ? <Bars v={v} /> : v.kind === 'line' ? <Line v={v} /> : <Pie v={v} />}
      {'values' in v && !invented && <p className="text-xs opacity-70">Figures taken from your notes. Check their source.</p>}
    </figure>
  );
}
