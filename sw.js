const CACHE = "toolkits-pwa-v3";
const PRECACHE = [
  "./countdown.html",
  "./countdown-title.js",
  "./countdown.js",
  "./countdown.webmanifest",
  "./styles.css",
  "./weeks_of_life.html",
  "./weeks_of_life.webmanifest",
  "./pwa.js",
  "./pwa.css",
  "./vendor/flip/flip.min.css",
  "./vendor/flip/flip.min.js",
  "./vendor/temporal-polyfill.js",
  "./icons/countdown-180.png",
  "./icons/countdown-192.png",
  "./icons/countdown-512.png",
  "./icons/countdown-512-maskable.png",
  "./icons/weeks_of_life-180.png",
  "./icons/weeks_of_life-192.png",
  "./icons/weeks_of_life-512.png",
  "./icons/weeks_of_life-512-maskable.png",
  "./icons/app-180.png",
  "./icons/app-192.png",
  "./icons/app-512.png",
  "./icons/app-512-maskable.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then(async (cache) => {
      await Promise.all(
        PRECACHE.map(async (url) => {
          try {
            await cache.add(url);
          } catch {
            // Skip a missing optional asset so install still succeeds.
          }
        }),
      );
      await self.skipWaiting();
    }),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then(async (keys) => {
      await Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)));
      await self.clients.claim();
    }),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(respond(request));
});

async function respond(request) {
  const cache = await caches.open(CACHE);

  try {
    const fresh = await fetch(request);
    if (fresh.ok) {
      cache.put(request, fresh.clone());
    }
    return fresh;
  } catch {
    const exact = await cache.match(request);
    if (exact) return exact;

    if (request.mode === "navigate") {
      const fallback = await cache.match(request, { ignoreSearch: true });
      if (fallback) return fallback;
    }

    return new Response("Offline", {
      status: 503,
      statusText: "Offline",
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  }
}
