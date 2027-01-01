'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { createClient } from '@/lib/supabase/client';
import { type CallEngine, type View } from '@/lib/rtc/engine';
import { closeSession, detachSession, getSession, openSession, subscribeSession } from '@/lib/rtc/classSession';
import { ClassRecorder, MAX_RECORD_SECONDS, recorderMime } from '@/lib/rtc/recorder';
import { Sound, Spotlight, Tile, Video, canShareScreen } from '@/components/chat/CallScreen';
import { usePhone } from '@/lib/hooks/usePhone';
import { pop } from '@/lib/sound';
import { ClassHonours } from '@/components/a/ClassHonours';
import { ClassPeople } from '@/components/class/ClassPeople';
import { ClassMaterials, type HostBook, type Shared } from '@/components/class/ClassMaterials';

type Hand = { user_id: string; name: string; waiting_since: string | null; invited: boolean };

const MESSAGES: Record<string, string> = {
  'sign-in': 'Sign in to watch this class.',
  'class-busy': 'This class is very busy right now. Please try again in a moment.',
  'media-busy': 'Live video is busy right now. Please try again in a moment.',
  'not-set-up': 'Live video is not switched on yet.',
  'slow-down': 'Too many tries. Wait a moment, then reload.',
  'connection-lost': 'The connection was lost.',
  unavailable: 'You cannot watch this class.',
};

/** The lecturer's picture in the small tile: the initial shows until the first frame arrives, so there is no black box. */
function MiniVideo({ stream, mirror, contain, fallback }: { stream: MediaStream; mirror: boolean; contain: boolean; fallback: React.ReactNode }) {
  const [on, setOn] = useState(false);
  return (
    <>
      {!on && fallback}
      <Video stream={stream} mirror={mirror} onPlaying={() => setOn(true)} className={`absolute inset-0 h-full w-full ${contain ? 'bg-black object-contain' : 'object-cover'} ${on ? '' : 'opacity-0'}`} />
    </>
  );
}

/** The live class: a stage (host and invited speakers) that everyone else watches. Replaces the old one-way broadcast. */
export function ClassLive({ classroomId, isHost, signedIn, materials, phone, session }: {
  classroomId: string; isHost: boolean; signedIn: boolean;
  /** Where the small window sends you back to. */
  session?: { code: string; title: string; href: string };
  /** The class's shelf, and what is shown to everyone (classrooms.material_url). */
  materials: { shared: Shared | null; onShare: (item: Shared | null) => Promise<void>; books: HostBook[] };
  /** What the phone's bottom bar needs from the page around it. */
  phone?: {
    openChat: () => void; unread: boolean; shareLink: string; backupUrl: string;
    /** The comment bar on the phone: the same chat as the side panel. */
    canChat: boolean; loginHref: string; draft: string; setDraft: (t: string) => void; send: () => void;
    recent: { id: string; name: string; body: string }[];
    /** Full screen: the top and bottom bars hide so the book or board gets the whole page. */
    immersive: boolean; setImmersive: (on: boolean) => void;
    setReading?: (on: boolean) => void; total?: number;
  };
}) {
  const [v, setV] = useState<View | null>(null);
  const engine = useRef<CallEngine | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const [mine, setMine] = useState<MediaStream | null>(null);
  const [hand, setHand] = useState(false);
  const [hands, setHands] = useState<Hand[]>([]);
  const [note, setNote] = useState('');
  const recorder = useRef<ClassRecorder | null>(null);
  const [recSecs, setRecSecs] = useState<number | null>(null);   // null = not recording
  const [saving, setSaving] = useState('');
  const [shelfSignal, setShelfSignal] = useState(0);
  const [honours, setHonours] = useState(false);
  const [honoursReady, setHonoursReady] = useState(false);
  const [more, setMore] = useState(false);
  const [copied, setCopied] = useState(false);
  const isPhone = usePhone() && !!phone;
  const [handsOpen, setHandsOpen] = useState(false);
  const [peopleOpen, setPeopleOpen] = useState(false);
  // hearts: anyone in class can send one; everybody sees it float up (sent live, nothing is stored)
  const [hearts, setHearts] = useState<{ id: number; x: number; c: string }[]>([]);
  const heartCh = useRef<ReturnType<ReturnType<typeof createClient>['channel']> | null>(null);
  const heartId = useRef(0);
  const lastHeart = useRef(0);
  useEffect(() => {
    if (!isPhone) return;
    const sb = createClient();
    const ch = sb.channel(`class-hearts-${classroomId}`, { config: { broadcast: { self: true } } });
    ch.on('broadcast', { event: 'heart' }, () => {
      const id = ++heartId.current;
      setHearts(h => [...h.slice(-24), { id, x: Math.round(Math.random() * 44 - 22), c: ['#FE2C55', '#FF7A90', '#FFE600', '#FF9F43'][id % 4] }]);
      setTimeout(() => setHearts(h => h.filter(x => x.id !== id)), 2300);
    }).subscribe();
    heartCh.current = ch;
    return () => { heartCh.current = null; void sb.removeChannel(ch); };
  }, [isPhone, classroomId]);
  const sendHeart = () => {
    const now = Date.now(); if (now - lastHeart.current < 150) return;
    lastHeart.current = now; pop();
    void heartCh.current?.send({ type: 'broadcast', event: 'heart', payload: {} });
  };
  // when the connection drops: try again by itself a few times, then offer a button (no page reload needed)
  const [attempt, setAttempt] = useState(0);
  const [tryN, setTryN] = useState(0);
  const [reading, setReading] = useState(false);   // a book, file or board is on the stage
  const [boardOn, setBoardOn] = useState(false);   // the whiteboard has the whole screen
  // coming on stage: the mic and camera are only ever turned on by the person themself
  const locks = useRef({ mic: false, cam: false });
  const [askOn, setAskOn] = useState({ mic: false, cam: false });
  useEffect(() => {
    const mic = !!v?.hostMutedMe, cam = !!v?.hostCamOffMe, was = locks.current;
    locks.current = { mic, cam };
    if (was.mic !== mic || was.cam !== cam) setAskOn(a => ({ mic: was.mic && !mic ? true : a.mic && !mic, cam: was.cam && !cam ? true : a.cam && !cam }));
  }, [v?.hostMutedMe, v?.hostCamOffMe]);
  // phones: comments sit over the class, fading towards the top; scroll up to read earlier ones
  const floating = phone?.recent ?? [];
  const feed = useRef<HTMLDivElement>(null);
  const readingBack = useRef(false);
  useEffect(() => { const el = feed.current; if (el && !readingBack.current) el.scrollTop = el.scrollHeight; }, [phone?.recent]);
  // after a refresh the browser may hold the sound back until someone taps
  const [quiet, setQuiet] = useState(false);
  useEffect(() => {
    const on = () => setQuiet(true);
    window.addEventListener('afb-sound-blocked', on);
    return () => window.removeEventListener('afb-sound-blocked', on);
  }, []);

  const REC_ERRORS: Record<string, string> = { 'too-many': 'This class already has 3 recordings.', 'file-too-big': 'The recording is too big to save (limit 500 MB).', 'storage-full': 'Recording storage is full.', 'file-type': 'This browser cannot save that kind of recording.' };

  const startRec = async () => {
    const e = engine.current; if (!e) return;
    const mime = recorderMime();
    if (!mime) { setNote('This browser cannot record. Use a computer with Chrome, Edge or Firefox.'); return; }
    setNote('');
    const r = new ClassRecorder(mime);
    r.setVideo(e.screenStream() ?? e.camStream());
    recorder.current = r; r.start(); setRecSecs(0);
    await createClient().rpc('class_recording_mark', { p_classroom: classroomId, p_on: true });
  };

  const stopRec = async () => {
    const r = recorder.current; if (!r) return;
    recorder.current = null; setRecSecs(null); setSaving('Saving the recording…');
    const sb = createClient();
    try {
      const { blob, seconds } = await r.stop();
      await sb.rpc('class_recording_mark', { p_classroom: classroomId, p_on: false });
      if (blob.size < 1000) throw new Error('empty');
      const prep = await sb.rpc('class_recording_prepare', { p_classroom: classroomId, p_mime: blob.type, p_size: blob.size, p_seconds: seconds });
      if (prep.error || !Array.isArray(prep.data) || !prep.data[0]) throw new Error(prep.error?.message || 'prepare');
      const { id, path } = prep.data[0] as { id: string; path: string };
      const up = await sb.storage.from('class-recordings').upload(path, blob, { contentType: blob.type, upsert: false });
      if (up.error) throw new Error(up.error.message);
      const fin = await fetch('/api/class/recording', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) });
      if (!fin.ok) throw new Error('finish');
      setSaving('Recording saved. It will appear as the replay after the class ends.');
    } catch (err) {
      const code = (err instanceof Error ? err.message : '').match(/class:([a-z-]+)/)?.[1] || '';
      setSaving(REC_ERRORS[code] || 'The recording could not be saved.');
    }
  };

  // the recording shows the shared screen if there is one, otherwise the host's camera
  useEffect(() => {
    const e = engine.current;
    recorder.current?.setVideo(e?.screenStream() ?? e?.camStream() ?? null);
  }, [v?.sharing, v?.cam, recSecs === null]); // eslint-disable-line react-hooks/exhaustive-deps

  // the recording hears the host and everyone who is heard, and stops itself at the time limit
  useEffect(() => {
    const r = recorder.current; if (!r) return;
    const mic = engine.current?.micStream();
    r.setAudio({ ...(v?.audio ?? {}), ...(mic ? { '__me': mic } : {}) });
  }, [v?.audio, v?.mic, recSecs]);
  useEffect(() => {
    if (recSecs === null) return;
    const t = setInterval(() => { const secs = recorder.current?.seconds ?? 0; setRecSecs(secs); if (secs >= MAX_RECORD_SECONDS) void stopRec(); }, 1000);
    const warn = (ev: BeforeUnloadEvent) => { ev.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => { clearInterval(t); window.removeEventListener('beforeunload', warn); };
  }, [recSecs === null]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    // the class runs outside this page, so going to another page does not drop it (a small window shows it)
    const s = openSession({ classroomId, code: session?.code ?? '', title: session?.title ?? 'Live class', isHost, href: session?.href ?? '/classrooms' });
    engine.current = s.engine; setV(s.view);
    const sync = () => { const c = getSession(); if (c && c.classroomId === classroomId) setV(c.view); };
    const unsub = subscribeSession(sync);
    return () => { unsub(); engine.current = null; if (recorder.current) closeSession(); else detachSession(); };
  }, [classroomId, isHost, attempt]); // eslint-disable-line react-hooks/exhaustive-deps

  const retryable = !!v && v.state === 'error' && ['connection-lost', 'media-busy', 'class-busy'].includes(v.error);
  useEffect(() => {
    if (!retryable || tryN >= 3) return;
    const t = setTimeout(() => { setTryN(n => n + 1); setV(null); closeSession(); setAttempt(a => a + 1); }, 2000 * 2 ** tryN);
    return () => clearTimeout(t);
  }, [retryable, tryN]);
  useEffect(() => { if (v?.state === 'live') setTryN(0); }, [v?.state]);

  useEffect(() => { setMine(v?.cam ? engine.current?.camStream() ?? null : null); }, [v?.cam]);

  // the host's list of raised hands
  useEffect(() => {
    if (!isHost) return;
    const t = setInterval(async () => {
      const { data } = await createClient().rpc('class_hands', { p_classroom: classroomId });
      if (Array.isArray(data)) setHands(data as Hand[]);
    }, 5000);
    return () => clearInterval(t);
  }, [isHost, classroomId]);

  const act = (user: string, what: 'invite' | 'uninvite' | 'lower_hand' | 'ban') =>
    createClient().rpc('class_host_action', { p_classroom: classroomId, p_user: user, p_action: what }).then(() => setHands(h => h.filter(x => x.user_id !== user)));

  const raise = async (up: boolean) => {
    setHand(up);
    await createClient().rpc('class_hand', { p_classroom: classroomId, p_up: up });
  };

  const people = useMemo(() => v?.people ?? [], [v?.people]);
  const sounds = useMemo(() => Object.entries(v?.audio ?? {}), [v?.audio]);
  const over = v && ['ended', 'removed', 'error'].includes(v.state);
  const btn = 'flex h-12 w-12 items-center justify-center rounded-full text-white transition-colors';
  const ctl = (name: IconName, label: string, on: boolean, click: () => void) => (
    <button type="button" onClick={click} aria-label={label} aria-pressed={on} className={`${btn} ${on ? 'bg-white/25 hover:bg-white/35' : 'bg-white/10 hover:bg-white/20'}`}><Icon name={name} size={22} /></button>
  );

  const tab = (name: IconName, label: string, on: boolean, click: () => void, extra = '', dot = false) => (
    <button type="button" onClick={click} aria-pressed={on} className="flex min-w-[56px] flex-col items-center gap-1 text-[11px] text-white/80">
      <span className={`relative flex h-12 w-12 items-center justify-center rounded-full text-white ${extra || (on ? 'bg-white/30' : 'bg-white/10')}`}><Icon name={name} size={22} />{dot && <span aria-label="New messages" className="absolute right-0 top-0 h-3 w-3 rounded-full bg-red-500" />}</span>
      {label}
    </button>
  );
  const row = (name: IconName, label: string, click: () => void, stay = false) => (
    <button type="button" onClick={() => { click(); if (!stay) setMore(false); }} className="flex min-h-[48px] w-full items-center gap-3 rounded-xl px-3 text-left text-sm hover:bg-white/10"><Icon name={name} size={20} />{label}</button>
  );

  if (isPhone && phone) {
    const ready = !!v && v.state !== 'connecting';
    const hostP = people.find(p => p.isHost) ?? people[0];
    const shot = Object.values(v?.screen ?? {})[0];
    const stream = shot ?? (hostP ? (hostP.isMe ? mine : v?.video[hostP.id]) : undefined);
    const initial = <span className="absolute inset-0 flex items-center justify-center text-2xl font-bold text-white">{(hostP?.name.trim()[0] || '?').toUpperCase()}</span>;
    const mini = stream ? <MiniVideo key={stream.id} stream={stream} mirror={!shot && !!hostP?.isMe} contain={!!shot} fallback={initial} /> : initial;
    const bigInitial = <span className="absolute inset-0 flex items-center justify-center text-6xl font-bold text-white/80">{(hostP?.name.trim()[0] || '?').toUpperCase()}</span>;
    const others = people.filter(p => p.id !== hostP?.id);
    const lift = phone.immersive ? '8px' : 'calc(56px + env(safe-area-inset-bottom) + 8px)';
    const gold = 'border border-[#E8C46A] bg-[#2a2110] !text-[#F4D58D]';
    const cinema = !reading && !phone.immersive;
    const ibtn = (name: IconName, label: string, click: () => void, o: { on?: boolean; dot?: boolean; count?: number; tone?: string } = {}) => (
      <button type="button" onClick={click} aria-label={label} aria-pressed={o.on} className="relative flex h-11 w-11 flex-shrink-0 items-center justify-center">
        <span className={`flex h-[38px] w-[38px] items-center justify-center rounded-full text-white transition-transform active:scale-90 ${o.tone ?? (o.on ? 'bg-white !text-black' : reading ? 'bg-[#121216]/75' : '[filter:drop-shadow(0_1px_3px_rgba(0,0,0,.9))]')}`}><Icon name={name} size={21} /></span>
        {o.count ? <span className="absolute right-0 top-0.5 min-w-[16px] rounded-full bg-[#e6d3a3] px-1 text-center text-[10px] font-semibold leading-4 text-[#1a1710]">{o.count}</span>
          : o.dot ? <span aria-label="New messages" className="absolute right-1 top-1.5 h-2.5 w-2.5 rounded-full bg-[#FE2C55] ring-1 ring-black" /> : null}
      </button>
    );
    const raisedList = (
      <ul className="space-y-1">
        {hands.map(h => (
          <li key={h.user_id} className="flex items-center gap-2 rounded-lg bg-[#2C2C2E] px-2 py-1.5 text-sm">
            <Icon name="hand" size={14} />
            <span className="min-w-0 flex-1 truncate">{h.name}{h.invited ? ' · invited' : ''}</span>
            {!h.invited && <button type="button" onClick={() => void act(h.user_id, 'invite')} className="min-h-[44px] rounded-lg bg-emerald-600 px-3 font-semibold">Invite</button>}
            <button type="button" onClick={() => void act(h.user_id, h.invited ? 'uninvite' : 'lower_hand')} className="min-h-[44px] rounded-lg bg-white/10 px-3">{h.invited ? 'Cancel' : 'Dismiss'}</button>
            <button type="button" onClick={() => void act(h.user_id, 'ban')} className="min-h-[44px] rounded-lg px-2 text-red-400">Ban</button>
          </li>
        ))}
      </ul>
    );
    return (
      <div className="relative h-full overflow-hidden bg-black text-white" aria-label="Live class"
        onDoubleClick={e => { if (!(e.target as HTMLElement).closest('button,a,input,textarea,[role=menu],[role=dialog]')) sendHeart(); }}>
        {signedIn && <ClassHonours classroomId={classroomId} isHost={isHost} open={honours} onClose={() => setHonours(false)} onReady={setHonoursReady} tray />}

        {over ? (
          <div className="px-4 py-10 text-center text-sm">
            {v!.state === 'ended' ? 'The class has ended.' : retryable && tryN < 3 ? 'Reconnecting…' : (
              <>
                <p>{MESSAGES[v!.error] || 'You cannot watch this class.'}</p>
                {retryable && <button type="button" onClick={() => { setTryN(0); setV(null); closeSession(); setAttempt(a => a + 1); }} className="accent-gradient mt-3 min-h-[44px] rounded-full px-6 font-semibold">Try again</button>}
              </>
            )}
          </div>
        ) : (
          <ClassMaterials phone onBoard={on => { setBoardOn(on); phone.setImmersive(on); }}
            boardExtra={<>
              {(v?.onStage || isHost) && <button type="button" onClick={() => engine.current?.setMic(!v?.mic)} aria-label={v?.mic ? 'Mute microphone' : 'Unmute microphone'} className={`flex h-10 w-10 items-center justify-center rounded-full text-white ${v?.mic ? 'bg-black/70' : 'bg-[#E5484D]'}`}><Icon name={v?.mic ? 'mic' : 'micOff'} size={18} /></button>}
              {!isHost && !v?.onStage && signedIn && <button type="button" onClick={() => void raise(!hand)} aria-label={hand ? 'Lower hand' : 'Raise hand to ask to speak'} aria-pressed={hand} className={`flex h-10 w-10 items-center justify-center rounded-full ${hand ? 'bg-[#e6d3a3] text-black' : 'bg-black/70 text-white'}`}><Icon name="hand" size={18} /></button>}
              <button type="button" onClick={phone.openChat} aria-label="Open class chat" className="relative flex h-10 w-10 items-center justify-center rounded-full bg-black/70 text-white"><Icon name="comment" size={18} />{phone.unread && <span className="absolute right-1 top-1 h-2.5 w-2.5 rounded-full bg-[#FE2C55]" />}</button>
            </>}
            onReading={on => { setReading(on); phone.setReading?.(on); }} miniVideo={mini} classroomId={classroomId} isHost={isHost} shared={materials.shared} onShare={materials.onShare} books={materials.books} openSignal={shelfSignal} video={
            <>
              {/* before anything is shown the lecturer fills the screen; other people on stage wait in a thin column */}
              <div className="absolute inset-0 bg-black">
                {stream ? <MiniVideo key={stream.id} stream={stream} mirror={!shot && !!hostP?.isMe} contain={!!shot} fallback={bigInitial} /> : bigInitial}
              </div>
              {others.length > 0 && (
                <div style={{ top: 'calc(env(safe-area-inset-top) + 96px)' }} className="absolute left-2 z-10 flex max-h-[46%] w-24 flex-col gap-2 overflow-y-auto">
                  {others.map(p => <Tile key={p.id} p={p} v={v!} me={mine} menu={menu} setMenu={setMenu} act={(id, a) => void engine.current?.moderate(id, a)} live={v!.state === 'live'} />)}
                </div>
              )}
            </>
          } />
        )}
        {sounds.map(([id, s]) => <Sound key={id} stream={s} />)}

        <div className="pointer-events-none absolute right-12 z-20 flex flex-col items-end gap-1 text-[11px]" style={{ bottom: boardOn ? '112px' : phone.immersive ? '6px' : 'calc(56px + env(safe-area-inset-bottom) + 6px)' }} role="status">
          {(!v || v.state === 'connecting') && <span className="rounded-full bg-black/70 px-2 py-0.5">Connecting…</span>}
          {v?.state === 'reconnecting' && <span className="rounded-full bg-black/70 px-2 py-0.5">Reconnecting…</span>}
          {(v?.recording || recSecs !== null) && <span className="flex items-center gap-1 rounded-full bg-[#E5484D] px-2 py-0.5 font-bold"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />Recording{recSecs !== null ? ` ${Math.floor(recSecs / 60)}:${String(recSecs % 60).padStart(2, '0')}` : ''}</span>}
          {v?.dataSaver && <span className="flex items-center gap-1 rounded-full bg-black/70 px-2 py-0.5 text-emerald-300"><Icon name="leaf" size={11} />{v.autoSaver ? 'Weak signal: sound only' : 'Data saver'}</span>}
        </div>

        <div className="pointer-events-none absolute right-5 z-20 h-0 w-0" style={{ bottom: phone.immersive ? '24px' : 'calc(56px + env(safe-area-inset-bottom) + 24px)' }} aria-hidden>
          {hearts.map(h => <span key={h.id} className="heart-float absolute bottom-0 text-2xl" style={{ left: 0, ['--drift' as string]: `${h.x}px`, color: h.c }}>♥</span>)}
        </div>

        {!over && !boardOn && (phone.total ?? 0) > 30 && (
          <button type="button" onClick={phone.openChat} className="absolute right-2 z-20 rounded-full bg-black/60 px-2.5 py-1 text-[11px] font-semibold text-white/90" style={{ bottom: lift }}>{phone.total!.toLocaleString()} comments</button>
        )}

        {!boardOn && floating.length > 0 && (
          <div ref={feed} aria-label="Comments" onScroll={e => { const el = e.currentTarget; readingBack.current = el.scrollHeight - el.scrollTop - el.clientHeight > 24; }}
            className="scrollbar-none absolute left-2 z-20 max-h-[30%] w-[68%] overflow-y-auto overscroll-contain [mask-image:linear-gradient(to_bottom,transparent,black_60%)]" style={{ bottom: lift }}>
            <div className="flex flex-col gap-1 pt-10">
              {floating.map(m => <p key={m.id} className="break-words text-[12px] leading-snug text-white [text-shadow:0_1px_3px_#000]"><b className="text-white/70">{m.name}</b> {m.body}</p>)}
            </div>
          </div>
        )}

        {!over && ready && (
          <>
            {!boardOn && <div className="absolute right-1 z-30 flex flex-col gap-0.5" style={{ top: cinema ? 'calc(env(safe-area-inset-top) + 58px)' : '48px' }}>
              {(v!.onStage || isHost) && ibtn(v!.mic ? 'mic' : 'micOff', v!.mic ? 'Mute microphone' : 'Unmute microphone', () => engine.current?.setMic(!v!.mic), { on: !v!.mic })}
              {(v!.onStage || isHost) && ibtn(v!.cam ? 'video' : 'videoOff', v!.cam ? 'Turn camera off' : 'Turn camera on', () => v!.hostCamOffMe ? alert('The host switched your camera off.') : void engine.current?.setCamera(!v!.cam), { on: v!.cam })}
              {ibtn('folder', isHost ? 'Show a book or the whiteboard' : 'Books and whiteboard', () => setShelfSignal(n => n + 1))}
              {isHost && ibtn('hand', 'Raised hands', () => setHandsOpen(o => !o), { count: hands.length, on: handsOpen })}
              {isHost && ibtn('users', 'Everyone in the class', () => setPeopleOpen(o => !o), { on: peopleOpen })}
              {!isHost && !v!.onStage && signedIn && ibtn('hand', hand ? 'Lower hand' : 'Raise hand to ask to speak', () => void raise(!hand), { on: hand })}
              {!isHost && v!.onStage && ibtn('close', 'Step down from the stage', () => void engine.current?.unspeak())}
              {ibtn('heart', 'Send a heart', sendHeart)}
              {ibtn('comment', 'Open class chat', phone.openChat, { dot: phone.unread })}
              {ibtn(phone.immersive ? 'minimise' : 'expand', phone.immersive ? 'Show the bars again' : 'Full screen', () => { setHonours(false); phone.setImmersive(!phone.immersive); }, { on: phone.immersive })}
              {ibtn('layout', 'More options', () => setMore(true), { on: more })}
            </div>}

            <div className="absolute inset-x-2 z-30 space-y-2" style={{ bottom: boardOn ? 'calc(env(safe-area-inset-bottom) + 64px)' : lift }}>
              {v!.invited && !v!.onStage && !isHost && (
                <div className="rounded-2xl bg-[#161618]/90 p-3 text-sm ring-1 ring-[#d9bd76]/60 backdrop-blur-md">
                  <p className="font-semibold">The teacher is inviting you up</p>
                  <p className="mt-0.5 text-xs text-white/60">Everyone will hear you. You choose whether to show your face.</p>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    {([['Mic only', false], ['Mic and camera', true]] as const).map(([label, cam]) => (
                      <button key={label} type="button" onClick={async () => { setNote(''); const ok = await engine.current?.speak(cam); if (!ok) setNote('The stage is full or the invitation ended.'); setHand(false); }} className={`min-h-[44px] rounded-full font-semibold ${cam ? 'bg-[#c5a265] text-[#17130a]' : 'bg-white/15'}`}>{label}</button>
                    ))}
                  </div>
                </div>
              )}
              {v!.onStage && !isHost && (['mic', 'cam'] as const).filter(k => askOn[k]).map(k => (
                <div key={k} className="flex items-center gap-2 rounded-2xl bg-[#161618]/90 px-3 py-2 text-sm ring-1 ring-[#d9bd76]/60">
                  <span className="flex-1">The teacher asks you to turn your {k === 'mic' ? 'microphone' : 'camera'} on.</span>
                  <button type="button" onClick={() => setAskOn(a => ({ ...a, [k]: false }))} className="min-h-[44px] px-2 text-white/60">Not now</button>
                  <button type="button" onClick={() => { if (k === 'mic') engine.current?.setMic(true); else void engine.current?.setCamera(true); setAskOn(a => ({ ...a, [k]: false })); }} className="min-h-[44px] rounded-full bg-white px-4 font-semibold text-black">Turn on</button>
                </div>
              ))}
              {note && <p className="rounded-xl bg-black/80 px-3 py-2 text-sm text-amber-200" role="status">{note}</p>}
              {saving && isHost && <p className="rounded-xl bg-black/80 px-3 py-2 text-sm text-emerald-200" role="status">{saving}</p>}
              {quiet && (
                <button type="button" className="accent-gradient min-h-[48px] w-full rounded-xl text-sm font-semibold"
                  onClick={() => { setQuiet(false); document.querySelectorAll<HTMLAudioElement>('audio[data-call]').forEach(a => void a.play().catch(() => setQuiet(true))); }}>
                  🔊 Tap to turn on sound
                </button>
              )}
            </div>
          </>
        )}

        {!phone.immersive && !boardOn && <div className={`absolute inset-x-0 bottom-0 z-30 flex items-center gap-1 px-2 ${reading ? 'bg-black' : 'bg-gradient-to-t from-black/85 to-transparent'}`} style={{ height: 'calc(56px + env(safe-area-inset-bottom))', paddingBottom: 'env(safe-area-inset-bottom)' }}>
          {!isHost && honoursReady && ibtn('sparkles', 'Confer an honour', () => setHonours(o => !o), { tone: gold })}
          {phone.canChat ? (
            <>
              <input value={phone.draft} onChange={e => phone.setDraft(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') phone.send(); }} placeholder="Add a comment…" maxLength={500} aria-label="Add a comment"
                className="min-h-[44px] min-w-0 flex-1 rounded-full bg-white/10 px-4 text-[16px] text-white outline-none placeholder:text-white/45 focus:ring-1 focus:ring-[var(--primary)]" />
              {phone.draft.trim() && ibtn('send', 'Send comment', phone.send, { on: true })}
            </>
          ) : (
            <a href={phone.loginHref} className="flex min-h-[44px] flex-1 items-center justify-center rounded-full bg-[#1F1F22] px-4 text-sm font-semibold text-[var(--primary)]">Sign in to comment</a>
          )}
        </div>}

        {isHost && handsOpen && (
          <div className="fixed inset-x-0 bottom-0 z-[96] max-h-[50dvh] overflow-y-auto rounded-t-2xl bg-[#161618] p-3" role="dialog" aria-label="Raised hands" style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}>
            <div className="mb-2 flex items-center">
              <h3 className="flex-1 text-sm font-bold">Raised hands</h3>
              <button type="button" onClick={() => setHandsOpen(false)} aria-label="Close" className="flex h-11 w-11 items-center justify-center rounded-full hover:bg-white/10"><Icon name="close" size={18} /></button>
            </div>
            {hands.length ? raisedList : <p className="py-3 text-center text-sm text-white/60">No raised hands right now.</p>}
          </div>
        )}

        {isHost && peopleOpen && (
          <div className="fixed inset-x-0 bottom-0 z-[96] max-h-[70dvh] overflow-y-auto rounded-t-2xl bg-[#161618] p-3" role="dialog" aria-label="People" style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}>
            <ClassPeople classroomId={classroomId} onClose={() => setPeopleOpen(false)} />
          </div>
        )}

        {more && (
          <div className="fixed inset-0 z-[96] flex items-end bg-black/60" role="dialog" aria-modal="true" aria-label="More class options" onClick={() => setMore(false)}>
            <div className="w-full space-y-1 rounded-t-2xl bg-[#161618] p-3" style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }} onClick={e => e.stopPropagation()}>
              <div className="mx-auto mb-2 h-1 w-8 rounded-full bg-[#3A3A3C]" />
              {honoursReady && isHost && row('sparkles', 'Honours in class', () => setHonours(true))}
              {row('folder', 'Class materials', () => setShelfSignal(n => n + 1))}
              {row('leaf', v?.dataSaver ? 'Data saver: on' : 'Data saver: off', () => engine.current?.setDataSaver(!v?.dataSaver))}
              {(v?.onStage || isHost) && v?.cam && row('flip', 'Switch camera', () => void engine.current?.flipCamera())}
              {(v?.onStage || isHost) && canShareScreen() && row('monitor', v?.sharing ? 'Stop sharing your screen' : 'Share your screen', () => void engine.current?.setScreen(!v?.sharing))}
              {isHost && v?.onStage && row('mic', recSecs === null ? 'Record the class' : 'Stop recording', () => void (recSecs === null ? startRec() : stopRec()))}
              {row('link', copied ? 'Link copied' : 'Copy class link', () => { void navigator.clipboard.writeText(phone.shareLink).then(() => setCopied(true)); }, true)}
              <a href={phone.backupUrl} target="_blank" rel="noopener noreferrer" className="flex min-h-[48px] items-center gap-3 rounded-xl px-3 text-sm hover:bg-white/10"><Icon name="external" size={20} />Video trouble? Open the backup room</a>
              {!signedIn && <p className="px-3 pt-1 text-xs text-white/60">You are watching as a guest. Sign in to raise your hand.</p>}
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="relative overflow-hidden rounded-2xl bg-black text-white max-lg:min-h-full" aria-label="Live class">
      {signedIn && <ClassHonours classroomId={classroomId} isHost={isHost} open={honours} onClose={() => setHonours(false)} onReady={setHonoursReady} />}
      <div className="flex items-center gap-2 px-3 py-2 text-xs text-white/70" role="status">
        <span className="flex-1">{!v || v.state === 'connecting' ? 'Connecting…' : v.state === 'reconnecting' ? 'Reconnecting…' : over ? '' : people.length ? `${people.length} on stage` : 'Waiting for the host to start…'}</span>
        {(v?.recording || recSecs !== null) && <span className="flex items-center gap-1 rounded-md bg-[#E5484D] px-2 py-0.5 font-bold text-white"><span className="h-2 w-2 rounded-full bg-white animate-pulse" />Recording{recSecs !== null ? ` ${Math.floor(recSecs / 60)}:${String(recSecs % 60).padStart(2, '0')}` : ''}</span>}
        {v?.dataSaver && <span className="flex items-center gap-1 rounded-full bg-emerald-500/20 px-2 py-0.5 text-emerald-300"><Icon name="leaf" size={12} />{v.autoSaver ? 'Weak signal: sound only' : 'Data saver'}</span>}
      </div>

      {over ? (
        <div className="px-4 py-10 text-center text-sm">
            {v!.state === 'ended' ? 'The class has ended.' : retryable && tryN < 3 ? 'Reconnecting…' : (
              <>
                <p>{MESSAGES[v!.error] || 'You cannot watch this class.'}</p>
                {retryable && <button type="button" onClick={() => { setTryN(0); setV(null); setAttempt(a => a + 1); }} className="accent-gradient mt-3 min-h-[44px] rounded-full px-6 font-semibold">Try again</button>}
              </>
            )}
          </div>
      ) : (
        <ClassMaterials classroomId={classroomId} isHost={isHost} shared={materials.shared} onShare={materials.onShare} books={materials.books} openSignal={shelfSignal} video={
          <>
            {v && <div className="pb-2"><Spotlight v={v} /></div>}
            <div className="grid gap-2 pb-2" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${people.length <= 1 ? 260 : 150}px, 1fr))` }}>
              {people.map(p => <Tile key={p.id} p={p} v={v!} me={mine} menu={menu} setMenu={setMenu} act={(id, a) => void engine.current?.moderate(id, a)} live={v!.state === 'live'} />)}
            </div>
          </>
        } />
      )}
      {sounds.map(([id, s]) => <Sound key={id} stream={s} />)}
      {quiet && !over && (
        <button type="button" className="accent-gradient mx-3 mb-2 min-h-[48px] w-[calc(100%-1.5rem)] rounded-xl text-sm font-semibold"
          onClick={() => { setQuiet(false); document.querySelectorAll<HTMLAudioElement>('audio[data-call]').forEach(a => void a.play().catch(() => setQuiet(true))); }}>
          🔊 Tap to turn on sound
        </button>
      )}

      {!over && v && v.state !== 'connecting' && (
        <div className="space-y-2 px-3 pb-3 max-lg:sticky max-lg:bottom-0 max-lg:z-20 max-lg:bg-black max-lg:pt-2">
          {v.invited && !v.onStage && !isHost && (
            <div className="flex items-center gap-2 rounded-xl bg-[#FFE600]/15 px-3 py-2 text-sm">
              <span className="flex-1">The host invited you to speak.</span>
              <button type="button" onClick={async () => { setNote(''); const ok = await engine.current?.speak(false); if (!ok) setNote('The stage is full or the invitation ended.'); setHand(false); }} className="min-h-[44px] rounded-lg bg-white px-4 font-semibold text-black">Join stage</button>
            </div>
          )}
          {note && <p className="text-sm text-amber-200" role="status">{note}</p>}
          {saving && isHost && <p className="text-sm text-emerald-200" role="status">{saving}</p>}
          {isHost && recSecs !== null && <p className="text-xs text-white/60">Stop the recording before ending the class, or it will be lost. Everyone sees the Recording notice.</p>}
          {/* phones: a few clear buttons; everything else is under More */}
          <div className="flex items-start justify-around gap-1 lg:hidden">
            {(v.onStage || isHost) && tab(v.mic ? 'mic' : 'micOff', v.mic ? 'Mic' : 'Muted', !v.mic, () => engine.current?.setMic(!v.mic))}
            {(v.onStage || isHost) && tab(v.cam ? 'video' : 'videoOff', 'Camera', v.cam, () => v!.hostCamOffMe ? alert('The host switched your camera off.') : void engine.current?.setCamera(!v.cam))}
            {isHost && tab('slides', 'Present', false, () => setShelfSignal(n => n + 1), 'accent-gradient')}
            {!isHost && !v.onStage && signedIn && tab('hand', hand ? 'Lower' : 'Raise', hand, () => void raise(!hand))}
            {!isHost && v.onStage && tab('close', 'Step down', false, () => void engine.current?.unspeak())}
            {honoursReady && !isHost && tab('sparkles', 'Honour', false, () => setHonours(true), 'bg-[#C9A45C] !text-[#0B1224]')}
            {phone && tab('comment', 'Chat', false, phone.openChat, '', phone.unread)}
            {tab('layout', 'More', more, () => setMore(true))}
          </div>
          {more && (
            <div className="fixed inset-0 z-[96] flex items-end bg-black/60 lg:hidden" role="dialog" aria-modal="true" aria-label="More class options" onClick={() => setMore(false)}>
              <div className="w-full space-y-1 rounded-t-2xl bg-[#161618] p-3" style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }} onClick={e => e.stopPropagation()}>
                <div className="mx-auto mb-2 h-1 w-8 rounded-full bg-[#3A3A3C]" />
                {honoursReady && isHost && row('sparkles', 'Honours in class', () => setHonours(true))}
                {row('folder', 'Class materials', () => setShelfSignal(n => n + 1))}
                {row('leaf', v.dataSaver ? 'Data saver: on' : 'Data saver: off', () => engine.current?.setDataSaver(!v.dataSaver))}
                {(v.onStage || isHost) && v.cam && row('flip', 'Switch camera', () => void engine.current?.flipCamera())}
                {(v.onStage || isHost) && canShareScreen() && row('monitor', v.sharing ? 'Stop sharing your screen' : 'Share your screen', () => void engine.current?.setScreen(!v.sharing))}
                {isHost && v.onStage && row('mic', recSecs === null ? 'Record the class' : 'Stop recording', () => void (recSecs === null ? startRec() : stopRec()))}
                {phone && row('link', copied ? 'Link copied' : 'Copy class link', () => { void navigator.clipboard.writeText(phone.shareLink).then(() => setCopied(true)); }, true)}
                {phone && <a href={phone.backupUrl} target="_blank" rel="noopener noreferrer" className="flex min-h-[48px] items-center gap-3 rounded-xl px-3 text-sm hover:bg-white/10"><Icon name="external" size={20} />Video trouble? Open the backup room</a>}
              </div>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-center gap-3 max-lg:hidden">
            {(v.onStage || isHost) && ctl(v.mic ? 'mic' : 'micOff', v.mic ? 'Mute microphone' : 'Unmute microphone', !v.mic, () => engine.current?.setMic(!v.mic))}
            {(v.onStage || isHost) && ctl(v.cam ? 'video' : 'videoOff', v.cam ? 'Turn camera off' : 'Turn camera on', v.cam, () => v!.hostCamOffMe ? alert('The host switched your camera off.') : void engine.current?.setCamera(!v.cam))}
            {(v.onStage || isHost) && canShareScreen() && ctl('monitor', v.sharing ? 'Stop sharing your screen' : 'Share your screen', v.sharing, () => void engine.current?.setScreen(!v.sharing))}
            {!isHost && !v.onStage && signedIn && ctl('hand', hand ? 'Lower hand' : 'Raise hand to ask to speak', hand, () => void raise(!hand))}
            {!isHost && v.onStage && ctl('close', 'Leave the stage', false, () => void engine.current?.unspeak())}
            {isHost && v.onStage && (recSecs === null
              ? <button type="button" onClick={() => void startRec()} className="min-h-[48px] rounded-full bg-red-600/80 px-4 text-sm font-semibold hover:bg-red-600">● Record</button>
              : <button type="button" onClick={() => void stopRec()} className="min-h-[48px] rounded-full bg-white px-4 text-sm font-semibold text-black">■ Stop recording</button>)}
            {honoursReady && ctl('sparkles', isHost ? 'Honours settings' : 'Confer an honour', false, () => setHonours(true))}
            {ctl('leaf', v.dataSaver ? 'Turn data saver off' : 'Turn data saver on', v.dataSaver, () => engine.current?.setDataSaver(!v.dataSaver))}
          </div>
          {!signedIn && <p className="text-center text-xs text-white/60">You are watching as a guest. Sign in to raise your hand.</p>}
          {isHost && (
            <div className="rounded-xl bg-[#161618] p-2">
              <button type="button" onClick={() => setPeopleOpen(o => !o)} aria-expanded={peopleOpen} className="flex min-h-[40px] w-full items-center gap-2 px-1 text-left text-sm font-semibold"><Icon name="users" size={16} />Everyone in the class<span className="flex-1" /><span className="text-xs text-white/60">{peopleOpen ? 'Hide' : 'Show'}</span></button>
              {peopleOpen && <div className="pt-2"><ClassPeople classroomId={classroomId} /></div>}
            </div>
          )}
          {isHost && hands.length > 0 && (
            <div className="rounded-xl bg-[#161618] p-2" aria-label="Raised hands">
              <p className="px-1 pb-1 text-xs font-semibold text-white/70">Raised hands</p>
              <ul className="space-y-1">
                {hands.map(h => (
                  <li key={h.user_id} className="flex items-center gap-2 rounded-lg bg-[#2C2C2E] px-2 py-1.5 text-sm">
                    <Icon name="hand" size={14} />
                    <span className="min-w-0 flex-1 truncate">{h.name}{h.invited ? ' · invited' : ''}</span>
                    {!h.invited && <button type="button" onClick={() => void act(h.user_id, 'invite')} className="min-h-[40px] rounded-lg bg-emerald-600 px-3 font-semibold">Invite</button>}
                    <button type="button" onClick={() => void act(h.user_id, h.invited ? 'uninvite' : 'lower_hand')} className="min-h-[40px] rounded-lg bg-white/10 px-3">{h.invited ? 'Cancel' : 'Dismiss'}</button>
                    <button type="button" onClick={() => void act(h.user_id, 'ban')} className="min-h-[40px] rounded-lg px-2 text-red-400">Ban</button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
