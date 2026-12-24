// Keeps the app working offline. The build stamps VERSION from the app files,
// so a new version of the app means a new cache, and the page offers to update.
const VERSION = 'd44707451a2d';
const CACHE = 'money-' + VERSION;
const SHELL = [
  './',
  'index.html',
  'css/app.css',
  'js/look.js',
  'js/app.js',
  'js/ui.js',
  'js/data.js',
  'js/store.js',
  'js/ledger.js',
  'js/cats.js',
  'js/quick.js',
  'js/add.js',
  'js/month.js',
  'js/cards.js',
  'js/goals.js',
  'js/search.js',
  'js/files.js',
  'js/lock.js',
  'js/i18n.js',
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
const OPTIONAL = ['fonts/inter.woff2', 'fonts/arabic.woff2', 'prices.json'];

self.addEventListener('install', (e) => {
  e.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      // Straight from the server, never from the browser's own cache: GitHub Pages lets that keep files
      // for ten minutes, and a new page with an old script would not open.
      const fresh = (u) => new Request(u, { cache: 'reload' });
      await cache.addAll(SHELL.map(fresh));
      await Promise.all(OPTIONAL.map((u) => cache.add(fresh(u)).catch(() => {})));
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
  const url = new URL(req.url);
  // A message shared to the app from another one: taken here, on the device, and never sent on.
  if (req.method === 'POST' && url.origin === self.location.origin && url.pathname.endsWith('/share')) {
    e.respondWith(
      (async () => {
        const form = await req.formData();
        const text = [form.get('title'), form.get('text'), form.get('url')].filter(Boolean).join('\n').slice(0, 5000);
        await (await caches.open('share-inbox')).put('text', new Response(text));
        return Response.redirect('./?shared=1', 303);
      })(),
    );
    return;
  }
  if (req.method !== 'GET') return;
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
