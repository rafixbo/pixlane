/* Pixlane service worker — network-first app shell with offline fallback.
   Cache-first here would pin phones to the first version they ever loaded,
   so fresh code wins whenever the network answers. Relative paths keep it
   working under the GitHub Pages /pixlane/ subpath. */
const CACHE = 'pixlane-v2';
const SHELL = [
  './',
  'index.html',
  'css/styles.css',
  'js/app.js',
  'js/core/format.js',
  'js/core/geometry.js',
  'js/core/presets.js',
  'js/core/palette.js',
  'js/core/histogram.js',
  'js/core/exif.js',
  'js/core/zip.js',
  'js/core/ico.js',
  'js/core/svg.js',
  'js/core/naming.js',
  'js/core/target.js',
  'js/core/settings.js',
  'manifest.webmanifest',
  'favicon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    fetch(event.request).then((response) => {
      if (response.ok && new URL(event.request.url).origin === self.location.origin) {
        const copy = response.clone();
        caches.open(CACHE).then((cache) => cache.put(event.request, copy));
      }
      return response;
    }).catch(() => caches.match(event.request, { ignoreSearch: true }).then((cached) => {
      if (cached) return cached;
      /* Only page navigations fall back to the shell; a missing script or
         stylesheet must fail honestly instead of receiving HTML. */
      if (event.request.mode === 'navigate') return caches.match('index.html');
      return Response.error();
    }))
  );
});
