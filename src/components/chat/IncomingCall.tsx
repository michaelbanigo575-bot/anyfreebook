'use client';

import { useEffect, useRef, useState } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { createClient } from '@/lib/supabase/client';
import { CHAT_ENABLED } from '@/lib/chat/types';
import { Icon } from '@/components/icons';
import { CallScreen } from '@/components/chat/CallScreen';

type Ring = { call_id: string; video: boolean; conversation_id: string; caller_name: string; caller_avatar: string | null };

/** A soft two-tone ring, made in the browser so no sound file is needed. */
function useRingtone(on: boolean) {
  useEffect(() => {
    if (!on) return;
    let ctx: AudioContext | null = null;
    try { ctx = new AudioContext(); } catch { return; }
    const beep = () => {
      if (!ctx) return;
      for (const [f, at] of [[880, 0], [660, 0.25]] as const) {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.frequency.value = f; g.gain.setValueAtTime(0.0001, ctx.currentTime + at);
        g.gain.exponentialRampToValueAtTime(0.15, ctx.currentTime + at + 0.03);
        g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + at + 0.22);
        o.connect(g).connect(ctx.destination); o.start(ctx.currentTime + at); o.stop(ctx.currentTime + at + 0.25);
      }
      try { navigator.vibrate?.([400, 200, 400]); } catch { /* not supported */ }
    };
    beep();
    const t = setInterval(beep, 2000);
    return () => { clearInterval(t); void ctx?.close(); try { navigator.vibrate?.(0); } catch { /* not supported */ } };
  }, [on]);
}

/** Anywhere in the app: shows an incoming one-to-one call with Answer and Decline. */
export function IncomingCall() {
  const { user } = useAuth();
  const [ring, setRing] = useState<Ring | null>(null);
  const [answered, setAnswered] = useState<{ ring: Ring; video: boolean } | null>(null);
  const declined = useRef(new Set<string>());

  useEffect(() => {
    if (!CHAT_ENABLED || !user || answered) return;
    let live = true;
    const look = async () => {
      if (document.hidden) return;
      const { data } = await createClient().rpc('call_ringing');
      const r = (Array.isArray(data) ? data[0] : null) as Ring | null;
      if (live) setRing(r && !declined.current.has(r.call_id) ? r : null);
    };
    void look();
    const t = setInterval(() => void look(), 4000);
    return () => { live = false; clearInterval(t); };
  }, [user, answered]);

  useRingtone(!!ring && !answered);

  if (answered) return <CallScreen callId={answered.ring.call_id} video={answered.video} title={answered.ring.caller_name} onClose={() => { declined.current.add(answered.ring.call_id); setAnswered(null); setRing(null); }} />;
  if (!ring) return null;

  const decline = () => { declined.current.add(ring.call_id); setRing(null); void createClient().rpc('call_decline', { p_call: ring.call_id }); };
  const initial = (ring.caller_name.trim()[0] || '?').toUpperCase();
  return (
    <div role="alertdialog" aria-label={`Incoming ${ring.video ? 'video ' : ''}call from ${ring.caller_name}`} className="fixed inset-0 z-[96] flex flex-col items-center justify-between bg-black px-6 text-white" style={{ height: '100dvh', paddingTop: 'max(3rem, env(safe-area-inset-top))', paddingBottom: 'max(2.5rem, env(safe-area-inset-bottom))' }}>
      <div className="flex flex-col items-center gap-4 pt-10 text-center">
        <p className="text-sm text-white/70">{ring.video ? 'Incoming video call' : 'Incoming voice call'}</p>
        <div className="flex h-32 w-32 items-center justify-center overflow-hidden rounded-full bg-[#2C2C2E] text-5xl font-bold ring-4 ring-white/20 animate-pulse">
          {ring.caller_avatar ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={ring.caller_avatar} alt="" className="h-full w-full object-cover" /> : initial}
        </div>
        <p className="text-2xl font-semibold">{ring.caller_name}</p>
      </div>
      <div className="flex w-full max-w-xs items-start justify-between">
        <div className="flex flex-col items-center gap-2">
          <button type="button" onClick={decline} aria-label="Decline" className="flex h-16 w-16 items-center justify-center rounded-full bg-red-600 hover:bg-red-500"><Icon name="phone" size={28} className="rotate-[135deg]" /></button>
          <span className="text-xs text-white/70">Decline</span>
        </div>
        {ring.video && (
          <div className="flex flex-col items-center gap-2">
            <button type="button" onClick={() => setAnswered({ ring, video: false })} aria-label="Answer with sound only" className="flex h-16 w-16 items-center justify-center rounded-full bg-white/15 hover:bg-white/25"><Icon name="phone" size={28} /></button>
            <span className="text-xs text-white/70">Voice only</span>
          </div>
        )}
        <div className="flex flex-col items-center gap-2">
          <button type="button" onClick={() => setAnswered({ ring, video: ring.video })} aria-label="Answer" className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-600 hover:bg-emerald-500"><Icon name={ring.video ? 'video' : 'phone'} size={28} /></button>
          <span className="text-xs text-white/70">Answer</span>
        </div>
      </div>
    </div>
  );
}
