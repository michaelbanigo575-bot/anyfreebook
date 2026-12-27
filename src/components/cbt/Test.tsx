'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { messageFor, type CbtApi, type Paper, type Result } from '@/lib/cbt/shared';
import { ToolPanel, type Tool } from './Tools';

export interface Run { paper: Paper; endsAt: number | null; picks: Record<number, number>; flags: number[]; at: number; reported: number[] }

const two = (n: number) => String(n).padStart(2, '0');
const clockText = (s: number) => (s < 3600 ? `${Math.floor(s / 60)}:${two(s % 60)}` : `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`);
const chip = 'rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-sm font-semibold';
const panel = 'absolute top-full z-20 mt-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2 shadow-lg';

export function Test({ api, run, onChange, onDone, onQuit }: { api: CbtApi; run: Run; onChange: (r: Run) => void; onDone: (r: Result) => void; onQuit: () => void }) {
  const { paper, picks, flags, at, endsAt } = run;
  const q = paper.questions[at];
  const total = paper.questions.length;
  const [open, setOpen] = useState<'grid' | 'tools' | 'more' | null>(null);
  const [tool, setTool] = useState<Tool | null>(null);
  const [ask, setAsk] = useState<'submit' | 'quit' | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [left, setLeft] = useState<number | null>(null);
  const [hasDict, setHasDict] = useState(false);

  // a dictionary would answer English questions, and the real full exam has none
  const subjects = Array.from(new Set(paper.questions.map(x => x.subject)));
  const dictAllowed = hasDict && !subjects.includes('English') && subjects.length < 4;
  const tools: Tool[] = dictAllowed ? ['Calculator', 'Dictionary', 'Notepad'] : ['Calculator', 'Notepad'];

  useEffect(() => { fetch('/dict/index.json').then(r => setHasDict(r.ok)).catch(() => {}); }, []);
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, []);

  const latest = useRef(picks);
  useEffect(() => { latest.current = picks; }, [picks]);
  const sending = useRef(false);
  const submit = useCallback(async () => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true); setError(''); setAsk(null);
    try { onDone(await api.submit(paper.id, latest.current)); }
    catch (e) { setError(`${messageFor(e)} Your answers are kept.`); sending.current = false; setBusy(false); }
  }, [api, paper.id, onDone]);

  const auto = useRef(false);
  useEffect(() => {
    if (!endsAt) return;
    const tick = () => {
      const s = Math.max(0, Math.round((endsAt - Date.now()) / 1000));
      setLeft(s);
      if (s === 0 && !auto.current) { auto.current = true; void submit(); }
    };
    tick();
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [endsAt, submit]);

  const timeUp = left === 0;
  const clock = left === null ? '' : clockText(left);
  const go = (n: number) => { onChange({ ...run, at: Math.max(0, Math.min(total - 1, n)) }); setOpen(null); };
  const pick = (i: number) => { if (!timeUp) onChange({ ...run, picks: { ...picks, [q.id]: i } }); };
  const flag = () => { onChange({ ...run, flags: flags.includes(q.id) ? flags.filter(x => x !== q.id) : [...flags, q.id] }); setOpen(null); };
  const report = () => {
    setOpen(null);
    api.report(q.id).then(() => onChange({ ...run, reported: [...run.reported, q.id] })).catch(e => setError(messageFor(e)));
  };
  const toggle = (name: 'grid' | 'tools' | 'more') => setOpen(o => (o === name ? null : name));
  const unanswered = total - paper.questions.filter(x => picks[x.id] !== undefined).length;

  const grid = subjects.map(s => (
    <div key={s} className="mb-2">
      <p className="mb-1 text-xs font-semibold text-[var(--text-muted)]">{s}</p>
      <div className="grid grid-cols-8 gap-1">
        {paper.questions.map((x, n) => x.subject !== s ? null : (
          <button key={x.id} type="button" onClick={() => go(n)} aria-label={`Question ${n + 1}${picks[x.id] !== undefined ? ', answered' : ''}${flags.includes(x.id) ? ', flagged' : ''}`}
            className={`h-8 rounded-md border text-xs ${picks[x.id] !== undefined ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--on-primary)]' : 'border-[var(--border)]'} ${flags.includes(x.id) ? '!border-2 !border-[var(--danger)]' : ''} ${n === at ? 'font-bold underline' : ''}`}>{n + 1}</button>
        ))}
      </div>
    </div>
  ));

  return (
    <div className="fixed inset-0 z-[80] overflow-y-auto bg-[var(--bg)]" onKeyDown={e => { if (e.key === 'Escape') { setOpen(null); setAsk(null); setTool(null); } }}>
      <div className="mx-auto flex max-w-5xl gap-4 p-4">
        <div className={`flex min-w-0 flex-1 flex-col ${tool ? 'gap-2 pb-[55dvh] lg:min-h-[calc(100dvh-2rem)] lg:gap-3 lg:pb-0' : 'min-h-[calc(100dvh-2rem)] gap-3'}`}>
          <div className="sticky top-0 z-10 -mx-4 -mt-4 flex items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--bg)] px-4 py-3">
            <div className="relative">
              <button type="button" className={chip} aria-expanded={open === 'grid'} onClick={() => toggle('grid')}>{at + 1} / {total} ▾</button>
              {open === 'grid' && (
                <div className={`${panel} left-0 max-h-[65dvh] w-[min(20rem,85vw)] overflow-y-auto`}>
                  {grid}
                  <div className="flex justify-between pt-1 text-sm">
                    <button type="button" className="text-[var(--danger)]" onClick={() => { setOpen(null); setAsk('quit'); }}>Quit test</button>
                    <button type="button" className="font-semibold" onClick={() => { setOpen(null); setAsk('submit'); }}>Submit test</button>
                  </div>
                </div>
              )}
            </div>
            {clock ? (
              <div role="timer" aria-label={`Time left ${clock}`} className={`rounded-xl border-2 px-4 py-0.5 text-center leading-tight ${left! <= 300 ? 'border-[var(--danger)] text-[var(--danger)]' : 'border-[var(--primary)]'}`}>
                <span className="block text-[10px] font-semibold uppercase">{timeUp ? 'Time up' : 'Time left'}</span>
                <span className="block text-xl font-bold tabular-nums">{clock}</span>
              </div>
            ) : <span className="text-xs text-[var(--text-muted)]">No time limit</span>}
            <div className="relative">
              <button type="button" className={chip} aria-expanded={open === 'tools'} onClick={() => toggle('tools')}>Tools ▾</button>
              {open === 'tools' && <div className={`${panel} right-0 w-44`}>{tools.map(t => <button key={t} type="button" className="block w-full px-3 py-2.5 text-left text-sm" onClick={() => { setTool(t); setOpen(null); }}>{t}</button>)}</div>}
            </div>
          </div>
          <div className="h-1 rounded bg-[var(--border)]"><div className="h-1 rounded bg-[var(--primary)]" style={{ width: `${((at + 1) / total) * 100}%` }} /></div>
          {subjects.length > 1 && <p className="text-xs font-semibold text-[var(--text-muted)]">{q.subject}</p>}
          <p id="cbt-q" className={`whitespace-pre-line font-semibold ${tool ? 'text-[15px] lg:text-[17px]' : 'text-[17px]'}`}>{q.question}</p>
          <div role="radiogroup" aria-labelledby="cbt-q" className={`flex flex-col ${tool ? 'gap-1.5 lg:gap-2.5' : 'gap-2.5'}`}>
            {q.options.map((o, i) => {
              const on = picks[q.id] === i;
              return (
                <button key={i} type="button" role="radio" aria-checked={on} onClick={() => pick(i)} className={`flex items-center gap-3 rounded-xl border text-left ${tool ? 'px-3 py-1.5 text-sm lg:p-3 lg:text-base' : 'p-3'} ${on ? 'border-[var(--primary)] bg-[var(--primary-light)]' : 'border-[var(--border)] bg-[var(--surface)]'}`}>
                  <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full border text-xs font-bold ${on ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--on-primary)]' : 'border-[var(--border)]'}`}>{'ABCD'[i]}</span>
                  <span className="min-w-0 break-words">{o}</span>
                </button>
              );
            })}
          </div>
          <div className="relative self-start">
            <button type="button" className="py-1 text-sm text-[var(--text-muted)]" aria-expanded={open === 'more'} onClick={() => toggle('more')}>⋯ {flags.includes(q.id) ? 'Flagged' : 'Flag or report'}</button>
            {open === 'more' && (
              <div className={`${panel} left-0 w-56`}>
                <button type="button" className="block w-full px-3 py-2.5 text-left text-sm" onClick={flag}>{flags.includes(q.id) ? 'Remove flag' : 'Flag for later'}</button>
                <button type="button" className="block w-full px-3 py-2.5 text-left text-sm disabled:opacity-50" disabled={run.reported.includes(q.id)} onClick={report}>{run.reported.includes(q.id) ? 'Reported' : 'Report this question'}</button>
              </div>
            )}
          </div>
          {error && <p role="alert" className="text-sm text-[var(--danger)]">{error}</p>}
          {timeUp && !busy && <button type="button" className={`${chip} self-start`} onClick={() => void submit()}>Send my answers again</button>}
          <div className="mt-auto flex gap-2">
            <button type="button" className="flex-1 rounded-full border border-[var(--border)] bg-[var(--surface)] py-3 font-semibold disabled:opacity-40" disabled={at === 0} onClick={() => go(at - 1)}>Previous</button>
            <button type="button" className="flex-1 rounded-full bg-[var(--primary)] py-3 font-semibold text-[var(--on-primary)] disabled:opacity-60" disabled={busy} onClick={() => (at === total - 1 ? setAsk('submit') : go(at + 1))}>{busy ? 'Marking…' : at === total - 1 ? 'Submit' : 'Next'}</button>
          </div>
        </div>
        {tool ? <ToolPanel tool={tool} tools={tools} onPick={setTool} clock={clock} onClose={() => setTool(null)} /> : (
          <aside aria-label="Questions" className="sticky top-4 hidden max-h-[calc(100dvh-2rem)] w-80 shrink-0 flex-col gap-3 self-start overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 lg:flex">
            <p className="text-sm font-semibold">{total - unanswered} of {total} answered</p>
            <div>{grid}</div>
            <button type="button" className="rounded-full bg-[var(--primary)] py-2.5 font-semibold text-[var(--on-primary)]" onClick={() => setAsk('submit')}>Submit test</button>
          </aside>
        )}
      </div>
      {ask && (
        <div role="alertdialog" aria-modal="true" aria-label={ask === 'quit' ? 'Quit test' : 'Submit test'} className="fixed inset-0 z-30 grid place-items-center bg-black/60 p-6">
          <div className="w-full max-w-xs rounded-2xl bg-[var(--surface)] p-5 text-center">
            <p className="font-semibold">{ask === 'quit' ? 'Quit without a score?' : unanswered ? `${unanswered} not answered. Submit anyway?` : 'Submit your test?'}</p>
            <div className="mt-4 flex gap-2">
              <button type="button" autoFocus className="flex-1 rounded-full border border-[var(--border)] py-2.5" onClick={() => setAsk(null)}>Go back</button>
              <button type="button" className="flex-1 rounded-full bg-[var(--primary)] py-2.5 font-semibold text-[var(--on-primary)]" onClick={() => (ask === 'quit' ? onQuit() : void submit())}>{ask === 'quit' ? 'Quit' : 'Submit'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
