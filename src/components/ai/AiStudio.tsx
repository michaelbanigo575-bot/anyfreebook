'use client';

import { useEffect, useRef, useState } from 'react';
import { MATERIAL_LIMIT, REQUEST_LIMIT, aiErrorText, resultText, type Ask, type Reply, type Result } from '@/lib/ai/assistant';
import { makeDocx } from '@/lib/ai/docx';
import { storageGet, storageSet } from '@/lib/safeStorage';
import { LongDoc, newDoc, savedDoc, type DocSend, type DocState } from './LongDoc';
import { Rich } from './Rich';

export type Send = (ask: Ask) => Promise<{ reply: Reply; left: number }>;

const EMPTY: Ask = { request: '', material: '', answers: [], decide: false, plan: null, draft: '', change: '' };
const STARTERS = [
  { label: '📝 Summarise', text: 'Summarise this in simple points.' },
  { label: '❓ Quiz me', text: 'Make 10 quiz questions from this.' },
  { label: '💡 Explain simply', text: 'Explain this simply, with an everyday example.' },
  { label: '🃏 Flashcards', text: 'Make flashcards from this.' },
  { label: '✍️ Help me write', text: 'Help me write ' },
];
const CHANGES = ['Shorter', 'Simpler', 'More detail', 'Add examples'];
const card = 'rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] p-4';
const primary = 'min-h-[48px] px-5 rounded-xl bg-[var(--primary)] text-white text-sm font-bold disabled:opacity-50';
const outline = 'min-h-[44px] px-4 rounded-xl border border-[var(--border)] text-sm font-semibold text-[var(--text)] disabled:opacity-50';
const field = 'w-full rounded-xl bg-[var(--bg-secondary)] border border-[var(--border)] p-3 text-base text-[var(--text)]';

interface Saved { id: number; result: Result }

function Quiz({ result }: { result: Result }) {
  const [picked, setPicked] = useState<Record<number, number>>({});
  const done = Object.keys(picked).length;
  const score = result.quiz.filter((q, i) => picked[i] === q.answer).length;
  return (
    <div className="space-y-3">
      {result.quiz.map((q, i) => (
        <fieldset key={i} className="space-y-1.5">
          <legend className="text-[15px] font-bold text-[var(--text)] mb-1.5">{i + 1}. {q.question}</legend>
          {q.options.map((o, n) => {
            const answered = picked[i] !== undefined;
            const look = !answered ? 'border-[var(--border)]' : n === q.answer ? 'border-green-500 bg-green-500/15' : picked[i] === n ? 'border-red-500 bg-red-500/15' : 'border-[var(--border)] opacity-70';
            return <button key={n} type="button" disabled={answered} onClick={() => setPicked(p => ({ ...p, [i]: n }))} className={`w-full min-h-[44px] px-3 py-2 rounded-xl border text-left text-sm text-[var(--text)] ${look}`}>{'ABCD'[n]}. {o}{answered && n === q.answer ? ' ✓' : answered && picked[i] === n ? ' ✗' : ''}</button>;
          })}
          {picked[i] !== undefined && q.why && <p role="status" className="text-sm text-[var(--text-secondary)]">{q.why}</p>}
        </fieldset>
      ))}
      <p role="status" className="text-sm font-bold text-[var(--primary)]">{done === result.quiz.length ? `You scored ${score} out of ${done}` : `${done} of ${result.quiz.length} answered`}</p>
      {done > 0 && <button type="button" onClick={() => setPicked({})} className={outline}>Try again</button>}
    </div>
  );
}

function Cards({ result }: { result: Result }) {
  const [open, setOpen] = useState<number[]>([]);
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {result.cards.map((c, i) => (
        <button key={i} type="button" aria-expanded={open.includes(i)} onClick={() => setOpen(o => (o.includes(i) ? o.filter(x => x !== i) : [...o, i]))} className="min-h-[96px] rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] p-3 text-left">
          <span className="block text-sm font-bold text-[var(--text)]">{c.front}</span>
          <span className="block mt-2 text-sm text-[var(--text-secondary)]">{open.includes(i) ? c.back : 'Tap to see the answer'}</span>
        </button>
      ))}
    </div>
  );
}

export function AiStudio({ send, sendDoc, storageKey }: { send: Send; sendDoc: DocSend; storageKey: string }) {
  const docKey = `${storageKey}-doc`;
  const [making, setMaking] = useState<DocState | null>(null);
  const [lastDoc, setLastDoc] = useState<DocState | null>(null);
  const [ask, setAsk] = useState<Ask>(EMPTY);
  const [showMaterial, setShowMaterial] = useState(false);
  const [reply, setReply] = useState<Reply | null>(null);
  const [picks, setPicks] = useState<string[]>([]);
  const [change, setChange] = useState('');
  const [busy, setBusy] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState('');
  const [left, setLeft] = useState<number | null>(null);
  const [saved, setSaved] = useState<Saved[]>([]);
  const [note, setNote] = useState('');
  const top = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try { const v = JSON.parse(storageGet(storageKey) || '[]'); if (Array.isArray(v)) setSaved(v); } catch { /* start empty */ }
  }, [storageKey]);
  useEffect(() => { if (!making) setLastDoc(savedDoc(docKey)); }, [making, docKey]);
  useEffect(() => {
    if (!busy) return;
    setSeconds(0);
    const t = setInterval(() => setSeconds(s => s + 1), 1000);
    return () => clearInterval(t);
  }, [busy]);

  const keep = (next: Saved[]) => { setSaved(next); storageSet(storageKey, JSON.stringify(next)); };

  const go = async (next: Ask) => {
    setBusy(true); setError(''); setNote(''); setAsk(next);
    try {
      const out = await send(next);
      setReply(out.reply); setLeft(out.left); setPicks([]); setChange('');
      if (out.reply.type === 'result') keep([{ id: Date.now(), result: out.reply }, ...saved].slice(0, 8));
      setTimeout(() => top.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
    } catch (e) { setError(aiErrorText(e instanceof Error ? e.message : '')); }
    setBusy(false);
  };
  const restart = () => { setReply(null); setAsk(EMPTY); setShowMaterial(false); setError(''); setNote(''); };

  const download = (title: string, text: string) => {
    const blob = new Blob([makeDocx(title, text) as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${title.replace(/[\/:*?"<>|\r\n]/g, '').trim().slice(0, 60) || 'anyfreebook-ai'}.docx`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  };
  const copy = async (r: Result) => {
    try { await navigator.clipboard.writeText(`${r.title}\n\n${resultText(r)}`); setNote('Copied'); }
    catch { setNote('Copying isn’t available here. Download the file instead.'); }
  };

  const answersReady = reply?.type === 'questions' && reply.questions.every((_, i) => picks[i]?.trim());

  return (
    <div ref={top} className="max-w-2xl mx-auto space-y-4 scroll-mt-32">
      <div className="text-center print:hidden">
        <h1 className="text-2xl font-display font-bold text-[var(--text)]">✨ ANYFREEBOOK AI</h1>
        <p className="text-sm text-[var(--text-muted)]">Study and write, the easy way.{left !== null && ` ${left} turn${left === 1 ? '' : 's'} left today.`}</p>
      </div>

      {making && <LongDoc send={sendDoc} storageKey={docKey} start={making} onClose={() => setMaking(null)} onDownloadWord={download} />}

      {!making && (<>
      {!reply && (
        <form className={`${card} space-y-3`} onSubmit={e => { e.preventDefault(); go({ ...EMPTY, request: ask.request, material: ask.material }); }}>
          <label className="block text-sm font-bold text-[var(--text)]" htmlFor="ai-request">What would you like to do?</label>
          <textarea id="ai-request" rows={3} maxLength={REQUEST_LIMIT} value={ask.request} onChange={e => setAsk(a => ({ ...a, request: e.target.value }))} placeholder="e.g. Explain photosynthesis, or help me write my project on malaria" className={field} />
          <div className="flex gap-2 overflow-x-auto no-scrollbar">
            {STARTERS.map(s => <button key={s.label} type="button" onClick={() => { setAsk(a => ({ ...a, request: s.text })); if (!s.text.endsWith(' ')) setShowMaterial(true); }} className="shrink-0 min-h-[40px] px-3 rounded-full border border-[var(--border)] text-sm text-[var(--text-secondary)]">{s.label}</button>)}
          </div>
          {showMaterial ? (
            <div>
              <label className="block text-sm font-bold text-[var(--text)] mb-1" htmlFor="ai-material">Your notes or text</label>
              <textarea id="ai-material" rows={8} maxLength={MATERIAL_LIMIT} value={ask.material} onChange={e => setAsk(a => ({ ...a, material: e.target.value }))} placeholder="Type or paste it here" className={field} />
              <p className="text-xs text-[var(--text-muted)] text-right">{ask.material.length.toLocaleString('en-GB')} of {MATERIAL_LIMIT.toLocaleString('en-GB')}</p>
            </div>
          ) : <button type="button" onClick={() => setShowMaterial(true)} className={`${outline} w-full`}>＋ Add your notes or text</button>}
          <button type="submit" disabled={busy || ask.request.trim().length < 3} className={`${primary} w-full`}>Go</button>
          <button type="button" disabled={busy || ask.request.trim().length < 3} onClick={() => setMaking(newDoc(ask))} className={`${outline} w-full`}>📄 Make a PDF (up to 10 pages)</button>
          <p className="text-xs text-[var(--text-muted)]">Your text is sent to Google’s AI, which may use it to improve its services. Don’t include private or confidential information. AI can be wrong, so check important answers.</p>
        </form>
      )}

      {busy && <p role="status" className={`${card} text-sm text-[var(--text)] flex items-center gap-3 print:hidden`}><span className="w-5 h-5 shrink-0 rounded-full border-2 border-[var(--border)] border-t-[var(--primary)] animate-spin" />Sent to the AI. Waiting for its answer… {seconds}s</p>}
      {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400 print:hidden">{error}</p>}

      {reply && reply.understood && <p className="text-sm text-[var(--text-secondary)] print:hidden">✨ {reply.understood}</p>}

      {reply?.type === 'questions' && (
        <div className={`${card} space-y-4`}>
          {reply.questions.map((q, i) => (
            <fieldset key={i}>
              <legend className="text-[15px] font-bold text-[var(--text)] mb-2">{q.question}</legend>
              <div className="flex flex-wrap gap-2">
                {q.options.map(o => <button key={o} type="button" aria-pressed={picks[i] === o} onClick={() => setPicks(p => { const n = [...p]; n[i] = o; return n; })} className={`min-h-[44px] px-3 rounded-xl border text-sm ${picks[i] === o ? 'border-[var(--primary)] bg-[var(--primary)] text-white' : 'border-[var(--border)] text-[var(--text)]'}`}>{o}</button>)}
              </div>
              <input aria-label={`Your own answer: ${q.question}`} maxLength={300} placeholder="Or type your own answer" value={picks[i] && !q.options.includes(picks[i]) ? picks[i] : ''} onChange={e => setPicks(p => { const n = [...p]; n[i] = e.target.value; return n; })} className={`${field} mt-2 !text-sm`} />
            </fieldset>
          ))}
          <div className="grid grid-cols-2 gap-2">
            <button type="button" disabled={busy} onClick={() => go({ ...ask, decide: true })} className={outline}>Decide for me</button>
            <button type="button" disabled={busy || !answersReady} onClick={() => go({ ...ask, answers: reply.questions.map((q, i) => ({ question: q.question, answer: picks[i] })) })} className={primary}>Continue</button>
          </div>
        </div>
      )}

      {reply?.type === 'plan' && (
        <div className={`${card} space-y-3`}>
          <p className="font-serif-title text-lg font-bold text-[var(--text)]">{reply.title}</p>
          <ol className="list-decimal pl-5 space-y-1 text-[15px] text-[var(--text)]">{reply.steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
          <textarea aria-label="Changes to the plan" rows={2} maxLength={300} value={change} onChange={e => setChange(e.target.value)} placeholder="Want anything changed? Say it here (optional)" className={`${field} !text-sm`} />
          <button type="button" disabled={busy} onClick={() => go({ ...ask, plan: { title: reply.title, steps: change.trim() ? [...reply.steps, `Also: ${change.trim()}`] : reply.steps } })} className={`${primary} w-full`}>Approve and write it</button>
        </div>
      )}

      {reply?.type === 'result' && (
        <>
          <article className={`${card} space-y-3 ai-print`}>
            <h2 className="font-serif-title text-xl font-bold text-[var(--text)]">{reply.title}</h2>
            {reply.text && <Rich text={reply.text} />}
            <div className="print:hidden space-y-3">
              {reply.quiz.length > 0 && <Quiz key={reply.title + reply.quiz[0].question} result={reply} />}
              {reply.cards.length > 0 && <Cards key={reply.title + reply.cards[0].front} result={reply} />}
            </div>
            {/* on paper, quizzes and cards are laid out as plain text */}
            {(reply.quiz.length > 0 || reply.cards.length > 0) && <div className="hidden print:block"><Rich text={resultText({ ...reply, text: '' })} /></div>}
            <p className="text-xs text-[var(--text-muted)]">Made with ANYFREEBOOK AI. Check facts before you rely on them.</p>
          </article>
          <button type="button" disabled={busy} className={`${primary} w-full print:hidden`}
            onClick={() => setMaking(newDoc({
              request: ask.request && !ask.request.startsWith('Improve this:') ? ask.request : `Write a full document about: ${reply.title}`,
              // the person's own notes only, so charts can be checked against them
              material: ask.material,
            }))}>📄 Make a full PDF with diagrams</button>
          <div className="grid grid-cols-3 gap-2 print:hidden">
            <button type="button" onClick={() => download(reply.title, resultText(reply))} className={outline}>⬇ Word</button>
            <button type="button" onClick={() => window.print()} className={outline}>⬇ PDF</button>
            <button type="button" onClick={() => copy(reply)} className={outline}>Copy</button>
          </div>
          <p className="text-xs text-[var(--text-muted)] print:hidden" role="status">{note || 'For PDF, choose “Save as PDF” on the next screen.'}</p>
          <div className={`${card} space-y-2 print:hidden`}>
            <p className="text-sm font-bold text-[var(--text)]">Make it better</p>
            <div className="flex flex-wrap gap-2">
              {[...CHANGES, ...(reply.quiz.length ? ['Harder questions'] : [])].map(c => <button key={c} type="button" disabled={busy} onClick={() => go({ ...ask, draft: resultText(reply).slice(0, 40000), change: c })} className="min-h-[40px] px-3 rounded-full border border-[var(--border)] text-sm text-[var(--text)] disabled:opacity-50">{c}</button>)}
            </div>
            <form className="flex gap-2" onSubmit={e => { e.preventDefault(); if (change.trim()) go({ ...ask, draft: resultText(reply).slice(0, 40000), change }); }}>
              <input aria-label="Ask for a change" maxLength={300} value={change} onChange={e => setChange(e.target.value)} placeholder="Or say what to change" className={`${field} !text-sm`} />
              <button type="submit" disabled={busy || !change.trim()} className={primary}>Send</button>
            </form>
          </div>
        </>
      )}

      {reply && <button type="button" disabled={busy} onClick={restart} className={`${outline} w-full print:hidden`}>＋ Start something new</button>}

      {!reply && lastDoc?.outline && (
        <button type="button" onClick={() => setMaking(lastDoc)} className={`${outline} w-full text-left truncate print:hidden`}>📄 {lastDoc.written.length === lastDoc.outline.sections.length ? 'Open' : 'Continue'} your document: {lastDoc.outline.title}</button>
      )}

      {!reply && saved.length > 0 && (
        <section className="print:hidden">
          <h2 className="text-sm font-bold text-[var(--text)] mb-2">Recent work <span className="font-normal text-[var(--text-muted)]">(kept on this device only)</span></h2>
          <ul className="space-y-2">
            {saved.map(s => (
              <li key={s.id} className="flex gap-2">
                <button type="button" onClick={() => { setAsk({ ...EMPTY, request: `Improve this: ${s.result.title}`.slice(0, 200) }); setReply(s.result); }} className={`${outline} flex-1 min-w-0 text-left truncate`}>{s.result.title}</button>
                <button type="button" aria-label={`Delete ${s.result.title}`} onClick={() => keep(saved.filter(x => x.id !== s.id))} className={outline}>✕</button>
              </li>
            ))}
          </ul>
        </section>
      )}
      </>)}
    </div>
  );
}
