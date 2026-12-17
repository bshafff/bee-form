// ============================================
// SERVICE WORKER - BEE FORM PWA
// VERSION 12 - cache dulu, supaya cepat dibuka saat offline
// ============================================

const CACHE_NAME = 'bee-form-v60';

const urlsToCache = [
  './',
  './index.html',
  './manifest.json',
  './style.css',
  './core.js',
  './mod-kunjungan.js',
  './mod-media.js',
  './mod-qc.js',
  './mod-riwayat.js',
  './mod-batch.js',
  './mod-sync.js',
  './mod-trend.js',
  './mod-polinasi.js',
  './mod-analisis.js',
  './mod-cek.js',
  './mod-laporan-cek.js',
  './mod-laporan-tren.js',
  './mod-draft.js',
  './mod-pwa.js',
  './ui.js',
  './main.js',
  './icon-192.png',
  './icon-512.png',
  'https://cdn.jsdelivr.net/npm/chart.js@3.9.1/dist/chart.min.js'
];

// Ambil semua file langsung dari server; disimpan hanya kalau SEMUA berhasil.
const refresh = () => caches.open(CACHE_NAME).then(cache =>
  cache.addAll(urlsToCache.map(u => new Request(u, { cache: 'reload' }))));

self.addEventListener('install', event => {
  event.waitUntil(refresh().then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(names => Promise.all(names.filter(n => n !== CACHE_NAME).map(n => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET') return;
  if (url.href.includes('script.google')) return;          // data: selalu dari server
  if (url.pathname.endsWith('version.json')) return;       // cek versi: selalu dari server

  const isPage = req.mode === 'navigate';
  const isFont = url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
  const isOwn = url.origin === self.location.origin;
  if (!isOwn && !isFont && url.hostname !== 'cdn.jsdelivr.net') return;

  // Cache dulu (tanpa menunggu sinyal), jaringan hanya kalau belum tersimpan
  event.respondWith(
    caches.match(isPage ? './index.html' : req).then(cached => cached || fetch(req).then(res => {
      if (res.status === 200 || res.type === 'opaque') {
        const clone = res.clone();
        caches.open(CACHE_NAME).then(c => c.put(req, clone));
      }
      return res;
    }))
  );
});

self.addEventListener('message', event => {
  const type = event.data && event.data.type;
  if (type === 'SKIP_WAITING') self.skipWaiting();
  if (type === 'REFRESH') {
    event.waitUntil(refresh().then(
      () => event.ports[0].postMessage(true),
      () => event.ports[0].postMessage(false)));
  }
});
