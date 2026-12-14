const CACHE_VERSION = "kpsc-shell-v5";
const RUNTIME_CACHE = "kpsc-runtime-v5";
const OFFLINE_PACK_CACHE = "kpsc-offline-pack-v1";

const PRECACHE_URLS = [
  "/",
  "/planner/",
  "/flashcards/",
  "/practice/",
  "/mocks/",
  "/papers/",
  "/drills/",
  "/trainers/",
  "/cutoffs/",
  "/dossiers/",
  "/mains/",
  "/key-challenge/",
  "/lessons/",
  "/library/",
  "/manifest.webmanifest",
  "/icon.svg",
  "/fonts/noto-sans-malayalam-400.woff2",
  "/data/flashcards.json",
  "/data/practice-bank.json",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_VERSION)
      .then((cache) =>
        Promise.allSettled(
          PRECACHE_URLS.map((url) =>
            fetch(url)
              .then((resp) => (resp.ok ? cache.put(url, resp) : undefined))
              .catch(() => undefined),
          ),
        ),
      )
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  const keep = new Set([CACHE_VERSION, RUNTIME_CACHE, OFFLINE_PACK_CACHE]);
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => !keep.has(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  // Cache-first for immutable-like assets: fonts, icons, lessons JSON, textbooks JSON, papers JSON
  const isCacheFirst =
    url.pathname.startsWith("/fonts/") ||
    url.pathname.startsWith("/_astro/") ||
    url.pathname === "/icon.svg" ||
    url.pathname.startsWith("/data/lessons/") ||
    url.pathname.startsWith("/data/textbooks/") ||
    url.pathname.startsWith("/data/papers/") ||
    url.pathname === "/data/dossiers.json" ||
    url.pathname === "/data/mains-studio.json";

  if (isCacheFirst) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((resp) => {
          if (resp.ok) {
            const copy = resp.clone();
            caches.open(RUNTIME_CACHE).then((c) => c.put(req, copy));
          }
          return resp;
        });
      }),
    );
    return;
  }

  // Stale-while-revalidate for HTML pages and core JSON data (flashcards, practice-bank, catalog)
  event.respondWith(
    caches.match(req).then((cached) => {
      const networkPromise = fetch(req)
        .then((resp) => {
          if (resp.ok) {
            const copy = resp.clone();
            caches.open(RUNTIME_CACHE).then((c) => c.put(req, copy));
          }
          return resp;
        })
        .catch(() => null);

      if (cached) {
        event.waitUntil(networkPromise);
        return cached;
      }

      return networkPromise.then(async (resp) => {
        if (resp) return resp;
        if (req.mode === "navigate") {
          return (await caches.match("/planner/")) || (await caches.match("/")) || new Response("Offline — open a cached lesson or flashcard deck.", { status: 503, headers: { "Content-Type": "text/plain" } });
        }
        return new Response("Offline", { status: 503 });
      });
    }),
  );
});
