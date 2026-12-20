'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * The picture of a tutorial in the Learn feed, TikTok style: it fills its card, a tap plays or pauses, it stops by itself
 * when scrolled away, and only the first moments load until the learner taps play (data is expensive for our students).
 * Videos on other sites (YouTube, Vimeo…) show their thumbnail and open there.
 */
export function TutorialVideo({ src, poster, title, linkOut }: { src: string; poster: string | null; title: string; linkOut: boolean }) {
  const v = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [pct, setPct] = useState(0);
  const [muted, setMuted] = useState(true);   // silent until the learner turns sound on
  const [tall, setTall] = useState(false);   // portrait videos fill the card; wide ones are shown whole

  useEffect(() => {
    const el = v.current; if (!el) return;
    const io = new IntersectionObserver(([e]) => { if (!e.isIntersecting) el.pause(); }, { threshold: 0.4 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  if (linkOut) {
    const host = (() => { try { return new URL(src).hostname.replace(/^www\./, ''); } catch { return 'video'; } })();
    return (
      <a href={src} target="_blank" rel="noopener noreferrer" aria-label={`Watch: ${title}`} className="absolute inset-0 block bg-gradient-to-br from-[#1a1a2e] to-[#050F26]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {poster && <img src={poster} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" />}
        <span className="absolute inset-0 flex items-center justify-center bg-black/20">
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-white/90 text-3xl text-black shadow-lg">▶</span>
        </span>
        <span className="absolute left-3 top-3 rounded-full bg-black/70 px-2.5 py-1 text-[11px] font-semibold text-white">Watch on {host}</span>
      </a>
    );
  }

  return (
    <div className="absolute inset-0 bg-black">
      <video ref={v} src={src} poster={poster || undefined} preload="metadata" playsInline loop muted={muted} aria-label={title}
        className={`h-full w-full ${tall ? 'object-cover' : 'object-contain'}`}
        onLoadedMetadata={e => setTall(e.currentTarget.videoHeight > e.currentTarget.videoWidth)}
        onClick={() => { const el = v.current; if (el) { if (el.paused) void el.play(); else el.pause(); } }}
        onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
        onTimeUpdate={e => { const t = e.currentTarget; setPct(t.duration ? (t.currentTime / t.duration) * 100 : 0); }} />
      {!playing && (
        <button type="button" aria-label="Play" onClick={() => void v.current?.play()} className="absolute inset-0 flex items-center justify-center">
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-white/90 text-3xl text-black shadow-lg">▶</span>
        </button>
      )}
      <button type="button" onClick={() => setMuted(m => !m)} aria-label={muted ? 'Turn sound on' : 'Turn sound off'} aria-pressed={!muted}
        className="absolute left-2 top-2 z-10 flex h-11 w-11 items-center justify-center">
        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-black/60 text-base text-white">{muted ? '🔇' : '🔊'}</span>
      </button>
      <div className="absolute inset-x-0 bottom-0 h-[3px] bg-white/20" aria-hidden><div className="h-full bg-white" style={{ width: `${pct}%` }} /></div>
    </div>
  );
}
