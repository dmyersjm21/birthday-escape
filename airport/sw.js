const cacheName = 'tal-airport-pass-2026-12-v2';
const page = new URL('./', self.location.href).href;
const documentFile = new URL('./document.bin', self.location.href).href;
const helper = new URL('./access.js', self.location.href).href;
self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll([page, documentFile, helper])));
});
self.addEventListener('activate', event => event.waitUntil(Promise.all([self.clients.claim(), caches.delete('tal-airport-pass-2026-12-v1')])));
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  url.hash = '';
  url.search = '';
  if (event.request.method !== 'GET' || (url.href !== page && url.href !== documentFile && url.href !== helper)) return;
  event.respondWith(caches.open(cacheName).then(async cache => (await cache.match(url.href)) || fetch(event.request)));
});
