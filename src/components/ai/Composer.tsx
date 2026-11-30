'use client';

import { useEffect, useRef, useState } from 'react';
import { MATERIAL_LIMIT, REQUEST_LIMIT, type Ask } from '@/lib/ai/assistant';

const SUGGESTIONS = [
  'Explain photosynthesis with an everyday example',
  'Make 10 quiz questions from my notes',
  'Plan my project on malaria prevention',
  'Turn my notes into flashcards',
  'Summarise this chapter in simple points',
  'Help me write a lesson plan on fractions',
];

/** The completion offered for what is typed so far: any suggestion while empty, else one that starts the same way. */
export function suggestionFor(typed: string, turn: number): string {
  if (!typed) return SUGGESTIONS[turn % SUGGESTIONS.length];
  if (typed.length < 3) return '';
  return SUGGESTIONS.find(s => s.length > typed.length && s.toLowerCase().startsWith(typed.toLowerCase())) || '';
}

const chip = 'min-h-[40px] px-3 rounded-full border border-[var(--border)] text-sm font-semibold text-[var(--text-secondary)] disabled:opacity-40';

export function Composer({ ask, busy, onChange, onSend, onPdf }: {
  ask: Ask; busy: boolean; onChange: (patch: Partial<Ask>) => void; onSend: () => void; onPdf: () => void;
}) {
  const [turn, setTurn] = useState(0);
  const [notes, setNotes] = useState(!!ask.material);
  const box = useRef<HTMLTextAreaElement>(null);
  const typed = ask.request;
  const ghost = suggestionFor(typed, turn);
  const ready = !busy && typed.trim().length >= 3;

  useEffect(() => {
    if (typed || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t = setInterval(() => setTurn(n => n + 1), 3500);
    return () => clearInterval(t);
  }, [typed]);
  useEffect(() => {
    const el = box.current;
    if (el) { el.style.height = 'auto'; el.style.height = `${Math.min(el.scrollHeight, 240)}px`; }
  }, [typed]);

  const accept = () => { onChange({ request: ghost }); box.current?.focus(); };

  const keys = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing) return;
    // Enter fills the offered text into an empty box; the next Enter sends it. Shift+Enter is a new line.
    if (!typed && e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); accept(); return; }
    if (typed && ghost && e.key === 'Tab' && !e.shiftKey) { e.preventDefault(); accept(); return; }
    const hasKeyboard = window.matchMedia('(pointer: fine)').matches;
    if (e.key === 'Enter' && !e.shiftKey && hasKeyboard) { e.preventDefault(); if (ready) onSend(); }
  };

  return (
    <form className="space-y-2" onSubmit={e => { e.preventDefault(); if (ready) onSend(); }}>
      <div className="ai-glow rounded-3xl p-[2px]">
        <div className="rounded-[22px] bg-[var(--surface)] p-3">
          <div className="relative">
            {ghost && (
              <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden whitespace-pre-wrap break-words text-base leading-6 text-[var(--text-muted)] opacity-70">
                <span className="invisible">{typed}</span>{ghost.slice(typed.length)}
              </div>
            )}
            <textarea ref={box} id="ai-request" rows={3} maxLength={REQUEST_LIMIT} value={typed} aria-label="Ask ANYFREEBOOK AI"
              aria-describedby="ai-hint" onKeyDown={keys} onChange={e => onChange({ request: e.target.value })}
              className="relative block w-full resize-none border-0 bg-transparent p-0 text-base leading-6 text-[var(--text)] outline-none focus:ring-0" />
          </div>
          {notes && (
            <div className="mt-2 border-t border-[var(--border-subtle)] pt-2">
              <textarea id="ai-material" rows={5} maxLength={MATERIAL_LIMIT} value={ask.material} aria-label="Your notes or text" placeholder="Paste your notes here"
                onChange={e => onChange({ material: e.target.value })} className="block w-full rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] p-3 text-base text-[var(--text)]" />
              <p className="text-right text-xs text-[var(--text-muted)]">{ask.material.length.toLocaleString('en-GB')} of {MATERIAL_LIMIT.toLocaleString('en-GB')}</p>
            </div>
          )}
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button type="button" aria-expanded={notes} onClick={() => setNotes(n => !n)} className={chip}>＋ Notes{ask.material ? ' ✓' : ''}</button>
            <button type="button" disabled={!ready} onClick={onPdf} className={chip}>📄 PDF</button>
            <span className="flex-1" />
            {ghost && <button type="button" onClick={accept} className={chip}>Use ↵</button>}
            <button type="submit" disabled={!ready} aria-label="Send" className="h-11 w-11 shrink-0 rounded-full bg-[var(--primary)] text-lg font-bold text-white disabled:opacity-40">↑</button>
          </div>
        </div>
      </div>
      <p id="ai-hint" className="text-center text-xs text-[var(--text-muted)]">Text goes to Google’s AI, which may use it to improve its services. Don’t share private information. AI can be wrong.</p>
    </form>
  );
}
