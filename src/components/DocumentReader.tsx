'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { TextBook } from '@/components/reader/TextBook';
import { announcePage } from '@/components/reader/ReadingClock';
import { ReaderFrame, barBtn } from '@/components/reader/ReaderFrame';
import { LibrarySheet, ListenSheet, MarkSheet } from '@/components/reader/Panels';
import { AiSheet, PageToast, TapMenu, fingerGap } from '@/components/reader/Touch';
import { docKey, exportMarkup, uid, useBookState, type Chapter, type Mark } from '@/lib/reader/marks';
import { useSpeech } from '@/lib/reader/speech';
import { useLiveSync, type LiveSync } from '@/lib/reader/liveSync';
import { LiveBanner } from '@/components/reader/LiveBanner';

/**
 * The ANYFREEBOOK Reader — our own branded document viewer, used everywhere
 * a document appears on the site (publications, class materials, uploads).
 *
 * PDFs render through PDF.js on a canvas with our controls: page turns,
 * zoom, fullscreen, download. Images get a zoomable view. Site pages embed
 * directly; anything else falls back to an iframe so nothing ever dead-ends.
 */

type Mode = 'pdf' | 'image' | 'embed' | 'text';

interface Props {
  url: string;
  title?: string;
  height?: string; // CSS height for the stage, default 65vh
  mode?: Mode;     // optional override (e.g. force 'text' for a Gutenberg .txt)
  /** In a live class: the host's place is shared and students follow it. */
  live?: LiveSync;
}

function detectMode(url: string): Mode {
  // Extension-sniff regardless of host — a same-origin bucket (Supabase
  // storage) can hold any file type, so "it's on our storage" was never a
  // valid signal that a file is a PDF (it previously misrouted uploaded
  // Word/PowerPoint/Excel files into the PDF viewer, which then failed and
  // fell back to a raw iframe that renders those formats as blank white).
  const clean = url.split('?')[0].split('#')[0];
  if (/\.(png|jpe?g|gif|webp|svg)$/i.test(clean)) return 'image';
  if (/\.pdf$/i.test(clean)) return 'pdf';
  if (/\.(txt|text)$/i.test(clean)) return 'text';
  return 'embed'; // covers .docx/.pptx/.xlsx (routed to Google's viewer below) and anything else
}

/** External http(s) files must be fetched same-origin (CORS) — route them through our book proxy. */
function isExternal(url: string): boolean {
  return /^https?:\/\//i.test(url) && !url.includes('supabase.co/storage');
}
export function proxied(url: string): string {
  return isExternal(url) ? `/api/book-proxy?url=${encodeURIComponent(url)}` : url;
}

export function DocumentReader({ url, title, height = 'clamp(260px, 40vh, 440px)', mode: modeOverride, live }: Props) {
  const mode = modeOverride || detectMode(url);
  const [pdfFailed, setPdfFailed] = useState(false);

  if (mode === 'image') return <ImageStage url={url} title={title} height={height} />;
  if (mode === 'text') return <TextStage url={url} title={title} height={height} live={live} />;
  if (mode === 'pdf' && !pdfFailed) return <PdfStage url={url} title={title} height={height} live={live} onFail={() => setPdfFailed(true)} />;

  // Phones cannot show a PDF inside a page (they show a grey "Open" box), so say what happened and offer the ways on
  if (pdfFailed && typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches) {
    return (
      <div className="rounded-2xl overflow-hidden border border-[var(--border-subtle)] bg-[var(--surface)]">
        <ReaderBar title={title} url={url} />
        <div className="flex flex-col items-center justify-center text-center gap-3 p-8" style={{ minHeight: 240 }}>
          <p className="text-4xl" aria-hidden>📄</p>
          <p className="text-base font-semibold text-[var(--text)]">This PDF didn&apos;t open here</p>
          <p className="text-sm text-[var(--text-secondary)] max-w-sm">Try again, or open it in your phone&apos;s PDF viewer.</p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button type="button" onClick={() => setPdfFailed(false)} className="min-h-[44px] px-5 rounded-xl accent-gradient text-sm font-semibold">Try again</button>
            <a href={proxied(url)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center min-h-[44px] px-5 rounded-xl border border-[var(--border)] text-sm font-semibold text-[var(--text)]">Open the PDF</a>
          </div>
        </div>
      </div>
    );
  }

  // Site-relative pages and unsupported formats: plain embed, Office docs via Google's viewer
  const src = pdfFailed
    ? proxied(url) // a PDF PDF.js couldn't parse — let the browser's native viewer try, same-origin
    : url.startsWith('/')
      ? url
      : /\.(docx?|pptx?|xlsx?)(\?|$)/i.test(url)
        ? `https://docs.google.com/gview?url=${encodeURIComponent(url)}&embedded=true`
        : url;
  return (
    <div className="rounded-2xl overflow-hidden border border-[var(--border-subtle)] bg-[var(--surface)]">
      <ReaderBar title={title} url={url} />
      <iframe src={src} title={title || 'Document'} className="w-full bg-white" style={{ height }} />
    </div>
  );
}

/* ---------- shared branded top bar ---------- */

function ReaderBar({ title, url, children }: { title?: string; url: string; children?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)]">
      <div className="flex items-center gap-2 min-w-0">
        <span className="text-sm">📖</span>
        <span className="text-[11px] font-bold text-[var(--text)] whitespace-nowrap">ANYFREEBOOK Reader</span>
        {title && <span className="text-[11px] text-[var(--text-muted)] truncate">· {title}</span>}
      </div>
      <div className="flex items-center gap-1.5 flex-shrink-0">
        {children}
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          download
          className="px-2 py-1 rounded-md text-[11px] font-semibold text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
          title="Download / open original"
        >
          ⬇
        </a>
      </div>
    </div>
  );
}

/* ---------- image viewer ---------- */

function ImageStage({ url, title, height }: { url: string; title?: string; height: string }) {
  const [zoomed, setZoomed] = useState(false);
  return (
    <div className="rounded-2xl overflow-hidden border border-[var(--border-subtle)] bg-[var(--surface)]">
      <ReaderBar title={title} url={url}>
        <button
          onClick={() => setZoomed(z => !z)}
          className="px-2 py-1 rounded-md text-[11px] font-semibold text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
        >
          {zoomed ? '🔍−' : '🔍+'}
        </button>
      </ReaderBar>
      <div className="overflow-auto bg-[var(--bg-secondary)]" style={{ maxHeight: height }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={url}
          alt={title || 'Document'}
          onClick={() => setZoomed(z => !z)}
          className={`cursor-zoom-in transition-all ${zoomed ? 'w-[160%] max-w-none cursor-zoom-out' : 'w-full object-contain'}`}
        />
      </div>
    </div>
  );
}

/* ---------- plain-text viewer (Gutenberg .txt etc.) ---------- */

/** Trim Project Gutenberg's license boilerplate to the actual work. */
function cleanGutenbergText(raw: string): string {
  let t = raw.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  const start = t.match(/\*\*\*\s*START OF (THE|THIS) PROJECT GUTENBERG[\s\S]*?\*\*\*/i);
  if (start) t = t.slice((start.index || 0) + start[0].length);
  const end = t.match(/\*\*\*\s*END OF (THE|THIS) PROJECT GUTENBERG[\s\S]*?\*\*\*/i);
  if (end) t = t.slice(0, end.index);
  return t.trim();
}

/** HTML (a reading page served where plain text was expected) → readable text, never raw markup. */
function htmlToReadable(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('script,style,noscript,nav,header,footer,form,svg,iframe').forEach(n => n.remove());
  doc.querySelectorAll('br').forEach(b => b.replaceWith('\n'));
  doc.querySelectorAll('p,div,h1,h2,h3,h4,h5,h6,li,tr,blockquote,pre,section,article').forEach(b => b.append('\n\n'));
  return (doc.body?.textContent || '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

function looksLikeHtml(sample: string): boolean {
  return /^\s*(<!doctype html|<html|<head|<body)/i.test(sample) || (sample.match(/<\/?[a-z][a-z0-9]*[\s>]/gi) || []).length > 12;
}

/** Hard-wrapped plain text (Gutenberg wraps at ~70 columns) reflows to the screen width; verse and lists keep their breaks. */
function reflow(text: string): string {
  return text.split(/\n{2,}/).map(par => {
    const lines = par.split('\n');
    if (lines.length < 2) return par;
    const avg = lines.reduce((n, l) => n + l.trim().length, 0) / lines.length;
    const indented = lines.filter(l => /^\s{2,}\S/.test(l)).length > lines.length / 2;
    return avg > 48 && !indented ? lines.map(l => l.trim()).join(' ') : par;
  }).join('\n\n');
}

/** Raw bytes → clean readable text, or null when the file is not text at all (PDF, EPUB/zip, binary). */
function bytesToReadable(buf: ArrayBuffer): string | null {
  const magic = String.fromCharCode(...Array.from(new Uint8Array(buf.slice(0, 4))));
  if (magic.startsWith('%PDF') || magic.startsWith('PK')) return null;
  let raw = new TextDecoder('utf-8').decode(buf);
  const bad = (raw.slice(0, 4000).match(/[�\u0000-\u0008\u000E-\u001F]/g) || []).length;
  if (bad > 40) return null;
  if (looksLikeHtml(raw.slice(0, 3000))) raw = htmlToReadable(raw);
  const out = reflow(cleanGutenbergText(raw));
  return out.length > 200 ? out : null;
}

function TextStage({ url, title, height, live }: { url: string; title?: string; height: string; live?: LiveSync }) {
  const [text, setText] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(proxied(url));
        if (!res.ok) throw new Error(String(res.status));
        const readable = bytesToReadable(await res.arrayBuffer());
        if (readable === null) throw new Error('not-text');
        if (!cancelled) setText(readable);
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => { cancelled = true; };
  }, [url]);

  if (failed) {
    return (
      <div className="rounded-2xl overflow-hidden border border-[var(--border-subtle)] bg-[var(--surface)]">
        <ReaderBar title={title} url={url} />
        <div className="flex flex-col items-center justify-center text-center gap-3 p-8" style={{ minHeight: 240 }}>
          <p className="text-4xl">📖</p>
          <p className="text-base font-semibold text-[var(--text)]">This book can&apos;t be shown as text here</p>
          <p className="text-sm text-[var(--text-secondary)] max-w-sm">Open the original file instead. It will open in your browser or reading app.</p>
          <a href={url} target="_blank" rel="noopener noreferrer" className="px-5 py-2.5 rounded-xl accent-gradient text-sm font-semibold">Open original</a>
        </div>
      </div>
    );
  }

  if (text === null) {
    return (
      <div className="rounded-2xl overflow-hidden border border-[var(--border-subtle)] bg-[var(--surface)]">
        <ReaderBar title={title} url={url} />
        <div className="flex flex-col items-center justify-center gap-3 text-[var(--text-muted)] text-sm bg-[var(--bg-secondary)]" style={{ height }}>
          <span className="w-8 h-8 rounded-full border-2 border-[var(--border)] border-t-[var(--primary)] animate-spin" />
          Opening in the ANYFREEBOOK Reader…
        </div>
      </div>
    );
  }

  return <TextBook text={text} url={url} title={title} height={height} liveClass={live} />;
}

/* ---------- PDF viewer (PDF.js) — TikTok-style vertical swipe between pages ---------- */

interface PdfDoc {
  numPages: number;
  getPage: (n: number) => Promise<{
    getViewport: (o: { scale: number }) => { width: number; height: number };
    render: (o: { canvasContext: CanvasRenderingContext2D; viewport: { width: number; height: number } }) => PdfRenderTask;
    /** pdf.js frees the document's font/image/worker resources through this. */
    cleanup: () => void;
    getTextContent: () => Promise<{ items: { str?: string }[] }>;
  }>;
  /** Releases the worker + document resources. Required to avoid leaking memory. */
  destroy: () => Promise<void>;
  getOutline: () => Promise<{ title: string; dest: unknown; items?: unknown[] }[] | null>;
  getDestination: (id: string) => Promise<unknown[] | null>;
  getPageIndex: (ref: unknown) => Promise<number>;
}

/**
 * What pdf.js hands back from `page.render()`.
 *
 * The `cancel` method is the important part: pdf.js refuses to render the same
 * canvas twice at once, so a second render for a page has to cancel and await
 * the first one.
 */
interface PdfRenderTask {
  promise: Promise<void>;
  cancel: () => void;
}

function PdfStage({ url, title, height, live, onFail }: { url: string; title?: string; height: string; live?: LiveSync; onFail: () => void }) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const sectionRefs = useRef<(HTMLDivElement | null)[]>([]);
  const canvasRefs = useRef<(HTMLCanvasElement | null)[]>([]);
  const renderedAtZoom = useRef<Map<number, string>>(new Map()); // page -> zoom/fit key it was last rendered at
  // page -> the render currently in flight, so a second request for the same
  // page can cancel and await the first instead of racing it on one canvas.
  const renderTasks = useRef<Map<number, PdfRenderTask>>(new Map());
  const docRef = useRef<PdfDoc | null>(null);
  const restored = useRef(false);
  const resumed = useRef(false);
  const pageRef = useRef(1);

  const [numPages, setNumPages] = useState(0);
  const [page, setPage] = useState(1);
  useEffect(() => { if (numPages) announcePage(page, numPages); }, [page, numPages]);
  const [zoom, setZoom] = useState(1);
  // Bumped when the viewport changes: the fit scale is derived from the
  // section size, so a cached page render is letterboxed at the old size
  // until the cache is invalidated.
  const [fitRevision, setFitRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [sheet, setSheet] = useState<'library' | 'listen' | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  const [menu, setMenu] = useState(false);
  const [ai, setAi] = useState<string | null>(null);
  const [toast, setToast] = useState(0);
  const [pinchScale, setPinchScale] = useState<number | null>(null);
  const pinch = useRef<{ gap: number } | null>(null);
  const tapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const touchAt = useRef<{ x: number; y: number } | null>(null);
  const frameApi = useRef<{ immersive: boolean; exit: () => void } | null>(null);
  pageRef.current = page;

  const book = useBookState(docKey(url));
  const speech = useSpeech();

  // Load the document once
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        // The legacy build carries fallbacks (Promise.try and friends) that many phones still need
        const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
        // Served from /public — bundling the worker trips Terser on import.meta
        // the version in the address means a phone can never run the new library with an old saved engine
        pdfjs.GlobalWorkerOptions.workerSrc = `/pdf.worker.legacy.min.mjs?v=${pdfjs.version}`;
        const doc = await pdfjs.getDocument({ url: proxied(url) }).promise;
        if (cancelled) {
          // Unmounted while loading — destroy immediately or the worker and its
          // decoded resources stay resident for the life of the tab.
          void (doc as unknown as PdfDoc).destroy();
          return;
        }
        docRef.current = doc as unknown as PdfDoc;
        setNumPages(doc.numPages);
        setLoading(false);
        // the book's own contents list, when it has one
        (async () => {
          try {
            const d = doc as unknown as PdfDoc;
            const outline = await d.getOutline();
            if (!outline) return;
            const out: Chapter[] = [];
            for (const item of outline.slice(0, 80)) {
              let dest = item.dest;
              if (typeof dest === 'string') dest = await d.getDestination(dest);
              if (!Array.isArray(dest)) continue;
              const index = typeof dest[0] === 'object' ? await d.getPageIndex(dest[0]) : Number(dest[0]);
              if (Number.isFinite(index) && item.title) out.push({ label: item.title.trim(), loc: index + 1 });
            }
            if (!cancelled) setChapters(out);
          } catch { /* no contents list */ }
        })();
      } catch (e) {
        console.warn('[reader] the PDF could not be opened by PDF.js', e);
        if (!cancelled) onFail(); // CORS or corrupt file → fallback
      }
    })();
    return () => {
      cancelled = true;
      // Stop any render still in flight before the document is destroyed, so
      // pdf.js is not left rendering into a canvas that is being torn down.
      renderTasks.current.forEach((task) => task.cancel());
      renderTasks.current.clear();
      const doc = docRef.current;
      docRef.current = null;
      if (doc) void doc.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url]);

  const renderPageAt = useCallback(async (pageNum: number) => {
    const doc = docRef.current;
    const canvas = canvasRefs.current[pageNum - 1];
    const section = sectionRefs.current[pageNum - 1];
    if (!doc || !canvas || !section) return;
    const renderKey = `${zoom}:${fitRevision}`;
    if (renderedAtZoom.current.get(pageNum) === renderKey) return; // already current

    // pdf.js refuses to render the same canvas twice at once ("Cannot use the
    // same canvas during multiple render() operations"). Two effects can ask
    // for the same page at the same time — the scroll handler and the zoom
    // handler — so a render already in flight for this page is cancelled and
    // awaited before the new one starts.
    const inFlight = renderTasks.current.get(pageNum);
    if (inFlight) {
      inFlight.cancel();
      try {
        await inFlight.promise;
      } catch {
        // A cancelled render rejects; that is the point of cancelling it.
      }
    }

    const pdfPage = await doc.getPage(pageNum);
    const base = pdfPage.getViewport({ scale: 1 });
    const fitScale = Math.min((section.clientWidth - 24) / base.width, (section.clientHeight - 24) / base.height);
    const scale = fitScale * zoom;
    // Draw at the screen's own sharpness (many phones are 3x) and never below 1.5x, so text
    // stays crisp when the browser shrinks the picture to fit. Capped so a huge page can't use up the phone's memory.
    let drawScale = scale * Math.min(Math.max(window.devicePixelRatio || 1, 1.5), 3);
    const MAX_PIXELS = 14_000_000;
    if (base.width * base.height * drawScale * drawScale > MAX_PIXELS) drawScale = Math.sqrt(MAX_PIXELS / (base.width * base.height));
    const viewport = pdfPage.getViewport({ scale: drawScale });
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    canvas.style.width = `${base.width * scale}px`;
    canvas.style.height = `${base.height * scale}px`;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const task = pdfPage.render({ canvasContext: ctx, viewport });
    renderTasks.current.set(pageNum, task);
    try {
      await task.promise;
      renderedAtZoom.current.set(pageNum, renderKey);
    } catch {
      // Cancelled by a newer render, or the page was torn down mid-render.
    } finally {
      if (renderTasks.current.get(pageNum) === task) renderTasks.current.delete(pageNum);
    }
  }, [zoom, fitRevision]);

  // Track the current page and lazy-render nearby pages from scroll position.
  // Pages sit side by side, so it is scrollLeft / page width: deterministic, and the same
  // for a finger swipe, a trackpad, or a jump. Never renders the whole document upfront,
  // so a 500-page PDF opens as fast as a 5-page one.
  useEffect(() => {
    if (loading || numPages === 0) return;
    const scroller = scrollerRef.current;
    if (!scroller) return;

    const syncFromScroll = () => {
      const width = scroller.clientWidth || 1;
      const current = Math.min(numPages, Math.max(1, Math.round(scroller.scrollLeft / width) + 1));
      setPage(p => (p === current ? p : current));
      // Render the current page plus one ahead/behind so the swipe never shows a blank page
      [current - 1, current, current + 1].forEach(p => { if (p >= 1 && p <= numPages) renderPageAt(p); });
    };

    syncFromScroll(); // render page 1 immediately on open
    // A plain timeout-debounce rather than requestAnimationFrame: rAF is
    // throttled/suspended in background or non-focused tabs by design, which
    // would silently stall page tracking there.
    let timer: ReturnType<typeof setTimeout> | null = null;
    const onScroll = () => { if (timer) clearTimeout(timer); timer = setTimeout(syncFromScroll, 50); };
    scroller.addEventListener('scroll', onScroll, { passive: true });
    return () => { scroller.removeEventListener('scroll', onScroll); if (timer) clearTimeout(timer); };
  }, [loading, numPages, renderPageAt]);

  // Re-render the currently visible page (and its neighbors) when zoom changes
  // or when the viewport resizes (the render key carries the fit revision)
  useEffect(() => {
    if (loading) return;
    [page - 1, page, page + 1].forEach(p => { if (p >= 1 && p <= numPages) renderPageAt(p); });
  }, [zoom, loading, page, numPages, renderPageAt]);

  // The fit scale is derived from the section size, so a rotation, a window resize or going
  // full screen leaves the cached page rendered at the old size (letterboxed). Bumping the
  // revision invalidates the cache; the effect above then re-draws the visible pages, and the
  // deck is moved back to the same page at the new width.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const onViewportChange = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        setFitRevision(r => r + 1);
        const s = scrollerRef.current;
        if (s) s.scrollTo({ left: (pageRef.current - 1) * s.clientWidth });
      }, 150);
    };
    window.addEventListener('resize', onViewportChange);
    window.addEventListener('orientationchange', onViewportChange);
    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener('resize', onViewportChange);
      window.removeEventListener('orientationchange', onViewportChange);
    };
  }, []);

  const goToPage = useCallback((target: number, instant = false) => {
    const s = scrollerRef.current;
    if (!s) return;
    const clamped = Math.max(1, Math.min(numPages, target));
    s.scrollTo({ left: (clamped - 1) * s.clientWidth, behavior: instant ? 'auto' : 'smooth' });
  }, [numPages]);

  // In a live class the host's page is shared and students follow it (an instant move, so the pages in between
  // are never counted as the student wandering off)
  const liveSync = useLiveSync(live, docKey(url), loc => goToPage(loc, true));
  const { announce, noteMine } = liveSync;
  useEffect(() => { if (!loading) { announce(page); noteMine(page); } }, [page, loading, announce, noteMine]);
  useEffect(() => {
    if (!loading && liveSync.following && liveSync.hostLoc !== null) goToPage(liveSync.hostLoc, true);
  }, [loading, liveSync.following, liveSync.hostLoc, goToPage]);

  // open on the page the reader stopped at, and remember it as they read
  useEffect(() => {
    if (loading || !book.ready || restored.current) return;
    restored.current = true;
    if (book.state.pos > 1 && book.state.pos <= numPages) {
      // saving starts only once the deck has moved, or page 1 would overwrite the saved place
      requestAnimationFrame(() => { goToPage(book.state.pos, true); setTimeout(() => { resumed.current = true; }, 400); });
    } else resumed.current = true;
  }, [loading, book.ready, book.state.pos, numPages, goToPage]);
  const savePos = book.setPos;
  useEffect(() => { if (resumed.current && !loading) savePos(page); }, [page, loading, savePos]);

  // Swipe is native (CSS scroll-snap) on touch; arrow keys/PageUp/PageDown for desktop.
  // The reader only takes the keyboard while it has the focus, so an embedded reader
  // never stops the host page from being scrolled with the keyboard.
  const onKeyDown = (e: React.KeyboardEvent) => {
    const tag = (e.target as HTMLElement).tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === 'PageDown') { e.preventDefault(); goToPage(page + 1); }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp' || e.key === 'PageUp') { e.preventDefault(); goToPage(page - 1); }
  };

  /* ----- listening, bookmarks, notes ----- */

  const readPage = useCallback(async (n: number) => {
    const doc = docRef.current;
    if (!doc) return;
    setStatus('');
    try {
      const content = await (await doc.getPage(n)).getTextContent();
      const text = content.items.map(i => i.str || '').join(' ').replace(/\s+/g, ' ').trim();
      if (text.length < 20) { setStatus('This page is a picture, so there is no text to read aloud.'); speech.stop(); return; }
      speech.play([text], 0, () => {}, () => { if (n < numPages) { goToPage(n + 1); readPage(n + 1); } });
    } catch { setStatus('This page could not be read aloud.'); }
  }, [numPages, goToPage, speech]);
  const playButton = () => {
    if (speech.state === 'playing') speech.pause();
    else if (speech.state === 'paused') speech.resume();
    else readPage(page);
  };

  const here = book.state.marks.filter(m => m.kind === 'bookmark' && m.loc === page);
  const toggleBookmark = () => {
    if (here.length) here.forEach(m => book.remove(m.id));
    else book.add([{ id: uid(), kind: 'bookmark', loc: page, at: Date.now() }]);
  };
  const addNote = () => {
    const id = uid();
    book.add([{ id, kind: 'note', loc: page, at: Date.now() }]);
    setEditing(id);
  };
  const where = (m: Mark) => `Page ${m.loc}`;
  const editingMark = editing ? book.state.marks.find(m => m.id === editing) : undefined;
  const closeEditor = (saved?: boolean) => {
    // a note closed without any words is dropped, but never one that was just saved
    if (!saved && editingMark && editingMark.kind === 'note' && !editingMark.note) book.remove(editingMark.id);
    setEditing(null);
  };

  /* ----- fingers: pinch to zoom, double-tap to zoom, tap the sides to turn, tap the middle for tools ----- */
  const clampZoom = (z: number) => Math.min(3, Math.max(0.5, Math.round(z * 4) / 4));
  const onTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) { pinch.current = { gap: fingerGap(e.touches) }; touchAt.current = null; return; }
    touchAt.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  };
  const onTouchMove = (e: React.TouchEvent) => {
    if (pinch.current && e.touches.length === 2) setPinchScale(Math.min(3 / zoom, Math.max(0.5 / zoom, fingerGap(e.touches) / pinch.current.gap)));
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    if (pinch.current) {
      if (e.touches.length === 0) { if (pinchScale) setZoom(z => clampZoom(z * pinchScale)); pinch.current = null; setPinchScale(null); }
      return;
    }
    const t = touchAt.current; touchAt.current = null;
    if (!t || zoom > 1.05) return;
    const dx = e.changedTouches[0].clientX - t.x, dy = e.changedTouches[0].clientY - t.y;
    // pull down to leave full screen
    if (dy > 110 && Math.abs(dx) < 60 && frameApi.current?.immersive) frameApi.current.exit();
  };
  const onTap = (e: React.MouseEvent) => {
    const box = scrollerRef.current?.getBoundingClientRect();
    if (!box) return;
    const x = (e.clientX - box.left) / box.width;
    if (tapTimer.current) clearTimeout(tapTimer.current);
    // wait a moment, so a double-tap zooms instead of turning the page
    tapTimer.current = setTimeout(() => {
      if (zoom <= 1.05 && x < 0.22) goToPage(page - 1);
      else if (zoom <= 1.05 && x > 0.78) goToPage(page + 1);
      else setMenu(m => !m);
    }, 260);
  };
  const onDoubleTap = () => {
    if (tapTimer.current) clearTimeout(tapTimer.current);
    setZoom(z => (z > 1.05 ? 1 : 2));
  };
  const firstTurn = useRef(true);
  useEffect(() => {
    if (loading) return;
    if (firstTurn.current) { firstTurn.current = false; return; }
    setToast(n => n + 1);
  }, [page, loading]);
  const closeMenu = useCallback(() => setMenu(false), []);
  const openAi = async () => {
    setMenu(false);
    let text = '';
    try { const c = await (await docRef.current!.getPage(page)).getTextContent(); text = c.items.map(i => i.str || '').join(' ').replace(/\s+/g, ' ').trim(); } catch { /* picture page */ }
    if (text.length < 20) { setStatus('This page is a picture, so the AI tools can’t read it.'); return; }
    setAi(text);
  };

  const btn = 'min-h-[44px] flex-1 rounded-xl text-sm font-semibold text-[var(--text)] hover:bg-[var(--surface-hover)]';
  const chevron = 'absolute top-1/2 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/40 text-lg text-white backdrop-blur-sm transition-colors hover:bg-black/60 disabled:opacity-30 [@media(pointer:fine)]:flex';

  return (
    <ReaderFrame
      title={title}
      height={height}
      bg="#111"
      top={<>
        <button type="button" onClick={() => setZoom(z => Math.max(0.5, +(z - 0.25).toFixed(2)))} className={barBtn} title="Zoom out" aria-label="Zoom out">−</button>
        <span className="hidden w-9 text-center text-[10px] text-[var(--text-muted)] min-[400px]:inline">{Math.round(zoom * 100)}%</span>
        <button type="button" onClick={() => setZoom(z => Math.min(3, +(z + 0.25).toFixed(2)))} className={barBtn} title="Zoom in" aria-label="Zoom in">+</button>
        <button type="button" onClick={toggleBookmark} className={barBtn} aria-pressed={here.length > 0} aria-label={here.length ? 'Remove bookmark' : 'Bookmark this page'} title="Bookmark">{here.length ? '★' : '☆'}</button>
        <button type="button" onClick={() => setMenu(m => !m)} className={barBtn} aria-label="Reader tools" title="Tools (or tap the middle of the page)">⋯</button>
      </>}
      bottom={!loading && (
        <div className="px-2 pb-1 pt-1.5">
          <div className="mx-1 mb-1 flex items-center gap-2 text-[11px] text-[var(--text-muted)]">
            <div className="h-1 flex-1 overflow-hidden rounded-full bg-[var(--border)]"><div className="accent-gradient h-full rounded-full transition-[width] duration-300" style={{ width: `${numPages ? Math.round((page / numPages) * 100) : 0}%` }} /></div>
            <span className="tabular-nums" role="status">{status || `Page ${page} of ${numPages}`}</span>
          </div>
        </div>
      )}
      overlay={<>
        <LiveBanner live={liveSync} place={liveSync.hostLoc ? `page ${liveSync.hostLoc}` : undefined} />
        {sheet === 'library' && (
          <LibrarySheet title={title || 'This document'} chapters={chapters} marks={book.state.marks} where={where}
            onJump={loc => { setSheet(null); goToPage(loc); }} onRemove={book.remove}
            onExportText={() => exportMarkup(title || 'Notes', book.state.marks, where)} onClose={() => setSheet(null)} />
        )}
        {sheet === 'listen' && <ListenSheet speech={speech} onClose={() => setSheet(null)} />}
        <PageToast show={toast} text={`Page ${page} of ${numPages}`} />
        {pinchScale && <div className="pointer-events-none absolute left-1/2 top-1/2 z-20 -translate-x-1/2 -translate-y-1/2 rounded-2xl bg-black/70 px-4 py-2 text-lg font-bold text-white">{Math.round(zoom * pinchScale * 100)}%</div>}
        {speech.supported && speech.state !== 'idle' && !sheet && (
          <div className="absolute right-3 top-3 z-20 flex items-center gap-0.5 rounded-full border border-[var(--border)] bg-[var(--surface)] p-0.5 shadow-lg" role="group" aria-label="Reading aloud">
            <button type="button" onClick={playButton} className="h-9 w-9 rounded-full text-sm text-[var(--text)]" aria-label={speech.state === 'playing' ? 'Pause' : 'Resume'}>{speech.state === 'playing' ? '⏸' : '▶'}</button>
            <button type="button" onClick={() => setSheet('listen')} className="h-9 w-9 rounded-full text-sm text-[var(--text)]" aria-label="Speed and voice">⚙</button>
            <button type="button" onClick={speech.stop} className="h-9 w-9 rounded-full text-sm text-[var(--text)]" aria-label="Stop reading aloud">■</button>
          </div>
        )}
        {menu && !sheet && !editingMark && ai === null && (
          <TapMenu onClose={closeMenu} items={[
            { key: 'mark', label: here.length ? 'Marked' : 'Mark', icon: here.length ? '★' : '☆', on: here.length > 0, onClick: toggleBookmark },
            { key: 'note', label: 'Note', icon: '✎', onClick: () => { setMenu(false); addNote(); } },
            ...(speech.supported ? [{ key: 'listen', label: speech.state === 'playing' ? 'Pause' : 'Listen', icon: speech.state === 'playing' ? '⏸' : '🔊', onClick: () => { setMenu(false); playButton(); } }] : []),
            { key: 'ai', label: 'AI', icon: '✦', onClick: openAi },
            { key: 'zoom', label: zoom > 1.05 ? 'Fit' : 'Zoom', icon: zoom > 1.05 ? '⤡' : '⤢', onClick: () => setZoom(z => (z > 1.05 ? 1 : 2)) },
            { key: 'toc', label: chapters.length ? 'Contents' : 'Notes', icon: '☰', onClick: () => { setMenu(false); setSheet('library'); } },
          ]} />
        )}
        {ai !== null && <AiSheet quote="" page={ai} onClose={() => setAi(null)} />}
        {editingMark && <MarkSheet key={editingMark.id} mark={editingMark} quote={`Page ${editingMark.loc}`} onSave={patch => book.edit(editingMark.id, patch)} onRemove={() => { book.remove(editingMark.id); setEditing(null); }} onClose={closeEditor} />}
      </>}
    >
      {api => { frameApi.current = api; return loading ? (
        <div className="flex h-full flex-col items-center justify-center gap-3 text-sm text-white/70">
          <span className="h-8 w-8 animate-spin rounded-full border-2 border-white/20 border-t-white" />
          Opening in the ANYFREEBOOK Reader…
        </div>
      ) : (
        <>
          {/* Pages sit side by side: native scroll-snap gives a real sideways swipe on touch. */}
          <div
            ref={scrollerRef}
            tabIndex={0}
            role="region"
            aria-label="Document pages. Swipe sideways, or use the arrow keys, Page Up or Page Down to turn pages"
            onKeyDown={onKeyDown}
            onClick={onTap} onDoubleClick={onDoubleTap} onContextMenu={e => { e.preventDefault(); setMenu(true); }}
            onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd}
            className="absolute inset-0 flex overflow-x-auto overflow-y-hidden overscroll-x-contain focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
            style={{ scrollSnapType: 'x mandatory', scrollbarWidth: 'none', touchAction: pinchScale ? 'none' : 'pan-x pan-y' }}
          >
            {Array.from({ length: numPages }, (_, i) => (
              <div
                key={i}
                ref={el => { sectionRefs.current[i] = el; }}
                className="flex h-full w-full flex-shrink-0 items-center justify-center overflow-auto p-3"
                style={{ scrollSnapAlign: 'start', scrollSnapStop: 'always' }}
              >
                {/* The canvas is a pure visual rendering of the PDF page; the document text
                    lives in the PdfDoc and is not exposed to AT, so the canvas
                    is decorative to a screen reader. */}
                <canvas ref={el => { canvasRefs.current[i] = el; }} aria-hidden="true" className="flex-shrink-0 rounded-sm shadow-2xl"
                  style={pinchScale && i === page - 1 ? { transform: `scale(${pinchScale})`, transition: 'none' } : undefined} />
              </div>
            ))}
          </div>
          <button type="button" onClick={() => goToPage(page - 1)} disabled={page <= 1} className={`${chevron} left-2`} aria-label="Previous page">‹</button>
          <button type="button" onClick={() => goToPage(page + 1)} disabled={page >= numPages} className={`${chevron} right-2`} aria-label="Next page">›</button>
        </>
      ); }}
    </ReaderFrame>
  );
}
