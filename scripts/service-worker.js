/* Unmeta static app cache. Uploaded files and generated results never enter this cache. */
const CACHE_NAME = 'unmeta-static-__BUILD_VERSION__';
const ASSETS = JSON.parse('__PRECACHE_ASSETS__');
const ALLOWED_PATHS = new Set(ASSETS.map((asset) => asset.url));

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      try {
        const cache = await caches.open(CACHE_NAME);
        for (let i = 0; i < ASSETS.length; i += 8) {
          await cache.addAll(
            ASSETS.slice(i, i + 8).map(
              (asset) => new Request(asset.url, { cache: 'reload', integrity: asset.integrity }),
            ),
          );
        }
      } catch (error) {
        await caches.delete(CACHE_NAME);
        throw error;
      }
      // No skipWaiting: existing windows keep their version and in-memory workspace.
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name.startsWith('unmeta-static-') && name !== CACHE_NAME) await caches.delete(name);
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (
    !['GET', 'HEAD'].includes(request.method) ||
    url.origin !== self.location.origin ||
    !/^https?:$/.test(url.protocol)
  )
    return;

  // Only immutable, build-listed website resources are served from Cache Storage.
  // Query strings are never stored, and there are no runtime cache writes.
  const assetPath = ALLOWED_PATHS.has(url.pathname)
    ? url.pathname
    : ALLOWED_PATHS.has(url.pathname + '/')
      ? url.pathname + '/'
      : undefined;
  if (assetPath) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        const cached = await cache.match(assetPath);
        if (!cached) return fetch(request);
        return request.method === 'HEAD'
          ? new Response(null, {
              status: cached.status,
              statusText: cached.statusText,
              headers: cached.headers,
            })
          : cached;
      })(),
    );
  } else if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(
        () =>
          new Response(
            'This page is unavailable offline. Open Unmeta from its home screen icon or visit the homepage.',
            { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } },
          ),
      ),
    );
  }
});
