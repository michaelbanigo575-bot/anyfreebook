'use client';

import { useCallHost } from './CallHost';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { createClient } from '@/lib/supabase/client';
import { Icon } from '@/components/icons';
import type { MediaTarget } from '@/lib/chat/media';

type Open = { callId: string; video: boolean; people: number; iAmIn: boolean };

/**
 * Call buttons for the top of a chat or group, a "call in progress" bar, and the call screen itself.
 * Pass no target where the chat cannot carry calls (a request that was not accepted yet).
 */
export function useCalls(target: MediaTarget | undefined, title: string): { buttons: ReactNode; banner: ReactNode; screen: ReactNode; start?: (video: boolean) => Promise<void>; ended: number } {
  const [open, setOpen] = useState<Open | null>(null);
  const host = useCallHost();
  const active = host.active;
  const setActive = (a: { id: string; video: boolean }) => host.open({ ...a, title });
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const ended = host.ended;
  const conversation = target?.conversation ?? null, group = target?.group ?? null;

  const look = useCallback(async () => {
    if (!conversation && !group) { setOpen(null); return; }
    const { data } = await createClient().rpc('call_open', { p_conversation: conversation, p_group: group });
    const r = Array.isArray(data) ? data[0] : null;
    setOpen(r ? { callId: r.call_id, video: !!r.video, people: Number(r.people) || 0, iAmIn: !!r.i_am_in } : null);
  }, [conversation, group]);

  useEffect(() => {
    void look();
    if (!conversation && !group) return;
    const t = setInterval(() => { if (!document.hidden) void look(); }, 8000);
    return () => clearInterval(t);
  }, [look, conversation, group, ended]);

  if (!target || typeof RTCPeerConnection === 'undefined') return { buttons: null, banner: null, screen: null, ended };

  const start = async (video: boolean) => {
    if (busy) return;
    setBusy(true); setNote('');
    try {
      const { data, error } = await createClient().rpc('call_start', { p_conversation: conversation, p_group: group, p_video: video });
      if (error || !data) throw new Error(error?.message || 'unavailable');
      const fresh = !open;
      setActive({ id: String(data), video });
      if (fresh) void fetch('/api/rtc/notify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ call: data }) }).catch(() => undefined);
    } catch (e) {
      const m = e instanceof Error ? e.message : '';
      setNote(/busy/.test(m) ? `${title} is on another call. Try again later.` : /slow-down/.test(m) ? 'You have started a lot of calls. Try again later.' : /timed-out/.test(m) ? 'You are on a timeout in this group.' : 'This call is not available.');
    } finally { setBusy(false); }
  };

  const round = 'flex h-11 w-11 items-center justify-center rounded-xl text-[var(--primary)] hover:bg-[var(--surface-hover)] disabled:opacity-40';
  return {
    start,
    ended,
    buttons: (
      <>
        <button type="button" disabled={busy} onClick={() => void start(false)} aria-label={`Voice call ${title}`} className={round}><Icon name="phone" size={20} /></button>
        <button type="button" disabled={busy} onClick={() => void start(true)} aria-label={`Video call ${title}`} className={round}><Icon name="video" size={20} /></button>
      </>
    ),
    banner: note ? (
      <p role="status" className="bg-[var(--bg-secondary)] px-4 py-2 text-sm text-[var(--text)]">{note}</p>
    ) : open && !active ? (
      <div className="flex items-center gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-4 py-2 text-sm text-[var(--text)]" role="status">
        <Icon name={open.video ? 'video' : 'phone'} size={18} />
        <span className="flex-1">{open.video ? 'Video' : 'Voice'} call in progress · {open.people} {open.people === 1 ? 'person' : 'people'}</span>
        <button type="button" onClick={() => setActive({ id: open.callId, video: open.video })} className="min-h-[40px] rounded-full bg-emerald-600 px-4 font-semibold text-white">Join</button>
      </div>
    ) : null,
    screen: null,
  };
}
