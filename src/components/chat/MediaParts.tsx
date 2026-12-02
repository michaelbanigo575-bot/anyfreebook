'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon, fileIcon } from '@/components/icons';
import { ACCEPT, FILE_LIMIT, fileType, looksLike } from '@/lib/chat/files';
import { shrinkImage } from '@/lib/chat/image';
import { VOICE_BYTES, VOICE_SECONDS, loadMedia, recorderType, removeMedia, sendMedia, type MediaInfo, type MediaTarget } from '@/lib/chat/media';
import { chatErrorText } from '@/lib/chat/types';
import { PreviewModal } from './MediaPreview';

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const size = (b: number) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

/* ---------- sending: the attach and record buttons, and the recording panel ---------- */

type Stage = 'idle' | 'recording' | 'review' | 'sending';

/**
 * The two buttons beside the message box, and the panel that takes over while recording.
 * Nothing is recorded until the person taps the microphone and allows it; nothing is sent until they tap Send.
 * Voice is recorded at 24 kbps (clear for speech): ten minutes is under 2 MB. Big photos are shrunk before they go.
 */
export function useMediaTools(target: MediaTarget | undefined, onSent: () => void) {
  const [stage, setStage] = useState<Stage>('idle');
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [clip, setClip] = useState<{ blob: Blob; url: string; seconds: number } | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const chunks = useRef<Blob[]>([]);
  const started = useRef(0);
  const tick = useRef<ReturnType<typeof setInterval> | null>(null);
  const discard = useRef(false);
  const file = useRef<HTMLInputElement>(null);

  const release = useCallback(() => {
    if (tick.current) clearInterval(tick.current);
    tick.current = null;
    stream.current?.getTracks().forEach(t => t.stop());
    stream.current = null;
  }, []);
  useEffect(() => () => { discard.current = true; try { recorder.current?.stop(); } catch { /* not recording */ } release(); }, [release]);
  useEffect(() => () => { if (clip) URL.revokeObjectURL(clip.url); }, [clip]);

  const fail = (e: unknown) => setError(chatErrorText(e));

  const start = async () => {
    setError('');
    const mime = recorderType();
    if (!mime || !navigator.mediaDevices?.getUserMedia) return fail(new Error('chat:no-recorder'));
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } });
      stream.current = s;
      const r = new MediaRecorder(s, { mimeType: mime, audioBitsPerSecond: 24_000 });
      chunks.current = []; discard.current = false;
      r.ondataavailable = e => { if (e.data.size) chunks.current.push(e.data); };
      r.onstop = () => {
        release();
        if (discard.current) { setStage('idle'); return; }
        const blob = new Blob(chunks.current, { type: mime.split(';')[0] });
        const secs = Math.max(1, Math.min(VOICE_SECONDS, Math.round((Date.now() - started.current) / 1000)));
        if (blob.size > VOICE_BYTES) { setStage('idle'); return fail(new Error('chat:file-size')); }
        setClip({ blob, url: URL.createObjectURL(blob), seconds: secs });
        setStage('review');
      };
      recorder.current = r;
      started.current = Date.now(); setSeconds(0);
      r.start(500);
      setStage('recording');
      // the clock, and a stop at the 10-minute limit
      tick.current = setInterval(() => {
        const secs = Math.floor((Date.now() - started.current) / 1000);
        setSeconds(secs);
        if (secs >= VOICE_SECONDS) stop();
      }, 250);
    } catch (e) {
      release();
      const name = e instanceof DOMException ? e.name : '';
      fail(new Error(name === 'NotAllowedError' || name === 'SecurityError' ? 'chat:mic-denied' : 'chat:no-recorder'));
    }
  };
  const stop = () => { try { recorder.current?.stop(); } catch { setStage('idle'); release(); } };
  const cancel = () => { discard.current = true; try { recorder.current?.stop(); } catch { /* not recording */ } release(); setClip(null); setStage('idle'); };

  const sendClip = async () => {
    if (!clip || !target) return;
    setStage('sending'); setError(''); setStatus('Sending your voice note…');
    try {
      await sendMedia(target, clip.blob, { kind: 'voice', name: 'voice-note', mime: clip.blob.type, seconds: clip.seconds });
      setClip(null); setStage('idle'); onSent();
    } catch (e) { setStage('review'); fail(e); }
  };

  const pick = async (original: File | undefined) => {
    if (!original || !target) return;
    setError('');
    if (!fileType(original.name)) return fail(new Error('chat:file-type'));
    setStage('sending'); setStatus('Getting your file ready…');
    try {
      // big photos are made smaller first, so they send fast and cost the readers little data
      const f = /\.(jpe?g|png|webp)$/i.test(original.name) ? await shrinkImage(original) : original;
      const mime = fileType(f.name);
      if (!mime) throw new Error('chat:file-type');
      if (f.size < 1 || f.size > FILE_LIMIT) throw new Error('chat:file-size');
      // an early, friendly check; the server checks again after the upload
      if (!looksLike(mime, new Uint8Array(await f.slice(0, 12).arrayBuffer()))) throw new Error('chat:file-content');
      setStatus(f !== original ? `Sending (shrunk from ${size(original.size)} to ${size(f.size)})…` : `Sending ${size(f.size)}…`);
      await sendMedia(target, f, { kind: 'file', name: f.name, mime });
      onSent();
    } catch (e) { fail(e); }
    setStage('idle');
  };

  const round = 'flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[var(--border)] text-[var(--text)] hover:bg-[var(--surface-hover)] disabled:opacity-40';
  const buttons = target && (
    <>
      <input ref={file} type="file" accept={ACCEPT} className="sr-only" tabIndex={-1} aria-hidden onChange={e => { void pick(e.target.files?.[0]); e.target.value = ''; }} />
      <button type="button" className={round} disabled={stage !== 'idle'} onClick={() => file.current?.click()} aria-label="Attach a file" title="Attach a file"><Icon name="paperclip" size={20} /></button>
      <button type="button" className={round} disabled={stage !== 'idle'} onClick={start} aria-label="Record a voice note" title="Record a voice note"><Icon name="mic" size={20} /></button>
    </>
  );

  const panel = (stage !== 'idle' || error) && (
    <div className="mb-2 rounded-2xl border border-[var(--border)] bg-[var(--bg-secondary)] p-3" role="group" aria-label="Voice note or file">
      {stage === 'recording' && (
        <div className="flex items-center gap-3">
          <span aria-hidden className="h-3 w-3 shrink-0 animate-pulse rounded-full bg-red-500" />
          <span className="flex-1 text-sm font-semibold tabular-nums text-[var(--text)]" role="timer" aria-label={`Recording, ${clock(seconds)} of ${clock(VOICE_SECONDS)}`}>{clock(seconds)} <span className="font-normal text-[var(--text-muted)]">/ {clock(VOICE_SECONDS)}</span></span>
          <button type="button" onClick={cancel} className="min-h-[44px] rounded-xl px-3 text-sm font-semibold text-[var(--text-secondary)]">Cancel</button>
          <button type="button" onClick={stop} className="flex min-h-[44px] items-center gap-1.5 rounded-xl bg-red-500 px-4 text-sm font-bold text-white"><Icon name="stop" size={14} filled />Stop</button>
        </div>
      )}
      {(stage === 'review' || (stage === 'sending' && clip)) && clip && (
        <div className="space-y-2">
          <audio controls src={clip.url} className="h-10 w-full" aria-label="Your recording" />
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs tabular-nums text-[var(--text-muted)]">{clock(clip.seconds)} · {size(clip.blob.size)}</span>
            <div className="flex gap-2">
              <button type="button" disabled={stage === 'sending'} onClick={cancel} className="min-h-[44px] rounded-xl px-3 text-sm font-semibold text-[var(--text-secondary)] disabled:opacity-50">Delete</button>
              <button type="button" disabled={stage === 'sending'} onClick={sendClip} className="min-h-[44px] rounded-xl bg-[var(--primary)] px-4 text-sm font-bold text-white disabled:opacity-60">{stage === 'sending' ? 'Sending…' : 'Send voice note'}</button>
            </div>
          </div>
        </div>
      )}
      {stage === 'sending' && !clip && (
        <p className="flex items-center gap-2 text-sm text-[var(--text-secondary)]" role="status"><span aria-hidden className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-[var(--border)] border-t-[var(--primary)]" />{status}</p>
      )}
      {error && <p role="alert" className="mt-1 text-sm text-red-600 dark:text-red-400">{error}</p>}
    </div>
  );

  return { buttons, panel, busy: stage !== 'idle' };
}

/* ---------- showing: a voice note, picture or file inside a message ---------- */

let playing: HTMLAudioElement | null = null;

function VoicePlayer({ url, seconds }: { url: string; seconds: number | null }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [on, setOn] = useState(false);
  const [at, setAt] = useState(0);
  const [total, setTotal] = useState(seconds || 0);
  const [rate, setRate] = useState(1);

  const toggle = () => {
    const a = audio.current;
    if (!a) return;
    if (a.paused) { if (playing && playing !== a) playing.pause(); playing = a; void a.play().catch(() => setOn(false)); } else a.pause();
  };
  const faster = () => {
    const next = rate === 1 ? 1.5 : rate === 1.5 ? 2 : 1;
    setRate(next);
    if (audio.current) audio.current.playbackRate = next;
  };
  return (
    <div className="flex min-w-[220px] items-center gap-2">
      {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
      <audio ref={audio} src={url} preload="none"
        onPlay={() => setOn(true)} onPause={() => setOn(false)} onEnded={() => { setOn(false); setAt(0); }}
        onTimeUpdate={e => setAt(e.currentTarget.currentTime)}
        onLoadedMetadata={e => { const d = e.currentTarget.duration; if (Number.isFinite(d) && d > 0) setTotal(d); }} />
      <button type="button" onClick={toggle} aria-label={on ? 'Pause voice note' : 'Play voice note'} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--primary)] text-white">
        <Icon name={on ? 'pause' : 'play'} size={18} filled />
      </button>
      <div className="min-w-0 flex-1">
        <input type="range" min={0} max={total || 1} step={0.1} value={Math.min(at, total || 1)} aria-label="Voice note position"
          onChange={e => { const a = audio.current; if (a) a.currentTime = Number(e.target.value); setAt(Number(e.target.value)); }} className="h-6 w-full accent-[var(--primary)]" />
        <span className="text-[11px] tabular-nums opacity-80">{clock(at)} / {clock(total)}</span>
      </div>
      <button type="button" onClick={faster} aria-label={`Speed ${rate}×. Tap to change`} className="min-h-[36px] min-w-[44px] rounded-lg border border-current/30 px-1 text-xs font-bold">{rate}×</button>
    </div>
  );
}

/** What a message carrying a voice note, picture or file shows. Pure: it only draws what it is given. */
export function MediaView({ info, onRemove }: { info: MediaInfo; onRemove?: () => void }) {
  const [open, setOpen] = useState(false);
  if (info.gone) return <p className="flex items-center gap-2 text-sm italic opacity-80"><Icon name={info.kind === 'voice' ? 'mic' : fileIcon(info.name)} size={16} />{info.kind === 'voice' ? 'This voice note is no longer available.' : 'This file is no longer available.'}</p>;
  if (!info.url) return <p className="text-sm italic opacity-80">This {info.kind === 'voice' ? 'voice note' : 'file'} couldn’t be opened.</p>;

  const isImage = info.mime.startsWith('image/');
  const isPdf = info.mime === 'application/pdf';
  const action = 'inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-current/30 px-3 text-xs font-bold';
  return (
    <div>
      {info.kind === 'voice' ? <VoicePlayer url={info.url} seconds={info.seconds} /> : isImage ? (
        <button type="button" onClick={() => setOpen(true)} aria-label={`View picture ${info.name}`} className="block overflow-hidden rounded-xl">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={info.url} alt={info.name} loading="lazy" decoding="async" className="max-h-60 w-full max-w-[260px] bg-black/10 object-cover" />
        </button>
      ) : (
        <div className="flex min-w-[220px] items-center gap-3">
          <span aria-hidden className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-current/10"><Icon name={fileIcon(info.name)} size={22} /></span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px] font-semibold">{info.name}</span>
            <span className="block text-xs opacity-80">{isPdf ? 'PDF' : /\.pptx$/i.test(info.name) ? 'PowerPoint' : 'Word'} · {size(info.size)}</span>
          </span>
        </div>
      )}
      {info.kind === 'file' && (
        <div className="mt-2 flex flex-wrap gap-2">
          {isPdf && <button type="button" onClick={() => setOpen(true)} className={action}><Icon name="eye" size={15} />Preview</button>}
          {isImage && <button type="button" onClick={() => setOpen(true)} className={action}><Icon name="expand" size={15} />View</button>}
          <a href={info.url} target="_blank" rel="noopener noreferrer" className={action}><Icon name={isPdf || isImage ? 'external' : 'download'} size={15} />{isPdf || isImage ? 'Open' : 'Download'}</a>
        </div>
      )}
      {onRemove && <button type="button" onClick={onRemove} className="mt-1 min-h-[32px] text-[11px] font-semibold opacity-70 underline">Remove</button>}
      {open && (isPdf || isImage) && <PreviewModal title={info.name} url={info.url} kind={isPdf ? 'pdf' : 'image'} onClose={() => setOpen(false)} />}
    </div>
  );
}

/** Loads a message's file only when the message is near the screen, so a long chat history costs nothing until it is read. */
export function MediaBubble({ id, fallback }: { id: string; fallback: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const [info, setInfo] = useState<MediaInfo | null | undefined>(undefined);
  const [removed, setRemoved] = useState(false);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') { setNear(true); return; }
    const io = new IntersectionObserver(entries => { if (entries.some(e => e.isIntersecting)) { setNear(true); io.disconnect(); } }, { rootMargin: '400px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (!near) return;
    let alive = true;
    void loadMedia(id).then(m => { if (alive) setInfo(m); });
    return () => { alive = false; };
  }, [id, near]);

  let body;
  if (info === undefined) body = <div className="h-11 w-48 animate-pulse rounded-xl bg-current/10" role="status" aria-label="Loading" />;
  else if (info === null) body = <p className="text-[15px]">{fallback}</p>;
  else body = <MediaView info={removed ? { ...info, gone: true } : info} onRemove={info.canRemove && !removed ? async () => { try { await removeMedia(id); setRemoved(true); } catch { /* it stays; they can try again */ } } : undefined} />;
  return <div ref={box}>{body}</div>;
}
