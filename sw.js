const cachePrefix = 'virtualtours-' + self.registration.scope + '-';
const cacheName = cachePrefix + '__CACHE_VERSION__';
const assets = new Set(__PRECACHE__.map(path => new URL(path, self.registration.scope).href));

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll([...assets].map(url => new Request(url, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(cachePrefix) && key !== cacheName) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const index = new URL('index.html', self.registration.scope);
  const url = new URL(request.url);
  if (request.mode === 'navigate' && (url.pathname === new URL(self.registration.scope).pathname || url.pathname === index.pathname)) {
    event.respondWith(caches.open(cacheName).then(async cache => await cache.match(index) ?? fetch(request)));
  } else if (assets.has(request.url)) {
    event.respondWith(caches.open(cacheName).then(async cache => await cache.match(request) ?? fetch(request)));
  }
});
