const CACHE_NAME = 'emc-calc-pwa-v5';
const CORE_ASSETS = ['/', '/index.html', '/manifest.webmanifest', '/icon.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith('emc-calc-pwa-') && k !== CACHE_NAME)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  // Only cache same-origin requests; never intercept EXE launcher /__ping /__health /__bye endpoints
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/__') || url.pathname === '/health') return;

  const isHtml =
    event.request.mode === 'navigate' ||
    url.pathname === '/' ||
    url.pathname.endsWith('.html');

  if (isHtml) {
    // Network-first for HTML; keep both request URL and /index.html fresh for offline query-param fallback
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          if (response && response.status === 200 && response.type === 'basic') {
            const copy1 = response.clone();
            const copy2 = response.clone();
            event.waitUntil(
              caches.open(CACHE_NAME)
                .then((cache) => Promise.all([
                  cache.put(event.request, copy1),
                  cache.put('/index.html', copy2),
                ]))
                .catch(() => {})
            );
          }
          return response;
        })
        .catch(() =>
          caches.match(event.request, { ignoreSearch: true })
            .then((c) => c || caches.match('/index.html'))
            .then((c) => c || new Response('Offline', { status: 503, statusText: 'Service Unavailable' }))
        )
    );
    return;
  }

  event.respondWith(
    caches.match(event.request).then((cached) => {
      const networkFetch = fetch(event.request)
        .then((response) => {
          if (response && response.status === 200 && response.type === 'basic') {
            const copy = response.clone();
            event.waitUntil(
              caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy)).catch(() => {})
            );
          }
          return response;
        })
        .catch(() => cached || new Response('', { status: 503, statusText: 'Offline' }));
      return cached || networkFetch;
    })
  );
});
