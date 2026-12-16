// Offline shell for the installable app: network first, cached copy when offline.
const VERSION = 'mtch-v5';
const IMAGES = 'mtch-img-v1'; // photos have content-hashed names, so they never change
const SHELL = [
  './', 'index.html', 'css/app.css', 'manifest.webmanifest',
  'js/main.js', 'js/ui.js', 'js/site.js', 'js/scores.js', 'js/engine.js', 'js/net.js', 'js/room.js', 'js/demos.js', 'js/questions.js', 'js/nick.js', 'js/icons.js',
  'vendor/peerjs.min.js', 'data/players.json', 'data/story.json', 'data/teams.json',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png',
];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION && k !== IMAGES).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  const same = url.origin === location.origin;
  const fonts = /fonts\.(googleapis|gstatic)\.com$/.test(url.hostname);
  if (!same && !fonts) return; // PeerJS broker, YouTube etc. go straight to the network
  if (fonts) { // fonts never change: cache first
    e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(r => { const copy = r.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)); return r; })));
    return;
  }
  if (same && url.pathname.includes('/data/img/')) { // photos: cache first
    e.respondWith(caches.open(IMAGES).then(c => c.match(e.request).then(hit => hit || fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; }))));
    return;
  }
  // app files and data: network first so an update shows up straight away; cache only when offline
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
