'use client';

import { useState } from 'react';
import { COLORS, type Chapter, type Mark } from '@/lib/reader/marks';
import { makeDocx } from '@/lib/ai/docx';

const tab = 'min-h-[44px] flex-1 rounded-xl text-sm font-semibold';

/** A sheet that slides up over the reader. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="absolute inset-0 z-30 flex flex-col justify-end" role="dialog" aria-label={title}>
      <button type="button" aria-label="Close" onClick={onClose} className="absolute inset-0 bg-black/40" />
      <div className="relative max-h-[78%] overflow-y-auto rounded-t-3xl border-t border-[var(--border)] bg-[var(--surface)] p-4 shadow-2xl animate-slide-up" style={{ paddingBottom: 'calc(1rem + env(safe-area-inset-bottom, 0px))' }}>
        <div className="mb-3 flex items-center justify-between">
          <p className="text-sm font-bold text-[var(--text)]">{title}</p>
          <button type="button" onClick={onClose} className="h-10 w-10 rounded-lg text-[var(--text-muted)]" aria-label="Close">✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** Contents, bookmarks, and notes and highlights, with export. */
export function LibrarySheet({ title, chapters, marks, where, onJump, onRemove, onExportText, onClose }: {
  title: string;
  chapters: Chapter[];
  marks: Mark[];
  where: (m: Mark) => string;
  onJump: (loc: number, mark?: Mark) => void;
  onRemove: (id: string) => void;
  onExportText: () => string;
  onClose: () => void;
}) {
  const [view, setView] = useState<'contents' | 'bookmarks' | 'notes'>(chapters.length ? 'contents' : 'bookmarks');
  const [note, setNote] = useState('');
  const bookmarks = marks.filter(m => m.kind === 'bookmark').sort((a, b) => a.loc - b.loc);
  const seen = new Set<string>();
  const notes = marks.filter(m => m.kind !== 'bookmark').sort((a, b) => a.loc - b.loc || (a.start ?? 0) - (b.start ?? 0))
    .filter(m => { if (!m.group) return true; if (seen.has(m.group)) return false; seen.add(m.group); return true; });

  const save = (kind: 'text' | 'word') => {
    const text = onExportText();
    const name = (title || 'notes').replace(/[\\/:*?"<>|\r\n]/g, '').trim().slice(0, 50) || 'notes';
    const blob = kind === 'word'
      ? new Blob([makeDocx(`Notes: ${title}`, text.replace(/^# .*\n+/, '')) as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' })
      : new Blob([text.replace(/^#+ /gm, '')], { type: 'text/plain;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${name} - notes.${kind === 'word' ? 'docx' : 'txt'}`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(onExportText().replace(/^#+ /gm, '')); setNote('Copied'); }
    catch { setNote('Copying isn’t available here. Use Save instead.'); }
  };

  return (
    <Sheet title={title || 'This book'} onClose={onClose}>
      <div className="mb-3 flex gap-1 rounded-2xl bg-[var(--bg-secondary)] p-1">
        {chapters.length > 0 && <button type="button" onClick={() => setView('contents')} aria-pressed={view === 'contents'} className={`${tab} ${view === 'contents' ? 'bg-[var(--primary)] text-white' : 'text-[var(--text-secondary)]'}`}>Contents</button>}
        <button type="button" onClick={() => setView('bookmarks')} aria-pressed={view === 'bookmarks'} className={`${tab} ${view === 'bookmarks' ? 'bg-[var(--primary)] text-white' : 'text-[var(--text-secondary)]'}`}>Bookmarks {bookmarks.length > 0 && `(${bookmarks.length})`}</button>
        <button type="button" onClick={() => setView('notes')} aria-pressed={view === 'notes'} className={`${tab} ${view === 'notes' ? 'bg-[var(--primary)] text-white' : 'text-[var(--text-secondary)]'}`}>Notes {notes.length > 0 && `(${notes.length})`}</button>
      </div>

      {view === 'contents' && (
        <ul className="divide-y divide-[var(--border-subtle)]">
          {chapters.map(c => <li key={c.loc}><button type="button" onClick={() => onJump(c.loc)} className="min-h-[44px] w-full py-2 text-left text-sm text-[var(--text)]">{c.label}</button></li>)}
        </ul>
      )}

      {view === 'bookmarks' && (bookmarks.length === 0
        ? <p className="py-6 text-center text-sm text-[var(--text-muted)]">No bookmarks yet. Tap the bookmark button at the top to save your place.</p>
        : <ul className="space-y-2">{bookmarks.map(m => (
          <li key={m.id} className="flex items-center gap-2">
            <button type="button" onClick={() => onJump(m.loc, m)} className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-[var(--border)] px-3 py-2 text-left text-sm text-[var(--text)]"><span className="font-semibold">{where(m)}</span>{m.quote && <span className="block truncate text-xs text-[var(--text-muted)]">{m.quote}</span>}</button>
            <button type="button" onClick={() => onRemove(m.id)} aria-label={`Delete bookmark, ${where(m)}`} className="h-11 w-11 rounded-xl border border-[var(--border)] text-[var(--text-muted)]">✕</button>
          </li>))}</ul>)}

      {view === 'notes' && (notes.length === 0
        ? <p className="py-6 text-center text-sm text-[var(--text-muted)]">Select some text to highlight it or add a note. Everything you save appears here.</p>
        : <>
          <ul className="space-y-2">{notes.map(m => {
            const quote = m.group ? marks.filter(x => x.group === m.group).map(x => x.quote || '').join(' ') : m.quote;
            return (
              <li key={m.id} className="flex items-start gap-2">
                <button type="button" onClick={() => onJump(m.loc, m)} className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-[var(--border)] px-3 py-2 text-left" style={m.kind === 'highlight' ? { borderLeft: `6px solid ${COLORS[m.color || 'yellow']}` } : undefined}>
                  <span className="block text-[11px] font-semibold text-[var(--text-muted)]">{where(m)}</span>
                  {quote && <span className="line-clamp-3 text-sm text-[var(--text)]">“{quote.trim()}”</span>}
                  {m.note && <span className="mt-1 block text-sm font-semibold text-[var(--primary)]">{m.note}</span>}
                </button>
                <button type="button" onClick={() => onRemove(m.id)} aria-label="Delete" className="h-11 w-11 shrink-0 rounded-xl border border-[var(--border)] text-[var(--text-muted)]">✕</button>
              </li>);
          })}</ul>
          <div className="mt-3 grid grid-cols-3 gap-2">
            <button type="button" onClick={copy} className="min-h-[44px] rounded-xl border border-[var(--border)] text-sm font-semibold text-[var(--text)]">Copy</button>
            <button type="button" onClick={() => save('text')} className="min-h-[44px] rounded-xl border border-[var(--border)] text-sm font-semibold text-[var(--text)]">Save .txt</button>
            <button type="button" onClick={() => save('word')} className="min-h-[44px] rounded-xl border border-[var(--border)] text-sm font-semibold text-[var(--text)]">Save Word</button>
          </div>
          <p role="status" className="mt-2 text-xs text-[var(--text-muted)]">{note || 'Kept on this device. Save a copy to keep it safe.'}</p>
        </>)}
    </Sheet>
  );
}

/** Edit one highlight or note. */
export function MarkSheet({ mark, quote, onSave, onRemove, onClose }: {
  mark: Mark; quote: string; onSave: (patch: Partial<Mark>) => void; onRemove: () => void; onClose: (saved?: boolean) => void;
}) {
  const [text, setText] = useState(mark.note || '');
  return (
    <Sheet title={mark.kind === 'note' ? 'Your note' : 'Highlight'} onClose={() => onClose()}>
      {quote && <p className="mb-3 rounded-xl bg-[var(--bg-secondary)] p-3 text-sm italic text-[var(--text)]">“{quote.trim().slice(0, 300)}”</p>}
      {mark.kind === 'highlight' && (
        <div className="mb-3 flex items-center gap-3" role="group" aria-label="Colour">
          {Object.entries(COLORS).map(([name, c]) => (
            <button key={name} type="button" aria-label={name} aria-pressed={(mark.color || 'yellow') === name} onClick={() => onSave({ color: name })}
              className={`h-11 w-11 rounded-full border-2 ${(mark.color || 'yellow') === name ? 'border-[var(--text)]' : 'border-transparent'}`} style={{ background: c }} />
          ))}
        </div>
      )}
      <label className="mb-1 block text-xs font-bold text-[var(--text-muted)]" htmlFor="mark-note">Note</label>
      <textarea id="mark-note" rows={3} maxLength={1000} value={text} onChange={e => setText(e.target.value)} placeholder="Write a note" className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] p-3 text-base text-[var(--text)]" />
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button type="button" onClick={onRemove} className="min-h-[48px] rounded-xl border border-[var(--border)] text-sm font-semibold text-red-500">Delete</button>
        <button type="button" onClick={() => { onSave({ note: text.trim() || undefined }); onClose(true); }} className="min-h-[48px] rounded-xl bg-[var(--primary)] text-sm font-bold text-white">Save</button>
      </div>
    </Sheet>
  );
}

/** Reading controls: speed and voice. */
export function ListenSheet({ speech, onClose }: { speech: { voices: SpeechSynthesisVoice[]; voiceURI: string; rate: number; setRate: (r: number) => void; setVoice: (v: string) => void }; onClose: () => void }) {
  const lang = typeof navigator !== 'undefined' ? navigator.language.slice(0, 2) : 'en';
  const voices = speech.voices.filter(v => v.lang.toLowerCase().startsWith(lang) || v.lang.toLowerCase().startsWith('en'));
  return (
    <Sheet title="Read aloud" onClose={onClose}>
      <p className="mb-1 text-xs font-bold text-[var(--text-muted)]">Speed</p>
      <div className="mb-4 grid grid-cols-5 gap-1.5" role="group" aria-label="Speed">
        {[0.75, 1, 1.25, 1.5, 2].map(r => (
          <button key={r} type="button" aria-pressed={speech.rate === r} onClick={() => speech.setRate(r)} className={`min-h-[44px] rounded-xl border text-sm font-semibold ${speech.rate === r ? 'border-[var(--primary)] bg-[var(--primary)] text-white' : 'border-[var(--border)] text-[var(--text)]'}`}>{r}×</button>
        ))}
      </div>
      {voices.length > 1 && (
        <>
          <label className="mb-1 block text-xs font-bold text-[var(--text-muted)]" htmlFor="voice">Voice</label>
          <select id="voice" value={speech.voiceURI} onChange={e => speech.setVoice(e.target.value)} className="min-h-[48px] w-full rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] px-3 text-base text-[var(--text)]">
            <option value="">Device default</option>
            {voices.map(v => <option key={v.voiceURI} value={v.voiceURI}>{v.name} ({v.lang})</option>)}
          </select>
        </>
      )}
      <p className="mt-3 text-xs text-[var(--text-muted)]">Uses the voices on your own device. Nothing is sent anywhere.</p>
    </Sheet>
  );
}
