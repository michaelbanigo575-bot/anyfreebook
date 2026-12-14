'use client';

import { useEffect, useRef, useState } from 'react';
import { levelOf, scores, type Result } from '@/lib/cbt/shared';
import { mainButton } from './Setup';

const fold = 'rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-3';

export function Results({ result, onAgain }: { result: Result; onAgain: () => void }) {
  const [wrongOnly, setWrongOnly] = useState(true);
  const root = useRef<HTMLDivElement>(null);
  const bySubject = scores(result.items);
  const right = result.items.filter(q => q.picked === q.answer).length;
  const topics = new Map<string, [number, number]>();
  for (const q of result.items) {
    const k = bySubject.length > 1 ? `${q.subject}: ${q.topic || 'General'}` : q.topic || 'General';
    const [r, t] = topics.get(k) ?? [0, 0];
    topics.set(k, [r + (q.picked === q.answer ? 1 : 0), t + 1]);
  }

  // paper gets everything: open the folds for printing, then put them back
  useEffect(() => {
    let closed: HTMLDetailsElement[] = [];
    const before = () => {
      closed = Array.from(root.current?.querySelectorAll('details') ?? []).filter(d => !d.open);
      closed.forEach(d => { d.open = true; });
    };
    const after = () => closed.forEach(d => { d.open = false; });
    window.addEventListener('beforeprint', before);
    window.addEventListener('afterprint', after);
    return () => { window.removeEventListener('beforeprint', before); window.removeEventListener('afterprint', after); };
  }, []);

  return (
    <div ref={root} className="ai-print mx-auto flex max-w-xl flex-col gap-3 lg:grid lg:max-w-5xl lg:grid-cols-[20rem_1fr] lg:items-start print:block">
      <div className="flex flex-col gap-3 lg:sticky lg:top-20">
      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 text-center">
        <p className="text-xs text-[var(--text-muted)]">ANYFREEBOOK CBT practice · {levelOf(result.level).name}</p>
        {bySubject.length === 1 ? (
          <><p className="text-[11px] text-[var(--text-muted)]">{bySubject[0].subject}</p><p className="text-5xl font-semibold">{bySubject[0].score}</p><p>out of 100</p></>
        ) : (
          <>
            <p className="text-5xl font-semibold">{bySubject.reduce((n, s) => n + s.score, 0)}</p><p>out of {bySubject.length * 100}</p>
            <ul className="mt-2 text-sm">{bySubject.map(s => <li key={s.subject} className="flex justify-between"><span>{s.subject}</span><span>{s.score}</span></li>)}</ul>
          </>
        )}
        <p className="mt-1 text-sm text-[var(--text-muted)]">{right} of {result.items.length} right · {Math.floor(result.seconds_used / 60)} min {result.seconds_used % 60} s{result.late ? ' · sent late' : ''}</p>
      </div>
      <div className="flex gap-2">
        <button type="button" className="flex-1 rounded-full border border-[var(--border)] bg-[var(--surface)] py-3 font-semibold" onClick={() => window.print()}>Print / Save PDF</button>
        <button type="button" className={`${mainButton} flex-1`} onClick={onAgain}>New test</button>
      </div>
      <details className={fold}>
        <summary className="cursor-pointer font-semibold">Topics</summary>
        <ul className="mt-2 text-sm">{Array.from(topics, ([name, [r, t]]) => <li key={name} className="flex justify-between gap-3 py-0.5"><span>{name}</span><span className={r * 2 < t ? 'text-[var(--danger)]' : 'text-[var(--success)]'}>{r}/{t}</span></li>)}</ul>
      </details>
      </div>
      <details className={fold}>
        <summary className="cursor-pointer font-semibold">Corrections ({result.items.length - right} missed)</summary>
        <label className="mt-2 flex items-center gap-2 text-sm print:hidden"><input type="checkbox" checked={wrongOnly} onChange={e => setWrongOnly(e.target.checked)} /> Missed questions only</label>
        <ol className="mt-2 flex flex-col gap-3">
          {result.items.map((q, i) => (
            <li key={q.id} className={`break-inside-avoid border-t border-[var(--border)] pt-3 text-sm ${wrongOnly && q.picked === q.answer ? 'hidden print:list-item' : ''}`}>
              <p className="whitespace-pre-line"><b>{i + 1}.</b> {q.question}</p>
              {q.picked !== q.answer && <p className="font-semibold text-[var(--danger)]">✕ You: {q.picked === null ? 'no answer' : q.options[q.picked]}</p>}
              <p className="font-semibold text-[var(--success)]">✓ Correct: {q.options[q.answer]}</p>
              <p className="text-[var(--text-muted)]">{q.explanation}</p>
            </li>
          ))}
        </ol>
      </details>
    </div>
  );
}
