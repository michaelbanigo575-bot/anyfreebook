'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createClient } from '@/lib/supabase/client';

const tab = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : String(Math.random());

/**
 * "typing…" through a live broadcast: nothing is stored. Each open chat or group gets its own room.
 * ping() is cheap to call on every key press; it sends at most once every 2.5 seconds.
 */
export function useTyping(room: string | null, name: string, onNew?: () => void) {
  const arrived = useRef(onNew);
  useEffect(() => { arrived.current = onNew; });
  const [who, setWho] = useState<Record<string, { name: string; until: number }>>({});
  const channel = useRef<ReturnType<ReturnType<typeof createClient>['channel']> | null>(null);
  const last = useRef(0);

  useEffect(() => {
    if (!room) return;
    const sb = createClient();
    const ch = sb.channel(`typing:${room}`, { config: { broadcast: { self: false } } });
    ch.on('broadcast', { event: 'typing' }, ({ payload }) => {
      const p = payload as { from: string; name: string; stop?: boolean };
      if (!p?.from || p.from === tab) return;
      setWho(w => {
        const next = { ...w };
        if (p.stop) delete next[p.from]; else next[p.from] = { name: String(p.name || 'Someone').slice(0, 40), until: Date.now() + 5000 };
        return next;
      });
    }).on('broadcast', { event: 'sent' }, () => { if (document.visibilityState === 'visible') arrived.current?.(); }).subscribe();
    channel.current = ch;
    const sweep = setInterval(() => setWho(w => {
      const now = Date.now();
      const keep = Object.fromEntries(Object.entries(w).filter(([, v]) => v.until > now));
      return Object.keys(keep).length === Object.keys(w).length ? w : keep;
    }), 1500);
    return () => { clearInterval(sweep); channel.current = null; void sb.removeChannel(ch); setWho({}); };
  }, [room]);

  const ping = useCallback((stop = false) => {
    const now = Date.now();
    if (!stop && now - last.current < 2500) return;
    last.current = stop ? 0 : now;
    void channel.current?.send({ type: 'broadcast', event: 'typing', payload: { from: tab, name, stop } });
  }, [name]);

  /** Tells the others to fetch now. It carries no message text. */
  const announce = useCallback(() => { void channel.current?.send({ type: 'broadcast', event: 'sent', payload: {} }); }, []);

  const names = Object.values(who).map(w => w.name);
  return { typing: names, ping, announce };
}

/** "5 min ago", "today at 14:05", "yesterday", or a date. */
export function lastSeenText(iso: string): string {
  const t = new Date(iso), mins = Math.round((Date.now() - t.getTime()) / 60000);
  if (mins < 1) return 'last seen just now';
  if (mins < 60) return `last seen ${mins} min ago`;
  const time = t.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const days = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 86400000);
  if (days === 0) return `last seen today at ${time}`;
  if (days === 1) return `last seen yesterday at ${time}`;
  return `last seen ${t.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' })} at ${time}`;
}
