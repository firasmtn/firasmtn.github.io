const CACHE_NAME = 'bme-atlas-cache-v2';
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './apple-touch-icon.png',
  'https://cdn.tailwindcss.com/3.4.17',
  'https://unpkg.com/lucide@0.460.0/dist/umd/lucide.min.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(CORE_ASSETS.map((url) => cache.add(url).catch(() => null)))
    )
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

function putInCache(req, res) {
  // opaque = مكتبات CDN المحمّلة عبر <script>، نخزّنها أيضاً ليعمل التطبيق دون إنترنت
  if (res && (res.ok || res.type === 'opaque')) {
    const copy = res.clone();
    caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => {});
  }
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  // version.json: دائماً من الشبكة ليعمل إشعار التحديث (دون إنترنت: لا تحديث)
  if (req.url.includes('version.json')) {
    event.respondWith(
      fetch(req, { cache: 'no-store' }).catch(
        () => new Response('{}', { headers: { 'Content-Type': 'application/json' } })
      )
    );
    return;
  }

  // فتح التطبيق: الشبكة أولاً (لأخذ آخر نسخة) ثم النسخة المخزّنة عند انقطاع الإنترنت
  if (req.mode === 'navigate') {
    event.respondWith(
      new Promise((resolve) => {
        const fallback = () =>
          caches.match('./index.html', { ignoreSearch: true })
            .then((c) => c || caches.match('./', { ignoreSearch: true }))
            .then((c) => resolve(c || new Response('أنت غير متصل ولم يتم تحميل التطبيق بعد.', { status: 503 })));
        const timer = setTimeout(fallback, 4000);
        fetch(req).then((res) => {
          clearTimeout(timer);
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put('./index.html', copy)).catch(() => {});
          }
          resolve(res);
        }).catch(() => { clearTimeout(timer); fallback(); });
      })
    );
    return;
  }

  // باقي الملفات والمكتبات: من التخزين أولاً (أوفلاين) مع تحديث صامت بالخلفية
  event.respondWith(
    caches.match(req).then((cached) => {
      const network = fetch(req).then((res) => { putInCache(req, res); return res; }).catch(() => null);
      return cached || network.then((res) => res || Response.error());
    })
  );
});
