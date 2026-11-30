'use client';

import { useEffect, useRef, useState } from 'react';
import { aiErrorText } from '@/lib/ai/assistant';
import { PAGE_CHOICES, documentText, repeated, type Outline, type Written } from '@/lib/ai/longDoc';
import { storageGet, storageSet } from '@/lib/safeStorage';
import { DocVisual } from './DocVisual';
import { Rich } from './Rich';

export type DocSend = (body: Record<string, unknown>) => Promise<{ outline?: Outline; docId?: string; section?: Written }>;

export interface DocSource { request: string; material: string }
export interface DocState extends DocSource { pages: number; outline: Outline | null; docId: string; written: Written[] }

const card = 'rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] p-4';
const primary = 'min-h-[48px] px-5 rounded-xl bg-[var(--primary)] text-white text-sm font-bold disabled:opacity-50';
const outlineButton = 'min-h-[44px] px-4 rounded-xl border border-[var(--border)] text-sm font-semibold text-[var(--text)] disabled:opacity-50';

export const newDoc = (from: DocSource): DocState => ({ request: from.request.slice(0, 1500), material: from.material.slice(0, 30_000), pages: 5, outline: null, docId: '', written: [] });

export function savedDoc(key: string): DocState | null {
  try {
    const d = JSON.parse(storageGet(key) || 'null');
    return d && typeof d.request === 'string' && Array.isArray(d.written) ? d : null;
  } catch { return null; }
}

export function LongDoc({ send, storageKey, start, onClose, onDownloadWord }: {
  send: DocSend; storageKey: string; start: DocState; onClose: () => void; onDownloadWord: (title: string, text: string) => void;
}) {
  const [doc, setDoc] = useState(start);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  // everything is kept on the device as it arrives, so a dropped connection loses nothing
  const save = (next: DocState) => { storageSet(storageKey, JSON.stringify(next)); if (alive.current) setDoc(next); };
  const base = (d: DocState) => ({ request: d.request, material: d.material, pages: d.pages });
  const fail = (e: unknown) => setError(aiErrorText(e instanceof Error ? e.message : ''));

  const plan = async () => {
    setBusy('Planning your document…'); setError('');
    try {
      const out = await send({ ...base(doc), step: 'outline' });
      if (out.outline) save({ ...doc, outline: out.outline, docId: '', written: [] });
    } catch (e) { fail(e); }
    setBusy('');
  };

  const write = async () => {
    if (!doc.outline) return;
    setError('');
    let d = doc;
    try {
      if (!d.docId) {
        setBusy('Starting…');
        const out = await send({ ...base(d), step: 'start', outline: d.outline });
        d = { ...d, docId: out.docId || '' };
        save(d);
      }
      for (let i = d.written.length; i < d.outline!.sections.length && alive.current; i++) {
        setBusy(`Writing section ${i + 1} of ${d.outline!.sections.length}: ${d.outline!.sections[i].heading}`);
        const out = await send({ ...base(d), step: 'section', outline: d.outline, docId: d.docId, index: i,
          earlier: d.written.map(w => ({ text: w.text.slice(0, 600) })) });
        if (!out.section) throw new Error('ai:section-failed');
        const visual = out.section.visual && !repeated(out.section.visual, d.written) ? out.section.visual : null;
        d = { ...d, written: [...d.written, { ...out.section, visual }] };
        save(d);
      }
    } catch (e) { fail(e); }
    if (alive.current) setBusy('');
  };

  const o = doc.outline;
  const total = o?.sections.length || 0;
  const done = !!o && doc.written.length === total;

  return (
    <div className="space-y-4">
      {!o && (
        <div className={`${card} space-y-3`}>
          <p className="font-serif-title text-lg font-bold text-[var(--text)]">📄 Make a full PDF</p>
          <p className="text-sm text-[var(--text-secondary)] line-clamp-3">{doc.request}</p>
          <div role="group" aria-label="Length" className="grid grid-cols-3 gap-2">
            {PAGE_CHOICES.map(n => <button key={n} type="button" aria-pressed={doc.pages === n} onClick={() => setDoc(d => ({ ...d, pages: n }))} className={doc.pages === n ? primary : outlineButton}>About {n} pages</button>)}
          </div>
          <button type="button" disabled={!!busy} onClick={plan} className={`${primary} w-full`}>Show me the plan</button>
          <p className="text-xs text-[var(--text-muted)]">You can make one full document a day. Page numbers are approximate. Your text is sent to Google’s AI.</p>
        </div>
      )}

      {o && doc.written.length === 0 && (
        <div className={`${card} space-y-3 print:hidden`}>
          <p className="font-serif-title text-lg font-bold text-[var(--text)]">{o.title}</p>
          <ol className="list-decimal pl-5 space-y-1.5 text-[15px] text-[var(--text)]">
            {o.sections.map((s, i) => <li key={i}>{s.heading}<span className="block text-xs text-[var(--text-muted)]">about {s.words} words</span></li>)}
          </ol>
          <button type="button" disabled={!!busy} onClick={write} className={`${primary} w-full`}>Approve and write about {doc.pages} pages</button>
          <button type="button" disabled={!!busy} onClick={() => save({ ...doc, outline: null, docId: '' })} className={`${outlineButton} w-full`}>Change the length or plan again</button>
        </div>
      )}

      {busy && (
        <div role="status" className={`${card} space-y-2 print:hidden`}>
          <p className="text-sm text-[var(--text)]">{busy}</p>
          {total > 0 && <progress value={doc.written.length} max={total} className="w-full h-3 accent-[var(--primary)]" />}
          <p className="text-xs text-[var(--text-muted)]">Keep this page open.</p>
        </div>
      )}
      {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400 print:hidden">{error}</p>}
      {o && !busy && !done && doc.written.length > 0 && <button type="button" onClick={write} className={`${primary} w-full print:hidden`}>Continue writing ({doc.written.length} of {total} done)</button>}

      {o && doc.written.length > 0 && (
        <>
          {!busy && (
            <div className="space-y-2 print:hidden">
              <button type="button" onClick={() => window.print()} className={`${primary} w-full`}>⬇ Download PDF{done ? '' : ' (so far)'}</button>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => onDownloadWord(o.title, documentText(o, doc.written))} className={outlineButton}>⬇ Word</button>
                <button type="button" onClick={onClose} className={outlineButton}>Close</button>
              </div>
              <p className="text-xs text-[var(--text-muted)]">On the next screen choose “Save as PDF”. If nothing opens, open anyfreebook.com in Chrome or Safari.</p>
            </div>
          )}
          <article className={`${card} ai-print space-y-5 text-[var(--text)]`}>
            <div className="doc-cover text-center py-6">
              <h2 className="font-serif-title text-2xl font-bold">{o.title}</h2>
              {o.subtitle && <p className="mt-2 text-[var(--text-secondary)]">{o.subtitle}</p>}
              <p className="mt-4 text-xs text-[var(--text-muted)]">Drafted with ANYFREEBOOK AI</p>
            </div>
            <div className="doc-contents">
              <p className="font-bold">Contents</p>
              <ol className="list-decimal pl-5 text-sm">{o.sections.map((s, i) => <li key={i}>{s.heading}</li>)}</ol>
            </div>
            {doc.written.map((w, i) => (
              <section key={i} className="space-y-3">
                <h3 className="font-serif-title text-xl font-bold">{i + 1}. {o.sections[i].heading}</h3>
                <Rich text={w.text} />
                {w.visual && <DocVisual visual={w.visual} />}
              </section>
            ))}
            <p className="text-xs text-[var(--text-muted)]">AI can be wrong. Check facts, and add real sources where marked [source needed], before relying on or submitting this document.</p>
          </article>
        </>
      )}
      {(!o || doc.written.length === 0) && <button type="button" disabled={!!busy} onClick={onClose} className={`${outlineButton} w-full print:hidden`}>Back</button>}
    </div>
  );
}
