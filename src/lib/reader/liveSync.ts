'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/client';

/**
 * "Follow the teacher" for a shared file in a live class.
 *
 * The host's reader says where it is (a page number for a PDF, a paragraph number for a text book) and every
 * student's reader follows. A student can read on their own and jump back with one tap. A student who joins late
 * asks once and is told straight away where the teacher is. Nothing is stored; it only travels over the
 * class's live channel.
 *
 * Limit: the channel is open to anyone in the class, like the class's video signalling, so a student could in
 * theory send a false place to the others. It can only move their pages around; it cannot show them anything else.
 */
export interface LiveSync { classroomId: string; isHost: boolean }

export function useLiveSync(live: LiveSync | undefined, doc: string, follow: (loc: number) => void) {
  const [following, setFollowing] = useState(true);
  const [hostLoc, setHostLoc] = useState<number | null>(null);
  const channel = useRef<RealtimeChannel | null>(null);
  const hostLocRef = useRef<number | null>(null);
  const followingRef = useRef(true);
  const mine = useRef(-1);
  const sent = useRef(-1);
  const callback = useRef(follow);
  callback.current = follow;

  const classroomId = live?.classroomId;
  const isHost = !!live?.isHost;

  useEffect(() => {
    if (!classroomId) return;
    hostLocRef.current = null; setHostLoc(null); sent.current = -1;
    const sb = createClient();
    const ch = sb.channel(`read-${classroomId}`, { config: { broadcast: { self: false } } });
    channel.current = ch;
    ch.on('broadcast', { event: 'loc' }, ({ payload }: { payload: { doc?: string; loc?: number } }) => {
      if (isHost || payload?.doc !== doc || !Number.isFinite(payload.loc)) return;
      hostLocRef.current = payload.loc as number;
      setHostLoc(payload.loc as number);
      if (followingRef.current) callback.current(payload.loc as number);
    }).on('broadcast', { event: 'hello' }, () => {
      // a student has just arrived: tell them where we are
      if (isHost && mine.current >= 0) ch.send({ type: 'broadcast', event: 'loc', payload: { doc, loc: mine.current } });
    }).subscribe(status => {
      if (status === 'SUBSCRIBED' && !isHost) ch.send({ type: 'broadcast', event: 'hello', payload: {} });
    });
    return () => { channel.current = null; sb.removeChannel(ch); };
  }, [classroomId, isHost, doc]);

  /** The host's reader calls this whenever its page changes. */
  const announce = useCallback((loc: number) => {
    mine.current = loc;
    if (!isHost || loc === sent.current) return;
    sent.current = loc;
    channel.current?.send({ type: 'broadcast', event: 'loc', payload: { doc, loc } });
  }, [isHost, doc]);

  /** A student's reader calls this when its own page changes: is it still where the teacher is? */
  const noteMine = useCallback((first: number, last: number = first) => {
    if (isHost) return;
    const t = hostLocRef.current;
    if (t === null) return;
    const together = t >= first && t <= last;
    if (together && !followingRef.current) { followingRef.current = true; setFollowing(true); }
    else if (!together && followingRef.current) { followingRef.current = false; setFollowing(false); }
  }, [isHost]);

  const readOnMyOwn = useCallback(() => { followingRef.current = false; setFollowing(false); }, []);
  const backToTeacher = useCallback(() => {
    followingRef.current = true; setFollowing(true);
    if (hostLocRef.current !== null) callback.current(hostLocRef.current);
  }, []);

  return { active: !!live, isHost, following, hostLoc, announce, noteMine, readOnMyOwn, backToTeacher };
}

export type LiveState = ReturnType<typeof useLiveSync>;
