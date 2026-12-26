const cacheName = 'krikbuzz-live-2';
self.addEventListener('push', (e) => {
  const data = e.data.json();
  e.waitUntil(
    self.registration.showNotification('Wicket! ' + data.score, {
      tag: 'wicket-' + data.seq,
      icon: '/ball.svg',
    }),
  );
});
self.addEventListener('install', (e) =>
  e.waitUntil(
    (async () => {
      const cache = await caches.open(cacheName);
      const html = await (await fetch('/')).text();
      const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map(
        (match) => match[1],
      );
      await cache.addAll([
        '/',
        '/ball.svg',
        '/stadium.svg',
        '/manifest.webmanifest',
        '/api/matches/demo',
        '/api/matches/demo/scorecard',
        ...assets,
      ]);
      await self.skipWaiting();
    })(),
  ),
);
self.addEventListener('activate', (e) =>
  e.waitUntil(
    (async () => {
      await caches.delete('krikbuzz-live-1');
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (
    e.request.method !== 'GET' ||
    u.origin !== location.origin ||
    !/^\/(?:$|assets\/|stadium.svg|ball.svg|manifest.webmanifest|api\/matches\/demo(?:\/scorecard)?$)/.test(
      u.pathname,
    )
  )
    return;
  e.respondWith(
    fetch(e.request)
      .then(async (r) => {
        if (r.ok) await (await caches.open(cacheName)).put(e.request, r.clone());
        return r;
      })
      .catch(async () => (await caches.match(e.request)) || Response.error()),
  );
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(clients.openWindow('/'));
});
