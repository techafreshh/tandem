/*
 * Tandem offline shell (issue #18): precache the built app so a reload
 * with the network disabled still boots the first frame with zero
 * console errors. Navigations are network-first (online visits always
 * pick up the newest shell) and fall back to the cached index offline;
 * hashed JS assets are cache-first (immutable per build). Bump
 * CACHE_VERSION whenever this file's behaviour changes.
 */

const CACHE_VERSION = "tandem-shell-v2";
const INDEX_URL = new URL("./index.html", self.location.href).href;

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_VERSION);
      const indexResponse = await fetch(INDEX_URL, { cache: "reload" });
      if (!indexResponse.ok) return;
      await cache.put(INDEX_URL, indexResponse.clone());
      // The hashed bundle name is only known from the built HTML:
      // precache every script/modulepreload asset it references so the
      // very first offline reload (before this worker ever controlled
      // a fetch) still finds the JS locally.
      const html = await indexResponse.text();
      const assetUrls = new Set();
      const pattern = /(?:src|href)="([^"]+)"/g;
      let match;
      while ((match = pattern.exec(html)) !== null) {
        const ref = match[1];
        if (
          ref.endsWith(".js") ||
          ref.endsWith(".css") ||
          ref.endsWith(".woff2") ||
          ref.endsWith(".woff")
        ) {
          assetUrls.add(new URL(ref, INDEX_URL).href);
        }
      }
      await Promise.all(
        [...assetUrls].map(async (url) => {
          try {
            const response = await fetch(url, { cache: "reload" });
            if (response.ok) await cache.put(url, response);
          } catch {
            // A missing optional asset must not abort installation.
          }
        }),
      );
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((name) => name !== CACHE_VERSION)
          .map((name) => caches.delete(name)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(request);
          if (response.ok) {
            const cache = await caches.open(CACHE_VERSION);
            await cache.put(INDEX_URL, response.clone());
          }
          return response;
        } catch {
          const cache = await caches.open(CACHE_VERSION);
          const cached =
            (await cache.match(request, { ignoreSearch: true })) ??
            (await cache.match(INDEX_URL));
          if (cached) return cached;
          throw new Error("offline and no cached shell");
        }
      })(),
    );
    return;
  }

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_VERSION);
      const cached = await cache.match(request, { ignoreSearch: true });
      if (cached) return cached;
      const response = await fetch(request);
      if (response.ok) await cache.put(request, response.clone());
      return response;
    })(),
  );
});
