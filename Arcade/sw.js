// Offline support for the menu of games. It sits at the top of the site, where Warcamp used to be, so it also
// replaces the service worker that Warcamp left there. Each game has its own service worker in its own folder;
// this one answers only for the menu's own files and lets every other request through.
const VERSION = 'dev';
const CACHE = 'arcade-' + VERSION;
const ASSETS = [
  './', 'manifest.webmanifest',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/apple-touch-icon.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png',
  'Warcamp/icons/icon.svg', 'Belay/icons/icon.svg', 'Whereabouts/icons/icon.svg', 'Eyeball/icons/icon.svg', 'FullLock/icons/icon.svg', 'Salvo/icons/icon.svg', 'Overrun/icons/icon.svg',
];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
// The games share this site's cache store, so only the menu's older caches are cleared.
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('arcade-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
const ROOT = new URL('./', self.location).pathname;
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || !url.pathname.startsWith(ROOT)) return;
  let rel = url.pathname.slice(ROOT.length);
  if (rel === '' || rel === 'index.html') rel = './';
  if (!ASSETS.includes(rel)) return;
  // The page itself comes from the network when there is one, so a new game shows up at once.
  if (rel === './') e.respondWith(fetch(e.request).catch(() => caches.open(CACHE).then(c => c.match('./'))));
  else e.respondWith(caches.open(CACHE).then(async c => (await c.match(rel)) || fetch(e.request)));
});
