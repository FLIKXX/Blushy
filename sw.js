/* Blushy service worker: offline app shell + font caching. Bump VERSION when you change index.html. */
const VERSION = 'blushy-v33';
const SHELL = ['./', './index.html', './manifest.webmanifest', './icons/icon-192.png?v=4', './icons/icon-512.png?v=4', './icons/icon-maskable-512.png?v=4', './icons/apple-touch-icon.png?v=4'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => Promise.allSettled(SHELL.map(u => c.add(new Request(u, { cache: 'reload' }))))));
});

self.addEventListener('message', e => {
  if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.origin === location.origin) {
    if (req.mode === 'navigate') {
      // Network-first with no-cache so deploys show up; fall back to cached shell when offline or slow
      e.respondWith(
        Promise.race([fetch(req, { cache: 'no-cache' }), new Promise((_, rej) => setTimeout(rej, 4000))])
          .then(res => {
            if (res && res.ok) {
              const copy1 = res.clone(), copy2 = res.clone();
              caches.open(VERSION).then(c => { c.put('./index.html', copy1); c.put('./', copy2); });
            }
            return res;
          })
          .catch(() => caches.match('./index.html').then(r => r || caches.match('./')))
      );
      return;
    }
    if (url.pathname.endsWith('/manifest.webmanifest') || url.pathname === '/manifest.webmanifest') {
      // Network-first for manifest so Android Chrome WebAPK update checks always see new icon URLs
      e.respondWith(
        fetch(req, { cache: 'no-cache' }).then(res => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(VERSION).then(c => c.put(req, copy));
          }
          return res;
        }).catch(() => caches.match(req))
      );
      return;
    }
    e.respondWith(
      caches.match(req).then(hit => hit || fetch(req).then(res => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(VERSION).then(c => c.put(req, copy));
        }
        return res;
      }).catch(() => new Response('', { status: 503, statusText: 'Offline' })))
    );
    return;
  }

  if (FONT_HOSTS.includes(url.hostname)) {
    e.respondWith(caches.open(VERSION).then(c => c.match(req).then(hit => {
      const net = fetch(req).then(res => {
        if (res && (res.ok || res.type === 'opaque')) c.put(req, res.clone());
        return res;
      }).catch(() => hit);
      return hit || net;
    })));
  }
  // everything else (YouTube etc.) goes straight to the network
});
