'use client';

import { createClient } from '@/lib/supabase/client';

/**
 * Turning push notifications on and off for this phone or computer.
 * The browser gives us an address for this device and two keys; we hand them to the database through one
 * function (push_subscribe) and never see anything else. Nothing is sent without the person's yes.
 */

export const pushSupported = () =>
  typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

/** iPhones and iPads only allow notifications for a site that was added to the Home Screen. */
export function needsHomeScreen(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const installed = window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
  return ios && !installed;
}

const toBytes = (b64url: string) => {
  const pad = '='.repeat((4 - (b64url.length % 4)) % 4);
  const raw = atob((b64url + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(Array.from(raw).map(c => c.charCodeAt(0)));
};

async function registration() {
  return (await navigator.serviceWorker.getRegistration('/')) || navigator.serviceWorker.register('/sw.js').then(() => navigator.serviceWorker.ready);
}

export async function currentSubscription(): Promise<PushSubscription | null> {
  if (!pushSupported()) return null;
  try { return await (await registration()).pushManager.getSubscription(); } catch { return null; }
}

export type EnableResult = { ok: true } | { ok: false; reason: 'unsupported' | 'home-screen' | 'denied' | 'not-set-up' | 'failed' };

export async function enablePush(): Promise<EnableResult> {
  if (!pushSupported()) return { ok: false, reason: 'unsupported' };
  if (needsHomeScreen()) return { ok: false, reason: 'home-screen' };
  try {
    const keyRes = await fetch('/api/push/key');
    if (!keyRes.ok) return { ok: false, reason: 'not-set-up' };
    const { key } = await keyRes.json() as { key: string };
    const permission = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
    if (permission !== 'granted') return { ok: false, reason: 'denied' };
    const reg = await registration();
    const sub = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toBytes(key) });
    const json = sub.toJSON();
    if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth) return { ok: false, reason: 'failed' };
    const { error } = await createClient().rpc('push_subscribe', {
      p_endpoint: json.endpoint, p_p256dh: json.keys.p256dh, p_auth: json.keys.auth, p_agent: navigator.userAgent.slice(0, 200),
    });
    return error ? { ok: false, reason: 'failed' } : { ok: true };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

export async function disablePush(): Promise<void> {
  const sub = await currentSubscription();
  if (!sub) return;
  const endpoint = sub.endpoint;
  try { await createClient().rpc('push_unsubscribe', { p_endpoint: endpoint }); } catch { /* the device is dropped below anyway */ }
  try { await sub.unsubscribe(); } catch { /* already gone */ }
}

/** Tell the server a message was just sent, so the other people can be notified. Never blocks or breaks sending. */
export function notifyMessage(kind: 'message' | 'group', id: string): void {
  try {
    void fetch('/api/push/notify', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind, id }), keepalive: true }).catch(() => {});
  } catch { /* push is a bonus; sending a message must not depend on it */ }
}
