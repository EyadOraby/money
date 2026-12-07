// Keeps the app working offline. The build stamps VERSION from the app files,
// so a new version of the app means a new cache, and the page offers to update.
const VERSION = 'ac1787ee5467';
const CACHE = 'money-' + VERSION;
const SHELL = [
  './',
  'index.html',
  'css/app.css',
  'js/app.js',
  'js/model.js',
  'js/catalog.js',
  'js/parse.js',
  'js/vault.js',
  'manifest.webmanifest',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/maskable-512.png',
  'icons/apple-touch-icon.png',
];
// Cached when present; the app still works without them.
const OPTIONAL = ['fonts/inter.woff2', 'prices.json'];

self.addEventListener('install', (e) => {
  e.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await cache.addAll(SHELL);
      await Promise.all(OPTIONAL.map((u) => cache.add(u).catch(() => {})));
    })(),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      for (const key of await caches.keys()) if (key.startsWith('money-') && key !== CACHE) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (e) => {
  if (e.data === 'skip-waiting') self.skipWaiting();
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // Prices: the newest from the network, the last ones when offline.
  if (url.pathname.endsWith('/prices.json')) {
    e.respondWith(
      (async () => {
        const cache = await caches.open(CACHE);
        try {
          const res = await fetch(req);
          if (res.ok) await cache.put('prices.json', res.clone());
          return res;
        } catch {
          return (await cache.match('prices.json')) || Response.error();
        }
      })(),
    );
    return;
  }
  // The page and its files: from the cache, so the app opens instantly and offline.
  e.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const hit = req.mode === 'navigate' ? await cache.match('./') : await cache.match(req, { ignoreSearch: true });
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok && res.type === 'basic') await cache.put(req, res.clone());
      return res;
    })(),
  );
});
