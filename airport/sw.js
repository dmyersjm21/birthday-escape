const cacheName = 'tal-airport-pass-2026-12-v3';
const cutoff = Date.parse('2026-12-02T16:30:00-05:00');
const base = new URL('./', self.location.href);
const files = ['./','./access.js?v=short-pass','./document.bin'].map(path => new URL(path, base).href);
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    if (Date.now() < cutoff) await (await caches.open(cacheName)).addAll(files);
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith('tal-airport-pass-') && (name !== cacheName || Date.now() >= cutoff)) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname)) return;
  const part = url.pathname.slice(base.pathname.length);
  if (Date.now() >= cutoff && (event.request.mode === 'navigate' || ['document.bin','pairing.bin'].includes(part))) {
    event.waitUntil(caches.delete(cacheName));
    event.respondWith(new Response('This boarding pass is no longer available.', {status:410, headers:{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'}}));
    return;
  }
  const offline = files.find(file => new URL(file).pathname === url.pathname);
  if (offline) event.respondWith(fetch(event.request).catch(async () => (await caches.match(offline)) || Response.error()));
});
