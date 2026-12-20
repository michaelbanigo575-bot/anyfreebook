'use client';

import { useEffect, useRef, useState } from 'react';

/** Before going live the host sees their own camera and microphone, so nobody starts a class they cannot be heard in. */
export function ReadyCheck({ title, busy, onGo, onCancel }: { title: string; busy: boolean; onGo: () => void; onCancel: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const [level, setLevel] = useState(0);
  const [problem, setProblem] = useState('');
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let stop = false; let raf = 0; let ctx: AudioContext | null = null;
    (async () => {
      try {
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: true });
        if (stop) { s.getTracks().forEach(t => t.stop()); return; }
        stream.current = s; setReady(true);
        if (video.current) { video.current.srcObject = s; void video.current.play().catch(() => {}); }
        ctx = new AudioContext();
        const an = ctx.createAnalyser(); an.fftSize = 256;
        ctx.createMediaStreamSource(s).connect(an);
        const buf = new Uint8Array(an.frequencyBinCount);
        const tick = () => { an.getByteFrequencyData(buf); setLevel(Math.min(1, buf.reduce((a, b) => a + b, 0) / buf.length / 70)); raf = requestAnimationFrame(tick); };
        tick();
      } catch (e) {
        const n = (e as DOMException)?.name;
        setProblem(n === 'NotAllowedError' ? 'Camera and microphone are blocked. Allow them in the browser, or go live and use the microphone later.'
          : n === 'NotFoundError' ? 'No camera or microphone was found on this device.'
          : 'The camera or microphone is busy. Close other apps that use it.');
      }
    })();
    return () => { stop = true; cancelAnimationFrame(raf); void ctx?.close(); stream.current?.getTracks().forEach(t => t.stop()); stream.current = null; };
  }, []);

  // the camera is let go first so the class can take it
  const go = () => { stream.current?.getTracks().forEach(t => t.stop()); stream.current = null; onGo(); };

  return (
    <div className="fixed inset-0 z-[97] flex items-end justify-center bg-black/70 md:items-center" role="dialog" aria-modal="true" aria-label="Ready to go live">
      <div className="w-full rounded-t-2xl bg-[#161618] p-4 text-white md:max-w-md md:rounded-2xl">
        <h2 className="text-base font-bold">Ready to go live?</h2>
        <p className="mb-3 truncate text-xs text-white/60">{title}</p>
        <div className="relative aspect-video overflow-hidden rounded-xl bg-black">
          <video ref={video} muted playsInline className="h-full w-full -scale-x-100 object-cover" />
          {!ready && !problem && <p className="absolute inset-0 flex items-center justify-center text-sm text-white/60">Starting your camera…</p>}
        </div>
        {problem
          ? <p role="alert" className="mt-3 rounded-lg bg-[#2a1018] px-3 py-2 text-xs text-[#FF6B88]">{problem}</p>
          : (
            <div className="mt-3">
              <p className="mb-1 text-xs text-white/70">Say something. The bar should move.</p>
              <div className="h-2 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-emerald-400 transition-[width] duration-75" style={{ width: `${Math.round(level * 100)}%` }} /></div>
            </div>
          )}
        <div className="mt-4 flex gap-2">
          <button type="button" onClick={onCancel} className="min-h-[48px] flex-1 rounded-full bg-white/10 text-sm font-semibold">Not yet</button>
          <button type="button" onClick={go} disabled={busy} className="min-h-[48px] flex-1 rounded-full bg-red-600 text-sm font-bold disabled:opacity-60">● Go live</button>
        </div>
      </div>
    </div>
  );
}
