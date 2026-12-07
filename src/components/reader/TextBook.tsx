'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { COLORS, PAPER, docKey, findChapters, exportMarkup, pieces, uid, useBookState, useComfort, type Mark } from '@/lib/reader/marks';
import { useSpeech } from '@/lib/reader/speech';
import { useLiveSync, type LiveSync } from '@/lib/reader/liveSync';
import { LiveBanner } from './LiveBanner';
import { ReaderFrame, barBtn, type FrameApi } from './ReaderFrame';
import { LibrarySheet, ListenSheet, MarkSheet, Sheet } from './Panels';

/**
 * A text book in real pages you swipe sideways. Only one section of the book (about 18,000
 * characters) is laid out at a time, so a whole novel opens quickly even on a slow phone.
 */
const SECTION = 18_000;
const MIN_CHAPTER_SECTION = 4_000;

interface Sel { parts: { para: number; start: number; end: number }[]; quote: string }

function sections(paras: string[], chapterAt: Set<number>): { from: number; to: number }[] {
  const out: { from: number; to: number }[] = [];
  let from = 0, size = 0;
  paras.forEach((p, i) => {
    if (i > from && (size > SECTION || (chapterAt.has(i) && size > MIN_CHAPTER_SECTION))) { out.push({ from, to: i }); from = i; size = 0; }
    size += p.length;
  });
  out.push({ from, to: paras.length });
  return out;
}

export function TextBook({ text, url, title, height, liveClass }: { text: string; url: string; title?: string; height: string; liveClass?: LiveSync }) {
  const paras = useMemo(() => text.split(/\n{2,}/).map(s => s.trim()).filter(Boolean), [text]);
  const chapters = useMemo(() => findChapters(paras), [paras]);
  const chapterAt = useMemo(() => new Set(chapters.map(c => c.loc)), [chapters]);
  const blocks = useMemo(() => sections(paras, chapterAt), [paras, chapterAt]);
  const blockOf = useCallback((para: number) => Math.max(0, blocks.findIndex(b => para >= b.from && para < b.to)), [blocks]);

  const book = useBookState(docKey(url));
  const [comfort, setComfort] = useComfort();
  const speech = useSpeech();

  const view = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const frame = useRef<FrameApi | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [block, setBlock] = useState(0);
  const [page, setPage] = useState(0);
  const [pages, setPages] = useState(1);
  const [range, setRange] = useState({ first: 0, last: 0 });
  const [drag, setDrag] = useState<number | null>(null);
  const [sel, setSel] = useState<Sel | null>(null);
  const [sheet, setSheet] = useState<'library' | 'listen' | 'text' | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [speaking, setSpeaking] = useState<number | null>(null);
  const [tick, setTick] = useState(0);

  const anchor = useRef<number | null>(null);
  const toEnd = useRef(false);
  const settled = useRef(false);
  const opened = useRef(false);
  const touch = useRef<{ x: number; y: number; horizontal: boolean | null } | null>(null);
  const wheelAt = useRef(0);
  const swiped = useRef(0);
  const live = useRef({ block: 0, page: 0 });

  // every other way the page changes (resume, jump, read-aloud) is picked up here
  useEffect(() => { live.current = { block, page }; }, [block, page]);

  const padX = Math.max(20, Math.round((size.w - 700) / 2));

  // measure the box the book sits in
  useEffect(() => {
    const el = view.current;
    if (!el) return;
    const read = () => setSize(s => (s.w === el.clientWidth && s.h === el.clientHeight ? s : { w: el.clientWidth, h: el.clientHeight }));
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // open where the reader stopped last time
  useEffect(() => {
    if (!book.ready || settled.current) return;
    anchor.current = book.state.pos || null;
    opened.current = true;
    setBlock(blockOf(book.state.pos || 0));
    setTick(t => t + 1);
  }, [book.ready, book.state.pos, blockOf]);

  const pageOfEl = useCallback((el: HTMLElement) => Math.floor(el.offsetLeft / Math.max(1, size.w)), [size.w]);

  // after every layout: count the pages, honour a requested position, and work out what is on this page
  useLayoutEffect(() => {
    const el = inner.current;
    if (!el || !size.w) return;
    const measure = () => {
      const count = Math.max(1, Math.ceil((el.scrollWidth - 2) / size.w));
      setPages(count);
      let at = Math.min(live.current.page, count - 1);
      if (anchor.current !== null) {
        const target = el.querySelector<HTMLElement>(`[data-p="${anchor.current}"]`);
        if (target) { at = Math.min(count - 1, pageOfEl(target)); anchor.current = null; settled.current = true; }
      } else if (toEnd.current) { at = count - 1; toEnd.current = false; }
      if (opened.current) settled.current = true; // a book opened from the start saves its place too
      setPage(at);
    };
    measure();
    const t = setTimeout(measure, 200); // once more after web fonts settle
    return () => clearTimeout(t);
  }, [block, size.w, size.h, comfort.size, comfort.font, comfort.lineHeight, tick, pageOfEl, padX]);

  useLayoutEffect(() => {
    const el = inner.current;
    if (!el || !size.w) return;
    const all = Array.from(el.querySelectorAll<HTMLElement>('[data-p]')).map(p => ({ n: Number(p.dataset.p), pg: pageOfEl(p) }));
    const here = all.filter(x => x.pg === page);
    const before = all.filter(x => x.pg < page);
    const f = here.length ? here[0].n : before.length ? before[before.length - 1].n : 0;
    const l = here.length ? here[here.length - 1].n : f;
    setRange(r => (r.first === f && r.last === l ? r : { first: f, last: l }));
    if (settled.current && anchor.current === null) book.setPos(f);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, pages, block, size.w, tick]);

  const jump = useCallback((para: number) => {
    anchor.current = para;
    setBlock(blockOf(para));
    setSheet(null);
    setTick(t => t + 1);
  }, [blockOf]);

  // In a live class the host's place (a paragraph number) is shared and students follow it
  const liveSync = useLiveSync(liveClass, docKey(url), para => jump(para));
  const { announce, noteMine } = liveSync;
  useEffect(() => { if (settled.current) { announce(range.first); noteMine(range.first, range.last); } }, [range, announce, noteMine]);

  const go = useCallback((dir: 1 | -1) => {
    const { block: b, page: p } = live.current;
    // the position is updated at once, so two quick taps or key presses move two pages
    if (dir > 0) {
      if (p < pages - 1) { live.current = { block: b, page: p + 1 }; setPage(p + 1); }
      else if (b < blocks.length - 1) { live.current = { block: b + 1, page: 0 }; setBlock(b + 1); setPage(0); }
    } else if (p > 0) { live.current = { block: b, page: p - 1 }; setPage(p - 1); }
    else if (b > 0) { toEnd.current = true; live.current = { block: b - 1, page: 0 }; setBlock(b - 1); }
  }, [pages, blocks.length]);

  /* ----- what the finger and keyboard do ----- */

  const hasSelection = () => !!window.getSelection()?.toString();
  const onTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length > 1 || hasSelection()) { touch.current = null; return; }
    touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, horizontal: null };
  };
  const onTouchMove = (e: React.TouchEvent) => {
    const t = touch.current;
    if (!t) return;
    if (hasSelection()) { touch.current = null; setDrag(null); return; }
    const dx = e.touches[0].clientX - t.x, dy = e.touches[0].clientY - t.y;
    if (t.horizontal === null && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) t.horizontal = Math.abs(dx) > Math.abs(dy);
    if (t.horizontal) {
      const atStart = live.current.page === 0 && live.current.block === 0, atEnd = live.current.page >= pages - 1 && live.current.block >= blocks.length - 1;
      setDrag(((dx > 0 && atStart) || (dx < 0 && atEnd)) ? dx / 4 : dx);
    }
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    const t = touch.current;
    touch.current = null;
    if (!t || !t.horizontal) { setDrag(null); return; }
    const dx = e.changedTouches[0].clientX - t.x;
    setDrag(null);
    if (dx < -Math.min(70, size.w * 0.18)) go(1);
    else if (dx > Math.min(70, size.w * 0.18)) go(-1);
    swiped.current = Date.now(); // the click that follows a swipe is ignored
  };

  const onClick = (e: React.MouseEvent) => {
    if (Date.now() - swiped.current < 350 || hasSelection()) return;
    const target = e.target as HTMLElement;
    const m = target.closest<HTMLElement>('[data-mark]');
    if (m) { setEditing(m.dataset.mark || null); return; }
    const rect = view.current?.getBoundingClientRect();
    if (!rect) return;
    const x = (e.clientX - rect.left) / rect.width;
    if (x < 0.22) go(-1);
    else if (x > 0.78) go(1);
    else frame.current?.toggleChrome();
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowRight' || e.key === 'PageDown' || (e.key === ' ' && !e.shiftKey)) { e.preventDefault(); go(1); }
    else if (e.key === 'ArrowLeft' || e.key === 'PageUp' || (e.key === ' ' && e.shiftKey)) { e.preventDefault(); go(-1); }
  };
  const onWheel = (e: React.WheelEvent) => {
    if (!frame.current?.immersive) return;
    const now = Date.now();
    if (now - wheelAt.current < 450 || Math.abs(e.deltaY) + Math.abs(e.deltaX) < 30) return;
    wheelAt.current = now;
    go((Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) > 0 ? 1 : -1);
  };

  /* ----- selecting text ----- */

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const read = () => {
      const s = window.getSelection();
      const el = inner.current;
      if (!s || s.isCollapsed || !s.rangeCount || !el) { setSel(null); return; }
      const r = s.getRangeAt(0);
      if (!el.contains(r.commonAncestorContainer)) { setSel(null); return; }
      const parts: Sel['parts'] = [];
      el.querySelectorAll<HTMLElement>('[data-p]').forEach(p => {
        if (!r.intersectsNode(p)) return;
        const len = (p.textContent || '').length;
        let start = 0, end = len;
        if (p.contains(r.startContainer)) { const a = document.createRange(); a.selectNodeContents(p); a.setEnd(r.startContainer, r.startOffset); start = a.toString().length; }
        if (p.contains(r.endContainer)) { const a = document.createRange(); a.selectNodeContents(p); a.setEnd(r.endContainer, r.endOffset); end = a.toString().length; }
        if (end > start) parts.push({ para: Number(p.dataset.p), start, end });
      });
      setSel(parts.length ? { parts, quote: s.toString().trim().slice(0, 600) } : null);
    };
    const on = () => { clearTimeout(timer); timer = setTimeout(read, 160); };
    document.addEventListener('selectionchange', on);
    return () => { document.removeEventListener('selectionchange', on); clearTimeout(timer); };
  }, []);

  const highlight = (color: string, withNote = false) => {
    if (!sel) return;
    const group = sel.parts.length > 1 ? uid() : undefined;
    const made: Mark[] = sel.parts.map(p => ({ id: uid(), kind: 'highlight', loc: p.para, start: p.start, end: p.end, group, color, quote: paras[p.para].slice(p.start, p.end), at: Date.now() }));
    book.add(made);
    window.getSelection()?.removeAllRanges();
    setSel(null);
    if (withNote) setEditing(made[0].id);
  };

  /* ----- bookmarks, listening, saving ----- */

  const bookmarkHere = book.state.marks.filter(m => m.kind === 'bookmark' && m.loc >= range.first && m.loc <= range.last);
  const toggleBookmark = () => {
    if (bookmarkHere.length) bookmarkHere.forEach(m => book.remove(m.id));
    else book.add([{ id: uid(), kind: 'bookmark', loc: range.first, quote: (paras[range.first] || '').slice(0, 90), at: Date.now() }]);
  };

  const follow = useCallback((para: number) => {
    const el = inner.current?.querySelector<HTMLElement>(`[data-p="${para}"]`);
    if (!el) { jump(para); return; }
    const pg = pageOfEl(el);
    if (pg !== live.current.page) setPage(Math.min(pg, pages - 1));
  }, [jump, pageOfEl, pages]);

  const listen = (from: number) => {
    window.getSelection()?.removeAllRanges();
    setSel(null);
    speech.play(paras, from, i => { setSpeaking(i); follow(i); }, () => setSpeaking(null));
  };
  const playButton = () => {
    if (speech.state === 'playing') speech.pause();
    else if (speech.state === 'paused') speech.resume();
    else listen(range.first);
  };
  useEffect(() => { if (speech.state === 'idle') setSpeaking(null); }, [speech.state]);

  const where = (m: Mark) => {
    const c = [...chapters].reverse().find(x => x.loc <= m.loc);
    return c ? c.label : `${Math.round((m.loc / Math.max(1, paras.length - 1)) * 100)}% through the book`;
  };
  const editingMark = editing ? book.state.marks.find(m => m.id === editing) : undefined;

  const paper = PAPER[comfort.theme];
  const fontCss = comfort.font === 'sans' ? 'system-ui, -apple-system, "Segoe UI", sans-serif' : comfort.font === 'mono' ? '"Courier New", Consolas, monospace' : 'Georgia, "Times New Roman", serif';
  const doc = Math.round((range.first / Math.max(1, paras.length - 1)) * 100);
  const marksByPara = useMemo(() => {
    const map = new Map<number, Mark[]>();
    for (const m of book.state.marks) if (m.kind === 'highlight') map.set(m.loc, [...(map.get(m.loc) || []), m]);
    return map;
  }, [book.state.marks]);

  const b = blocks[block] || blocks[0];
  const btn = 'min-h-[44px] flex-1 rounded-xl text-sm font-semibold text-[var(--text)] hover:bg-[var(--surface-hover)]';

  return (
    <ReaderFrame
      title={title}
      height={height}
      bg={paper?.bg ?? 'var(--bg-secondary)'}
      top={<button type="button" onClick={toggleBookmark} className={barBtn} aria-pressed={bookmarkHere.length > 0} aria-label={bookmarkHere.length ? 'Remove bookmark' : 'Bookmark this page'} title="Bookmark">{bookmarkHere.length ? '★' : '☆'}</button>}
      bottom={
        <div className="px-2 pb-1 pt-1.5">
          <div className="mx-1 mb-1 flex items-center gap-2 text-[11px] text-[var(--text-muted)]">
            <div className="h-1 flex-1 overflow-hidden rounded-full bg-[var(--border)]"><div className="accent-gradient h-full rounded-full transition-[width] duration-300" style={{ width: `${doc}%` }} /></div>
            <span className="tabular-nums">{doc}% · page {Math.min(page + 1, pages)} of {pages}{blocks.length > 1 ? ` (part ${block + 1}/${blocks.length})` : ''}</span>
          </div>
          <div className="flex gap-1">
            <button type="button" className={btn} onClick={() => setSheet('library')}>☰ Contents</button>
            {speech.supported && <button type="button" className={btn} onClick={playButton} aria-label={speech.state === 'playing' ? 'Pause reading aloud' : 'Read aloud'}>{speech.state === 'playing' ? '⏸ Pause' : '🔊 Listen'}</button>}
            {speech.supported && speech.state !== 'idle' && <button type="button" className="min-h-[44px] w-12 rounded-xl text-sm text-[var(--text)]" onClick={() => setSheet('listen')} aria-label="Reading speed and voice">⚙</button>}
            {speech.supported && speech.state !== 'idle' && <button type="button" className="min-h-[44px] w-12 rounded-xl text-sm text-[var(--text)]" onClick={speech.stop} aria-label="Stop reading aloud">■</button>}
            <button type="button" className={btn} onClick={() => setSheet('text')}>Aa</button>
          </div>
        </div>
      }
      overlay={
        <>
          <LiveBanner live={liveSync} />
          {sel && !editing && (
            <div className="absolute inset-x-3 bottom-20 z-20 mx-auto flex max-w-md items-center justify-between gap-1 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-1.5 shadow-xl" role="toolbar" aria-label="Selected text">
              {Object.entries(COLORS).map(([name, c]) => <button key={name} type="button" aria-label={`Highlight ${name}`} onClick={() => highlight(name)} className="h-11 w-11 shrink-0 rounded-full border-2 border-[var(--border)]" style={{ background: c }} />)}
              <button type="button" onClick={() => highlight('yellow', true)} className="min-h-[44px] rounded-xl px-2 text-sm font-semibold text-[var(--text)]">Note</button>
              {speech.supported && <button type="button" onClick={() => listen(sel.parts[0].para)} className="min-h-[44px] rounded-xl px-2 text-sm font-semibold text-[var(--text)]" aria-label="Read aloud from here">🔊</button>}
              <button type="button" onClick={async () => { try { await navigator.clipboard.writeText(sel.quote); } catch { /* not available */ } window.getSelection()?.removeAllRanges(); setSel(null); }} className="min-h-[44px] rounded-xl px-2 text-sm font-semibold text-[var(--text)]">Copy</button>
            </div>
          )}
          {sheet === 'library' && (
            <LibrarySheet title={title || 'This book'} chapters={chapters} marks={book.state.marks} where={where}
              onJump={loc => jump(loc)} onRemove={book.remove}
              onExportText={() => exportMarkup(title || 'Notes', book.state.marks, where)} onClose={() => setSheet(null)} />
          )}
          {sheet === 'listen' && <ListenSheet speech={speech} onClose={() => setSheet(null)} />}
          {sheet === 'text' && (
            <Sheet title="Text and page" onClose={() => setSheet(null)}>
              <div className="mb-3 grid grid-cols-2 gap-2">
                <button type="button" className="min-h-[48px] rounded-xl border border-[var(--border)] text-sm font-semibold text-[var(--text)]" onClick={() => setComfort({ size: Math.max(14, comfort.size - 1) })} aria-label="Smaller text">A−</button>
                <button type="button" className="min-h-[48px] rounded-xl border border-[var(--border)] text-base font-semibold text-[var(--text)]" onClick={() => setComfort({ size: Math.min(26, comfort.size + 1) })} aria-label="Larger text">A+</button>
              </div>
              <div className="mb-3 grid grid-cols-3 gap-2" role="group" aria-label="Font">
                {(['serif', 'sans', 'mono'] as const).map(f => <button key={f} type="button" aria-pressed={comfort.font === f} onClick={() => setComfort({ font: f })} className={`min-h-[44px] rounded-xl border text-sm font-semibold capitalize ${comfort.font === f ? 'border-transparent accent-gradient' : 'border-[var(--border)] text-[var(--text)]'}`}>{f}</button>)}
              </div>
              <div className="mb-3 grid grid-cols-4 gap-2" role="group" aria-label="Page colour">
                {(['default', 'light', 'sepia', 'dark'] as const).map(t => <button key={t} type="button" aria-pressed={comfort.theme === t} onClick={() => setComfort({ theme: t })} className={`min-h-[44px] rounded-xl border-2 text-xs font-semibold ${comfort.theme === t ? 'border-[var(--primary)]' : 'border-[var(--border)]'}`} style={{ background: PAPER[t]?.bg, color: PAPER[t]?.text ?? 'var(--text)' }}>{t === 'default' ? 'Site' : t[0].toUpperCase() + t.slice(1)}</button>)}
              </div>
              <label className="block text-xs font-bold text-[var(--text-muted)]" htmlFor="lh">Line spacing</label>
              <input id="lh" type="range" min={1.4} max={2.2} step={0.1} value={comfort.lineHeight} onChange={e => setComfort({ lineHeight: Number(e.target.value) })} className="w-full accent-[var(--primary)]" />
            </Sheet>
          )}
          {editingMark && (
            <MarkSheet key={editingMark.id} mark={editingMark} quote={editingMark.group ? book.state.marks.filter(x => x.group === editingMark.group).map(x => x.quote || '').join(' ') : editingMark.quote || ''}
              onSave={patch => book.edit(editingMark.id, patch)} onRemove={() => { book.remove(editingMark.id); setEditing(null); }} onClose={() => setEditing(null)} />
          )}
        </>
      }
    >
      {api => {
        frame.current = api;
        return (
          <div ref={view} tabIndex={0} role="region" aria-label={`${title || 'Book'}. Swipe sideways or use the arrow keys to turn pages`}
            className="absolute inset-0 overflow-hidden focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
            style={{ touchAction: 'pan-y', color: paper?.text ?? 'var(--text)', fontFamily: fontCss, fontSize: comfort.size, lineHeight: comfort.lineHeight }}
            onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd} onClick={onClick} onKeyDown={onKeyDown} onWheel={onWheel}>
            {size.w > 0 && (
              <div ref={inner} className="relative"
                style={{
                  width: size.w, height: size.h, boxSizing: 'border-box', padding: `${api.immersive ? 56 : 18}px ${padX}px ${api.immersive ? 76 : 18}px`,
                  columnWidth: Math.max(120, size.w - 2 * padX), columnGap: 2 * padX, columnFill: 'auto',
                  transform: `translateX(${-page * size.w + (drag ?? 0)}px)`, transition: drag === null ? 'transform 260ms ease' : 'none', willChange: 'transform',
                }}>
                {paras.slice(b.from, b.to).map((p, k) => {
                  const n = b.from + k;
                  const heading = chapterAt.has(n);
                  return (
                    <p key={n} data-p={n} className={heading ? 'font-bold' : ''}
                      style={{ margin: heading ? '0.4em 0 0.8em' : '0 0 0.85em', fontSize: heading ? '1.2em' : undefined, breakAfter: heading ? 'avoid-column' : undefined, orphans: 2, widows: 2, hyphens: 'auto', overflowWrap: 'anywhere', background: speaking === n ? 'rgba(110,193,234,.25)' : undefined, borderRadius: 4 }}>
                      {pieces(p, marksByPara.get(n) || []).map((x, i) => x.mark
                        ? <mark key={i} data-mark={x.mark.id} style={{ background: COLORS[x.mark.color || 'yellow'], color: '#1a1a1a', borderRadius: 3, borderBottom: x.mark.note ? '2px solid #f59e0b' : undefined, cursor: 'pointer' }}>{x.text}</mark>
                        : x.text)}
                    </p>
                  );
                })}
              </div>
            )}
            {/* page-turn buttons for mouse users; touch screens swipe */}
            <button type="button" onClick={() => go(-1)} aria-label="Previous page" className="absolute left-1 top-1/2 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/30 text-white backdrop-blur-sm hover:bg-black/50 [@media(pointer:fine)]:flex">‹</button>
            <button type="button" onClick={() => go(1)} aria-label="Next page" className="absolute right-1 top-1/2 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/30 text-white backdrop-blur-sm hover:bg-black/50 [@media(pointer:fine)]:flex">›</button>
          </div>
        );
      }}
    </ReaderFrame>
  );
}
