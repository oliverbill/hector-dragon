// Keeps the whole game on the device, so it opens with no connection.
const NAME = 'amber-wings-hd5', FILES = ['./', './index.html', './manifest.webmanifest', './icon-180.png', './icon-192.png', './icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(NAME).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('amber-wings-') && n !== NAME).map(n => caches.delete(n)))).then(() => self.clients.claim())));
// Served from this computer the files are already local: always take the current ones.
const LOCAL = /^(127\.0\.0\.1|localhost)$/.test(self.location.hostname);
self.addEventListener('fetch', e => { if (e.request.method === 'GET' && !LOCAL) e.respondWith(caches.open(NAME).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request))); });
