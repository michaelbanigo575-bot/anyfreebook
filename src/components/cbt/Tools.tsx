'use client';

import { useEffect, useRef, useState } from 'react';
import { calculate } from '@/lib/cbt/calc';

export type Tool = 'Calculator' | 'Dictionary' | 'Notepad';
const key = 'h-9 lg:h-11 rounded-lg border border-[var(--border)] font-semibold active:bg-[var(--primary-light)]';

const FUNCTIONS = /^(asin|acos|atan|sin|cos|tan|log|ln|√)$/;
const SCIENTIFIC = ['sin', 'cos', 'tan', 'π', 'asin', 'acos', 'atan', 'e', 'log', 'ln', '√', '!', '²', '^', '1÷', 'Ans'];
const PAD = ['C', '(', ')', '÷', '7', '8', '9', '×', '4', '5', '6', '-', '1', '2', '3', '+', '0', '.', '%', '='];
const TYPED: Record<string, string> = { '*': '×', '/': '÷', Enter: '=', Backspace: '⌫', Delete: 'C' };

function Calculator() {
  const [text, setText] = useState('');
  const [sci, setSci] = useState(false);
  const [degrees, setDegrees] = useState(true);
  const [history, setHistory] = useState<{ sum: string; value: number }[]>([]);
  const [wrong, setWrong] = useState(false);
  const ans = history[0]?.value ?? 0;
  const value = calculate(text, { degrees, ans });
  const press = (k: string) => {
    setWrong(false);
    if (k === 'C') setText('');
    else if (k === '⌫') setText(t => t.replace(/(Ans|asin\(|acos\(|atan\(|sin\(|cos\(|tan\(|log\(|ln\(|√\(|.)$/, ''));
    else if (k === '=') {
      if (!text) return;
      if (value === null) return setWrong(true);
      setHistory(h => [{ sum: text, value }, ...h].slice(0, 3));
      setText(String(value));
    } else setText(t => t + (FUNCTIONS.test(k) ? `${k}(` : k));
  };
  // keyboard users type straight into it
  const typed = (e: React.KeyboardEvent) => {
    const k = TYPED[e.key] ?? e.key;
    if (e.ctrlKey || e.metaKey || !(PAD.includes(k) || k === '⌫' || k === '^' || k === '!')) return;
    e.preventDefault();
    press(k);
  };
  const tone = (k: string) => (k === '=' ? '!border-[var(--primary)] bg-[var(--primary)] text-lg text-[var(--on-primary)]' : /^[÷×\-+]$/.test(k) ? 'bg-[var(--primary-light)] text-lg' : k === 'C' ? 'text-[var(--danger)]' : '');
  return (
    <div tabIndex={-1} onKeyDown={typed} ref={el => { if (el && window.matchMedia('(min-width: 1024px)').matches && !el.contains(document.activeElement)) el.focus(); }} className="flex flex-col gap-2 outline-none">
      <div className="rounded-lg border border-[var(--border)] px-3 py-1 text-right" aria-live="polite">
        <div className="min-h-4 truncate text-[11px] text-[var(--text-muted)]">{history[0] ? `${history[0].sum} = ${history[0].value}` : ''}</div>
        <div className="min-h-6 break-all">{text || '0'}</div>
        <div className={`min-h-7 text-xl font-semibold ${wrong ? 'text-[var(--danger)]' : ''}`}>{wrong ? 'Check the sum' : text && value !== null ? `= ${value}` : ''}</div>
      </div>
      <div className="flex gap-1.5 text-xs font-semibold">
        <button type="button" aria-pressed={sci} onClick={() => setSci(!sci)} className="rounded-full border border-[var(--border)] px-3 py-1">Scientific {sci ? '▴' : '▾'}</button>
        {sci && <button type="button" onClick={() => setDegrees(!degrees)} className="rounded-full border border-[var(--border)] px-3 py-1" aria-label="Angle unit">{degrees ? 'DEG' : 'RAD'}</button>}
        <button type="button" onClick={() => press('⌫')} aria-label="Delete last" className="ml-auto rounded-full border border-[var(--border)] px-4 py-1 text-[var(--danger)]">⌫</button>
      </div>
      {sci && <div className="grid grid-cols-4 gap-1">{SCIENTIFIC.map(k => <button key={k} type="button" className="h-8 rounded-lg border border-[var(--border)] text-sm active:bg-[var(--primary-light)]" onClick={() => press(k)}>{k}</button>)}</div>}
      <div className="grid grid-cols-4 gap-1.5">
        {PAD.map(k => <button key={k} type="button" className={`${key} ${tone(k)}`} onClick={() => press(k)}>{k}</button>)}
      </div>
    </div>
  );
}

const read = (k: string) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
const write = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* storage full or blocked */ } };
export const clearNotes = () => { try { localStorage.removeItem('cbt:note'); localStorage.removeItem('cbt:draw'); } catch { /* blocked */ } };

function Sketch() {
  const ref = useRef<HTMLCanvasElement>(null);
  const last = useRef<[number, number] | null>(null);
  useEffect(() => {
    const c = ref.current!;
    const saved = read('cbt:draw');
    if (saved) { const img = new Image(); img.onload = () => c.getContext('2d')!.drawImage(img, 0, 0); img.src = saved; }
  }, []);
  const at = (e: React.PointerEvent): [number, number] => {
    const c = ref.current!, r = c.getBoundingClientRect();
    return [((e.clientX - r.left) * c.width) / r.width, ((e.clientY - r.top) * c.height) / r.height];
  };
  const stop = () => { if (last.current) write('cbt:draw', ref.current!.toDataURL()); last.current = null; };
  return (
    <>
      {/* black ink on white in both themes, so a saved drawing is always readable */}
      <canvas ref={ref} width={600} height={400} aria-label="Rough work drawing area" className="w-full touch-none rounded-lg border border-[var(--border)] bg-white"
        onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); last.current = at(e); }}
        onPointerMove={e => {
          if (!last.current) return;
          const g = ref.current!.getContext('2d')!, p = at(e);
          g.strokeStyle = '#111'; g.lineWidth = 3; g.lineCap = 'round';
          g.beginPath(); g.moveTo(...last.current); g.lineTo(...p); g.stroke();
          last.current = p;
        }}
        onPointerUp={stop} onPointerCancel={stop} />
      <button type="button" className="self-start text-xs text-[var(--text-muted)]" onClick={() => { ref.current!.getContext('2d')!.clearRect(0, 0, 600, 400); write('cbt:draw', ''); }}>Clear drawing</button>
    </>
  );
}

function Notepad() {
  const [mode, setMode] = useState<'Type' | 'Draw'>('Type');
  const [text, setText] = useState(() => read('cbt:note'));
  return (
    <>
      <div className="grid grid-cols-2 gap-1.5">{(['Type', 'Draw'] as const).map(m => <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)} className={`${key} ${mode === m ? 'border-[var(--primary)] bg-[var(--primary-light)]' : ''}`}>{m}</button>)}</div>
      {mode === 'Type'
        ? <textarea aria-label="Rough work" value={text} onChange={e => { setText(e.target.value); write('cbt:note', e.target.value); }} rows={6} className="w-full rounded-lg border border-[var(--border)] bg-transparent p-3 text-base" placeholder="Rough work…" />
        : <Sketch />}
    </>
  );
}

type Entry = [word: string, kind: string, meaning: string];

function Dictionary() {
  const [word, setWord] = useState('');
  const [found, setFound] = useState<Entry[] | null>(null);
  const [note, setNote] = useState('');
  const look = async (e: React.FormEvent) => {
    e.preventDefault();
    const w = word.trim().toLowerCase();
    if (!/^[a-z]/.test(w)) return;
    setNote('');
    try {
      // one small file for each first two letters (scripts/build-dictionary.mjs)
      const res = await fetch(`/dict/${w.slice(0, 2).replace(/[^a-z]/g, '_')}.json`);
      const all: Entry[] = res.ok ? await res.json() : [];
      setFound(all.filter(x => x[0] === w).slice(0, 6));
    } catch { setNote('Could not load the dictionary. Check your connection.'); }
  };
  return (
    <>
      <form onSubmit={look} className="flex gap-1.5">
        <input aria-label="Word" value={word} onChange={e => setWord(e.target.value)} className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-transparent px-3 py-2 text-base" placeholder="Look up a word" />
        <button type="submit" className={`${key} px-4`}>Find</button>
      </form>
      {note && <p className="text-sm text-[var(--danger)]">{note}</p>}
      {found && (found.length ? found.map((f, i) => <p key={i} className="text-sm"><b>{f[0]}</b> <span className="text-[var(--text-muted)]">{f[1]}</span><br />{f[2]}</p>) : <p className="text-sm text-[var(--text-muted)]">No entry. Try the simple form of the word.</p>)}
      <p className="text-xs text-[var(--text-muted)]">Open English WordNet, CC BY 4.0</p>
    </>
  );
}

/** Bottom sheet on a phone, side panel on a wide screen. */
export function ToolPanel({ tool, clock, onClose }: { tool: Tool; clock: string; onClose: () => void }) {
  return (
    <aside aria-label={tool} className="fixed inset-x-0 bottom-0 z-10 flex max-h-[55dvh] flex-col gap-2 overflow-y-auto rounded-t-[20px] border-t border-[var(--border)] bg-[var(--surface)] p-3 pb-[calc(0.75rem+var(--safe-bottom))] lg:static lg:max-h-none lg:w-80 lg:shrink-0 lg:self-start lg:rounded-xl lg:border">
      <div className="flex items-center justify-between font-semibold">
        <span>{tool}</span>
        {clock && <span className="hidden lg:inline rounded-full bg-[var(--primary-light)] px-3 py-1 text-sm tabular-nums">{clock}</span>}
        <button type="button" onClick={onClose} aria-label="Close tool" className="h-7 w-9 text-lg">✕</button>
      </div>
      {tool === 'Calculator' ? <Calculator /> : tool === 'Notepad' ? <Notepad /> : <Dictionary />}
    </aside>
  );
}
