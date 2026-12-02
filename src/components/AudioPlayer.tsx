'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { storageGet, storageSet } from '@/lib/safeStorage';

/**
 * ANYFREEBOOK's audiobook player. It is one real <audio> element, like a music app's, so it keeps
 * playing with the screen off and shows lock-screen and notification controls (Media Session).
 * A book is a list of chapters that play one after another; the place is saved on this device.
 */

export interface Chapter { title: string; url: string; seconds: number }
export interface AudioBook { id: string; title: string; author: string; coverUrl?: string; chapters: Chapter[] }
export interface Saved { index: number; time: number; at: number }
export interface LastListened { id: string; title: string; author: string; coverUrl?: string }

const RATE_KEY = 'afb-audio-rate';
const LAST_KEY = 'afb-audio-last';
const progressKey = (id: string) => `afb-audio:${id}`;

export function savedProgress(id: string): Saved | null {
  try {
    const v = JSON.parse(storageGet(progressKey(id)) || 'null');
    return v && Number.isFinite(v.index) && Number.isFinite(v.time) ? { index: v.index, time: v.time, at: v.at || 0 } : null;
  } catch { return null; }
}
export function lastListened(): LastListened | null {
  try {
    const v = JSON.parse(storageGet(LAST_KEY) || 'null');
    return v && typeof v.id === 'string' && typeof v.title === 'string' ? v : null;
  } catch { return null; }
}

export const SPEEDS = [0.75, 1, 1.25, 1.5, 2];
export const SLEEP_MINUTES = [5, 15, 30, 45, 60];
type Sleep = { kind: 'off' } | { kind: 'chapter' } | { kind: 'timer'; endsAt: number };

interface AudioContextType {
  book: AudioBook | null;
  index: number;
  isPlaying: boolean;
  buffering: boolean;
  error: string;
  currentTime: number;
  duration: number;
  rate: number;
  sleep: Sleep;
  playBook: (book: AudioBook, index?: number, time?: number) => void;
  toggle: () => void;
  seek: (t: number) => void;
  skip: (seconds: number) => void;
  next: () => void;
  prev: () => void;
  goTo: (i: number) => void;
  setRate: (r: number) => void;
  setSleep: (s: { minutes: number } | 'chapter' | null) => void;
  retry: () => void;
  close: () => void;
}

const noop = () => {};
const AudioContext = createContext<AudioContextType>({
  book: null, index: 0, isPlaying: false, buffering: false, error: '', currentTime: 0, duration: 0, rate: 1, sleep: { kind: 'off' },
  playBook: noop, toggle: noop, seek: noop, skip: noop, next: noop, prev: noop, goTo: noop, setRate: noop, setSleep: noop, retry: noop, close: noop,
});

export const useAudio = () => useContext(AudioContext);

export function AudioProvider({ children }: { children: ReactNode }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const bookRef = useRef<AudioBook | null>(null);
  const indexRef = useRef(0);
  const startAt = useRef(0);
  const rateRef = useRef(1);
  const sleepRef = useRef<Sleep>({ kind: 'off' });
  const lastSave = useRef(0);
  const lastPosition = useRef(0);

  const [book, setBook] = useState<AudioBook | null>(null);
  const [index, setIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [error, setError] = useState('');
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [rate, setRateState] = useState(1);
  const [sleep, setSleepState] = useState<Sleep>({ kind: 'off' });

  const save = useCallback(() => {
    const b = bookRef.current, a = audioRef.current;
    if (!b || !a) return;
    storageSet(progressKey(b.id), JSON.stringify({ index: indexRef.current, time: Math.floor(a.currentTime || 0), at: Date.now() }));
  }, []);

  const setSleep = useCallback((s: { minutes: number } | 'chapter' | null) => {
    const next: Sleep = s === null ? { kind: 'off' } : s === 'chapter' ? { kind: 'chapter' } : { kind: 'timer', endsAt: Date.now() + s.minutes * 60_000 };
    sleepRef.current = next;
    setSleepState(next);
  }, []);

  const loadChapter = useCallback((i: number, time = 0) => {
    const a = audioRef.current, b = bookRef.current;
    if (!a || !b || i < 0 || i >= b.chapters.length) return;
    indexRef.current = i;
    startAt.current = time;
    setIndex(i);
    setError('');
    setCurrentTime(time);
    setDuration(b.chapters[i].seconds || 0);
    a.src = b.chapters[i].url;
    a.playbackRate = rateRef.current;
    a.play().catch(() => { /* the browser asks for a tap; the Play button then works */ });
    if ('mediaSession' in navigator) {
      const art = b.coverUrl || '/icon-512.png';
      navigator.mediaSession.metadata = new MediaMetadata({
        title: b.chapters[i].title, artist: b.author, album: b.title,
        artwork: [{ src: art, sizes: '512x512', type: art.endsWith('.png') ? 'image/png' : 'image/jpeg' }],
      });
    }
  }, []);

  const next = useCallback(() => { const b = bookRef.current; if (b && indexRef.current < b.chapters.length - 1) loadChapter(indexRef.current + 1); }, [loadChapter]);
  const prev = useCallback(() => {
    const a = audioRef.current;
    // like a music app: a few seconds in, "previous" restarts the chapter first
    if (a && a.currentTime > 5) { a.currentTime = 0; return; }
    if (indexRef.current > 0) loadChapter(indexRef.current - 1);
  }, [loadChapter]);
  const skip = useCallback((s: number) => {
    const a = audioRef.current;
    if (a) a.currentTime = Math.max(0, Math.min(a.duration || Infinity, a.currentTime + s));
  }, []);
  const seek = useCallback((t: number) => { const a = audioRef.current; if (a) a.currentTime = t; }, []);
  const toggle = useCallback(() => {
    const a = audioRef.current;
    if (!a) return;
    if (a.paused) a.play().catch(() => {}); else a.pause();
  }, []);

  const playBook = useCallback((b: AudioBook, i = 0, time = 0) => {
    if (!b.chapters.length) return;
    bookRef.current = b;
    setBook(b);
    storageSet(LAST_KEY, JSON.stringify({ id: b.id, title: b.title, author: b.author, coverUrl: b.coverUrl }));
    loadChapter(Math.min(i, b.chapters.length - 1), time);
  }, [loadChapter]);

  const setRate = useCallback((r: number) => {
    rateRef.current = r;
    setRateState(r);
    storageSet(RATE_KEY, String(r));
    if (audioRef.current) audioRef.current.playbackRate = r;
  }, []);

  const retry = useCallback(() => {
    const a = audioRef.current;
    if (!a || !bookRef.current) return;
    loadChapter(indexRef.current, a.currentTime || startAt.current);
  }, [loadChapter]);

  const close = useCallback(() => {
    const a = audioRef.current;
    save();
    if (a) { a.pause(); a.removeAttribute('src'); a.load(); }
    bookRef.current = null;
    setBook(null); setIsPlaying(false); setBuffering(false); setError('');
    setSleep(null);
    if ('mediaSession' in navigator) { navigator.mediaSession.metadata = null; navigator.mediaSession.playbackState = 'none'; }
  }, [save, setSleep]);

  // the one audio element, made once
  useEffect(() => {
    const a = new Audio();
    a.preload = 'auto';
    audioRef.current = a;
    const saved = Number(storageGet(RATE_KEY));
    if (SPEEDS.includes(saved)) { rateRef.current = saved; setRateState(saved); a.playbackRate = saved; }

    const on = (name: string, fn: () => void) => a.addEventListener(name, fn);
    on('loadedmetadata', () => {
      if (Number.isFinite(a.duration)) setDuration(a.duration);
      if (startAt.current > 0 && startAt.current < (a.duration || Infinity)) a.currentTime = startAt.current;
      startAt.current = 0;
    });
    on('durationchange', () => { if (Number.isFinite(a.duration) && a.duration > 0) setDuration(a.duration); });
    on('timeupdate', () => {
      setCurrentTime(a.currentTime);
      const now = Date.now();
      if (now - lastSave.current > 5000) { lastSave.current = now; save(); }
      const s = sleepRef.current;
      if (s.kind === 'timer' && now >= s.endsAt) { a.pause(); sleepRef.current = { kind: 'off' }; setSleepState({ kind: 'off' }); }
      if ('mediaSession' in navigator && now - lastPosition.current > 1000 && Number.isFinite(a.duration) && a.duration > 0) {
        lastPosition.current = now;
        try { navigator.mediaSession.setPositionState({ duration: a.duration, playbackRate: a.playbackRate, position: Math.min(a.currentTime, a.duration) }); } catch { /* not supported */ }
      }
    });
    on('play', () => { setIsPlaying(true); if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'playing'; });
    on('pause', () => { setIsPlaying(false); save(); if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'paused'; });
    on('waiting', () => setBuffering(true));
    on('stalled', () => setBuffering(true));
    on('playing', () => { setBuffering(false); setError(''); });
    on('canplay', () => setBuffering(false));
    on('error', () => { setBuffering(false); setIsPlaying(false); if (a.getAttribute('src')) setError('This chapter could not load. Check your connection and try again.'); });
    on('ended', () => {
      const b = bookRef.current;
      if (!b) return;
      if (sleepRef.current.kind === 'chapter') {
        sleepRef.current = { kind: 'off' }; setSleepState({ kind: 'off' });
        if (indexRef.current < b.chapters.length - 1) { indexRef.current += 1; setIndex(indexRef.current); a.src = b.chapters[indexRef.current].url; setCurrentTime(0); save(); }
        return; // stops here; Play starts the next chapter
      }
      if (indexRef.current < b.chapters.length - 1) loadChapter(indexRef.current + 1);
      else { storageSet(progressKey(b.id), JSON.stringify({ index: 0, time: 0, at: Date.now() })); setIsPlaying(false); }
    });

    const flush = () => save();
    const hidden = () => { if (document.visibilityState === 'hidden') save(); };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', hidden);
    return () => { window.removeEventListener('pagehide', flush); document.removeEventListener('visibilitychange', hidden); a.pause(); a.src = ''; };
  }, [loadChapter, save]);

  // lock-screen and notification buttons
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    const set = (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => { try { navigator.mediaSession.setActionHandler(action, handler); } catch { /* not supported here */ } };
    set('play', () => { audioRef.current?.play().catch(() => {}); });
    set('pause', () => audioRef.current?.pause());
    set('previoustrack', prev);
    set('nexttrack', next);
    set('seekbackward', d => skip(-(d?.seekOffset || 15)));
    set('seekforward', d => skip(d?.seekOffset || 30));
    set('seekto', d => { if (d.seekTime != null) seek(d.seekTime); });
    set('stop', close);
  }, [prev, next, skip, seek, close]);

  return (
    <AudioContext.Provider value={{ book, index, isPlaying, buffering, error, currentTime, duration, rate, sleep, playBook, toggle, seek, skip, next, prev, goTo: i => loadChapter(i), setRate, setSleep, retry, close }}>
      {children}
    </AudioContext.Provider>
  );
}

export function formatTime(s: number): string {
  if (!s || !isFinite(s)) return '0:00';
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = Math.floor(s % 60);
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`;
}

const icon = 'text-[var(--text-secondary)] hover:text-[var(--text)]';
const Back15 = () => <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/><text x="8" y="16" fontSize="7" fill="currentColor" stroke="none" fontWeight="700">15</text></svg>;
const Fwd30 = () => <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M21 12a9 9 0 1 1-3-6.7"/><path d="M21 4v5h-5"/><text x="7" y="16" fontSize="7" fill="currentColor" stroke="none" fontWeight="700">30</text></svg>;
const PlayPause = ({ playing, size = 18 }: { playing: boolean; size?: number }) => playing
  ? <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>
  : <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden><polygon points="5,3 19,12 5,21"/></svg>;
const Skip = ({ dir }: { dir: 'prev' | 'next' }) => <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden>{dir === 'prev' ? <><rect x="5" y="5" width="2.5" height="14"/><polygon points="19,5 9,12 19,19"/></> : <><polygon points="5,5 15,12 5,19"/><rect x="16.5" y="5" width="2.5" height="14"/></>}</svg>;

export function AudioPlayerBar() {
  const a = useAudio();
  const [open, setOpen] = useState(false);
  const [, tick] = useState(0);

  // keep the sleep countdown fresh while it is running and the sheet is open
  useEffect(() => {
    if (!open || a.sleep.kind !== 'timer') return;
    const t = setInterval(() => tick(n => n + 1), 15_000);
    return () => clearInterval(t);
  }, [open, a.sleep.kind]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  if (!a.book) return null;
  const chapter = a.book.chapters[a.index];
  const progress = a.duration > 0 ? (a.currentTime / a.duration) * 100 : 0;
  const sleepLabel = a.sleep.kind === 'timer' ? `Sleep in ${Math.max(1, Math.ceil((a.sleep.endsAt - Date.now()) / 60_000))} min` : a.sleep.kind === 'chapter' ? 'Sleep at end of chapter' : '';
  const status = a.error || (a.buffering ? 'Loading…' : '');

  return (
    <>
      {/* --stack-1 is the shared bottom offset that clears the mobile bottom nav. */}
      <div className="fixed bottom-[var(--stack-1)] md:bottom-0 left-0 right-0 z-40 glass border-t border-[var(--border)] shadow-xl">
        <div className="h-1 bg-[var(--bg-secondary)]"><div className="h-full bg-gradient-to-r from-[var(--gradient-start)] to-[var(--gradient-end)]" style={{ width: `${progress}%` }} /></div>
        <div className="content-wrapper flex h-16 items-center gap-2">
          <button type="button" onClick={() => setOpen(true)} className="flex min-w-0 flex-1 items-center gap-3 text-left" aria-label="Open the player">
            <span aria-hidden className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-purple-500 to-purple-700 text-lg text-white">🎧</span>
            <span className="min-w-0">
              <span className="line-clamp-1 block text-sm font-medium text-[var(--text)]">{chapter.title}</span>
              <span className={`line-clamp-1 block text-xs ${a.error ? 'text-red-500' : 'text-[var(--text-muted)]'}`}>{status || `${a.book.title} · ${a.book.author}`}</span>
            </span>
          </button>
          <button type="button" onClick={a.prev} aria-label="Previous chapter" className={`hidden h-11 w-11 items-center justify-center sm:flex ${icon}`}><Skip dir="prev" /></button>
          <button type="button" onClick={() => a.skip(-15)} aria-label="Back 15 seconds" className={`flex h-11 w-11 items-center justify-center ${icon}`}><Back15 /></button>
          <button type="button" onClick={a.error ? a.retry : a.toggle} aria-label={a.error ? 'Try again' : a.isPlaying ? 'Pause' : 'Play'} className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full bg-[var(--primary)] text-white shadow-md">
            {a.buffering && a.isPlaying ? <span className="h-5 w-5 animate-spin rounded-full border-2 border-white/40 border-t-white" /> : <PlayPause playing={a.isPlaying} />}
          </button>
          <button type="button" onClick={() => a.skip(30)} aria-label="Forward 30 seconds" className={`flex h-11 w-11 items-center justify-center ${icon}`}><Fwd30 /></button>
          <button type="button" onClick={a.next} aria-label="Next chapter" className={`hidden h-11 w-11 items-center justify-center sm:flex ${icon}`}><Skip dir="next" /></button>
        </div>
      </div>

      {open && (
        <div className="fixed inset-0 z-[70] flex flex-col justify-end" role="dialog" aria-modal="true" aria-label="Audiobook player">
          <button type="button" aria-label="Close player" onClick={() => setOpen(false)} className="absolute inset-0 bg-black/50" />
          <div className="relative max-h-[92vh] overflow-y-auto rounded-t-3xl border-t border-[var(--border)] bg-[var(--surface)] p-5 shadow-2xl animate-slide-up" style={{ paddingBottom: 'calc(1.25rem + env(safe-area-inset-bottom, 0px))' }}>
            <div className="mb-4 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">Chapter {a.index + 1} of {a.book.chapters.length}</p>
                <h2 className="font-serif-title text-lg font-bold text-[var(--text)]">{chapter.title}</h2>
                <p className="text-sm text-[var(--text-secondary)]">{a.book.title} · {a.book.author}</p>
              </div>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="h-11 w-11 flex-shrink-0 rounded-xl text-[var(--text-muted)]">✕</button>
            </div>

            <input type="range" min={0} max={a.duration || 0} step={1} value={Math.min(a.currentTime, a.duration || 0)} onChange={e => a.seek(+e.target.value)} disabled={a.duration <= 0}
              aria-label="Seek position" aria-valuetext={`${formatTime(a.currentTime)} of ${formatTime(a.duration)}`} className="h-8 w-full accent-[var(--primary)]" />
            <div className="mb-3 flex justify-between text-xs tabular-nums text-[var(--text-muted)]"><span>{formatTime(a.currentTime)}</span><span role="status">{status || formatTime(a.duration)}</span></div>

            <div className="mb-5 flex items-center justify-center gap-3">
              <button type="button" onClick={a.prev} aria-label="Previous chapter" className={`flex h-12 w-12 items-center justify-center ${icon}`}><Skip dir="prev" /></button>
              <button type="button" onClick={() => a.skip(-15)} aria-label="Back 15 seconds" className={`flex h-12 w-12 items-center justify-center ${icon}`}><Back15 /></button>
              <button type="button" onClick={a.error ? a.retry : a.toggle} aria-label={a.error ? 'Try again' : a.isPlaying ? 'Pause' : 'Play'} className="flex h-16 w-16 items-center justify-center rounded-full bg-[var(--primary)] text-white shadow-lg">
                {a.buffering && a.isPlaying ? <span className="h-6 w-6 animate-spin rounded-full border-2 border-white/40 border-t-white" /> : <PlayPause playing={a.isPlaying} size={26} />}
              </button>
              <button type="button" onClick={() => a.skip(30)} aria-label="Forward 30 seconds" className={`flex h-12 w-12 items-center justify-center ${icon}`}><Fwd30 /></button>
              <button type="button" onClick={a.next} aria-label="Next chapter" className={`flex h-12 w-12 items-center justify-center ${icon}`}><Skip dir="next" /></button>
            </div>

            <p className="mb-1.5 text-xs font-bold text-[var(--text-muted)]">Speed</p>
            <div className="mb-4 grid grid-cols-5 gap-1.5" role="group" aria-label="Speed">
              {SPEEDS.map(r => <button key={r} type="button" aria-pressed={a.rate === r} onClick={() => a.setRate(r)} className={`min-h-[44px] rounded-xl border text-sm font-semibold ${a.rate === r ? 'border-[var(--primary)] bg-[var(--primary)] text-white' : 'border-[var(--border)] text-[var(--text)]'}`}>{r}×</button>)}
            </div>

            <p className="mb-1.5 text-xs font-bold text-[var(--text-muted)]">Sleep timer {sleepLabel && <span className="font-normal text-[var(--primary)]">· {sleepLabel}</span>}</p>
            <div className="mb-4 flex flex-wrap gap-1.5" role="group" aria-label="Sleep timer">
              {SLEEP_MINUTES.map(m => <button key={m} type="button" onClick={() => a.setSleep({ minutes: m })} className="min-h-[44px] rounded-xl border border-[var(--border)] px-3 text-sm font-semibold text-[var(--text)]">{m} min</button>)}
              <button type="button" aria-pressed={a.sleep.kind === 'chapter'} onClick={() => a.setSleep('chapter')} className={`min-h-[44px] rounded-xl border px-3 text-sm font-semibold ${a.sleep.kind === 'chapter' ? 'border-[var(--primary)] bg-[var(--primary)] text-white' : 'border-[var(--border)] text-[var(--text)]'}`}>End of chapter</button>
              {a.sleep.kind !== 'off' && <button type="button" onClick={() => a.setSleep(null)} className="min-h-[44px] rounded-xl px-3 text-sm font-semibold text-[var(--text-muted)]">Turn off</button>}
            </div>

            <p className="mb-1.5 text-xs font-bold text-[var(--text-muted)]">Chapters</p>
            <ul className="mb-4 max-h-64 divide-y divide-[var(--border-subtle)] overflow-y-auto rounded-xl border border-[var(--border)]">
              {a.book.chapters.map((c, i) => (
                <li key={i}>
                  <button type="button" onClick={() => a.goTo(i)} aria-current={i === a.index || undefined} className={`flex min-h-[48px] w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm ${i === a.index ? 'bg-[var(--primary-light)] font-semibold text-[var(--primary)]' : 'text-[var(--text)]'}`}>
                    <span className="min-w-0 truncate">{i === a.index ? '▶ ' : ''}{i + 1}. {c.title}</span>
                    {c.seconds > 0 && <span className="flex-shrink-0 text-xs tabular-nums text-[var(--text-muted)]">{formatTime(c.seconds)}</span>}
                  </button>
                </li>
              ))}
            </ul>

            <button type="button" onClick={() => { a.close(); setOpen(false); }} className="min-h-[44px] w-full rounded-xl border border-[var(--border)] text-sm font-semibold text-[var(--text-secondary)]">Stop and close the player</button>
          </div>
        </div>
      )}
    </>
  );
}
