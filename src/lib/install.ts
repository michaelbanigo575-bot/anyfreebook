'use client';

import { useEffect, useState } from 'react';

/** The browser's own install offer. It fires once, early, so it is kept here for whoever asks later. */
interface InstallEvent extends Event { prompt(): Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }
let offer: InstallEvent | null = null;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach(fn => fn());

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); offer = e as InstallEvent; tell(); });
  window.addEventListener('appinstalled', () => { offer = null; tell(); });
}

export type Device = 'android' | 'ios' | 'computer';

function inApp(): boolean {
  try {
    // the Play Store app opens the site with an android-app referrer on its first page only
    if (document.referrer.startsWith('android-app://')) sessionStorage.setItem('afb-in-app', '1');
    if (sessionStorage.getItem('afb-in-app')) return true;
  } catch { /* storage blocked */ }
  return window.matchMedia('(display-mode: standalone)').matches || window.matchMedia('(display-mode: fullscreen)').matches
    || (navigator as unknown as { standalone?: boolean }).standalone === true;
}

/** `installed` starts true so nothing flashes before the browser has been asked. */
export function useInstall() {
  const [state, setState] = useState<{ installed: boolean; device: Device; canPrompt: boolean }>({ installed: true, device: 'computer', canPrompt: false });
  useEffect(() => {
    const ua = navigator.userAgent;
    // iPadOS reports itself as a Mac with touch points
    const device: Device = /Android/i.test(ua) ? 'android' : /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ? 'ios' : 'computer';
    const read = () => setState({ installed: inApp(), device, canPrompt: !!offer });
    read();
    listeners.add(read);
    return () => { listeners.delete(read); };
  }, []);

  const install = async () => {
    const e = offer;
    if (!e) return;
    offer = null;
    try { await e.prompt(); await e.userChoice; } catch { /* already used */ }
    tell();
  };
  return { ...state, install };
}
