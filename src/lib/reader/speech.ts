'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { sentences } from './marks';

/**
 * Read-aloud with the voices already on the reader's phone or computer: free, works offline
 * on most devices, and nothing is sent anywhere.
 */
export function useSpeech() {
  const [supported, setSupported] = useState(false);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [voiceURI, setVoiceURI] = useState('');
  const [rate, setRateState] = useState(1);
  const [state, setState] = useState<'idle' | 'playing' | 'paused'>('idle');

  const run = useRef(0);
  const job = useRef<{ items: string[]; i: number; onItem: (i: number) => void; onDone: () => void } | null>(null);
  const rateRef = useRef(1);
  const voiceRef = useRef('');

  useEffect(() => {
    if (!('speechSynthesis' in window)) return;
    setSupported(true);
    const load = () => setVoices(window.speechSynthesis.getVoices());
    load();
    window.speechSynthesis.addEventListener('voiceschanged', load);
    const stopAll = () => { run.current++; job.current = null; window.speechSynthesis.cancel(); };
    window.addEventListener('pagehide', stopAll);
    return () => { window.speechSynthesis.removeEventListener('voiceschanged', load); window.removeEventListener('pagehide', stopAll); stopAll(); };
  }, []);

  const stop = useCallback(() => {
    run.current++;
    job.current = null;
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    setState('idle');
  }, []);

  const say = useCallback(function sayNext() {
    const j = job.current;
    if (!j) return;
    const mine = run.current;
    if (j.i >= j.items.length) { job.current = null; setState('idle'); j.onDone(); return; }
    j.onItem(j.i);
    const parts = sentences(j.items[j.i]);
    let k = 0;
    const next = () => {
      if (mine !== run.current) return;
      if (k >= parts.length) { j.i++; sayNext(); return; }
      const u = new SpeechSynthesisUtterance(parts[k++]);
      u.rate = rateRef.current;
      const v = window.speechSynthesis.getVoices().find(x => x.voiceURI === voiceRef.current);
      if (v) { u.voice = v; u.lang = v.lang; }
      u.onend = next;
      u.onerror = e => { if (e.error === 'canceled' || e.error === 'interrupted') return; next(); };
      window.speechSynthesis.speak(u);
    };
    next();
  }, []);

  /** Reads `items` one after another from `start`; `onItem` says which one is being read. */
  const play = useCallback((items: string[], start: number, onItem: (i: number) => void, onDone: () => void = () => {}) => {
    if (!('speechSynthesis' in window) || !items.length) return;
    stop();
    job.current = { items, i: Math.max(0, start), onItem, onDone };
    setState('playing');
    setTimeout(say, 80);
  }, [say, stop]);

  const pause = useCallback(() => { window.speechSynthesis.pause(); setState('paused'); }, []);
  const resume = useCallback(() => { window.speechSynthesis.resume(); setState('playing'); }, []);

  const setRate = useCallback((r: number) => {
    rateRef.current = r; setRateState(r);
    const j = job.current;
    if (j && state === 'playing') play(j.items, j.i, j.onItem, j.onDone);
  }, [play, state]);
  const setVoice = useCallback((uri: string) => {
    voiceRef.current = uri; setVoiceURI(uri);
    const j = job.current;
    if (j && state === 'playing') play(j.items, j.i, j.onItem, j.onDone);
  }, [play, state]);

  return { supported, voices, voiceURI, rate, state, play, pause, resume, stop, setRate, setVoice };
}
