'use client';

import type { LiveState } from '@/lib/reader/liveSync';

/** A slim note at the top of a shared file in a live class. */
export function LiveBanner({ live, place }: { live: LiveState; place?: string }) {
  if (!live.active) return null;
  const pill = 'pointer-events-auto min-h-[36px] rounded-full bg-white/90 px-3 text-xs font-bold text-[#0a1f4a]';
  return (
    <div className="pointer-events-none absolute inset-x-2 top-2 z-20 flex justify-center" role="status">
      <div className="pointer-events-auto flex max-w-full items-center gap-2 rounded-full bg-black/70 px-3 py-1 text-xs font-semibold text-white backdrop-blur">
        {live.isHost ? (
          <span>📡 Your class is following your place</span>
        ) : live.hostLoc === null ? (
          <span>Waiting for the teacher to open the file…</span>
        ) : live.following ? (
          <>
            <span className="truncate">📍 Following the teacher{place ? ` · ${place}` : ''}</span>
            <button type="button" onClick={live.readOnMyOwn} className={pill}>Read on my own</button>
          </>
        ) : (
          <button type="button" onClick={live.backToTeacher} className={pill}>↩ Back to the teacher{place ? ` (${place})` : ''}</button>
        )}
      </div>
    </div>
  );
}
