'use client';

import { useEffect, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { Icon } from '@/components/icons';
import { Sound, Video } from '@/components/chat/CallScreen';
import { closeSession, getSession, subscribeSession } from '@/lib/rtc/classSession';

/** The class you joined, as a small window on every other page. It stays until you close it or the class ends. */
export function MiniClass() {
  const s = useSyncExternalStore(subscribeSession, getSession, () => null);
  const state = s?.view?.state;
  const done = state === 'ended' || state === 'removed' || state === 'error';
  useEffect(() => {
    if (!s || s.attached || !done) return;
    const t = setTimeout(closeSession, 4000);
    return () => clearTimeout(t);
  }, [s, done]);
  if (!s || s.attached) return null;

  const v = s.view;
  const host = v?.people.find(p => p.isHost) ?? v?.people[0];
  const shot = Object.values(v?.screen ?? {})[0];
  const stream = shot ?? (host ? (host.isMe ? s.engine.camStream() : v?.video[host.id]) : undefined);
  const canSpeak = !!v && (v.onStage || s.isHost);

  return (
    <div className="fixed right-3 z-[70] w-[116px] overflow-hidden rounded-2xl bg-black text-white shadow-2xl ring-2 ring-white/80 lg:w-[220px]"
      style={{ bottom: 'calc(84px + env(safe-area-inset-bottom))' }} role="region" aria-label="Class in progress">
      {Object.entries(v?.audio ?? {}).map(([id, a]) => <Sound key={id} stream={a} />)}
      <Link href={s.href} aria-label={`Return to ${s.title}`} className="relative block aspect-[3/4] w-full bg-[#1d2430] lg:aspect-video">
        {stream && !done
          ? <Video stream={stream} mirror={!shot && !!host?.isMe} className={`absolute inset-0 h-full w-full ${shot ? 'bg-black object-contain' : 'object-cover'}`} />
          : <span className="absolute inset-0 flex items-center justify-center px-2 text-center text-xs font-semibold text-white/80">{done ? 'The class has ended' : (host?.name.trim()[0] || '·').toUpperCase()}</span>}
        <span className="absolute left-1.5 top-1.5 rounded bg-[#E5484D] px-1.5 py-0.5 text-[9px] font-bold">LIVE</span>
        <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/80 to-transparent px-2 pb-1 pt-4 text-[11px] font-semibold">{s.title}</span>
      </Link>
      <button type="button" onClick={closeSession} aria-label="Leave the class" className="absolute right-0 top-0 flex h-11 w-11 items-center justify-center">
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-black/70"><Icon name="close" size={14} /></span>
      </button>
      {canSpeak && !done && (
        <button type="button" onClick={() => s.engine.setMic(!v!.mic)} aria-label={v!.mic ? 'Mute microphone' : 'Unmute microphone'} aria-pressed={!v!.mic}
          className="absolute bottom-6 right-0 flex h-11 w-11 items-center justify-center">
          <span className={`flex h-7 w-7 items-center justify-center rounded-full ${v!.mic ? 'bg-black/70' : 'bg-[#E5484D]'}`}><Icon name={v!.mic ? 'mic' : 'micOff'} size={14} /></span>
        </button>
      )}
    </div>
  );
}
