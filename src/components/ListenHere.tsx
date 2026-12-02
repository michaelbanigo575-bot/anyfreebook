'use client';

import { useEffect, useState } from 'react';
import { formatTime, lastListened, savedProgress, useAudio, type AudioBook, type LastListened, type Saved } from './AudioPlayer';

type Meta = { id: string; title: string; author: string; coverUrl?: string };

async function loadBook(meta: Meta): Promise<AudioBook> {
  const res = await fetch(`/api/audiobook?id=${encodeURIComponent(meta.id)}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !Array.isArray(data.chapters)) throw new Error(data.error || 'The audio could not be loaded.');
  return { id: meta.id, title: meta.title || data.title, author: meta.author || data.author, coverUrl: meta.coverUrl, chapters: data.chapters };
}

function useStart(meta: Meta, onStarted?: () => void) {
  const audio = useAudio();
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle');
  const [message, setMessage] = useState('');
  const start = async (fromSaved: Saved | null) => {
    if (state === 'loading') return;
    setState('loading'); setMessage('');
    try {
      const book = await loadBook(meta);
      audio.playBook(book, fromSaved?.index ?? 0, fromSaved?.time ?? 0);
      setState('idle');
      onStarted?.();
    } catch (e) {
      setState('error'); setMessage(e instanceof Error ? e.message : 'The audio could not be loaded.');
    }
  };
  return { audio, state, message, start };
}

const main = 'flex flex-1 items-center justify-center gap-2 min-h-[48px] px-6 rounded-xl bg-gradient-to-br from-[var(--gradient-start)] to-[var(--gradient-end)] text-white text-sm font-semibold disabled:opacity-60';

/** The big Listen button on an audiobook's page. */
export function ListenHere({ onStarted, ...meta }: Meta & { onStarted?: () => void }) {
  const { audio, state, message, start } = useStart(meta, onStarted);
  const [saved, setSaved] = useState<Saved | null>(null);
  useEffect(() => { setSaved(savedProgress(meta.id)); }, [meta.id, audio.book?.id]);
  const resume = saved && (saved.index > 0 || saved.time > 10) ? saved : null;
  const playing = audio.book?.id === meta.id;

  return (
    <div>
      <div className="flex max-w-md items-center gap-2">
        {playing ? (
          <button type="button" onClick={audio.toggle} className={main}>{audio.isPlaying ? '⏸ Pause' : '▶ Play'} · chapter {audio.index + 1}</button>
        ) : (
          <button type="button" disabled={state === 'loading'} onClick={() => start(resume)} className={main}>
            {state === 'loading' ? 'Loading…' : resume ? `🎧 Continue · chapter ${resume.index + 1}, ${formatTime(resume.time)}` : '🎧 Listen free'}
          </button>
        )}
      </div>
      {!playing && resume && state !== 'loading' && (
        <button type="button" onClick={() => start(null)} className="mt-2 min-h-[40px] text-sm font-semibold text-[var(--text-secondary)] underline">Start from the beginning</button>
      )}
      {state === 'error' && <p role="alert" className="mt-2 text-sm text-red-600 dark:text-red-400">{message}</p>}
      <p className="mt-2 text-xs text-[var(--text-muted)]">Plays in the app, keeps going with the screen off, and remembers where you stopped.</p>
    </div>
  );
}

/** On Home: the last audiobook you listened to, one tap from where you stopped. */
export function ContinueListening() {
  const [last, setLast] = useState<LastListened | null>(null);
  const [saved, setSaved] = useState<Saved | null>(null);
  const meta: Meta = { id: last?.id || '', title: last?.title || '', author: last?.author || '', coverUrl: last?.coverUrl };
  const { audio, state, message, start } = useStart(meta);

  useEffect(() => {
    const l = lastListened();
    setLast(l);
    setSaved(l ? savedProgress(l.id) : null);
  }, [audio.book?.id]);

  if (!last || audio.book?.id === last.id) return null;
  return (
    <section className="content-wrapper pb-4" aria-label="Continue listening">
      <button type="button" disabled={state === 'loading'} onClick={() => start(saved)} className="premium-card mx-auto flex w-full max-w-2xl items-center gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-4 text-left">
        <span aria-hidden className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-purple-500 to-purple-700 text-xl text-white">🎧</span>
        <span className="min-w-0 flex-1">
          <span className="block text-xs text-[var(--text-muted)]">Continue listening</span>
          <span className="line-clamp-1 block font-serif-title font-bold text-[var(--text)]">{last.title}</span>
          <span className="block text-xs text-[var(--text-muted)]">{state === 'loading' ? 'Loading…' : saved ? `Chapter ${saved.index + 1}, ${formatTime(saved.time)}` : last.author}</span>
        </span>
        <span aria-hidden className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full bg-[var(--primary)] text-white">▶</span>
      </button>
      {state === 'error' && <p role="alert" className="mx-auto mt-2 max-w-2xl text-sm text-red-600 dark:text-red-400">{message}</p>}
    </section>
  );
}
