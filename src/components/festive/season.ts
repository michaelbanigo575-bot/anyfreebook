'use client';

import { useEffect, useState } from 'react';
import { storageGet, storageSet } from '@/lib/safeStorage';

const KEY = 'afb-festive';
const CHANGED = 'afb-festive-changed';

/** 1 December to 1 January, by the reader's own clock. The normal look is back from 2 January. */
export function inSeason(date: Date): boolean {
  return date.getMonth() === 11 || (date.getMonth() === 0 && date.getDate() === 1);
}

/** Whether to decorate, and the reader's own on/off choice. Both start empty so the server draws the normal look. */
export function useFestive() {
  const [state, setState] = useState({ season: false, wanted: true });
  useEffect(() => {
    const read = () => setState({ season: inSeason(new Date()), wanted: storageGet(KEY) !== 'off' });
    read();
    window.addEventListener(CHANGED, read);
    window.addEventListener('storage', read);
    const t = setInterval(read, 60_000);
    return () => { window.removeEventListener(CHANGED, read); window.removeEventListener('storage', read); clearInterval(t); };
  }, []);
  const setWanted = (on: boolean) => {
    storageSet(KEY, on ? 'on' : 'off');
    setState(s => ({ ...s, wanted: on }));
    window.dispatchEvent(new Event(CHANGED));
  };
  return { show: state.season && state.wanted, season: state.season, wanted: state.wanted, setWanted };
}
