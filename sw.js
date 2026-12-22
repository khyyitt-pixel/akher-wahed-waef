const CACHE = 'a5er3d-mxysihv8';
const FILES = [
  './', './index.html', './style.css', './client.js', './render3d.js', './sim3d.mjs',
  './map3d.mjs', './audio.js', './recite.js', './config.js', './three.module.min.js',
  './GLTFLoader.js', './SkeletonUtils.js', './BufferGeometryUtils.js', './models/soldier.glb',
  './icon-192.png', './icon-512.png', './manifest.webmanifest'
];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || !req.url.startsWith(self.location.origin)) return;
  e.respondWith(
    fetch(req).then((res) => {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
      return res;
    }).catch(() => caches.match(req).then((r) => r || caches.match('./index.html')))
  );
});
