<!--
  TRANSUMLINE - Cek Rute Angkot Cimahi
  © 2026 Ideation Team. Seluruh hak cipta dilindungi.
  Dilarang menyalin, memodifikasi, atau mendistribusikan ulang
  tanpa izin tertulis dari pemilik.
-->

// Service Worker TRANSUMLINE
// Naikkan VERSION setiap kali Anda mengubah file aplikasi agar cache diperbarui.
const VERSION = 'v1';
const SHELL_CACHE = `transumline-shell-${VERSION}`;
const RUNTIME_CACHE = `transumline-runtime-${VERSION}`;
const TILE_CACHE = 'transumline-tiles';
const MAX_TILES = 300;

const SHELL_FILES = [
  './',
  './index.html',
  './manifest.webmanifest',
  './data/route-geometry.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png'
];

// Library CDN yang dibutuhkan agar aplikasi tampil saat offline
const CDN_FILES = [
  'https://cdn.tailwindcss.com',
  'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css',
  'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js'
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const shell = await caches.open(SHELL_CACHE);
    // File yang tidak ada (mis. route-geometry.json) tidak boleh menggagalkan instalasi
    await Promise.all(SHELL_FILES.map(f => shell.add(f).catch(() => {})));
    const runtime = await caches.open(RUNTIME_CACHE);
    await Promise.all(CDN_FILES.map(async url => {
      try { await runtime.put(url, await fetch(url, { mode: 'no-cors' })); } catch (e) {}
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keep = [SHELL_CACHE, RUNTIME_CACHE, TILE_CACHE];
    const names = await caches.keys();
    await Promise.all(names.filter(n => !keep.includes(n)).map(n => caches.delete(n)));
    await self.clients.claim();
  })());
});

const cacheable = r => r && (r.ok || r.type === 'opaque');

async function trimCache(name, max) {
  const cache = await caches.open(name);
  const keys = await cache.keys();
  if (keys.length > max) await Promise.all(keys.slice(0, keys.length - max).map(k => cache.delete(k)));
}

// Cache dulu, jaringan hanya jika belum ada
async function cacheFirst(request, cacheName) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const res = await fetch(request);
  if (cacheable(res)) (await caches.open(cacheName)).put(request, res.clone());
  return res;
}

// Tampilkan cache langsung, perbarui diam-diam di belakang layar
async function staleWhileRevalidate(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  const network = fetch(request).then(res => {
    if (cacheable(res)) { cache.put(request, res.clone()); if (cacheName === TILE_CACHE) trimCache(TILE_CACHE, MAX_TILES); }
    return res;
  }).catch(() => cached);
  return cached || network;
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Perutean OSRM: selalu online (jika gagal, aplikasi memakai garis lurus)
  if (url.hostname === 'router.project-osrm.org') return;

  // Halaman utama: coba jaringan dulu, jika offline pakai cache
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).then(res => {
        if (res.ok) caches.open(SHELL_CACHE).then(c => c.put('./index.html', res.clone()));
        return res;
      }).catch(async () => (await caches.match('./index.html')) || (await caches.match('./')))
    );
    return;
  }

  // Tile peta OpenStreetMap
  if (url.hostname.endsWith('tile.openstreetmap.org')) {
    event.respondWith(staleWhileRevalidate(req, TILE_CACHE));
    return;
  }

  // Data geometri rute: segarkan di belakang layar
  if (url.origin === location.origin && url.pathname.endsWith('route-geometry.json')) {
    event.respondWith(staleWhileRevalidate(req, SHELL_CACHE));
    return;
  }

  // Gambar angkot dan file statis lain milik sendiri
  if (url.origin === location.origin) {
    event.respondWith(cacheFirst(req, RUNTIME_CACHE).catch(() => caches.match('./index.html')));
    return;
  }

  // CDN: Tailwind, Leaflet, Google Fonts
  if (['cdn.tailwindcss.com', 'unpkg.com', 'fonts.googleapis.com', 'fonts.gstatic.com'].includes(url.hostname)) {
    event.respondWith(staleWhileRevalidate(req, RUNTIME_CACHE));
  }
});
