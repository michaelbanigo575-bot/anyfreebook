const CACHE_NAME = 'anyfreebook-v6'; // bumped: drops a saved, out-of-date PDF engine that stopped the reader opening on phones
const OFFLINE_FALLBACK = '/offline.html';
const PRECACHE = [
  OFFLINE_FALLBACK,
  '/manifest.json',
  '/favicon.ico',
  '/icon-192.png',
  '/icon-512.png',
  '/icon-maskable-512.png',
  '/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      // allSettled: one unreachable file must not abort the whole install.
      .then((cache) => Promise.allSettled(PRECACHE.map((url) => cache.add(url))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

function isStaticAsset(url) {
  return (
    url.pathname.startsWith('/_next/static/') ||
    url.pathname.startsWith('/icon-') ||
    url.pathname === '/manifest.json' ||
    url.pathname === '/favicon.ico' ||
    url.pathname === '/apple-touch-icon.png' ||
    url.pathname === '/offline.html' ||
    /\.(png|jpg|jpeg|webp|svg|gif|ico|woff2?|mjs)$/.test(url.pathname)
  );
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Never intercept cross-origin (Supabase, book APIs, ads) or API/auth routes
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/auth/')) return;
  // The PDF engine must always match the library in the page, so it is never kept by this worker
  if (url.pathname.startsWith('/pdf.worker')) return;

  // Static, hashed assets: cache-first (they're immutable)
  if (isStaticAsset(url)) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          (cached && !(cached.headers.get('content-type') || '').includes('text/html') ? cached : null) ||
          fetch(request).then((response) => {
            // Only cache a real asset: an HTML error page served for a stale
            // script URL must never be stored, or that script stays broken forever.
            const type = response.headers.get('content-type') || '';
            if (response.ok && !type.includes('text/html')) {
              const clone = response.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
            }
            return response;
          })
      )
    );
    return;
  }

  // Pages: always from the network, so they match the current build. Offline gets a clear
  // offline page. Everything else (including the router's data requests) is left to the
  // browser: answering those with a saved page or a placeholder breaks navigation.
  if (request.mode !== 'navigate') return;

  event.respondWith(
    fetch(request).catch(() =>
      caches.match(OFFLINE_FALLBACK).then(
        (cached) =>
          cached ||
          new Response('<!doctype html><meta name=viewport content="width=device-width"><title>Offline</title><p style="font:16px system-ui;padding:24px">You are offline. <a href="">Try again</a></p>', {
            status: 503,
            headers: { 'Content-Type': 'text/html; charset=utf-8' },
          })
      )
    )
  );
});

// Push notifications. The message text is never in the payload; it only says who wrote and where to go.
self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = {}; }
  const title = String(data.title || 'ANYFREEBOOK').slice(0, 80);
  event.waitUntil(
    self.registration.showNotification(title, {
      body: String(data.body || '').slice(0, 140),
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      tag: data.tag ? String(data.tag).slice(0, 60) : undefined,
      renotify: !!data.tag,
      // a call keeps ringing on screen until answered or declined, and buzzes like a phone
      requireInteraction: !!data.call,
      vibrate: data.call ? [800, 400, 800, 400, 800, 400, 800] : undefined,
      actions: data.call ? [{ action: 'answer', title: 'Answer' }, { action: 'decline', title: 'Decline' }] : undefined,
      data: { url: typeof data.url === 'string' ? data.url : '/' },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  if (event.action === 'decline') return;
  // only ever open a page on this site
  let target = '/';
  try {
    const u = new URL((event.notification.data && event.notification.data.url) || '/', self.location.origin);
    if (u.origin === self.location.origin) target = u.pathname + u.search;
  } catch {}
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if ('focus' in client) { if ('navigate' in client) client.navigate(target).catch(() => {}); return client.focus(); }
      }
      return self.clients.openWindow(target);
    })
  );
});
