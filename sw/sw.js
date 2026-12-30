// Service worker Reminder UTSG. __VERSION__ dan __PRECACHE__ diisi saat build (lihat vite.config.ts).
// Hanya berkas aplikasi yang disimpan; data reminder (API n8n, beda origin) tidak pernah disentuh.
const CACHE = 'reminder-utsg-__VERSION__';
const PRECACHE = __PRECACHE__;

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(PRECACHE.map(u => new Request(u, { cache: 'reload' })));
    await self.skipWaiting(); // versi baru langsung dipakai setelah upload
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('reminder-utsg-') && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', e => {
  const { request } = e;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname === '/sw.js') return;

  // Halaman: selalu ambil dari server dulu, simpanan hanya untuk saat offline
  if (request.mode === 'navigate') {
    e.respondWith(fetch(request).catch(async () => (await caches.match('/', { cacheName: CACHE, ignoreVary: true })) || Response.error()));
    return;
  }
  // Berkas build bernama hash dan gambar: dari simpanan, unduh kalau belum ada
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(request, { ignoreVary: true });
    if (hit) return hit;
    const res = await fetch(request);
    const html = (res.headers.get('content-type') || '').includes('text/html'); // berkas hilang yang dibalas index.html
    if (res.ok && res.status === 200 && !html) e.waitUntil(cache.put(request, res.clone()).catch(() => {}));
    return res;
  })());
});

self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { /* isi tidak terbaca: tampilkan pesan umum */ }
  e.waitUntil(self.registration.showNotification(d.title || 'Reminder UTSG', {
    body: d.body || 'Ada reminder yang perlu diperiksa.',
    icon: '/icons/icon-192.png',
    badge: '/icons/badge-96.png',
    lang: 'id',
    tag: d.tag || undefined, // reminder yang sama menggantikan notifikasi lamanya
    renotify: !!d.tag,
    data: { url: typeof d.url === 'string' ? d.url : '/' },
  }));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  let target = new URL('/', self.location.origin);
  try {
    const u = new URL(e.notification.data?.url || '/', self.location.origin);
    if (u.origin === self.location.origin) target = u;
  } catch { /* alamat rusak: buka halaman awal */ }
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (wins.length) {
      const w = wins.find(c => c.focused) || wins[0];
      w.postMessage({ type: 'open', hash: target.hash });
      return w.focus();
    }
    return self.clients.openWindow(target.href);
  })());
});
