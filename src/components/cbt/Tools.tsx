'use client';

import { useEffect, useRef, useState } from 'react';
import { calculate } from '@/lib/cbt/calc';

export type Tool = 'Calculator' | 'Dictionary' | 'Notepad';
const key = 'h-11 rounded-lg border border-[var(--border)] font-semibold active:bg-[var(--primary-light)]';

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
  const [memory, setMemory] = useState(0);
  const ans = history[0]?.value ?? 0;
  const value = calculate(text, { degrees, ans });
  const press = (k: string) => {
    setWrong(false);
    if (k === 'C') setText('');
    else if (k === '⌫') setText(t => t.replace(/(Ans|asin\(|acos\(|atan\(|sin\(|cos\(|tan\(|log\(|ln\(|√\(|.)$/, ''));
    else if (k === '=') {
      if (!text) return;
      if (value === null) return setWrong(true);
      setHistory(h => [{ sum: text, value }, ...h].slice(0, 5));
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
        <div className="flex min-h-7 gap-3 overflow-x-auto text-xs text-[var(--text-muted)]">
          {history.map((h, i) => <button key={i} type="button" onClick={() => setText(t => t + String(h.value))} aria-label={`Use ${h.value}`} className="shrink-0 whitespace-nowrap">{h.sum} = <b>{h.value}</b></button>)}
        </div>
        <div className="min-h-6 break-all">{text || '0'}</div>
        <div className={`min-h-7 text-xl font-semibold ${wrong ? 'text-[var(--danger)]' : ''}`}>{wrong ? 'Check the sum' : text && value !== null ? `= ${value}` : ''}</div>
      </div>
      <div className="flex gap-1.5 text-xs font-semibold">
        <button type="button" aria-pressed={sci} onClick={() => setSci(!sci)} className="rounded-full border border-[var(--border)] px-3 py-1">Scientific {sci ? '▴' : '▾'}</button>
        {sci && <button type="button" onClick={() => setDegrees(!degrees)} className="rounded-full border border-[var(--border)] px-3 py-1" aria-label="Angle unit">{degrees ? 'DEG' : 'RAD'}</button>}
        <button type="button" onClick={() => press('⌫')} aria-label="Delete last" className="ml-auto rounded-full border border-[var(--border)] px-4 py-1 text-[var(--danger)]">⌫</button>
      </div>
      <div className="grid grid-cols-4 gap-1.5 text-sm font-semibold">
        <button type="button" onClick={() => setMemory(m => m + (value ?? 0))} className="h-9 rounded-lg border border-[var(--border)]">M+</button>
        <button type="button" onClick={() => setMemory(m => m - (value ?? 0))} className="h-9 rounded-lg border border-[var(--border)]">M−</button>
        <button type="button" onClick={() => memory && setText(t => t + String(memory))} className="h-9 truncate rounded-lg border border-[var(--border)]">MR{memory ? ` ${+memory.toPrecision(6)}` : ''}</button>
        <button type="button" onClick={() => setMemory(0)} className="h-9 rounded-lg border border-[var(--border)]">MC</button>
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

const INKS = ['#111111', '#1A6DF5', '#E5484D', '#30A46C'];
const SIGNS = ['√', '²', '³', 'π', 'θ', 'Δ', '×', '÷', '≠', '≤', '≥', '→'];

function Sketch() {
  const ref = useRef<HTMLCanvasElement>(null);
  const last = useRef<[number, number] | null>(null);
  const past = useRef<ImageData[]>([]);
  const [ink, setInk] = useState(INKS[0]);
  const [erase, setErase] = useState(false);
  const pen = () => ref.current!.getContext('2d', { willReadFrequently: true })!;
  useEffect(() => {
    const saved = read('cbt:draw');
    if (saved) { const img = new Image(); img.onload = () => pen().drawImage(img, 0, 0); img.src = saved; }
  }, []);
  const at = (e: React.PointerEvent): [number, number] => {
    const c = ref.current!, r = c.getBoundingClientRect();
    return [((e.clientX - r.left) * c.width) / r.width, ((e.clientY - r.top) * c.height) / r.height];
  };
  const keepStep = () => { past.current = [...past.current.slice(-19), pen().getImageData(0, 0, 600, 750)]; };
  const stop = () => { if (last.current) write('cbt:draw', ref.current!.toDataURL()); last.current = null; };
  const line = (from: [number, number], to: [number, number]) => {
    const g = pen();
    g.globalCompositeOperation = erase ? 'destination-out' : 'source-over';
    g.strokeStyle = ink; g.lineWidth = erase ? 36 : 4; g.lineCap = 'round'; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(...from); g.lineTo(...to); g.stroke();
  };
  const small = 'h-9 rounded-full border border-[var(--border)] px-3 text-xs font-semibold';
  return (
    <>
      <div className="flex items-center gap-1.5">
        {INKS.map(c => <button key={c} type="button" aria-label={`Ink ${c}`} aria-pressed={!erase && ink === c} onClick={() => { setInk(c); setErase(false); }}
          className={`h-8 w-8 rounded-full border-2 ${!erase && ink === c ? 'border-[var(--primary)]' : 'border-white/40'}`} style={{ background: c }} />)}
        <button type="button" aria-pressed={erase} onClick={() => setErase(!erase)} className={`${small} ${erase ? 'bg-[var(--primary-light)]' : ''}`}>Eraser</button>
        <button type="button" onClick={() => { const step = past.current.pop(); if (step) { pen().putImageData(step, 0, 0); write('cbt:draw', ref.current!.toDataURL()); } }} className={small}>Undo</button>
        <button type="button" onClick={() => { keepStep(); pen().clearRect(0, 0, 600, 750); write('cbt:draw', ''); }} className={`${small} ml-auto`}>Clear</button>
      </div>
      {/* white paper in both themes, so a saved drawing is always readable */}
      <canvas ref={ref} width={600} height={750} aria-label="Rough work drawing area" className="w-full shrink-0 touch-none rounded-lg border border-[var(--border)] bg-white"
        onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); keepStep(); last.current = at(e); line(last.current, [last.current[0] + 0.1, last.current[1]]); }}
        onPointerMove={e => { if (!last.current) return; const p = at(e); line(last.current, p); last.current = p; }}
        onPointerUp={stop} onPointerCancel={stop} />
    </>
  );
}

function Notepad() {
  const [mode, setMode] = useState<'Type' | 'Draw'>('Draw');
  const [text, setText] = useState(() => read('cbt:note'));
  const area = useRef<HTMLTextAreaElement>(null);
  const change = (v: string) => { setText(v); write('cbt:note', v); };
  const insert = (sign: string) => {
    const el = area.current, from = el?.selectionStart ?? text.length, to = el?.selectionEnd ?? text.length;
    change(text.slice(0, from) + sign + text.slice(to));
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(from + sign.length, from + sign.length); });
  };
  return (
    <>
      <div className="grid grid-cols-2 gap-1.5">{(['Draw', 'Type'] as const).map(m => <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)} className={`${key} shrink-0 ${mode === m ? 'border-[var(--primary)] bg-[var(--primary-light)]' : ''}`}>{m}</button>)}</div>
      {mode === 'Type' ? (
        <>
          <div className="flex shrink-0 gap-1 overflow-x-auto">{SIGNS.map(c => <button key={c} type="button" onClick={() => insert(c)} className="h-9 min-w-[36px] shrink-0 rounded-lg border border-[var(--border)]">{c}</button>)}</div>
          <textarea ref={area} aria-label="Rough work" value={text} onChange={e => change(e.target.value)} rows={8} className="w-full rounded-lg border border-[var(--border)] bg-transparent p-3 text-base" placeholder="Rough work…" />
        </>
      ) : <Sketch />}
    </>
  );
}

type Entry = [word: string, kind: string, meaning: string];

// "studies" → "study", "running" → "run": tried only when the word itself has no entry
const forms = (w: string) => [w, w.replace(/ies$/, 'y'), w.replace(/es$/, ''), w.replace(/s$/, ''), w.replace(/ied$/, 'y'), w.replace(/ed$/, ''), w.replace(/ed$/, 'e'),
  w.replace(/(.)\1(ing|ed)$/, '$1'), w.replace(/ing$/, ''), w.replace(/ing$/, 'e')];

function Dictionary() {
  const [word, setWord] = useState('');
  const [found, setFound] = useState<Entry[] | null>(null);
  const [note, setNote] = useState('');
  const [recent, setRecent] = useState<string[]>([]);
  const find = async (typed: string) => {
    const w = typed.trim().toLowerCase();
    if (!/^[a-z]/.test(w)) return;
    setNote('');
    try {
      // one small file for each first two letters (scripts/build-dictionary.mjs)
      const res = await fetch(`/dict/${w.slice(0, 2).replace(/[^a-z]/g, '_')}.json`);
      const all: Entry[] = res.ok ? await res.json() : [];
      const hit = forms(w).find(f => all.some(x => x[0] === f));
      setFound(all.filter(x => x[0] === hit).slice(0, 6));
      if (hit) setRecent(r => [hit, ...r.filter(x => x !== hit)].slice(0, 5));
    } catch { setNote('Could not load the dictionary. Check your connection.'); }
  };
  return (
    <>
      <form onSubmit={e => { e.preventDefault(); void find(word); }} className="flex gap-1.5">
        <input aria-label="Word" value={word} onChange={e => setWord(e.target.value)} className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-transparent px-3 py-2 text-base" placeholder="Look up a word" />
        <button type="submit" className={`${key} px-4`}>Find</button>
      </form>
      {recent.length > 1 && <div className="flex gap-1 overflow-x-auto">{recent.map(r => <button key={r} type="button" onClick={() => { setWord(r); void find(r); }} className="shrink-0 rounded-full border border-[var(--border)] px-3 py-1 text-xs">{r}</button>)}</div>}
      {note && <p className="text-sm text-[var(--danger)]">{note}</p>}
      {found && (found.length ? found.map((f, i) => <p key={i} className="text-sm"><b>{f[0]}</b> <span className="text-[var(--text-muted)]">{f[1]}</span><br />{f[2]}</p>) : <p className="text-sm text-[var(--text-muted)]">No entry. Try the simple form of the word.</p>)}
      <p className="text-xs text-[var(--text-muted)]">Open English WordNet, CC BY 4.0</p>
    </>
  );
}

/** Bottom sheet on a phone (can be made tall), side panel on a wide screen. */
export function ToolPanel({ tool, tools, onPick, clock, onClose }: { tool: Tool; tools: Tool[]; onPick: (t: Tool) => void; clock: string; onClose: () => void }) {
  const [tall, setTall] = useState(false);
  return (
    <aside aria-label={tool} className={`fixed inset-x-0 bottom-0 z-10 flex flex-col gap-2 overflow-y-auto rounded-t-[20px] border-t border-[var(--border)] bg-[var(--surface)] p-3 pb-[calc(0.75rem+var(--safe-bottom))] lg:static lg:max-h-none lg:w-80 lg:shrink-0 lg:self-start lg:rounded-xl lg:border ${tall ? 'max-h-[88dvh] min-h-[88dvh] lg:min-h-0' : 'max-h-[58dvh]'}`}>
      <div className="flex shrink-0 items-center gap-3 font-semibold">
        {tools.map(t => <button key={t} type="button" aria-pressed={t === tool} onClick={() => onPick(t)} className={`min-h-9 border-b-2 text-sm ${t === tool ? 'border-[var(--primary)]' : 'border-transparent text-[var(--text-muted)]'}`}>{t}</button>)}
        <button type="button" onClick={() => setTall(!tall)} aria-label={tall ? 'Make smaller' : 'Make taller'} aria-pressed={tall} className="ml-auto h-9 w-9 text-lg lg:hidden">{tall ? '▾' : '▴'}</button>
        {clock && <span className="ml-auto hidden rounded-full bg-[var(--primary-light)] px-3 py-1 text-sm tabular-nums lg:inline">{clock}</span>}
        <button type="button" onClick={onClose} aria-label="Close tool" className="h-9 w-9 text-lg">✕</button>
      </div>
      {tool === 'Calculator' ? <Calculator /> : tool === 'Notepad' ? <Notepad /> : <Dictionary />}
    </aside>
  );
}
