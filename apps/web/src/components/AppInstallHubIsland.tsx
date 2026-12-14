import { useEffect, useState } from "preact/hooks";

interface DeferredPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

declare global {
  interface Window {
    __kpscDeferredInstallPrompt?: DeferredPromptEvent | null;
  }
}

const APP_CORE_URLS = [
  "/",
  "/app/",
  "/mistakes/",
  "/planner/",
  "/flashcards/",
  "/mocks/",
  "/papers/",
  "/drills/",
  "/lessons/",
  "/library/",
  "/icon-192.png",
  "/icon-512.png",
  "/manifest.webmanifest",
  "/fonts/noto-sans-malayalam-400.woff2",
  "/data/index-shell.json",
  "/data/flashcards.json",
  "/data/practice-bank.json",
];

export default function AppInstallHubIsland() {
  const [canPrompt, setCanPrompt] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [swStatus, setSwStatus] = useState("Checking...");
  const [cachedCount, setCachedCount] = useState<number | null>(null);
  const [storageMb, setStorageMb] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [platformHint, setPlatformHint] = useState<"android" | "ios" | "desktop">("android");

  async function refreshAppDiagnostics() {
    try {
      if ("serviceWorker" in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg?.active) setSwStatus("Active (Ready Offline)");
        else if (reg?.installing || reg?.waiting) setSwStatus("Installing / Updating...");
        else setSwStatus("Registered");
      } else {
        setSwStatus("Not supported in this browser");
      }

      if (typeof caches !== "undefined") {
        const names = await caches.keys();
        let totalEntries = 0;
        for (const name of names) {
          const c = await caches.open(name);
          const keys = await c.keys();
          totalEntries += keys.length;
        }
        setCachedCount(totalEntries);
      }

      if (navigator.storage && typeof navigator.storage.estimate === "function") {
        const est = await navigator.storage.estimate();
        if (typeof est.usage === "number") {
          setStorageMb(`${(est.usage / (1024 * 1024)).toFixed(1)} MB`);
        }
      }
    } catch {
      // Non-fatal diagnostics fallback
    }
  }

  useEffect(() => {
    setIsOnline(typeof navigator !== "undefined" ? navigator.onLine : true);
    const navAny = navigator as Navigator & { standalone?: boolean };
    const standalone =
      window.matchMedia?.("(display-mode: standalone)")?.matches ||
      Boolean(navAny.standalone);
    setIsStandalone(standalone);

    const ua = navigator.userAgent || "";
    if (/iphone|ipad|ipod/i.test(ua)) setPlatformHint("ios");
    else if (/android/i.test(ua)) setPlatformHint("android");
    else setPlatformHint("desktop");

    if (window.__kpscDeferredInstallPrompt) {
      setCanPrompt(true);
    }

    const onReady = () => setCanPrompt(true);
    const onInstalled = () => {
      setCanPrompt(false);
      setIsStandalone(true);
      setActionMsg("✅ KPSC Self-Study App installed! Launch it anytime from your Home Screen or App Drawer.");
    };
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);

    window.addEventListener("kpsc:install-ready", onReady);
    window.addEventListener("beforeinstallprompt", onReady);
    window.addEventListener("appinstalled", onInstalled);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);

    void refreshAppDiagnostics();

    return () => {
      window.removeEventListener("kpsc:install-ready", onReady);
      window.removeEventListener("beforeinstallprompt", onReady);
      window.removeEventListener("appinstalled", onInstalled);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  async function handleNativeInstall() {
    const deferred = window.__kpscDeferredInstallPrompt;
    if (!deferred) {
      setActionMsg("Use your browser menu (Chrome ⋮ → Install app, or Safari Share → Add to Home Screen).");
      return;
    }
    try {
      await deferred.prompt();
      const choice = await deferred.userChoice;
      if (choice.outcome === "accepted") {
        setCanPrompt(false);
        window.__kpscDeferredInstallPrompt = null;
        setActionMsg("📲 Installing KPSC Self-Study App onto your device...");
      } else {
        setActionMsg("Install prompt dismissed — you can tap Install again anytime.");
      }
    } catch {
      setActionMsg("Could not trigger native install dialog; use your browser's Install App menu option.");
    }
  }

  async function handleWarmAppCore() {
    if (typeof caches === "undefined") {
      setActionMsg("Cache Storage API unavailable in this browser context.");
      return;
    }
    setBusy(true);
    setActionMsg("Refreshing KPSC App core routes & fonts for instant launch...");
    try {
      if ("serviceWorker" in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        await reg?.update().catch(() => undefined);
      }
      const cache = await caches.open("kpsc-runtime-v7");
      let okCount = 0;
      for (const u of APP_CORE_URLS) {
        try {
          const resp = await fetch(u);
          if (resp.ok) {
            await cache.put(u, resp.clone());
            okCount++;
          }
        } catch {
          // Continue even on flaky mobile signal
        }
      }
      await refreshAppDiagnostics();
      setActionMsg(`✅ App Core ready: verified ${okCount}/${APP_CORE_URLS.length} core screens & data files in cache.`);
    } finally {
      setBusy(false);
    }
  }

  async function handleResetAppCache() {
    if (typeof caches === "undefined") return;
    setBusy(true);
    try {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
      await refreshAppDiagnostics();
      setActionMsg("App cache cleared cleanly. Your local study progress, streaks, and Mistake Vault in storage were NOT deleted.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      {/* Primary Install Card */}
      <article class="card" style="display:flex; flex-wrap:wrap; gap:1rem; align-items:center;">
        <img
          src="/icon-192.png"
          alt="KPSC Self-Study App Icon"
          width={96}
          height={96}
          style="border-radius:20px; border:1px solid var(--border); flex-shrink:0;"
        />
        <div style="flex:1; min-width:min(240px, 100%);">
          <div style="display:flex; flex-wrap:wrap; gap:0.4rem; margin-bottom:0.35rem;">
            <span class={`badge ${isStandalone ? "badge-ok" : "badge-accent"}`}>
              {isStandalone ? "✅ Installed Standalone App" : "Installable PWA · Zero Play Store Account Needed"}
            </span>
            <span class="badge">{isOnline ? "🟢 Online" : "🟡 Offline Ready"}</span>
          </div>
          <h2 style="margin:0.15rem 0 0.3rem;">KPSC Self-Study App (Android · iOS · Desktop)</h2>
          <p style="margin:0 0 0.7rem; font-size:0.92rem; color:var(--muted);">
            Install directly onto your home screen as a fast full-screen app (~2 MB core shell, zero ads, instant app shortcuts to Mistake Vault, Timed Mocks, Past Papers &amp; SM-2 Flashcards).
          </p>

          <div class="controls" style="margin-bottom:0;">
            {!isStandalone && (
              <button
                type="button"
                class="btn btn-primary"
                onClick={() => void handleNativeInstall()}
              >
                {canPrompt
                  ? "📲 Install KPSC Self-Study App Now"
                  : "📲 Install App / Add to Home Screen Guide"}
              </button>
            )}
            <a href="/mistakes/" class="btn">🎯 Open Mistake Vault</a>
            <a href="/mocks/" class="btn">⏱ Timed Mocks</a>
          </div>
        </div>
      </article>

      {actionMsg && (
        <div class="card" role="status" style="background:#f0fdf4; border-color:#86efac; font-weight:600; font-size:0.9rem;">
          {actionMsg}
        </div>
      )}

      {/* Platform Install Instructions */}
      <div class="grid-2">
        <article class="card" style={platformHint === "android" ? "border-left:4px solid var(--accent);" : ""}>
          <span class="badge badge-ok">Android Chrome / Brave / Edge</span>
          <h3 style="margin:0.45rem 0 0.35rem;">Install on Android Phone (WebAPK App)</h3>
          <ol style="margin:0; padding-left:1.2rem; font-size:0.9rem; color:var(--text);">
            <li>Tap <strong>Install KPSC Self-Study App Now</strong> above if shown, or tap Chrome’s <strong>⋮ menu</strong> (top-right).</li>
            <li>Select <strong>Install app</strong> (or <strong>Add to Home screen → Install</strong>).</li>
            <li>The green <strong>KPSC Study</strong> app icon appears in your launcher with long-press shortcuts to Mistakes, Mocks, Papers &amp; Cards.</li>
          </ol>
          <p lang="ml" style="margin:0.55rem 0 0; font-size:0.86rem; color:var(--muted);">
            Android ഫോണിൽ Chrome മെനു (⋮) തുറന്ന് <strong>Install app</strong> അമർത്തിയാൽ KPSC Study ആപ്പ് ഹോം സ്ക്രീനിൽ ലഭിക്കും.
          </p>
        </article>

        <article class="card" style={platformHint === "ios" ? "border-left:4px solid var(--accent);" : ""}>
          <span class="badge badge-cite">iPhone / iPad Safari &amp; Desktop</span>
          <h3 style="margin:0.45rem 0 0.35rem;">Install on iOS Safari or Laptop</h3>
          <ul style="margin:0; padding-left:1.2rem; font-size:0.9rem; color:var(--text);">
            <li><strong>iPhone / iPad (Safari):</strong> Tap the <strong>Share (□↑)</strong> button → scroll down → tap <strong>Add to Home Screen</strong>.</li>
            <li><strong>Windows / Mac (Chrome or Edge):</strong> Click the <strong>Install icon (⊕ / monitor+arrow)</strong> on the right side of the address bar.</li>
          </ul>
          <p lang="ml" style="margin:0.55rem 0 0; font-size:0.86rem; color:var(--muted);">
            iPhone Safari-യിൽ Share ബട്ടൺ വഴി <strong>Add to Home Screen</strong> തിരഞ്ഞെടുക്കാം.
          </p>
        </article>
      </div>

      {/* Live App Readiness & Diagnostics */}
      <article class="card">
        <h3 style="margin-top:0;">App Readiness, Storage &amp; Sync</h3>
        <div class="grid" style="grid-template-columns:repeat(auto-fit, minmax(170px, 1fr)); margin-bottom:0.85rem;">
          <div style="border:1px solid var(--border); border-radius:8px; padding:0.65rem;">
            <div style="font-size:0.78rem; color:var(--muted);">Service Worker</div>
            <div style="font-weight:700; font-size:0.95rem;">{swStatus}</div>
          </div>
          <div style="border:1px solid var(--border); border-radius:8px; padding:0.65rem;">
            <div style="font-size:0.78rem; color:var(--muted);">Cached App Assets</div>
            <div style="font-weight:700; font-size:0.95rem;">{cachedCount !== null ? `${cachedCount} items` : "Checking..."}</div>
          </div>
          <div style="border:1px solid var(--border); border-radius:8px; padding:0.65rem;">
            <div style="font-size:0.78rem; color:var(--muted);">Local App Footprint</div>
            <div style="font-weight:700; font-size:0.95rem;">{storageMb ?? "Lightweight"}</div>
          </div>
        </div>

        <div class="controls" style="margin-bottom:0;">
          <button
            type="button"
            class="btn btn-primary"
            disabled={busy}
            onClick={() => void handleWarmAppCore()}
          >
            {busy ? "Updating App Core..." : "🔄 Update & Preload App Core"}
          </button>
          <a href="/mistakes/#backup" class="btn">
            💾 Backup / Restore Progress JSON
          </a>
          <button
            type="button"
            class="btn"
            disabled={busy}
            onClick={() => void handleResetAppCache()}
          >
            🧹 Reset App Asset Cache
          </button>
        </div>
      </article>
    </section>
  );
}
