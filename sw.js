/* sw.js - aset statis dari cache lalu disegarkan di latar. Data dari server tidak pernah disimpan di sini.
   Naikkan VERSI (lewat alat/bangun.js) setiap kali merilis perubahan frontend. */
const VERSI = '1.0.0', NAMA = 'suratkilat-' + VERSI;
const ASET = ['./', './index.html', './manifest.json', './css/style.css', './font/jakarta.woff2', './img/login.webp', './img/ikon-192.png', './img/favicon.png', './js/config.js', './js/ikon.js', './js/murni.js', './js/inti.js', './js/pratinjau.js', './js/ekspor.js', './js/hal-surat.js', './js/hal-keluar.js', './js/hal-admin.js', './js/app.js', './js/qr.js', './verifikasi/index.html'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(NAMA).then((c) => c.addAll(ASET.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((n) => n !== NAMA && n.startsWith('suratkilat-')).map((n) => caches.delete(n)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  if (e.request.mode === 'navigate' || u.pathname.endsWith('/config.js')) { e.respondWith(fetch(e.request).then((r) => { if (r.ok) { const s = r.clone(); caches.open(NAMA).then((c) => c.put(e.request, s)); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('./index.html')))); return; }
  e.respondWith(caches.open(NAMA).then((c) => c.match(e.request, { ignoreSearch: true }).then((ada) => { const net = fetch(e.request).then((r) => { if (r.ok) c.put(e.request.url.split('?')[0], r.clone()); return r; }).catch(() => ada); return ada || net; })));
});
