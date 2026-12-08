import { buildPushPayload, type PushSubscription, type VapidKeys } from '@block65/webcrypto-web-push';

/**
 * Sending one push notification, from the server.
 *
 * People hand us their own notification address, and the server then calls it. So it is only ever called when it
 * belongs to a real push service (Google, Mozilla, Apple, Microsoft); anything else is treated as a dead address
 * and dropped, so nobody can aim the server at another website.
 */

export interface PushTarget { endpoint: string; p256dh: string; auth: string }
export interface PushMessageData { title: string; body: string; url: string; tag?: string; /** rings like a call: stays on screen, Answer/Decline */ call?: boolean }

const SERVICES = [
  /^fcm\.googleapis\.com$/,
  /^(updates|[a-z0-9-]+)\.push\.services\.mozilla\.com$/,
  /^[a-z0-9-]+\.notify\.windows\.com$/,
  /^([a-z0-9-]+\.)?push\.apple\.com$/,
  /^web\.push\.apple\.com$/,
];

export function isPushService(endpoint: string): boolean {
  try {
    const u = new URL(endpoint);
    return u.protocol === 'https:' && !u.port && SERVICES.some(r => r.test(u.hostname));
  } catch { return false; }
}

export function vapidKeys(): VapidKeys | null {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) return null;
  return { subject: process.env.VAPID_SUBJECT || 'https://anyfreebook.com', publicKey, privateKey };
}

/** ok: the push service took it. gone: this address is dead or not allowed, so it should be forgotten. */
export async function sendPush(target: PushTarget, data: PushMessageData, keys: VapidKeys): Promise<{ ok: boolean; gone: boolean }> {
  if (!isPushService(target.endpoint)) return { ok: false, gone: true };
  try {
    const subscription: PushSubscription = { endpoint: target.endpoint, expirationTime: null, keys: { p256dh: target.p256dh, auth: target.auth } };
    const payload = await buildPushPayload({ data: JSON.stringify(data), options: { ttl: data.call ? 45 : 3600, urgency: data.call ? 'high' : 'normal' } }, subscription, keys);
    const res = await fetch(target.endpoint, { ...payload, signal: AbortSignal.timeout(8000) });
    return { ok: res.ok, gone: res.status === 404 || res.status === 410 };
  } catch {
    return { ok: false, gone: false };
  }
}
