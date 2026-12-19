(function () {
  var cap = window.Capacitor;
  var isNative = Boolean(cap && typeof cap.isNativePlatform === "function" && cap.isNativePlatform());
  if (!isNative) {
    return;
  }

  document.documentElement.classList.add("is-native-app");
  try {
    sessionStorage.setItem("kpsc_apk_shell", "1");
  } catch (_) {}

  var plugins = cap.Plugins || {};
  var LATEST_API = "https://api.github.com/repos/emilsamthomas/KPSC/releases/latest";
  var BUILD_KEY = "kpsc_web_build_id";
  var SNOOZE_KEY = "kpsc_apk_snooze_until";
  var SNOOZE_MS = 10 * 60 * 1000;
  var LAST_CHECK_KEY = "kpsc_apk_last_check_v1";
  var CHECK_TTL_MS = 6 * 60 * 60 * 1000;
  var pendingPermissionResume = null;

  function readCachedApkCheck() {
    try {
      var raw = localStorage.getItem(LAST_CHECK_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (!parsed || typeof parsed.checkedAt !== "number") return null;
      return parsed;
    } catch (_) {
      return null;
    }
  }

  function writeCachedApkCheck(entry) {
    try {
      localStorage.setItem(LAST_CHECK_KEY, JSON.stringify(entry));
    } catch (_) {}
  }

  function isReloadBlockedByUserActivity() {
    if (document.querySelector('[data-mock-running="true"]')) return true;
    if (/^\/mocks\/?$/i.test(window.location.pathname)) return true;
    try {
      if (window.speechSynthesis && (window.speechSynthesis.speaking || window.speechSynthesis.pending)) {
        return true;
      }
    } catch (_) {}
    var active = document.activeElement;
    if (active) {
      var tag = String(active.tagName || "").toUpperCase();
      if (tag === "TEXTAREA" || active.isContentEditable) return true;
      if (tag === "INPUT" && !/^(button|submit|reset|checkbox|radio)$/i.test(String(active.type || ""))) {
        return true;
      }
    }
    return false;
  }

  function cmpSemver(a, b) {
    var pa = String(a || "").replace(/^v/i, "").split(/[^0-9]+/).filter(Boolean);
    var pb = String(b || "").replace(/^v/i, "").split(/[^0-9]+/).filter(Boolean);
    var len = Math.max(pa.length, pb.length, 3);
    for (var i = 0; i < len; i++) {
      var na = parseInt(pa[i] || "0", 10) || 0;
      var nb = parseInt(pb[i] || "0", 10) || 0;
      if (na > nb) return 1;
      if (na < nb) return -1;
    }
    return 0;
  }

  function fmtSize(bytes) {
    if (!bytes || bytes <= 0) return "~5 MB";
    return (bytes / (1024 * 1024)).toFixed(1) + " MB";
  }

  function showExitToast(msg) {
    var existing = document.getElementById("kpsc-native-toast");
    if (existing) existing.remove();
    var el = document.createElement("div");
    el.id = "kpsc-native-toast";
    el.textContent = msg;
    el.style.cssText =
      "position:fixed;bottom:4.75rem;left:50%;transform:translateX(-50%);background:#0f172a;color:#fff;padding:0.55rem 0.95rem;border-radius:999px;font-size:0.84rem;font-weight:600;z-index:9999;box-shadow:0 6px 20px rgba(0,0,0,0.28);max-width:90vw;text-align:center;";
    document.body.appendChild(el);
    setTimeout(function () {
      if (el && el.parentNode) el.parentNode.removeChild(el);
    }, 1900);
  }

  function showApkUpdateModal(latestTag, apkUrl, sizeBytes, sha256Url) {
    if (document.getElementById("kpsc-apk-update-modal")) return;
    var backdrop = document.createElement("div");
    backdrop.id = "kpsc-apk-update-modal";
    backdrop.setAttribute("role", "dialog");
    backdrop.setAttribute("aria-modal", "true");
    backdrop.style.cssText =
      "position:fixed;inset:0;background:rgba(15,23,42,0.62);z-index:9998;display:flex;align-items:center;justify-content:center;padding:1rem;";

    var card = document.createElement("div");
    card.style.cssText =
      "width:100%;max-width:390px;background:var(--surface,#fff);color:var(--text,#0f172a);border:1px solid var(--border,#cbd5e1);border-top:5px solid #0f5132;border-radius:14px;padding:1.15rem;box-shadow:0 18px 40px rgba(0,0,0,0.3);";

    var badge = document.createElement("div");
    badge.textContent = "🆕 App Update Available";
    badge.style.cssText =
      "display:inline-block;background:var(--accent-soft,#d1fae5);color:var(--badge-accent-fg,#064e3b);border:1px solid var(--ok-border,#86efac);border-radius:999px;font-size:0.74rem;font-weight:700;padding:0.15rem 0.55rem;margin-bottom:0.45rem;";
    card.appendChild(badge);

    var title = document.createElement("h2");
    title.textContent = "KPSC Self-Study " + latestTag;
    title.style.cssText = "margin:0.1rem 0 0.35rem;font-size:1.12rem;";
    card.appendChild(title);

    var desc = document.createElement("p");
    desc.textContent =
      "A newer signed Android APK (" +
      fmtSize(sizeBytes) +
      ") is ready. Your streaks, Mistake Vault, and bookmarks stay intact.";
    desc.style.cssText = "margin:0 0 0.75rem;font-size:0.88rem;color:var(--muted,#475569);line-height:1.45;";
    card.appendChild(desc);

    var progWrap = document.createElement("div");
    progWrap.style.cssText = "display:none;margin-bottom:0.75rem;";
    var progTrack = document.createElement("div");
    progTrack.style.cssText = "height:8px;background:var(--surface-alt,#e2e8f0);border-radius:999px;overflow:hidden;";
    var progFill = document.createElement("div");
    progFill.style.cssText = "height:100%;width:0%;background:#0f5132;transition:width 0.15s ease;";
    progTrack.appendChild(progFill);
    var progText = document.createElement("div");
    progText.style.cssText = "font-size:0.8rem;font-weight:600;margin-top:0.35rem;color:var(--accent-dark,#0f5132);";
    progWrap.appendChild(progTrack);
    progWrap.appendChild(progText);
    card.appendChild(progWrap);

    var row = document.createElement("div");
    row.style.cssText = "display:flex;gap:0.5rem;flex-wrap:wrap;";

    var updateBtn = document.createElement("button");
    updateBtn.type = "button";
    updateBtn.textContent = "⬇ Update Now";
    updateBtn.style.cssText =
      "flex:1;min-height:44px;background:#0f5132;color:#fff;border:none;border-radius:10px;font-weight:700;font-size:0.94rem;cursor:pointer;padding:0.5rem 0.9rem;";

    var laterBtn = document.createElement("button");
    laterBtn.type = "button";
    laterBtn.setAttribute("data-apk-later", "true");
    laterBtn.textContent = "Later";
    laterBtn.style.cssText =
      "min-height:44px;background:var(--surface-alt,#f1f5f9);color:var(--text,#0f172a);border:1px solid var(--border,#cbd5e1);border-radius:10px;font-weight:600;font-size:0.9rem;cursor:pointer;padding:0.5rem 0.9rem;";

    var progHandle = null;
    function cleanupProgListener() {
      if (progHandle && typeof progHandle.remove === "function") {
        try { void progHandle.remove(); } catch (_) {}
      }
      progHandle = null;
    }

    laterBtn.onclick = function () {
      cleanupProgListener();
      pendingPermissionResume = null;
      try {
        sessionStorage.setItem(SNOOZE_KEY, String(Date.now() + SNOOZE_MS));
      } catch (_) {}
      backdrop.remove();
    };

    var runNativeUpdate = async function () {
      var updater = plugins.ApkUpdater;
      if (updater && typeof updater.downloadAndInstall === "function" && sha256Url) {
        pendingPermissionResume = null;
        updateBtn.disabled = true;
        updateBtn.textContent = "Preparing Update...";
        progWrap.style.display = "block";
        progText.textContent = "Connecting to GitHub Releases...";
        try {
          if (typeof updater.addListener === "function" && !progHandle) {
            progHandle = await updater.addListener("downloadProgress", function (ev) {
              var pct = ev && typeof ev.percent === "number" ? ev.percent : -1;
              if (pct >= 0) {
                progFill.style.width = pct + "%";
                progText.textContent = "Downloading " + latestTag + "… " + pct + "%";
              } else {
                var dlBytes = ev && typeof ev.downloadedBytes === "number" ? ev.downloadedBytes : 0;
                progFill.style.width = "65%";
                progText.textContent = "Downloading " + latestTag + "… " + fmtSize(dlBytes);
              }
            });
          }
          var res = await updater.downloadAndInstall({ url: apkUrl, sha256Url: sha256Url });
          if (res && res.status === "permission_required") {
            cleanupProgListener();
            updateBtn.disabled = false;
            updateBtn.textContent = "⬇ Retry Install Now";
            progText.textContent = "Enable 'Allow from this source' in Settings, then return here to resume automatically.";
            pendingPermissionResume = function () {
              if (document.getElementById("kpsc-apk-update-modal")) {
                void runNativeUpdate();
              }
            };
            return;
          }
          cleanupProgListener();
          pendingPermissionResume = null;
          progFill.style.width = "100%";
          progText.textContent = "Opening Android package installer...";
          setTimeout(function () {
            if (backdrop && backdrop.parentNode) backdrop.remove();
          }, 2000);
        } catch (err) {
          cleanupProgListener();
          pendingPermissionResume = null;
          updateBtn.disabled = false;
          updateBtn.textContent = "⬇ Download APK in Browser";
          progText.textContent = "Direct download fallback ready (" + (err && err.message ? err.message : "tap to open") + ").";
          updateBtn.onclick = function () {
            backdrop.remove();
            window.location.href = apkUrl;
          };
        }
      } else {
        backdrop.remove();
        window.location.href = apkUrl;
      }
    };

    updateBtn.onclick = runNativeUpdate;

    row.appendChild(updateBtn);
    row.appendChild(laterBtn);
    card.appendChild(row);
    backdrop.appendChild(card);
    document.body.appendChild(backdrop);
  }

  async function checkWebFreshness() {
    try {
      if ("serviceWorker" in navigator) {
        var reg = await navigator.serviceWorker.getRegistration();
        if (reg) void reg.update().catch(function () {});
      }
      var res = await fetch("/version.json?t=" + Date.now(), { cache: "no-store" });
      if (!res.ok) return;
      var meta = await res.json();
      var bid = meta && meta.build_id ? String(meta.build_id) : "";
      if (!bid) return;
      var prev = sessionStorage.getItem(BUILD_KEY);
      if (!prev) {
        sessionStorage.setItem(BUILD_KEY, bid);
        return;
      }
      if (prev !== bid) {
        if (isReloadBlockedByUserActivity()) {
          return;
        }
        sessionStorage.setItem(BUILD_KEY, bid);
        window.location.reload();
      }
    } catch (_) {}
  }

  async function checkApkUpdate(force) {
    try {
      if (!force) {
        var snoozeUntil = Number(sessionStorage.getItem(SNOOZE_KEY) || "0");
        if (snoozeUntil > Date.now()) {
          return { checked: false, snoozed: true };
        }
      }

      var installedVersion = "1.0.0";
      if (plugins.App && typeof plugins.App.getInfo === "function") {
        var info = await plugins.App.getInfo();
        if (info && info.version) installedVersion = info.version;
      }

      if (!force) {
        var cached = readCachedApkCheck();
        if (cached && Date.now() - cached.checkedAt < CHECK_TTL_MS) {
          var cachedUpdate = Boolean(
            cached.apkUrl && cached.latestTag && cmpSemver(cached.latestTag, installedVersion) > 0,
          );
          if (cachedUpdate) {
            showApkUpdateModal(
              cached.latestTag,
              cached.apkUrl,
              cached.sizeBytes || 0,
              cached.sha256Url || "",
            );
          }
          return {
            checked: true,
            cached: true,
            installedVersion: installedVersion,
            latestTag: cached.latestTag || "",
            apkUrl: cached.apkUrl || "",
            updateAvailable: cachedUpdate,
          };
        }
      }

      var res = await fetch(LATEST_API, {
        cache: "no-store",
        headers: { Accept: "application/vnd.github+json" },
      });
      if (!res.ok) return { checked: false, status: res.status };
      var rel = await res.json();
      var assets = Array.isArray(rel && rel.assets) ? rel.assets : [];
      var apk = null;
      var shaAsset = null;
      for (var i = 0; i < assets.length; i++) {
        var name = assets[i] && typeof assets[i].name === "string" ? assets[i].name : "";
        if (!apk && /\.apk$/i.test(name)) {
          apk = assets[i];
        } else if (!shaAsset && /\.apk\.sha256$/i.test(name)) {
          shaAsset = assets[i];
        }
      }
      var tag = rel && rel.tag_name ? String(rel.tag_name) : "";
      var apkUrl = apk ? apk.browser_download_url : "";
      var sizeBytes = apk ? apk.size || 0 : 0;
      var sha256Url = shaAsset ? shaAsset.browser_download_url : "";
      writeCachedApkCheck({
        checkedAt: Date.now(),
        latestTag: tag,
        apkUrl: apkUrl,
        sizeBytes: sizeBytes,
        sha256Url: sha256Url,
      });

      var updateAvailable = Boolean(apkUrl && tag && cmpSemver(tag, installedVersion) > 0);
      if (updateAvailable) {
        showApkUpdateModal(tag, apkUrl, sizeBytes, sha256Url);
      }
      return {
        checked: true,
        installedVersion: installedVersion,
        latestTag: tag,
        apkUrl: apkUrl,
        updateAvailable: updateAvailable,
      };
    } catch (_) {
      return { checked: false };
    }
  }

  window.__kpscCheckApkUpdate = checkApkUpdate;

  if (plugins.StatusBar) {
    try {
      plugins.StatusBar.setBackgroundColor({ color: "#0f5132" });
      plugins.StatusBar.setStyle({ style: "DARK" });
    } catch (_) {}
  }

  if (plugins.SplashScreen && typeof plugins.SplashScreen.hide === "function") {
    try {
      plugins.SplashScreen.hide();
    } catch (_) {}
  }

  var lastBackMs = 0;
  var lastMockBackMs = 0;
  if (plugins.App && typeof plugins.App.addListener === "function") {
    plugins.App.addListener("backButton", function (evt) {
      var searchBackdrop = document.querySelector(".search-backdrop");
      if (searchBackdrop) {
        window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        if (document.querySelector(".search-backdrop")) {
          var escBtn = searchBackdrop.querySelector("button");
          if (escBtn) escBtn.click();
        }
        return;
      }
      var pop = document.getElementById("kpsc-display-pop");
      if (pop) {
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        if (document.getElementById("kpsc-display-pop")) {
          pop.remove();
        }
        return;
      }
      var sheet = document.querySelector(".apk-sheet-backdrop");
      if (sheet) {
        sheet.remove();
        return;
      }
      var modal = document.getElementById("kpsc-apk-update-modal");
      if (modal) {
        var later = modal.querySelector('[data-apk-later="true"]');
        if (later) {
          later.click();
        } else {
          pendingPermissionResume = null;
          modal.remove();
        }
        return;
      }
      var activeMock = document.querySelector('[data-mock-running="true"]');
      if (activeMock) {
        var mockNow = Date.now();
        if (mockNow - lastMockBackMs >= 2000) {
          lastMockBackMs = mockNow;
          showExitToast("Press Back again to leave mock — your answers are saved");
          return;
        }
        lastMockBackMs = 0;
      }
      var canGoBack = evt && evt.canGoBack;
      var atHome = window.location.pathname === "/" || window.location.pathname === "/index.html";
      if (canGoBack && !atHome && window.history.length > 1) {
        window.history.back();
        return;
      }
      var now = Date.now();
      if (now - lastBackMs < 2000) {
        plugins.App.exitApp();
      } else {
        lastBackMs = now;
        showExitToast("Press Back again to exit KPSC Self-Study");
      }
    });

    plugins.App.addListener("appStateChange", function (state) {
      if (state && state.isActive) {
        if (
          pendingPermissionResume &&
          plugins.ApkUpdater &&
          typeof plugins.ApkUpdater.canInstallPackages === "function"
        ) {
          var resumeFn = pendingPermissionResume;
          void plugins.ApkUpdater.canInstallPackages()
            .then(function (perm) {
              if (perm && perm.allowed && pendingPermissionResume === resumeFn) {
                resumeFn();
              }
            })
            .catch(function () {});
        }
        void checkWebFreshness();
        void checkApkUpdate(false);
      }
    });
  }

  setTimeout(function () {
    void checkWebFreshness();
    void checkApkUpdate(false);
  }, 600);
})();
