const cacheName = 'krikbuzz-matchday-2';
self.addEventListener('push', (e) => {
  const data = e.data.json();
  e.waitUntil(
    self.registration.showNotification((data.title || 'Wicket!') + ' ' + data.score, {
      tag: 'wicket-' + data.seq,
      icon: '/ball.svg',
    }),
  );
});
self.addEventListener('install', (e) =>
  e.waitUntil(
    (async () => {
      const cache = await caches.open(cacheName);
      const shell = await fetch('/', { cache: 'reload' });
      if (!shell.ok) throw Error('Shell unavailable');
      const html = await shell.clone().text();
      const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map(
        (match) => match[1],
      );
      await cache.addAll([
        '/ball.svg',
        '/stadium.svg',
        '/west-indies.svg',
        '/manifest.webmanifest',
        '/api/matches/demo',
        '/api/matches/demo/scorecard',
        ...assets,
      ]);
      await cache.put('/', shell);
      await self.skipWaiting();
    })(),
  ),
);
self.addEventListener('activate', (e) =>
  e.waitUntil(
    (async () => {
      await caches.delete('krikbuzz-live-1');
      await caches.delete('krikbuzz-live-2');
      await caches.delete('krikbuzz-live-3');
      await caches.delete('krikbuzz-live-4');
      await caches.delete('krikbuzz-live-5');
      await caches.delete('krikbuzz-live-6');
      await caches.delete('krikbuzz-live-7');
      await caches.delete('krikbuzz-matchday-1');
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (
    e.request.method !== 'GET' ||
    e.request.headers.has('authorization') ||
    u.origin !== location.origin ||
    (u.search &&
      !(u.pathname === '/api/matches/demo/history' && u.search === '?limit=10') &&
      !(
        u.pathname === '/api/matches/demo/scorecard' && /^\?cycleId=[a-f0-9-]{36}$/.test(u.search)
      )) ||
    !/^\/(?:$|assets\/|west-indies.svg|stadium.svg|ball.svg|manifest.webmanifest|api\/matches\/demo(?:\/(?:scorecard|history))?$)/.test(
      u.pathname,
    )
  )
    return;
  e.respondWith(
    fetch(e.request)
      .then(async (r) => {
        if (r.ok) {
          const cache = await caches.open(cacheName);
          await cache.put(e.request, r.clone()).catch(() => {});
          if (u.search.startsWith('?cycleId=')) {
            const cards = (await cache.keys()).filter((k) => k.url.includes('/scorecard?cycleId='));
            for (const k of cards.slice(0, -10)) await cache.delete(k);
          }
        }
        if (r.status === 404 && u.pathname.startsWith('/assets/'))
          return (await caches.match(e.request)) || r;
        return r;
      })
      .catch(async () => (await caches.match(e.request)) || Response.error()),
  );
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(clients.openWindow('/'));
});

let pending = Promise.resolve();
self.addEventListener('message', (event) => {
  const { type, m, card } = event.data ?? {};
  if (type !== 'score' || m?.matchId !== 'demo' || card?.cycleId !== m.cycleId) return;
  pending = pending
    .catch(() => {})
    .then(async () => {
      const cache = await caches.open(cacheName);
      const prior = await cache.match('/api/matches/demo');
      if (prior && (await prior.json()).lastSeq > m.lastSeq) return;
      await cache.put('/api/matches/demo/scorecard', Response.json(card));
      await cache.put('/api/matches/demo', Response.json(m));
    });
  event.waitUntil(pending);
});

