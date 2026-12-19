const CACHE_VERSION = "kpsc-shell-v50";
const RUNTIME_CACHE = "kpsc-runtime-v49";

const PRECACHE_URLS = [
  "/",
  "/app/",
  "/exams/",
  "/account/",
  "/current-affairs/",
  "/calendar/",
  "/applications/",
  "/mistakes/",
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
  "/app-chrome.js",
  "/native-bridge.js",
  "/icon.svg",
  "/icon-192.png",
  "/icon-512.png",
  "/icon-512-maskable.png",
  "/fonts/noto-sans-malayalam-400.woff2",
  "/fonts/noto-sans-malayalam-700.woff2",
  "/data/index-shell.json",
  "/data/flashcards.json",
  "/data/cutoffs.json",
  "/data/dossiers.json",
  "/data/mains-studio.json",
  "/data/kpsc-results-feed.json",
  "/data/textbooks/index.json",
  "/data/bank/index.json",
  "/data/drills/index.json",
  "/data/exam-calendar.json",
  "/data/equivalency-orders.json",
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
  const keep = new Set([CACHE_VERSION, RUNTIME_CACHE]);
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => !keep.has(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

async function matchOfflineNavigationFallback(req, pathname) {
  const exact = await caches.match(req);
  if (exact) return exact;
  const ignoreQuery = await caches.match(req, { ignoreSearch: true });
  if (ignoreQuery) return ignoreQuery;

  const sectionFallbacks = [
    ["/lessons/", "/lessons/"],
    ["/topics/", "/lessons/"],
    ["/papers/", "/papers/"],
    ["/exams/", "/exams/"],
    ["/practice/", "/practice/"],
    ["/library/", "/library/"],
  ];
  for (const [prefix, target] of sectionFallbacks) {
    if (pathname.startsWith(prefix)) {
      const hit = await caches.match(target);
      if (hit) return hit;
    }
  }

  return (
    (await caches.match("/")) ||
    (await caches.match("/planner/")) ||
    new Response("Offline — open a cached lesson, textbook, or flashcard deck.", {
      status: 503,
      headers: { "Content-Type": "text/plain" },
    })
  );
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/") || url.pathname === "/version.json") return;

  // Cache-first for immutable-like assets: fonts, icons, bundled CSS/JS, lessons JSON, textbooks JSON, papers JSON
  const isCacheFirst =
    url.pathname.startsWith("/fonts/") ||
    url.pathname.startsWith("/_astro/") ||
    url.pathname === "/icon.svg" ||
    url.pathname === "/icon-192.png" ||
    url.pathname === "/icon-512.png" ||
    url.pathname === "/icon-512-maskable.png" ||
    url.pathname === "/og-card.png" ||
    url.pathname.startsWith("/data/lessons/") ||
    url.pathname.startsWith("/data/textbooks/") ||
    url.pathname.startsWith("/data/papers/") ||
    url.pathname === "/data/dossiers.json" ||
    url.pathname === "/data/mains-studio.json";

  if (isCacheFirst) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req)
          .then((resp) => {
            if (resp.ok) {
              const copy = resp.clone();
              caches.open(RUNTIME_CACHE).then((c) => c.put(req, copy));
            }
            return resp;
          })
          .catch(() => new Response("Offline", { status: 503 }));
      }),
    );
    return;
  }

  // Network-first for HTML navigations so newly deployed hashed /_astro/*.js & .css chunks never 404
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((resp) => {
          if (resp.ok) {
            const copy = resp.clone();
            caches.open(RUNTIME_CACHE).then((c) => c.put(req, copy));
          }
          return resp;
        })
        .catch(() => matchOfflineNavigationFallback(req, url.pathname)),
    );
    return;
  }

  // Stale-while-revalidate for JSON data (index-shell, flashcards, practice-bank lazy cached on demand)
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

      return networkPromise.then((resp) => resp || new Response("Offline", { status: 503 }));
    }),
  );
});
