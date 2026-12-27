'use client';

import { useState } from 'react';
import Link from 'next/link';
import { LEVELS, MAX_MINUTES, OPEN_LEVELS, SUBJECTS, TIMES, levelOf, questionCount, type Bank } from '@/lib/cbt/shared';

export interface Choice { subjects: string[]; level: number; minutes: number; timed: boolean }

const box = 'w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-3 text-base font-semibold';
const label = 'mb-1.5 block text-xs font-semibold text-[var(--text-muted)]';
export const mainButton = 'rounded-full px-5 py-3 font-semibold bg-[var(--primary)] text-[var(--on-primary)] dark:bg-white dark:text-black disabled:opacity-50';
const clockName = (m: number) => (m < 60 ? `${m} minutes` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`);

export function Setup({ bank, signedIn, busy, error, onStart }: { bank: Bank | null; signedIn: boolean; busy: boolean; error: string; onStart: (c: Choice) => void }) {
  const [subjects, setSubjects] = useState<string[]>([]);
  const [level, setLevel] = useState(2);
  const [minutes, setMinutes] = useState<number | 'full'>(15);
  const [timed, setTimed] = useState(true);

  const has = (s: string) => !bank || bank.some(b => b.subject === s && b.level === level && b.n > 0);
  const picked = subjects.filter(has);
  // the full exam needs hours of time, so it waits until longer tests open
  const canFull = MAX_MINUTES >= 120 && picked.length === 4 && picked.includes('English');
  const mins = minutes === 'full' ? (canFull ? levelOf(level).full : 15) : minutes;
  // a subject can only give as many questions as it has at this level (the split matches cbt_start)
  const wanted = questionCount(mins, level);
  const weight = (s: string) => (picked.length === 4 && s === 'English' ? 1.5 : 1);
  const total = picked.reduce((a, s) => a + weight(s), 0);
  const count = !bank || !picked.length ? wanted
    : picked.reduce((a, s) => a + Math.min(Math.round(wanted * weight(s) / total), bank.find(b => b.subject === s && b.level === level)?.n ?? 0), 0);
  const open = (id: number) => OPEN_LEVELS.includes(id) && (!bank || bank.some(b => b.level === id && b.n > 0));
  const toggle = (s: string) => setSubjects(v => (v.includes(s) ? v.filter(x => x !== s) : v.length < 4 ? [...v.filter(has), s] : v));

  return (
    <div className="mx-auto flex max-w-md flex-col gap-4">
      <div>
        <h1 className="text-[22px] font-semibold">CBT practice</h1>
        <p className="text-xs text-[var(--text-muted)]">Original practice questions, not official past papers. Some may have mistakes: report them.</p>
      </div>
      <details>
        <summary className={`${box} flex cursor-pointer list-none justify-between`}>
          <span>{picked.length ? picked.join(', ') : 'Choose subjects (1 to 4)'}</span><span aria-hidden>▾</span>
        </summary>
        <fieldset className="mt-1 max-h-64 overflow-y-auto rounded-lg border border-[var(--border)] bg-[var(--surface)] p-1">
          <legend className="sr-only">Subjects</legend>
          {SUBJECTS.map(s => (
            <label key={s} className={`flex items-center gap-3 px-3 py-2.5 ${has(s) ? '' : 'opacity-40'}`}>
              <input type="checkbox" checked={picked.includes(s)} disabled={!has(s) || (picked.length === 4 && !picked.includes(s))} onChange={() => toggle(s)} />
              {s}{!has(s) && <span className="ml-auto text-xs">coming soon</span>}
            </label>
          ))}
        </fieldset>
      </details>
      <div>
        <label className={label} htmlFor="cbt-level">Level</label>
        <select id="cbt-level" className={box} value={level} onChange={e => setLevel(Number(e.target.value))}>
          {LEVELS.map(l => open(l.id)
            ? <option key={l.id} value={l.id}>{l.name} · {l.seconds} seconds a question</option>
            : <option key={l.id} value={l.id} disabled>{l.name} · soon</option>)}
        </select>
      </div>
      <div>
        <label className={label} htmlFor="cbt-time">Time</label>
        <select id="cbt-time" className={box} value={minutes === 'full' && !canFull ? 15 : minutes} onChange={e => setMinutes(e.target.value === 'full' ? 'full' : Number(e.target.value))}>
          {canFull && <option value="full">Full exam · {clockName(levelOf(level).full)}</option>}
          {TIMES.map(t => <option key={t} value={t} disabled={t > MAX_MINUTES}>{clockName(t)}{t > MAX_MINUTES ? ' · soon' : ''}</option>)}
          {MAX_MINUTES < 120 && <option disabled>Full exam · soon</option>}
        </select>
        <p className="mt-1.5 text-xs text-[var(--text-muted)]">{count} questions{picked.length > 1 ? `, shared between ${picked.length} subjects` : ''}{count < wanted - 2 ? '. That is all there are for now; add subjects for more.' : ''}</p>
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer text-[var(--text-muted)]">More</summary>
        <label className="mt-2 flex items-center gap-2"><input type="checkbox" checked={!timed} onChange={e => setTimed(!e.target.checked)} /> No time limit</label>
      </details>
      {error && <p role="alert" className="text-sm text-[var(--danger)]">{error}</p>}
      {signedIn
        ? <button type="button" className={mainButton} disabled={busy || !picked.length} onClick={() => onStart({ subjects: picked, level, minutes: mins, timed })}>{busy ? 'Getting your questions…' : 'Start test'}</button>
        : <Link href="/login?redirect=/cbt" className={`${mainButton} text-center`}>Sign in to start</Link>}
    </div>
  );
}
