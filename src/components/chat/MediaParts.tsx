'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon, fileIcon } from '@/components/icons';
import { CHAT_ACCEPT, FILE_LIMIT, chatFileType, looksLike } from '@/lib/chat/files';
import { shrinkImage } from '@/lib/chat/image';
import { VOICE_BYTES, VOICE_SECONDS, loadMedia, recorderType, removeMedia, sendMedia, type MediaInfo, type MediaTarget } from '@/lib/chat/media';
import { chatErrorText } from '@/lib/chat/types';
import { MediaViewer, PreviewModal } from './MediaPreview';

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
  const [levels, setLevels] = useState<number[]>([]);
  const meter = useRef<{ ctx: AudioContext; an: AnalyserNode } | null>(null);
  const autoSend = useRef(false);
  const hold = useRef<{ x: number; y: number; t: number } | null>(null);
  const [slide, setSlide] = useState<{ x: number; y: number; locked: boolean } | null>(null);

  // the one button: a tap swaps voice for files, holding records
  const [filing, setFiling] = useState(false);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (holdTimer.current) clearTimeout(holdTimer.current); }, []);

  const release = useCallback(() => {
    if (tick.current) clearInterval(tick.current);
    tick.current = null;
    stream.current?.getTracks().forEach(t => t.stop());
    stream.current = null;
    void meter.current?.ctx.close().catch(() => undefined);
    meter.current = null;
  }, []);
  useEffect(() => () => { discard.current = true; try { recorder.current?.stop(); } catch { /* not recording */ } release(); }, [release]);
  useEffect(() => () => { if (clip) URL.revokeObjectURL(clip.url); }, [clip]);

  const fail = (e: unknown) => setError(chatErrorText(e));

  const start = async () => {
    setError(''); autoSend.current = false;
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
        const made = { blob, url: URL.createObjectURL(blob), seconds: secs };
        setClip(made);
        if (autoSend.current && target) {
          autoSend.current = false;
          setStage('sending'); setStatus('Sending your voice note…');
          void sendMedia(target, blob, { kind: 'voice', name: 'voice-note', mime: blob.type, seconds: secs })
            .then(() => { setClip(null); setStage('idle'); onSent(); })
            .catch(e => { setStage('review'); fail(e); });
        } else setStage('review');
      };
      recorder.current = r;
      started.current = Date.now(); setSeconds(0); setLevels([]);
      try {
        const ctx = new AudioContext();
        const an = ctx.createAnalyser(); an.fftSize = 256;
        ctx.createMediaStreamSource(s).connect(an);
        meter.current = { ctx, an };
      } catch { /* no meter; recording still works */ }
      r.start(500);
      setStage('recording');
      // the clock, and a stop at the 10-minute limit
      tick.current = setInterval(() => {
        const secs = Math.floor((Date.now() - started.current) / 1000);
        setSeconds(secs);
        const m = meter.current;
        if (m) {
          const d = new Uint8Array(m.an.fftSize); m.an.getByteTimeDomainData(d);
          let peak = 0; for (const v of d) peak = Math.max(peak, Math.abs(v - 128));
          setLevels(l => [...l.slice(-39), Math.min(1, peak / 64)]);
        }
        if (secs >= VOICE_SECONDS) stop();
      }, 250);
    } catch (e) {
      release();
      const name = e instanceof DOMException ? e.name : '';
      fail(new Error(name === 'NotAllowedError' || name === 'SecurityError' ? 'chat:mic-denied' : 'chat:no-recorder'));
    }
  };
  // Hold the mic: let go to send, slide left to cancel, slide up to keep recording hands-free. A quick tap also keeps it recording.
  const micDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (stage !== 'idle') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const x = e.clientX, y = e.clientY;
    // nothing starts until the finger has stayed, so a tap never asks for the microphone
    holdTimer.current = setTimeout(() => {
      holdTimer.current = null;
      hold.current = { x, y, t: Date.now() };
      setFiling(false);
      setSlide({ x: 0, y: 0, locked: false });
      navigator.vibrate?.(15);
      void start();
    }, 250);
  };
  const tapped = () => {
    if (filing) { file.current?.click(); setFiling(false); } else setFiling(true);
    navigator.vibrate?.(8);
  };
  const micMove = (e: React.PointerEvent) => {
    const h = hold.current; if (!h) return;
    const x = Math.min(0, e.clientX - h.x), y = Math.min(0, e.clientY - h.y);
    if (y < -70) { hold.current = null; setSlide({ x: 0, y: 0, locked: true }); navigator.vibrate?.(10); return; }
    if (x < -110) { hold.current = null; setSlide(null); cancel(); return; }
    setSlide({ x, y, locked: false });
  };
  const micUp = (e: React.PointerEvent) => {
    if (holdTimer.current) {
      clearTimeout(holdTimer.current); holdTimer.current = null;
      if (e.type === 'pointerup') tapped();
      return;
    }
    const h = hold.current; hold.current = null;
    if (!h) return;
    // the first-time permission question took the finger away: keep recording hands-free
    if (recorder.current?.state !== 'recording') { setSlide({ x: 0, y: 0, locked: true }); return; }
    setSlide(null);
    autoSend.current = true; stop();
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
    if (!chatFileType(original.name)) return fail(new Error('chat:file-type'));
    setStage('sending'); setStatus('Getting your file ready…');
    try {
      // big photos are made smaller first, so they send fast and cost the readers little data
      const f = /\.(jpe?g|png|webp)$/i.test(original.name) ? await shrinkImage(original) : original;
      const mime = chatFileType(f.name);
      if (!mime) throw new Error('chat:file-type');
      if (f.size < 1 || f.size > FILE_LIMIT) throw new Error('chat:file-size');
      // an early, friendly check; the server checks again after the upload
      if (!looksLike(mime, new Uint8Array(await f.slice(0, 12).arrayBuffer()))) throw new Error('chat:file-content');
      setStatus(f !== original ? `Sending (shrunk from ${size(original.size)} to ${size(f.size)})…` : `Sending ${size(f.size)}…`);
      await sendMedia(target, f, { kind: 'file', name: f.name.replace(/\.mov$/i, '.mp4'), mime });
      onSent();
    } catch (e) { fail(e); }
    setStage('idle');
  };

  const round = 'flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[var(--border)] text-[var(--text)] hover:bg-[var(--surface-hover)] disabled:opacity-40';
  const buttons = target && (
    <>
      <input ref={file} type="file" accept={CHAT_ACCEPT} className="sr-only" tabIndex={-1} aria-hidden onChange={e => { void pick(e.target.files?.[0]); e.target.value = ''; }} />
      <button type="button" className={`${round} touch-none select-none ${stage === 'recording' && slide && !slide.locked ? 'mic-hold' : ''}`} disabled={stage !== 'idle' && !(stage === 'recording' && slide && !slide.locked)}
        onPointerDown={micDown} onPointerMove={micMove} onPointerUp={micUp} onPointerCancel={micUp} onContextMenu={e => e.preventDefault()}
        onKeyDown={e => {
          if (stage !== 'idle') return;
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); setFiling(f => !f); return; }
          if (e.key !== 'Enter' && e.key !== ' ') return;
          e.preventDefault();
          if (filing) tapped(); else { setSlide({ x: 0, y: 0, locked: true }); void start(); }
        }}
        aria-label={filing ? 'Attach a file. Hold to record a voice note' : 'Voice note: hold to record, let go to send. Tap to switch to files'}
        title={filing ? 'Attach a file' : 'Hold to record, tap for files'}><Icon name={filing ? 'paperclip' : 'mic'} size={20} /></button>
    </>
  );

  const panel = (stage !== 'idle' || error) && (
    <div className="mb-2 rounded-2xl border border-[var(--border)] bg-[var(--bg-secondary)] p-3" role="group" aria-label="Voice note or file">
      {stage === 'recording' && (
        <div className="flex items-center gap-3" style={slide && !slide.locked ? { transform: `translateX(${slide.x / 2}px)` } : undefined}>
          <span aria-hidden className="h-3 w-3 shrink-0 animate-pulse rounded-full bg-red-500" />
          <span aria-hidden className="flex h-8 flex-1 items-center gap-[2px] overflow-hidden">
            {levels.map((v, i) => <i key={i} className="block w-[3px] shrink-0 rounded-full bg-[var(--primary)]" style={{ height: `${Math.max(3, v * 30)}px` }} />)}
          </span>
          <span className="text-sm font-semibold tabular-nums text-[var(--text)]" role="timer" aria-label={`Recording, ${clock(seconds)} of ${clock(VOICE_SECONDS)}`}>{clock(seconds)} <span className="font-normal text-[var(--text-muted)]">/ {clock(VOICE_SECONDS)}</span></span>
          {slide && !slide.locked ? <span className="whitespace-nowrap text-xs text-[var(--text-muted)]">‹ slide to cancel · ↑ lock</span> : <>
          <button type="button" onClick={() => { setSlide(null); cancel(); }} className="min-h-[44px] rounded-xl px-3 text-sm font-semibold text-[var(--text-secondary)]">Cancel</button>
          <button type="button" onClick={() => { setSlide(null); autoSend.current = true; stop(); }} aria-label="Send voice note" className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--primary)] text-white"><Icon name="send" size={18} /></button>
          <button type="button" onClick={() => { setSlide(null); stop(); }} className="flex min-h-[44px] items-center gap-1.5 rounded-xl bg-red-500 px-4 text-sm font-bold text-white"><Icon name="stop" size={14} filled />Review</button></>}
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

  return { button: buttons, panel, busy: stage !== 'idle' };
}

/* ---------- showing: a voice note, picture or file inside a message ---------- */

let playing: HTMLAudioElement | null = null;

/** A steady, made-up waveform for a voice note, the same every time for the same note. */
function wave(seed: string, n = 32): number[] {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return Array.from({ length: n }, (_, i) => {
    h = Math.imul(h ^ (h >>> 13), 1274126177) + i;
    return 0.25 + ((h >>> 8) % 1000) / 1333;
  });
}

function VoicePlayer({ url, seconds, seed }: { url: string; seconds: number | null; seed: string }) {
  const audio = useRef<HTMLAudioElement>(null);
  const bars = useRef<HTMLDivElement>(null);
  const [on, setOn] = useState(false);
  const [at, setAt] = useState(0);
  const [total, setTotal] = useState(seconds || 0);
  const [rate, setRate] = useState(1);
  const shape = useRef(wave(seed));

  const toggle = () => {
    const a = audio.current;
    if (!a) return;
    if (a.paused) { if (playing && playing !== a) playing.pause(); playing = a; a.playbackRate = rate; void a.play().catch(() => setOn(false)); } else a.pause();
  };
  const faster = () => {
    const next = rate === 1 ? 1.5 : rate === 1.5 ? 2 : 1;
    setRate(next);
    if (audio.current) audio.current.playbackRate = next;
  };
  const seek = (clientX: number) => {
    const el = bars.current, a = audio.current;
    if (!el || !a || !total) return;
    const r = el.getBoundingClientRect();
    const t = Math.max(0, Math.min(1, (clientX - r.left) / r.width)) * total;
    a.currentTime = t; setAt(t);
  };
  // when one note ends, the next voice note in the chat plays on its own
  const next = () => {
    const all = Array.from(document.querySelectorAll<HTMLAudioElement>('audio[data-voice]'));
    const i = all.indexOf(audio.current!);
    const n = all[i + 1];
    if (n) { playing = n; void n.play().catch(() => undefined); }
  };
  const done = total ? at / total : 0;
  return (
    <div className="flex min-w-[230px] items-center gap-2">
      {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
      <audio ref={audio} src={url} preload="none" data-voice
        onPlay={() => setOn(true)} onPause={() => setOn(false)} onEnded={() => { setOn(false); setAt(0); next(); }}
        onTimeUpdate={e => setAt(e.currentTarget.currentTime)}
        onLoadedMetadata={e => { const d = e.currentTarget.duration; if (Number.isFinite(d) && d > 0) setTotal(d); }} />
      <button type="button" onClick={toggle} aria-label={on ? 'Pause voice note' : 'Play voice note'} className="voice-btn flex h-11 w-11 shrink-0 items-center justify-center rounded-full">
        <Icon name={on ? 'pause' : 'play'} size={18} filled />
      </button>
      <div className="min-w-0 flex-1">
        <div ref={bars} role="slider" tabIndex={0} aria-label="Voice note position" aria-valuemin={0} aria-valuemax={Math.round(total)} aria-valuenow={Math.round(at)}
          onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); seek(e.clientX); }}
          onPointerMove={e => { if (e.buttons) seek(e.clientX); }}
          onKeyDown={e => { const a = audio.current; if (!a) return; if (e.key === 'ArrowRight') a.currentTime = Math.min(total, a.currentTime + 5); if (e.key === 'ArrowLeft') a.currentTime = Math.max(0, a.currentTime - 5); }}
          className="flex h-7 cursor-pointer touch-none items-center gap-[2px]">
          {shape.current.map((v, i) => (
            <i key={i} className={`voice-bar block flex-1 rounded-full ${i / shape.current.length < done ? 'on' : ''}`} style={{ height: `${v * 26}px` }} />
          ))}
        </div>
        <span className="bub-meta text-[11px] tabular-nums">{on || at ? clock(at) : clock(total)}</span>
      </div>
      <button type="button" onClick={faster} aria-label={`Speed ${rate}×. Tap to change`} className="voice-rate min-h-[30px] min-w-[40px] rounded-full px-1.5 text-xs font-bold">{rate}×</button>
    </div>
  );
}

const TAGS: Record<string, [string, string, string]> = {
  pdf: ['PDF', '#FCEBEB', '#A32D2D'], docx: ['DOC', '#E6F1FB', '#185FA5'], pptx: ['PPT', '#FAECE7', '#993C1D'],
};
/** The coloured type tag on a file card: PDF red, Word blue, PowerPoint orange. */
export function FileTag({ name }: { name: string }) {
  const [label, bg, fg] = TAGS[name.split('.').pop()?.toLowerCase() || ''] || ['FILE', '#F1EFE8', '#5F5E5A'];
  return <span aria-hidden className="flex h-12 w-10 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold" style={{ background: bg, color: fg }}>{label}</span>;
}

/** What a message carrying a voice note, picture or file shows. Pure: it only draws what it is given. */
export function MediaView({ info, onRemove }: { info: MediaInfo; onRemove?: () => void }) {
  const [open, setOpen] = useState(false);
  if (info.gone) return <p className="flex items-center gap-2 text-sm italic opacity-80"><Icon name={info.kind === 'voice' ? 'mic' : fileIcon(info.name)} size={16} />{info.kind === 'voice' ? 'This voice note is no longer available.' : 'This file is no longer available.'}</p>;
  if (!info.url) return <p className="text-sm italic opacity-80">This {info.kind === 'voice' ? 'voice note' : 'file'} couldn’t be opened.</p>;

  const isImage = info.mime.startsWith('image/');
  const isVideo = info.mime.startsWith('video/');
  const isPdf = info.mime === 'application/pdf';
  return (
    <div>
      {info.kind === 'voice' ? <VoicePlayer url={info.url} seconds={info.seconds} seed={info.url.split('?')[0]} /> : isImage ? (
        <button type="button" onClick={() => setOpen(true)} aria-label={`View picture ${info.name}`} className="media-tile block overflow-hidden rounded-[14px]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={info.url} alt={info.name} loading="lazy" decoding="async" ref={el => { if (el?.complete) el.classList.add('loaded'); }} onLoad={e => e.currentTarget.classList.add('loaded')} onError={e => e.currentTarget.classList.add('loaded')} className="media-img max-h-72 w-full max-w-[260px] object-cover" />
        </button>
      ) : isVideo ? (
        <button type="button" onClick={() => setOpen(true)} aria-label={`Play video ${info.name}`} className="media-tile relative block overflow-hidden rounded-[14px] bg-black">
          {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
          <video src={`${info.url}#t=0.1`} preload="metadata" muted playsInline className="max-h-72 w-full max-w-[260px] object-cover" />
          <span aria-hidden className="absolute inset-0 m-auto flex h-14 w-14 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur"><Icon name="play" size={26} filled /></span>
          <span className="absolute bottom-2 left-2 rounded-md bg-black/55 px-1.5 text-[11px] text-white">{size(info.size)}</span>
        </button>
      ) : (
        <button type="button" onClick={() => (isPdf ? setOpen(true) : window.open(info.url!, '_blank', 'noopener'))}
          aria-label={`${isPdf ? 'Open' : 'Download'} ${info.name}`} className="media-tile flex min-w-[230px] items-center gap-3 text-left">
          <FileTag name={info.name} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px] font-semibold">{info.name}</span>
            <span className="bub-meta block text-xs">{isPdf ? 'PDF' : /\.pptx$/i.test(info.name) ? 'PowerPoint' : 'Word'} · {size(info.size)} · {isPdf ? 'Tap to read' : 'Tap to download'}</span>
          </span>
        </button>
      )}
      {onRemove && <button type="button" onClick={onRemove} className="mt-1 min-h-[32px] text-[11px] font-semibold opacity-70 underline">Remove</button>}
      {open && isPdf && <PreviewModal title={info.name} url={info.url} kind="pdf" onClose={() => setOpen(false)} />}
      {open && (isImage || isVideo) && <MediaViewer title={info.name} url={info.url} kind={isImage ? 'image' : 'video'} onClose={() => setOpen(false)} />}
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

/** Every photo, video, file and voice note in a chat, in one place: a photo grid on top, then files and voice notes. */
export function MediaShelf({ ids, onClose }: { ids: string[]; onClose: () => void }) {
  const [items, setItems] = useState<MediaInfo[] | null>(null);
  const [tab, setTab] = useState<'media' | 'files' | 'voice'>('media');
  useEffect(() => {
    let alive = true;
    void Promise.all(ids.slice(-120).reverse().map(id => loadMedia(id))).then(all => {
      if (alive) setItems(all.filter((m): m is MediaInfo => !!m && !m.gone && !!m.url));
    });
    return () => { alive = false; };
  }, [ids.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps
  const pics = items?.filter(m => m.kind === 'file' && /^(image|video)\//.test(m.mime)) || [];
  const files = items?.filter(m => m.kind === 'file' && !/^(image|video)\//.test(m.mime)) || [];
  const voice = items?.filter(m => m.kind === 'voice') || [];
  const pill = (t: typeof tab, label: string, n: number) => (
    <button type="button" onClick={() => setTab(t)} aria-pressed={tab === t}
      className={`min-h-[36px] rounded-full px-4 text-sm font-semibold ${tab === t ? 'bg-[var(--primary)] text-white' : 'bg-[var(--bg-secondary)] text-[var(--text-secondary)]'}`}>{label}{n ? ` ${n}` : ''}</button>
  );
  return (
    <div role="dialog" aria-modal="true" aria-label="Media, files and voice notes" className="viewer-in fixed inset-0 z-[80] flex flex-col bg-[var(--bg)]" style={{ height: '100dvh' }}>
      <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] bg-[var(--surface)] px-2 py-1 pt-[max(4px,env(safe-area-inset-top))]">
        <button type="button" onClick={onClose} aria-label="Close" className="flex h-11 w-11 items-center justify-center rounded-full text-[var(--text)] hover:bg-[var(--surface-hover)]"><Icon name="close" size={20} /></button>
        <p className="font-semibold text-[var(--text)]">Media and files</p>
      </div>
      <div className="flex gap-2 px-3 py-2">{pill('media', 'Media', pics.length)}{pill('files', 'Files', files.length)}{pill('voice', 'Voice', voice.length)}</div>
      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-6">
        {items === null ? <p role="status" className="py-10 text-center text-sm text-[var(--text-muted)]">Loading…</p>
          : tab === 'media' ? (pics.length ? (
            <div className="grid grid-cols-3 gap-1">
              {pics.map(m => <ShelfTile key={m.id} m={m} />)}
            </div>
          ) : <Empty text="Photos and videos you share show up here." />)
          : tab === 'files' ? (files.length ? (
            <div className="divide-y divide-[var(--border-subtle)] rounded-2xl bg-[var(--surface)] px-3">
              {files.map(m => <div key={m.id} className="py-2 text-[var(--text)]"><MediaView info={m} /></div>)}
            </div>
          ) : <Empty text="Shared documents show up here." />)
          : voice.length ? (
            <div className="space-y-2">{voice.map(m => <div key={m.id} className="rounded-2xl bg-[var(--surface)] p-2 text-[var(--text)]"><MediaView info={m} /></div>)}</div>
          ) : <Empty text="Voice notes show up here." />}
      </div>
    </div>
  );
}
function Empty({ text }: { text: string }) { return <p className="py-12 text-center text-sm text-[var(--text-muted)]">{text}</p>; }
function ShelfTile({ m }: { m: MediaInfo }) {
  const [open, setOpen] = useState(false);
  const video = m.mime.startsWith('video/');
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={`${video ? 'Play' : 'View'} ${m.name}`} className="media-tile relative aspect-square overflow-hidden rounded-lg bg-[var(--bg-secondary)]">
        {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/media-has-caption */}
        {video ? <video src={`${m.url}#t=0.1`} preload="metadata" muted playsInline className="h-full w-full object-cover" /> : <img src={m.url!} alt="" loading="lazy" className="h-full w-full object-cover" />}
        {video && <span aria-hidden className="absolute bottom-1 right-1 rounded bg-black/55 px-1 text-white"><Icon name="play" size={12} filled /></span>}
      </button>
      {open && <MediaViewer title={m.name} url={m.url!} kind={video ? 'video' : 'image'} onClose={() => setOpen(false)} />}
    </>
  );
}
