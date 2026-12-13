'use strict';
// Keeps the app shell available offline. Calls to /api are never cached.
const CACHE = 'pp-shell-v2.9';
const SHELL = ['/', '/brand.css', '/landing.css', '/landing.js', '/app/', '/app.css', '/fonts/anek-latin.woff2', '/fonts/anek-bangla-500.woff2', '/fonts/anek-bangla-700.woff2', '/fonts/anek-devanagari-500.woff2', '/fonts/anek-devanagari-700.woff2', '/qr.js', '/app.js', '/i18n.js', '/rules.js', '/templates.js', '/practice.js', '/manifest.webmanifest', '/icons/icon.svg', '/icons/icon-192.png', '/audio/manifest.json', '/abhyas/', '/abhyas/abhyas.js', '/abhyas/abhyas.css'];
// Voice clips (/audio/<lang>/<KEY>.mp3) are stored as they are fetched; the app fetches the main verdicts for the
// chosen language at start, so warnings are still spoken offline.

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/') || url.pathname === '/healthz') return;
  // A message shared into the app (Android share menu): answer from the saved app, so the shared text never goes over
  // the network or into a server log. The page reads it from its own address and wipes it.
  if (e.request.mode === 'navigate' && url.pathname === '/app/' && ['title', 'text', 'url'].some((k) => url.searchParams.has(k))) {
    e.respondWith(caches.match('/app/').then((hit) => hit || fetch('/app/')));
    return;
  }
  // Online: always fetch the newest files. Offline: fall back to the saved copy so the warning screen still opens.
  e.respondWith(
    fetch(e.request).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || (e.request.mode !== 'navigate' ? Response.error() // only pages fall back to a page
      : caches.match(url.pathname.startsWith('/app') ? '/app/' : url.pathname.startsWith('/abhyas') ? '/abhyas/' : '/').then((page) => page || caches.match('/')))))
  );
});
