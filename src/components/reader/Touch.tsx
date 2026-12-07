'use client';

import { useEffect, useState } from 'react';
import { Sheet } from './Panels';

/* ---------- the floating menu a tap in the middle of the page opens ---------- */

export interface MenuItem { key: string; label: string; icon: string; on?: boolean; onClick: () => void }

export function TapMenu({ items, onClose }: { items: MenuItem[]; onClose: () => void }) {
  useEffect(() => {
    const t = setTimeout(onClose, 6000); // it gets out of the way if nothing is tapped
    return () => clearTimeout(t);
  }, [onClose]);
  return (
    <div role="toolbar" aria-label="Reader tools"
      className="absolute inset-x-0 bottom-24 z-20 mx-auto flex w-max max-w-[calc(100%-1.5rem)] items-center gap-0.5 overflow-x-auto rounded-full border border-[var(--border)] bg-[var(--surface)] p-1 shadow-2xl animate-slide-up">
      {items.map(i => (
        <button key={i.key} type="button" onClick={i.onClick} aria-pressed={i.on}
          className={`flex min-h-[48px] min-w-[52px] shrink-0 flex-col items-center justify-center rounded-full px-2 text-[10px] font-semibold ${i.on ? 'accent-gradient' : 'text-[var(--text)] hover:bg-[var(--surface-hover)]'}`}>
          <span aria-hidden className="text-base leading-none">{i.icon}</span>
          <span className="mt-0.5">{i.label}</span>
        </button>
      ))}
    </div>
  );
}

/* ---------- "Page 12 of 240" fades in for a moment as the page turns ---------- */

export function PageToast({ text, show }: { text: string; show: number }) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!show) return;
    setOn(true);
    const t = setTimeout(() => setOn(false), 900);
    return () => clearTimeout(t);
  }, [show]);
  return (
    <div aria-hidden className={`pointer-events-none absolute left-1/2 top-4 z-20 -translate-x-1/2 rounded-full bg-black/70 px-3 py-1 text-xs font-semibold tabular-nums text-white transition-opacity duration-300 ${on ? 'opacity-100' : 'opacity-0'}`}>
      {text}
    </div>
  );
}

/* ---------- AI tools in one sheet ---------- */

type AiTask = 'explain' | 'summary' | 'quiz' | 'cards';
interface AiReply { type?: string; title?: string; text?: string; understood?: string; quiz?: { question: string; options: string[]; answer: number; why?: string }[]; cards?: { front: string; back: string }[] }

const ASK: Record<AiTask, string> = {
  explain: 'Explain this passage simply, in a few short sentences, as a friendly tutor would. Give the meaning of any hard words.',
  summary: 'Summarise this page in 3 to 5 short bullet points.',
  quiz: 'Make a short quiz of 4 multiple-choice questions on this page.',
  cards: 'Make 5 flashcards (front: a question or term, back: the answer) from this page.',
};
const AI_ERRORS: Record<string, string> = {
  'ai:sign-in': 'Sign in to use the AI tools.',
  'ai:slow-down': 'That was a lot of requests. Wait a minute and try again.',
  'ai:not-ready': 'The AI tools are not switched on yet.',
  'ai:too-long': 'That is too much text at once. Select less and try again.',
  'ai:empty': 'Select some text first.',
};

export function AiSheet({ quote, page, onClose }: { quote: string; page: string; onClose: () => void }) {
  const [task, setTask] = useState<AiTask | null>(quote ? 'explain' : null);
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState<AiReply | null>(null);
  const [err, setErr] = useState('');
  const [shown, setShown] = useState<Set<number>>(new Set());

  const run = async (t: AiTask) => {
    setTask(t); setBusy(true); setOut(null); setErr(''); setShown(new Set());
    try {
      const material = (t === 'explain' && quote ? quote : page).slice(0, 12000);
      const res = await fetch('/api/ai/assistant', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ request: ASK[t], material, decide: true }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setErr(AI_ERRORS[data.code] || 'That didn’t work. Try again in a minute.'); return; }
      setOut(data.reply as AiReply);
    } catch { setErr('No connection. Try again.'); } finally { setBusy(false); }
  };
  useEffect(() => { if (quote) run('explain'); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

  const tabs: { k: AiTask; label: string }[] = [
    ...(quote ? [{ k: 'explain' as AiTask, label: 'Explain' }] : []),
    { k: 'summary', label: 'Summarise page' }, { k: 'quiz', label: 'Quiz me' }, { k: 'cards', label: 'Flashcards' },
  ];

  return (
    <Sheet title="✦ AI tools" onClose={onClose}>
      <div className="mb-3 flex gap-1.5 overflow-x-auto">
        {tabs.map(t => (
          <button key={t.k} type="button" disabled={busy} onClick={() => run(t.k)}
            className={`min-h-[40px] shrink-0 rounded-full px-3.5 text-sm font-semibold ${task === t.k ? 'accent-gradient' : 'bg-[var(--bg-secondary)] text-[var(--text)]'}`}>{t.label}</button>
        ))}
      </div>
      {quote && task === 'explain' && <blockquote className="mb-3 border-l-2 border-[var(--primary)] pl-3 text-sm italic text-[var(--text-secondary)]">{quote.slice(0, 280)}{quote.length > 280 ? '…' : ''}</blockquote>}
      {busy && <p className="py-6 text-center text-sm text-[var(--text-muted)]" role="status">Thinking…</p>}
      {err && <p className="py-4 text-sm text-[var(--danger,#E5484D)]" role="alert">{err}</p>}
      {out && (
        <div className="space-y-3 text-sm leading-relaxed text-[var(--text)]">
          {out.text && <p className="whitespace-pre-line">{out.text}</p>}
          {!out.text && !out.quiz?.length && !out.cards?.length && out.understood && <p>{out.understood}</p>}
          {out.quiz?.map((q, i) => (
            <div key={i} className="rounded-xl bg-[var(--bg-secondary)] p-3">
              <p className="mb-2 font-semibold">{i + 1}. {q.question}</p>
              <div className="grid gap-1.5">
                {q.options.map((o, j) => {
                  const open = shown.has(i);
                  return <button key={j} type="button" onClick={() => setShown(s => new Set(s).add(i))}
                    className={`min-h-[40px] rounded-lg border px-3 text-left ${open && j === q.answer ? 'border-[var(--success,#30A46C)] text-[var(--success,#30A46C)]' : 'border-[var(--border)]'}`}>{o}</button>;
                })}
              </div>
              {shown.has(i) && q.why && <p className="mt-2 text-xs text-[var(--text-muted)]">{q.why}</p>}
            </div>
          ))}
          {out.cards?.map((c, i) => (
            <button key={i} type="button" onClick={() => setShown(s => { const n = new Set(s); if (n.has(i)) n.delete(i); else n.add(i); return n; })}
              className="block min-h-[64px] w-full rounded-xl bg-[var(--bg-secondary)] p-3 text-left">
              <span className="block text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">{shown.has(i) ? 'Answer' : 'Tap to flip'}</span>
              <span className="font-semibold">{shown.has(i) ? c.back : c.front}</span>
            </button>
          ))}
        </div>
      )}
    </Sheet>
  );
}

/* ---------- share a quote as a picture card ---------- */

function wrap(ctx: CanvasRenderingContext2D, text: string, width: number) {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > width && line) { lines.push(line); line = word; } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

/** Draws the quote on a 1080×1350 card and shares it (or downloads it where sharing files isn't possible). */
export async function shareQuote(quote: string, title: string, author?: string) {
  const W = 1080, H = 1350, pad = 96;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  if (!ctx) return;
  const dark = document.documentElement.classList.contains('dark') || getComputedStyle(document.documentElement).getPropertyValue('--bg').trim().toLowerCase() === '#000';
  ctx.fillStyle = dark ? '#000000' : '#FFFFFF';
  ctx.fillRect(0, 0, W, H);
  const g = ctx.createLinearGradient(0, 0, W, 0);
  (dark ? ['#FFE600', '#FF9F1C', '#FF4D8D'] : ['#1A6DF5', '#7B5CFA', '#14B8A6']).forEach((col, i) => g.addColorStop(i / 2, col));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, 18);
  ctx.fillRect(0, H - 18, W, 18);
  ctx.font = 'bold 220px Georgia, serif';
  ctx.fillText('“', pad - 10, 300);

  const text = quote.length > 420 ? `${quote.slice(0, 417)}…` : quote;
  let size = 60, lines: string[] = [];
  for (; size >= 34; size -= 4) {
    ctx.font = `${size}px Georgia, serif`;
    lines = wrap(ctx, text, W - pad * 2);
    if (lines.length * size * 1.4 < H - 620) break;
  }
  ctx.fillStyle = dark ? '#FFFFFF' : '#050505';
  lines.forEach((l, i) => ctx.fillText(l, pad, 380 + i * size * 1.4));

  ctx.font = 'bold 40px system-ui, sans-serif';
  ctx.fillText(title.slice(0, 40), pad, H - 220);
  ctx.font = '34px system-ui, sans-serif';
  ctx.fillStyle = dark ? '#8E8E93' : '#65676B';
  if (author) ctx.fillText(author.slice(0, 40), pad, H - 170);
  ctx.font = 'bold 34px system-ui, sans-serif';
  ctx.fillStyle = g;
  ctx.fillText('ANYFREEBOOK', pad, H - 90);

  const blob: Blob | null = await new Promise(r => c.toBlob(r, 'image/png'));
  if (!blob) return;
  const file = new File([blob], 'quote.png', { type: 'image/png' });
  const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean };
  if (nav.canShare?.({ files: [file] })) {
    try { await nav.share({ files: [file], title, text: `“${quote.slice(0, 120)}” — ${title} on ANYFREEBOOK` }); return; } catch { return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'anyfreebook-quote.png';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/* ---------- pinch: distance between two fingers ---------- */

export const fingerGap = (t: React.TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
