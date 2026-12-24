'use client';

import { useAudioRoute } from '@/lib/rtc/audioRoute';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { createClient } from '@/lib/supabase/client';
import { enablePush, pushSupported } from '@/lib/push/client';
import { CallEngine, callAdapter, type Person, type View } from '@/lib/rtc/engine';

const MESSAGES: Record<string, string> = {
  'call-full': 'This call is full.',
  'call-removed': 'You were removed from this call.',
  'timed-out': 'You are on a timeout in this group.',
  'media-busy': 'Calls are busy right now. Please try again in a moment.',
  'not-set-up': 'Calls are not switched on yet.',
  'slow-down': 'Too many tries. Wait a moment, then join again.',
  'connection-lost': 'The connection was lost.',
  network: 'No internet connection.',
  unavailable: 'This call is not available.',
};

export function Video({ stream, mirror, className = '', onPlaying }: { stream: MediaStream; mirror?: boolean; className?: string; onPlaying?: () => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => { const el = ref.current; if (!el) return; if (el.srcObject !== stream) el.srcObject = stream; void el.play().catch(() => undefined); }, [stream]);
  return <video ref={ref} autoPlay playsInline muted onPlaying={onPlaying} className={`${className} ${mirror ? '-scale-x-100' : ''}`} />;
}

export function Sound({ stream }: { stream: MediaStream }) {
  const ref = useRef<HTMLAudioElement>(null);
  useEffect(() => { if (ref.current && ref.current.srcObject !== stream) { ref.current.srcObject = stream; void ref.current.play().catch(() => window.dispatchEvent(new Event('afb-sound-blocked'))); } }, [stream]);
  return <audio ref={ref} autoPlay data-call />;
}

export function Tile({ p, v, me, menu, setMenu, act, live }: {
  p: Person; v: View; me: MediaStream | null; menu: string | null; setMenu: (id: string | null) => void;
  act: (id: string, a: 'mute' | 'unmute' | 'remove' | 'lower_hand') => void; live: boolean;
}) {
  const video = p.isMe ? me : v.video[p.id];
  const speaking = v.speaking === p.id;
  const canAct = v.host && !p.isMe && !p.isHost;
  return (
    <div className={`relative flex aspect-[4/3] items-center justify-center overflow-hidden rounded-2xl ${video ? `bg-[#1a1b1f] ${speaking ? 'ring-2 ring-[#cbb27c]' : ''}` : ''}`}>
      {video ? <Video stream={video} mirror={p.isMe} className="absolute inset-0 h-full w-full object-cover" /> : (
        <div className={`flex h-20 w-20 items-center justify-center overflow-hidden rounded-full bg-[#24262b] text-2xl font-semibold text-white ${speaking ? 'ring-2 ring-[#cbb27c] ring-offset-4 ring-offset-black' : ''}`}>
          {p.avatar ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={p.avatar} alt="" className="h-full w-full object-cover" /> : (p.name.trim()[0] || '?').toUpperCase()}
        </div>
      )}
      <div className="absolute inset-x-0 bottom-0 flex items-center gap-1.5 bg-gradient-to-t from-black/70 to-transparent px-2.5 pb-1.5 pt-6 text-xs font-semibold text-white">
        <span className="min-w-0 flex-1 truncate">{p.isMe ? 'You' : p.name}{p.isHost ? ' · host' : ''}</span>
        {(p.muted || p.hostMuted) && <Icon name="micOff" size={14} />}
      </div>
      {p.hand && <span className="absolute left-2 top-2 rounded-full bg-amber-400 p-1.5 text-black" aria-label={`${p.name} raised a hand`}><Icon name="hand" size={14} /></span>}
      {canAct && live && (
        <>
          <button type="button" onClick={() => setMenu(menu === p.id ? null : p.id)} aria-label={`Options for ${p.name}`} aria-expanded={menu === p.id}
            className="absolute right-1 top-1 h-11 w-11 rounded-xl text-xl text-white hover:bg-white/10">⋯</button>
          {menu === p.id && (
            <div className="absolute right-1 top-12 z-10 w-44 rounded-xl border border-white/10 bg-[#161618] p-1 text-sm text-white shadow-2xl">
              <button type="button" className="min-h-[44px] w-full rounded-lg px-3 text-left hover:bg-white/10" onClick={() => { act(p.id, p.hostMuted ? 'unmute' : 'mute'); setMenu(null); }}>{p.hostMuted ? 'Let them speak' : 'Mute'}</button>
              {p.hand && <button type="button" className="min-h-[44px] w-full rounded-lg px-3 text-left hover:bg-white/10" onClick={() => { act(p.id, 'lower_hand'); setMenu(null); }}>Lower hand</button>}
              <button type="button" className="min-h-[44px] w-full rounded-lg px-3 text-left text-red-400 hover:bg-white/10" onClick={() => { act(p.id, 'remove'); setMenu(null); }}>Remove from call</button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** True where the browser can share a screen (computers; most phones cannot). */
export const canShareScreen = () => typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getDisplayMedia;

/** A shared screen, shown large above the people. */
export function Spotlight({ v }: { v: View }) {
  const [id, stream] = Object.entries(v.screen)[0] ?? [];
  if (!id || !stream) return null;
  const who = v.people.find(p => p.id === id);
  return (
    <div className="mb-2 overflow-hidden rounded-xl bg-[#161618]" aria-label="Shared screen">
      <Video stream={stream} className="max-h-[62vh] w-full object-contain" />
      <p className="bg-black/70 px-3 py-1.5 text-xs font-semibold text-white">{who?.isMe ? 'You are sharing your screen' : `${who?.name ?? 'Someone'} is sharing`}</p>
    </div>
  );
}

/** The call, full screen. Opening it joins; closing it leaves. */
export function CallScreen({ callId, video, title, onClose }: { callId: string; video: boolean; title: string; onClose: () => void }) {
  const [v, setV] = useState<View | null>(null);
  const engine = useRef<CallEngine | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const [endAsk, setEndAsk] = useState(false);
  const [mine, setMine] = useState<MediaStream | null>(null);
  const audio = useAudioRoute(id => void engine.current?.setMicDevice(id), video, v?.state === 'live');
  const [routeMenu, setRouteMenu] = useState(false);
  const route = audio.routes.find(r => r.id === audio.current);

  useEffect(() => {
    const e = new CallEngine(callAdapter(callId), video, false, setV);
    engine.current = e;
    void e.start();
    let lock: WakeLockSentinel | null = null;
    try { void navigator.wakeLock?.request('screen').then(l => { lock = l; }).catch(() => undefined); } catch { /* not supported */ }
    return () => { void e.leave(); void lock?.release().catch(() => undefined); engine.current = null; };
  }, [callId, video]);

  useEffect(() => { setMine(v?.cam ? engine.current?.camStream() ?? null : null); }, [v?.cam, v?.facing, v?.camRev]);

  const people = useMemo(() => (v?.people ?? []).filter(p => !p.blocked).sort((a, b) => Number(b.isMe) - Number(a.isMe) || Number(b.isHost) - Number(a.isHost)), [v?.people]);
  const sounds = useMemo(() => Object.entries(v?.audio ?? {}), [v?.audio]);

  const over = v && ['ended', 'removed', 'error'].includes(v.state);
  // One-to-one: a phone-call layout (big face or full-screen video, your camera in a corner, a running timer)
  const duo = !!v && !v.group && !over;
  const other = people.find(p => !p.isMe);
  const otherVideo = other ? v?.video[other.id] : undefined;
  const [since, setSince] = useState<number | null>(null);
  const [now, setNow] = useState(0);
  const isLive = v?.state === 'live' && !!other;
  const [outcome, setOutcome] = useState<string>('');
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; }, [onClose]);
  const ended = !!v && v.state === 'ended';
  const wasGroup = !!v?.group;
  useEffect(() => {
    if (!ended || wasGroup) return;
    let live = true;
    void createClient().rpc('call_outcome', { p_call: callId }).then(({ data }) => {
      const r = Array.isArray(data) ? data[0] : null;
      if (!live || !r) return;
      const t = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
      setOutcome(r.reason === 'declined' ? 'Call declined' : r.reason === 'missed' ? 'No answer' : r.answered ? `Call ended · ${t(r.seconds)}` : 'Call ended');
    });
    const asking = pushSupported() && typeof Notification !== 'undefined' && Notification.permission === 'default';
    const close = setTimeout(() => closeRef.current(), asking ? 20000 : 2500);
    return () => { live = false; clearTimeout(close); };
  }, [ended, wasGroup, callId]);
  useEffect(() => { if (isLive) setSince(t => t ?? Date.now()); }, [isLive]);
  useEffect(() => { if (!since) return; const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, [since]);
  const secs = since && now ? Math.max(0, Math.floor((now - since) / 1000)) : 0;
  const clock = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;

  // Calling… for a moment, then Ringing… until the other person joins; a soft ringback meanwhile
  const waiting = duo && !other && v?.state !== 'reconnecting';
  const [ringing, setRinging] = useState(false);
  useEffect(() => { if (!waiting) { setRinging(false); return; } const t = setTimeout(() => setRinging(true), 2500); return () => clearTimeout(t); }, [waiting]);
  useEffect(() => {
    if (!waiting) return;
    let ctx: AudioContext | null = null;
    try { ctx = new AudioContext(); } catch { return; }
    const tone = () => {
      if (!ctx) return;
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = 425; g.gain.setValueAtTime(0.0001, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.05, ctx.currentTime + 0.05);
      g.gain.setValueAtTime(0.05, ctx.currentTime + 1);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 1.1);
      o.connect(g).connect(ctx.destination); o.start(); o.stop(ctx.currentTime + 1.15);
    };
    tone();
    const t = setInterval(tone, 4000);
    return () => { clearInterval(t); void ctx?.close(); };
  }, [waiting]);

  // Video calls: tap the picture to hide or show the buttons; they hide by themselves after a few seconds
  const [chrome, setChrome] = useState(true);
  const videoOn = duo && !!otherVideo;
  useEffect(() => { if (!videoOn || !chrome) return; const t = setTimeout(() => setChrome(false), 4000); return () => clearTimeout(t); }, [videoOn, chrome]);
  const showChrome = !videoOn || chrome;

  // My small picture can be dragged; it settles in the nearest corner
  const [corner, setCorner] = useState<'tl' | 'tr' | 'bl' | 'br'>('br');
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null);
  const pip = { tl: 'top-3 left-3', tr: 'top-3 right-3', bl: 'bottom-3 left-3', br: 'bottom-3 right-3' }[corner];

  // Shrink the call to a bubble so the chat stays usable; tap the bubble to come back
  const [small, setSmall] = useState(false);
  const btn = `flex items-center justify-center rounded-full text-white transition-colors ${v?.group ? 'h-11 w-11 sm:h-12 sm:w-12' : 'h-12 w-12'}`;
  const ctl = (name: IconName, label: string, on: boolean, onClick: () => void, extra = '') => (
    <button type="button" onClick={onClick} aria-label={label} aria-pressed={on} className={`${btn} ${on ? 'bg-white text-black hover:bg-white/90' : 'bg-[#2C2C2E] hover:bg-[#3A3A3C]'} ${extra}`}><Icon name={name} size={24} /></button>
  );

  return (
    <>
    {small && (
      <button type="button" onClick={() => setSmall(false)} aria-label={`Back to the call with ${title}`}
        className="fixed right-3 z-[95] flex h-36 w-24 flex-col items-center justify-end overflow-hidden rounded-2xl bg-[#1d2430] text-white shadow-2xl ring-2 ring-emerald-500"
        style={{ bottom: 'calc(5rem + env(safe-area-inset-bottom, 0px))' }}>
        {otherVideo ? <Video stream={otherVideo} className="absolute inset-0 h-full w-full object-cover" /> : <span className="absolute inset-0 flex items-center justify-center text-3xl font-bold">{(title.trim()[0] || '?').toUpperCase()}</span>}
        <span className="relative w-full bg-black/60 py-1 text-center text-[11px] font-semibold">{other ? clock : 'Calling…'}</span>
      </button>
    )}
    <div role="dialog" aria-modal="true" aria-label={`Call with ${title}`} className={`fixed inset-0 z-[95] flex-col bg-black text-white ${small ? 'hidden' : 'flex'}`} style={{ height: '100dvh' }}>
      <header className={`flex items-center gap-2 px-4 pb-2 pt-3 ${duo ? '[&_h2]:hidden [&_p]:hidden' : 'text-center'}`}>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-base font-bold">{title}</h2>
          <p className="text-xs text-white/60" role="status">
            {!v || v.state === 'connecting' ? 'Connecting…' : v.state === 'reconnecting' ? 'Reconnecting…' : over ? '' : `${people.length} in the call${v.group ? ` · up to ${v.max}` : ''}`}
          </p>
        </div>
        {v?.dataSaver && <span className="flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-1 text-xs font-semibold text-emerald-300"><Icon name="leaf" size={14} />{v.autoSaver ? 'Weak signal: sound only' : 'Data saver'}</span>}
      </header>

      {v?.micDenied && !over && <p className="mx-4 rounded-xl bg-amber-500/20 px-3 py-2 text-sm text-amber-200">Microphone is blocked, so you can listen but not speak. Allow the microphone in your browser, then rejoin.</p>}

      {over ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
          <p className="text-lg font-semibold">{v!.state === 'ended' ? (outcome || 'The call has ended.') : MESSAGES[v!.state === 'removed' ? 'call-removed' : v!.error] || 'This call is not available.'}</p>
          <button type="button" onClick={onClose} className="min-h-[44px] rounded-xl bg-white px-6 font-semibold text-black">Back to chat</button>
          {pushSupported() && typeof Notification !== 'undefined' && Notification.permission === 'default' && (
            <button type="button" onClick={() => void enablePush()} className="min-h-[44px] rounded-xl bg-white/10 px-6 text-sm font-semibold">🔔 Ring me even when the site is closed</button>
          )}
        </div>
      ) : duo ? (
        <div className="relative min-h-0 flex-1 overflow-hidden" onClick={() => videoOn && setChrome(c => !c)}>
          {otherVideo ? <Video stream={otherVideo} className="absolute inset-0 h-full w-full object-cover" /> : (
            <div className="flex h-full flex-col items-center justify-center gap-4 px-6 text-center">
              <div className={`flex h-32 w-32 items-center justify-center overflow-hidden rounded-full bg-[#2C2C2E] text-5xl font-bold ${v!.speaking === other?.id ? 'ring-2 ring-[#cbb27c] ring-offset-4 ring-offset-black' : ''}`}>
                {other?.avatar ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={other.avatar} alt="" className="h-full w-full object-cover" /> : (title.trim()[0] || '?').toUpperCase()}
              </div>
              <div>
                <p className="text-2xl font-semibold">{title}</p>
                <p className="mt-1 text-sm text-white/70" role="status">{v!.state === 'reconnecting' ? 'Reconnecting…' : !other ? (ringing ? 'Ringing…' : 'Calling…') : clock}</p>
              </div>
            </div>
          )}
          {otherVideo && showChrome && <p className="absolute left-0 right-0 top-3 text-center text-sm font-semibold drop-shadow">{title} · {clock}</p>}
          {mine && (
            <div className={`absolute z-10 h-40 w-28 touch-none overflow-hidden rounded-2xl ring-1 ring-white/20 ${drag ? '' : `${pip} transition-all`}`}
              style={drag ? { left: drag.x - 56, top: drag.y - 80 } : undefined}
              onClick={e => e.stopPropagation()}
              onPointerDown={e => { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); const box = (e.currentTarget.parentElement as HTMLElement).getBoundingClientRect(); setDrag({ x: e.clientX - box.left, y: e.clientY - box.top }); }}
              onPointerMove={e => { if (!drag) return; const box = (e.currentTarget.parentElement as HTMLElement).getBoundingClientRect(); setDrag({ x: e.clientX - box.left, y: e.clientY - box.top }); }}
              onPointerUp={e => { if (!drag) return; const box = (e.currentTarget.parentElement as HTMLElement).getBoundingClientRect(); setCorner(`${drag.y < box.height / 2 ? 't' : 'b'}${drag.x < box.width / 2 ? 'l' : 'r'}` as 'tl'); setDrag(null); }}>
              <Video stream={mine} mirror={v!.facing === 'user'} className="h-full w-full object-cover" />
            </div>
          )}
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
          {v && <Spotlight v={v} />}
          <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${people.length <= 2 ? 150 : 110}px, 1fr))` }}>
            {people.map(p => <Tile key={p.id} p={p} v={v!} me={mine} menu={menu} setMenu={setMenu} act={(id, a) => void engine.current?.moderate(id, a)} live={v!.state === 'live'} />)}
          </div>
        </div>
      )}

      {sounds.map(([id, s]) => <Sound key={id} stream={s} />)}

      {!over && v && (!duo || showChrome) && (
        <footer className={`mx-auto mb-3 flex max-w-[calc(100%-1.5rem)] flex-wrap items-center px-3 ${duo ? 'w-full max-w-sm justify-around gap-3 py-3' : 'w-fit justify-center gap-1 px-2 py-2 sm:gap-2'}`} style={{ marginBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}>
          {ctl(v.mic ? 'mic' : 'micOff', v.hostMutedMe ? 'A host muted you' : v.mic ? 'Mute microphone' : 'Unmute microphone', !v.mic, () => engine.current?.setMic(!v.mic), v.hostMutedMe ? 'opacity-40' : '')}
          {ctl(v.cam ? 'video' : 'videoOff', v.cam ? 'Turn camera off' : 'Turn camera on', v.cam, () => void engine.current?.setCamera(!v.cam), v.dataSaver ? 'opacity-40' : '')}
          {v.cam && ctl('flip', 'Switch camera', false, () => void engine.current?.flipCamera())}
          {ctl(route?.kind === 'bluetooth' || route?.kind === 'headset' ? 'headphones' : 'speaker', `Sound: ${route?.label || 'automatic'}. Change`, route?.kind === 'speaker', () => setRouteMenu(true))}
          {duo && ctl('minimise', 'Make the call small', false, () => setSmall(true))}
          {!duo && canShareScreen() && ctl('monitor', v.sharing ? 'Stop sharing your screen' : 'Share your screen', v.sharing, () => void engine.current?.setScreen(!v.sharing))}
          {!duo && ctl('hand', v.hand ? 'Lower hand' : 'Raise hand', v.hand, () => engine.current?.setHand(!v.hand), v.hand ? '!bg-[#FFE600] !text-black' : '')}
          {ctl('leaf', v.dataSaver ? 'Turn data saver off' : 'Turn data saver on', v.dataSaver, () => engine.current?.setDataSaver(!v.dataSaver))}
          <button type="button" onClick={() => (v.host && v.group ? setEndAsk(true) : (void engine.current?.leave().then(onClose)))} aria-label="Leave call" className={`${btn} bg-red-600 hover:bg-red-500`}><Icon name="phone" size={24} className="rotate-[135deg]" /></button>
        </footer>
      )}

      {routeMenu && (
        <div role="dialog" aria-label="Where to hear the call" className="absolute inset-0 z-20 flex items-end justify-center bg-black/60 p-4 sm:items-center" onClick={() => setRouteMenu(false)}>
          <div className="w-full max-w-sm space-y-1 rounded-2xl bg-[#161618] p-3" onClick={e => e.stopPropagation()}>
            <p className="px-2 pb-1 text-sm font-semibold">Where to hear the call</p>
            {audio.routes.map(r => (
              <button key={r.id} type="button" aria-pressed={r.id === audio.current} onClick={() => { audio.choose(r.id); setRouteMenu(false); }}
                className={`flex min-h-[48px] w-full items-center gap-3 rounded-xl px-3 text-left text-sm ${r.id === audio.current ? 'bg-white text-black' : 'bg-white/5'}`}>
                <Icon name={r.kind === 'bluetooth' || r.kind === 'headset' ? 'headphones' : r.kind === 'earpiece' ? 'phone' : 'speaker'} size={20} />{r.label}
              </button>
            ))}
            {!audio.routes.length && <p className="px-2 py-2 text-sm text-white/70">Your phone chooses for you here. Connect a headset or Bluetooth and the call moves to it. On iPhone, you can switch from Control Centre.</p>}
            <p className="px-2 pt-1 text-[11px] text-white/50">Headsets and Bluetooth are picked automatically when you connect them.</p>
            <button type="button" onClick={() => setRouteMenu(false)} className="min-h-[44px] w-full rounded-xl text-sm font-semibold text-white/70">Close</button>
          </div>
        </div>
      )}

      {endAsk && (
        <div role="alertdialog" aria-label="Leave or end the call" className="absolute inset-0 z-20 flex items-end justify-center bg-black/60 p-4 sm:items-center">
          <div className="w-full max-w-sm space-y-2 rounded-2xl bg-[#161618] p-4">
            <p className="text-sm text-white/80">You are a host of this call.</p>
            <button type="button" className="min-h-[48px] w-full rounded-xl bg-white/10 font-semibold hover:bg-white/20" onClick={() => void engine.current?.leave().then(onClose)}>Leave, call continues</button>
            <button type="button" className="min-h-[48px] w-full rounded-xl bg-red-600 font-semibold hover:bg-red-500" onClick={() => void engine.current?.end().then(onClose)}>End for everyone</button>
            <button type="button" className="min-h-[48px] w-full rounded-xl font-semibold text-white/70" onClick={() => setEndAsk(false)}>Cancel</button>
          </div>
        </div>
      )}
    </div>
    </>
  );
}
