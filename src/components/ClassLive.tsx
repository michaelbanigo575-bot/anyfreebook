'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { createClient } from '@/lib/supabase/client';
import { CallEngine, type View } from '@/lib/rtc/engine';
import { classAdapter } from '@/lib/rtc/classAdapter';
import { Sound, Tile } from '@/components/chat/CallScreen';

type Hand = { user_id: string; name: string; waiting_since: string | null; invited: boolean };

const MESSAGES: Record<string, string> = {
  'sign-in': 'Sign in to watch this class.',
  'class-busy': 'This class is very busy right now. Please try again in a moment.',
  'media-busy': 'Live video is busy right now. Please try again in a moment.',
  'not-set-up': 'Live video is not switched on yet.',
  'slow-down': 'Too many tries. Wait a moment, then reload.',
  'connection-lost': 'The connection was lost. Reload to rejoin.',
  unavailable: 'You cannot watch this class.',
};

/** The live class: a stage (host and invited speakers) that everyone else watches. Replaces the old one-way broadcast. */
export function ClassLive({ classroomId, isHost, signedIn }: { classroomId: string; isHost: boolean; signedIn: boolean }) {
  const [v, setV] = useState<View | null>(null);
  const engine = useRef<CallEngine | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const [mine, setMine] = useState<MediaStream | null>(null);
  const [hand, setHand] = useState(false);
  const [hands, setHands] = useState<Hand[]>([]);
  const [note, setNote] = useState('');

  useEffect(() => {
    const e = new CallEngine(classAdapter(classroomId), false, true, setV);
    engine.current = e;
    void e.start().then(() => { if (isHost && !e.view.state.match(/error|ended|removed/)) void e.speak(true); });
    return () => { void e.leave(); engine.current = null; };
  }, [classroomId, isHost]);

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

  return (
    <div className="overflow-hidden rounded-2xl bg-[#0b0f16] text-white" aria-label="Live class">
      <div className="flex items-center gap-2 px-3 py-2 text-xs text-white/70" role="status">
        <span className="flex-1">{!v || v.state === 'connecting' ? 'Connecting…' : v.state === 'reconnecting' ? 'Reconnecting…' : over ? '' : people.length ? `${people.length} on stage` : 'Waiting for the host to start…'}</span>
        {v?.dataSaver && <span className="flex items-center gap-1 rounded-full bg-emerald-500/20 px-2 py-0.5 text-emerald-300"><Icon name="leaf" size={12} />{v.autoSaver ? 'Weak signal: sound only' : 'Data saver'}</span>}
      </div>

      {over ? (
        <p className="px-4 py-10 text-center text-sm">{v!.state === 'ended' ? 'The class has ended.' : MESSAGES[v!.error] || 'You cannot watch this class.'}</p>
      ) : (
        <div className="grid gap-2 p-2" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${people.length <= 1 ? 260 : 150}px, 1fr))` }}>
          {people.map(p => <Tile key={p.id} p={p} v={v!} me={mine} menu={menu} setMenu={setMenu} act={(id, a) => void engine.current?.moderate(id, a)} live={v!.state === 'live'} />)}
        </div>
      )}
      {sounds.map(([id, s]) => <Sound key={id} stream={s} />)}

      {!over && v && v.state !== 'connecting' && (
        <div className="space-y-2 px-3 pb-3">
          {v.invited && !v.onStage && !isHost && (
            <div className="flex items-center gap-2 rounded-xl bg-amber-400/20 px-3 py-2 text-sm">
              <span className="flex-1">The host invited you to speak.</span>
              <button type="button" onClick={async () => { setNote(''); const ok = await engine.current?.speak(false); if (!ok) setNote('The stage is full or the invitation ended.'); setHand(false); }} className="min-h-[44px] rounded-lg bg-white px-4 font-semibold text-black">Join stage</button>
            </div>
          )}
          {note && <p className="text-sm text-amber-200" role="status">{note}</p>}
          <div className="flex flex-wrap items-center justify-center gap-3">
            {(v.onStage || isHost) && ctl(v.mic ? 'mic' : 'micOff', v.mic ? 'Mute microphone' : 'Unmute microphone', !v.mic, () => engine.current?.setMic(!v.mic))}
            {(v.onStage || isHost) && ctl(v.cam ? 'video' : 'videoOff', v.cam ? 'Turn camera off' : 'Turn camera on', v.cam, () => void engine.current?.setCamera(!v.cam))}
            {!isHost && !v.onStage && signedIn && ctl('hand', hand ? 'Lower hand' : 'Raise hand to ask to speak', hand, () => void raise(!hand))}
            {!isHost && v.onStage && ctl('close', 'Leave the stage', false, () => void engine.current?.unspeak())}
            {ctl('leaf', v.dataSaver ? 'Turn data saver off' : 'Turn data saver on', v.dataSaver, () => engine.current?.setDataSaver(!v.dataSaver))}
          </div>
          {!signedIn && <p className="text-center text-xs text-white/60">You are watching as a guest. Sign in to raise your hand.</p>}
          {isHost && hands.length > 0 && (
            <div className="rounded-xl bg-white/5 p-2" aria-label="Raised hands">
              <p className="px-1 pb-1 text-xs font-semibold text-white/70">Raised hands</p>
              <ul className="space-y-1">
                {hands.map(h => (
                  <li key={h.user_id} className="flex items-center gap-2 rounded-lg bg-white/5 px-2 py-1.5 text-sm">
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
