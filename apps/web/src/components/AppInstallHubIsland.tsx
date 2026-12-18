import { useEffect, useState } from "preact/hooks";
import {
  ANDROID_PACKAGE_ID,
  compareSemver,
  formatApkSize,
  GITHUB_LATEST_RELEASE_API,
  GITHUB_RELEASES_PAGE,
  parseLatestApkRelease,
  type ApkReleaseInfo,
} from "../lib/apkRelease.ts";

interface DeferredPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

interface NativeCapacitorBridge {
  isNativePlatform?: () => boolean;
  Plugins?: {
    App?: {
      getInfo?: () => Promise<{ version?: string; build?: string }>;
    };
  };
}

declare global {
  interface Window {
    __kpscDeferredInstallPrompt?: DeferredPromptEvent | null;
    Capacitor?: NativeCapacitorBridge;
    __kpscCheckApkUpdate?: (force: boolean) => Promise<{
      checked: boolean;
      installedVersion?: string;
      latestTag?: string;
      apkUrl?: string;
      updateAvailable?: boolean;
    }>;
  }
}

const APP_CORE_URLS = [
  "/",
  "/app/",
  "/account/",
  "/calendar/",
  "/current-affairs/",
  "/mains/",
  "/dossiers/",
  "/mistakes/",
  "/planner/",
  "/flashcards/",
  "/mocks/",
  "/papers/",
  "/drills/",
  "/lessons/",
  "/library/",
  "/native-bridge.js",
  "/icon-192.png",
  "/icon-512.png",
  "/manifest.webmanifest",
  "/fonts/noto-sans-malayalam-400.woff2",
  "/data/index-shell.json",
  "/data/flashcards.json",
  "/data/practice-bank.json",
  "/data/mains-studio.json",
  "/data/dossiers.json",
];

interface AppInstallHubProps {
  papersCount?: number;
  textbooksCount?: number;
}

export default function AppInstallHubIsland({ papersCount = 167, textbooksCount = 84 }: AppInstallHubProps) {
  const [canPrompt, setCanPrompt] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);
  const [isNativeAndroid, setIsNativeAndroid] = useState(false);
  const [nativeVersion, setNativeVersion] = useState<string>("1.0.0");
  const [apkRelease, setApkRelease] = useState<ApkReleaseInfo | null>(null);
  const [apkFetchDone, setApkFetchDone] = useState(false);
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

    const cap = window.Capacitor;
    const nativeApp = Boolean(cap && typeof cap.isNativePlatform === "function" && cap.isNativePlatform());
    setIsNativeAndroid(nativeApp);
    if (nativeApp && cap?.Plugins?.App?.getInfo) {
      void cap.Plugins.App.getInfo()
        .then((info) => {
          if (info?.version) setNativeVersion(info.version);
        })
        .catch(() => undefined);
    }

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

    void fetch(GITHUB_LATEST_RELEASE_API, {
      headers: { Accept: "application/vnd.github+json" },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        setApkRelease(parseLatestApkRelease(json));
      })
      .catch(() => null)
      .finally(() => setApkFetchDone(true));

    void refreshAppDiagnostics();

    return () => {
      window.removeEventListener("kpsc:install-ready", onReady);
      window.removeEventListener("beforeinstallprompt", onReady);
      window.removeEventListener("appinstalled", onInstalled);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  async function handleCheckApkUpdate() {
    setBusy(true);
    try {
      if (window.__kpscCheckApkUpdate) {
        const res = await window.__kpscCheckApkUpdate(true);
        if (res?.updateAvailable && res.latestTag) {
          setActionMsg(`🆕 Update found: KPSC Self-Study ${res.latestTag}. Tap "Download Official Android APK" above to install.`);
        } else if (res?.checked) {
          setActionMsg(`✅ You are running the latest Android APK (v${res.installedVersion || nativeVersion}).`);
        } else {
          setActionMsg("Could not reach GitHub Releases right now. Please retry when online.");
        }
      } else {
        const resp = await fetch(GITHUB_LATEST_RELEASE_API, {
          headers: { Accept: "application/vnd.github+json" },
        }).catch(() => null);
        const rel = resp && resp.ok ? parseLatestApkRelease(await resp.json()) : null;
        if (rel) {
          setApkRelease(rel);
          const newer = isNativeAndroid && compareSemver(rel.tag, nativeVersion) > 0;
          setActionMsg(
            newer
              ? `🆕 Update found: ${rel.tag} (${formatApkSize(rel.sizeBytes)}).`
              : `Latest published release on GitHub: ${rel.tag} (${formatApkSize(rel.sizeBytes)}).`,
          );
        } else {
          setActionMsg("Check the GitHub Releases page for the newest signed Android APK build.");
        }
      }
    } finally {
      setBusy(false);
    }
  }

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
      const cache = await caches.open("kpsc-runtime-v9");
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

  const primaryApkHref = apkRelease?.apkUrl || GITHUB_RELEASES_PAGE;
  const apkBadgeText = apkRelease
    ? `Signed APK ${apkRelease.tag} · ${formatApkSize(apkRelease.sizeBytes)}`
    : apkFetchDone
      ? "Direct Android APK (GitHub Releases) · Android 7.0+"
      : "Checking Latest Android APK Release...";

  return (
    <section>
      {/* Primary CTA: Official Android APK Download */}
      <article class="card" style="display:flex; flex-wrap:wrap; gap:1rem; align-items:center; border-left:5px solid var(--accent);">
        <img
          src="/icon-192.png"
          alt="KPSC Self-Study App Icon"
          width={96}
          height={96}
          style="border-radius:20px; border:1px solid var(--border); flex-shrink:0;"
        />
        <div style="flex:1; min-width:min(240px, 100%);">
          <div style="display:flex; flex-wrap:wrap; gap:0.4rem; margin-bottom:0.35rem;">
            <span class={`badge ${isNativeAndroid ? "badge-ok" : "badge-accent"}`}>
              {isNativeAndroid
                ? `✅ Running Native Android App (v${nativeVersion})`
                : apkBadgeText}
            </span>
            <span class="badge">{isOnline ? "🟢 Online" : "🟡 Offline Ready"}</span>
            <span class="badge">Package: {ANDROID_PACKAGE_ID}</span>
          </div>

          <h2 style="margin:0.15rem 0 0.3rem;">Download KPSC Self-Study Android App (Direct APK)</h2>
          <p style="margin:0 0 0.7rem; font-size:0.92rem; color:var(--muted);">
            Official signed Capacitor Android app (~5 MB, Android 7.0+) — includes native hardware Back navigation, emerald full-screen experience, built-in auto-update alerts, and instant live sync for {papersCount} past papers, {textbooksCount} SCERT/NCERT books, Daily CA, and Mistake Vault. Zero Play Store account or ads.
          </p>

          <div class="controls" style="margin-bottom:0;">
            <a
              href={primaryApkHref}
              target="_blank"
              rel="noopener noreferrer"
              class="btn btn-primary"
            >
              {apkRelease
                ? `⬇ Download Official Android APK (${apkRelease.tag} · ${formatApkSize(apkRelease.sizeBytes)})`
                : "⬇ Get Official Android APK on GitHub Releases ↗"}
            </a>

            <button
              type="button"
              class="btn"
              disabled={busy}
              onClick={() => void handleCheckApkUpdate()}
            >
              🔄 Check for APK Updates
            </button>

            <a href="/mistakes/" class="btn">🎯 Mistake Vault</a>
          </div>
        </div>
      </article>

      {actionMsg && (
        <div class="card" role="status" style="background:var(--surface-tint-ok); border-color:var(--ok-border); color:var(--ok-text); font-weight:600; font-size:0.9rem;">
          {actionMsg}
        </div>
      )}

      {/* Install Steps: Direct APK on Android + iOS/Desktop PWA */}
      <div class="grid-2">
        <article class="card" style={platformHint === "android" ? "border-left:4px solid var(--accent);" : ""}>
          <span class="badge badge-ok">Android Phones (Android 7.0+)</span>
          <h3 style="margin:0.45rem 0 0.35rem;">How to Install the Direct APK (3 Steps)</h3>
          <ol style="margin:0; padding-left:1.2rem; font-size:0.9rem; color:var(--text);">
            <li>Tap <strong>Download Official Android APK</strong> above to download the signed <code>.apk</code> (~5 MB).</li>
            <li>Open the downloaded file from your notification bar and, if prompted once, tap <strong>Settings → Allow from this source</strong> (Chrome).</li>
            <li>Tap <strong>Install</strong>. Future updates from GitHub Releases upgrade smoothly in place without wiping your streaks or Mistake Vault.</li>
          </ol>
          <p lang="ml" style="margin:0.55rem 0 0; font-size:0.86rem; color:var(--muted);">
            മുകളിലുള്ള <strong>Download Official Android APK</strong> ബട്ടൺ അമർത്തി <code>.apk</code> ഫയൽ ഡൗൺലോഡ് ചെയ്ത് നേരിട്ട് ഇൻസ്റ്റാൾ ചെയ്യാം (പരസ്യങ്ങളില്ല, പൂർണ്ണമായും സൗജന്യം).
          </p>
        </article>

        <article class="card" style={platformHint !== "android" ? "border-left:4px solid var(--accent);" : ""}>
          <span class="badge badge-cite">iPhone / iPad Safari &amp; Desktop (PWA)</span>
          <h3 style="margin:0.45rem 0 0.35rem;">Add to Home Screen (iOS &amp; Laptop)</h3>
          <ul style="margin:0 0 0.65rem; padding-left:1.2rem; font-size:0.9rem; color:var(--text);">
            <li><strong>iPhone / iPad (Safari):</strong> Tap <strong>Share (□↑)</strong> → scroll down → tap <strong>Add to Home Screen</strong>.</li>
            <li><strong>Windows / Mac (Chrome or Edge):</strong> Click the <strong>Install icon</strong> in the address bar or the button below.</li>
          </ul>
          {!isStandalone && !isNativeAndroid && (
            <button
              type="button"
              class="btn"
              onClick={() => void handleNativeInstall()}
            >
              {canPrompt ? "📲 Install Web App on This Device" : "📲 Show Web App Install Tip"}
            </button>
          )}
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
