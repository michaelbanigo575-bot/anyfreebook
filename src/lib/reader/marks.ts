'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { storageGet, storageSet } from '@/lib/safeStorage';

/**
 * What a reader keeps about one book on this device: where they stopped, and their
 * bookmarks, highlights and notes. For a text book `loc` is a paragraph number; for a PDF it is a page.
 */
export type MarkKind = 'bookmark' | 'highlight' | 'note';
export interface Mark {
  id: string;
  kind: MarkKind;
  loc: number;
  /** Highlights only: where inside paragraph `loc` the colour starts and ends. */
  start?: number;
  end?: number;
  /** Highlights cut across paragraphs share one group, so they are removed together. */
  group?: string;
  color?: string;
  quote?: string;
  note?: string;
  at: number;
}
export interface BookState { pos: number; marks: Mark[] }

export const COLORS: Record<string, string> = { yellow: '#fde68a', green: '#a7f3d0', blue: '#bae6fd', pink: '#fbcfe8' };
const PREFIX = 'afb-reader:';
const MAX_MARKS = 500;

/** A short stable key for a book, from its web address without the query. */
export function docKey(url: string): string {
  const s = url.split('?')[0].split('#')[0];
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

export function useBookState(key: string) {
  const [state, setState] = useState<BookState>({ pos: 0, marks: [] });
  const [ready, setReady] = useState(false);
  const latest = useRef<BookState>({ pos: 0, marks: [] });
  const loaded = useRef(false);

  useEffect(() => {
    loaded.current = false;
    let next: BookState = { pos: 0, marks: [] };
    try {
      const v = JSON.parse(storageGet(PREFIX + key) || 'null');
      if (v && Array.isArray(v.marks)) next = { pos: Number(v.pos) || 0, marks: v.marks.slice(0, MAX_MARKS) };
    } catch { /* start empty */ }
    latest.current = next;
    setState(next);
    loaded.current = true;
    setReady(true);
  }, [key]);

  // Saved only when the reader changes something, never as a side effect of loading,
  // so a book's saved marks can't be overwritten by an empty copy.
  const apply = useCallback((fn: (s: BookState) => BookState) => {
    const next = fn(latest.current);
    if (next === latest.current) return;
    latest.current = next;
    setState(next);
    if (loaded.current) storageSet(PREFIX + key, JSON.stringify(next));
  }, [key]);

  const setPos = useCallback((pos: number) => apply(s => (s.pos === pos ? s : { ...s, pos })), [apply]);
  const add = useCallback((marks: Mark[]) => apply(s => ({ ...s, marks: [...s.marks, ...marks].slice(-MAX_MARKS) })), [apply]);
  const remove = useCallback((id: string) => apply(s => {
    const target = s.marks.find(m => m.id === id);
    return { ...s, marks: s.marks.filter(m => m.id !== id && !(target?.group && m.group === target.group)) };
  }), [apply]);
  const edit = useCallback((id: string, patch: Partial<Mark>) => apply(s => {
    const target = s.marks.find(m => m.id === id);
    return { ...s, marks: s.marks.map(m => (m.id === id || (target?.group && m.group === target.group && !('note' in patch)) ? { ...m, ...patch } : m)) };
  }), [apply]);
  return { state, ready, setPos, add, remove, edit };
}

/* ---------- reading comfort, shared with the article reader's saved settings ---------- */

export interface Comfort { font: 'serif' | 'sans' | 'mono'; size: number; lineHeight: number; theme: 'default' | 'light' | 'sepia' | 'dark' }
const COMFORT_KEY = 'afb_reader_prefs';
const COMFORT_DEFAULT: Comfort = { font: 'serif', size: 18, lineHeight: 1.7, theme: 'default' };

export function useComfort() {
  const [c, setC] = useState<Comfort>(COMFORT_DEFAULT);
  useEffect(() => {
    try {
      const v = JSON.parse(storageGet(COMFORT_KEY) || '{}');
      setC({
        font: ['serif', 'sans', 'mono'].includes(v.font) ? v.font : COMFORT_DEFAULT.font,
        size: Math.min(26, Math.max(14, Number(v.size) || COMFORT_DEFAULT.size)),
        lineHeight: Math.min(2.2, Math.max(1.4, Number(v.lineHeight) || COMFORT_DEFAULT.lineHeight)),
        theme: ['default', 'light', 'sepia', 'dark'].includes(v.theme) ? v.theme : 'default',
      });
    } catch { /* defaults */ }
  }, []);
  const set = useCallback((patch: Partial<Comfort>) => setC(prev => {
    const next = { ...prev, ...patch };
    try { storageSet(COMFORT_KEY, JSON.stringify({ ...JSON.parse(storageGet(COMFORT_KEY) || '{}'), ...next })); } catch { /* not remembered */ }
    return next;
  }), []);
  return [c, set] as const;
}

export const PAPER: Record<Comfort['theme'], { bg: string; text: string } | null> = {
  default: null,
  light: { bg: '#ffffff', text: '#1a1a1a' },
  sepia: { bg: '#f4ecd8', text: '#433422' },
  dark: { bg: '#121212', text: '#e6e6e6' },
};

/* ---------- text helpers ---------- */

export interface Chapter { label: string; loc: number }

const HEADING = /^(chapter|book|part|section|canto|act|scene|volume|preface|prologue|epilogue|introduction|contents|appendix)\b[\s.:\-—]*[\divxlcIVXLC]*[.:]?\s*.{0,60}$/i;

/** Chapter headings picked out of plain text: short lines that start like "Chapter 3" or "Part II". */
export function findChapters(paragraphs: string[]): Chapter[] {
  const out: Chapter[] = [];
  paragraphs.forEach((p, i) => {
    const line = p.trim();
    if (line.length > 0 && line.length <= 80 && !line.includes('\n') && HEADING.test(line) && !/[,;]$/.test(line)) out.push({ label: line, loc: i });
  });
  return out.length >= 2 ? out.slice(0, 300) : [];
}

export interface Piece { text: string; mark?: Mark }

/** Cuts one paragraph into plain and highlighted pieces. Overlaps are dropped, earliest first. */
export function pieces(text: string, marks: Mark[]): Piece[] {
  const hl = marks.filter(m => m.kind === 'highlight' && m.start !== undefined && m.end !== undefined && m.end > m.start)
    .sort((a, b) => a.start! - b.start!);
  if (!hl.length) return [{ text }];
  const out: Piece[] = [];
  let at = 0;
  for (const m of hl) {
    const s = Math.max(m.start!, at), e = Math.min(m.end!, text.length);
    if (e <= s) continue;
    if (s > at) out.push({ text: text.slice(at, s) });
    out.push({ text: text.slice(s, e), mark: m });
    at = e;
  }
  if (at < text.length) out.push({ text: text.slice(at) });
  return out;
}

/** Splits long text at sentence ends, because speech engines stall on very long pieces. */
export function sentences(text: string, max = 220): string[] {
  const parts = text.replace(/\s+/g, ' ').match(/[^.!?…]+[.!?…]+["”')\]]*\s*|[^.!?…]+$/g) || [text];
  const out: string[] = [];
  let cur = '';
  for (const p of parts) {
    if (cur && (cur + p).length > max) { out.push(cur.trim()); cur = ''; }
    if (p.length > max) { for (let i = 0; i < p.length; i += max) out.push(p.slice(i, i + max).trim()); } else cur += p;
  }
  if (cur.trim()) out.push(cur.trim());
  return out.filter(Boolean);
}

/** Notes and highlights as the simple mark-up the Word maker understands. */
export function exportMarkup(title: string, marks: Mark[], where: (m: Mark) => string): string {
  const keep = [...marks].sort((a, b) => a.loc - b.loc || (a.start ?? 0) - (b.start ?? 0) || a.at - b.at);
  if (!keep.length) return `# ${title}\n\nNo notes or highlights yet.`;
  const seen = new Set<string>();
  const lines: string[] = [`# ${title}`, ''];
  for (const m of keep) {
    if (m.group) { if (seen.has(m.group)) continue; seen.add(m.group); }
    const quote = m.group ? keep.filter(x => x.group === m.group).map(x => x.quote || '').join(' ') : m.quote || '';
    const head = m.kind === 'bookmark' ? `Bookmark, ${where(m)}` : where(m);
    lines.push(`## ${head}`);
    if (quote) lines.push(`“${quote.trim()}”`);
    if (m.note) lines.push(`- Note: ${m.note}`);
    lines.push('');
  }
  return lines.join('\n').trim();
}
