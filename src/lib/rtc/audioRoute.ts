'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export type RouteKind = 'bluetooth' | 'headset' | 'speaker' | 'earpiece' | 'other';
export interface Route { id: string; kind: RouteKind; label: string }

const NAMES: Record<RouteKind, string> = { bluetooth: 'Bluetooth', headset: 'Headset', speaker: 'Loudspeaker', earpiece: 'Phone', other: 'Other' };

function kindOf(label: string): RouteKind {
  const l = label.toLowerCase();
  if (/bluetooth|airpods|buds|hands-?free|bt /.test(l)) return 'bluetooth';
  if (/wired|headset earpiece/.test(l) && !/^headset earpiece$/.test(l)) return 'headset';
  if (/headset earpiece|earpiece|receiver/.test(l)) return 'earpiece';
  if (/headphone|headset|usb/.test(l)) return 'headset';
  if (/speaker/.test(l)) return 'speaker';
  return 'other';
}

/** Bluetooth first, then a wired headset, then loudspeaker for video and the earpiece for voice. */
function best(routes: Route[], video: boolean): Route | undefined {
  const order: RouteKind[] = ['bluetooth', 'headset', ...(video ? ['speaker', 'earpiece'] as const : ['earpiece', 'speaker'] as const), 'other'];
  for (const k of order) { const r = routes.find(x => x.kind === k); if (r) return r; }
  return undefined;
}

/**
 * Where call sound goes, picked automatically and re-picked when something is plugged in or paired.
 * Android phones switch by choosing the matching microphone; computers switch the speaker directly.
 * iPhones and some browsers allow neither, and then `routes` is empty: the phone decides.
 */
export function useAudioRoute(setMic: (id: string) => void, video: boolean, ready: boolean) {
  const [routes, setRoutes] = useState<Route[]>([]);
  const [current, setCurrent] = useState<string>('');
  const picked = useRef('');
  const known = useRef('');
  const useMicRoute = typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent);
  const mic = useRef(setMic);
  mic.current = setMic;

  const apply = useCallback((id: string) => {
    picked.current = id; setCurrent(id);
    if (useMicRoute) mic.current(id);
    else document.querySelectorAll<HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> }>('audio[data-call]').forEach(a => void a.setSinkId?.(id).catch(() => undefined));
  }, [useMicRoute]);

  useEffect(() => {
    if (!ready || !navigator.mediaDevices?.enumerateDevices) return;
    let live = true;
    const canSink = 'setSinkId' in HTMLMediaElement.prototype;
    const look = async () => {
      if (!useMicRoute && !canSink) return;
      const all = await navigator.mediaDevices.enumerateDevices().catch(() => [] as MediaDeviceInfo[]);
      const list = all.filter(d => d.kind === (useMicRoute ? 'audioinput' : 'audiooutput') && d.label && d.deviceId !== 'default' && d.deviceId !== 'communications')
        .map(d => { const kind = kindOf(d.label); return { id: d.deviceId, kind, label: kind === 'other' || !useMicRoute ? d.label.replace(/\s*\(.*\)$/, '') : NAMES[kind] }; });
      if (!live) return;
      setRoutes(list);
      const sign = list.map(r => r.id).join();
      if (sign === known.current) return;
      known.current = sign;
      // something was added or taken away: choose again
      const want = best(list, video);
      if (want && want.id !== picked.current) apply(want.id);
    };
    void look();
    const later = setTimeout(() => void look(), 2500); // labels appear once the microphone is allowed
    navigator.mediaDevices.addEventListener?.('devicechange', look);
    return () => { live = false; clearTimeout(later); navigator.mediaDevices.removeEventListener?.('devicechange', look); };
  }, [ready, video, useMicRoute, apply]);

  return { routes, current, choose: apply };
}
