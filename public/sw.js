/**
 * TripSplit service worker.
 *
 * Deliberately conservative: it caches the build's immutable static assets and
 * the app icons, and nothing else. Pages are always fetched from the network,
 * because they carry one couple's financial data and a stale balance is worse
 * than no balance. Offline support is Phase 2 and belongs here when it lands.
 */
const CACHE = "tripsplit-static-v2";

const PRECACHE = [
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/maskable-512.png",
  "/offline.html",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

function isCacheable(url) {
  return (
    url.origin === self.location.origin &&
    (url.pathname.startsWith("/_next/static/") ||
      url.pathname.startsWith("/icons/") ||
      url.pathname === "/manifest.webmanifest")
  );
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  // Navigations go to the network (never a stale balance from cache). When the
  // network is unreachable, show a plain "you're offline" page instead of the
  // browser's dinosaur — honest, and it never implies live data.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(() =>
        caches.match("/offline.html").then((hit) => hit ?? Response.error()),
      ),
    );
    return;
  }

  const url = new URL(request.url);
  if (!isCacheable(url)) return; // Everything else: straight to the network.

  event.respondWith(
    caches.match(request).then((hit) => {
      if (hit) return hit;
      return fetch(request).then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy));
        }
        return response;
      });
    }),
  );
});
