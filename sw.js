const cacheName = 'bingo-lens-static-v1';
const appFiles = ['./', './index.html', './styles.css', './app.js', './odds.js', './scanner.js',
  './rank-worker.js', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(appFiles)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(names => Promise.all(names
    .filter(name => name.startsWith('bingo-lens-static-') && name !== cacheName)
    .map(name => caches.delete(name)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  const { request } = event;
  const target = new URL(request.url);
  const scope = new URL(self.registration.scope);
  if (request.method !== 'GET' || target.origin !== scope.origin || !target.pathname.startsWith(scope.pathname) ||
      target.pathname.endsWith('.apk')) return;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(() => caches.open(cacheName).then(cache => cache.match('./index.html'))));
    return;
  }
  const relative = `./${target.pathname.slice(scope.pathname.length)}`;
  if (!appFiles.includes(relative) && !relative.startsWith('./vendor/')) return;
  event.respondWith(caches.open(cacheName).then(async cache => {
    const hit = await cache.match(relative);
    if (hit) return hit;
    const response = await fetch(request);
    if (response.ok) await cache.put(relative, response.clone());
    return response;
  }));
});
