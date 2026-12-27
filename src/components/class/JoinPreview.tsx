'use client';

import Link from 'next/link';
import { ReportMenu } from '@/components/ReportMenu';
import { Icon } from '@/components/icons';
import type { ClassroomWithHost } from '@/lib/classrooms/server';

/** Phones: the step between tapping a live class and being inside it. */
export function JoinPreview({ room, watching, onEnter }: { room: ClassroomWithHost; watching: number; onEnter: () => void }) {
  const host = room.host?.display_name || 'Author';
  const ago = room.started_at ? Math.max(0, Math.floor((Date.now() - Date.parse(room.started_at)) / 60000)) : null;
  return (
    <div className="fixed inset-0 z-[85] flex flex-col bg-[#0d0e12] px-5 text-white lg:hidden" style={{ paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'calc(env(safe-area-inset-bottom) + 14px)' }} aria-label="Before you enter">
      <div className="flex min-h-[52px] items-center justify-between">
        <Link href="/classrooms" className="flex min-h-[44px] items-center text-sm font-semibold text-[#d9bd76]">‹ Back</Link>
        <ReportMenu kind="class" id={room.id} ownerId={room.host_id} ownerName={host} />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <p className="flex items-center gap-1.5 text-xs font-semibold text-[#ff6b6e]"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#ff6b6e]" />LIVE{ago !== null ? ` · started ${ago < 1 ? 'just now' : `${ago} min ago`}` : ''}</p>
        <div className="mx-auto mt-4 flex h-[72px] w-[72px] items-center justify-center rounded-full border-2 border-[#d9bd76] bg-[#24262d] text-2xl font-bold">{(host.trim()[0] || '?').toUpperCase()}</div>
        <h1 className="mt-8 font-display text-[26px] font-bold leading-tight">{room.title}</h1>
        <p className="mt-1 text-sm text-white/60">{host} · {room.visibility === 'private' ? 'private class' : 'open to everyone'}{watching > 0 ? ` · ${watching} inside` : ''}</p>
        {room.description && (
          <>
            <h2 className="mt-6 text-[11px] font-semibold uppercase tracking-[0.18em] text-white/50">About this class</h2>
            <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-white/90">{room.description}</p>
          </>
        )}
        {room.course_id && <p className="mt-5 text-xs text-white/60">School class. Your attendance and time in class are recorded for the school.</p>}
      </div>
      <button type="button" onClick={onEnter} className="mt-3 flex min-h-[52px] w-full items-center justify-center gap-2 rounded-full bg-[#c5a265] text-base font-bold text-[#17130a]">
        <Icon name="video" size={18} />Enter class
      </button>
      <p className="mt-2.5 text-center text-[11px] text-white/55">You watch and chat. Raise your hand if you want to speak.</p>
    </div>
  );
}
