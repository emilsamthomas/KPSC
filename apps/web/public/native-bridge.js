(function () {
  var cap = window.Capacitor;
  if (!cap || typeof cap.isNativePlatform !== "function" || !cap.isNativePlatform()) {
    return;
  }

  var plugins = cap.Plugins || {};
  var LATEST_API = "https://api.github.com/repos/emilsamthomas/KPSC/releases/latest";
  var CHECK_KEY = "kpsc_apk_update_check_v1";
  var CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;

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

  function renderUpdateBanner(latestTag, apkUrl) {
    if (document.getElementById("kpsc-apk-update-banner")) return;
    var bar = document.createElement("div");
    bar.id = "kpsc-apk-update-banner";
    bar.style.cssText =
      "background:#ecfdf5;border-bottom:2px solid #0f5132;color:#064e3b;padding:0.55rem 1rem;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:0.5rem;font-size:0.88rem;font-weight:600;";

    var text = document.createElement("span");
    text.textContent = "New KPSC Self-Study Android APK " + latestTag + " is available.";
    bar.appendChild(text);

    var actions = document.createElement("span");
    actions.style.cssText = "display:inline-flex;gap:0.45rem;align-items:center;";

    var link = document.createElement("a");
    link.href = apkUrl;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = "Download Update";
    link.style.cssText =
      "background:#0f5132;color:#fff;padding:0.28rem 0.65rem;border-radius:6px;text-decoration:none;font-size:0.82rem;font-weight:700;";
    actions.appendChild(link);

    var dismiss = document.createElement("button");
    dismiss.type = "button";
    dismiss.textContent = "Later";
    dismiss.style.cssText =
      "background:#fff;border:1px solid #a7f3d0;color:#065f46;padding:0.25rem 0.55rem;border-radius:6px;font-size:0.8rem;cursor:pointer;";
    dismiss.onclick = function () {
      bar.remove();
    };
    actions.appendChild(dismiss);

    bar.appendChild(actions);
    document.body.insertBefore(bar, document.body.firstChild);
  }

  async function checkApkUpdate(force) {
    try {
      if (!force) {
        var rawCache = localStorage.getItem(CHECK_KEY);
        if (rawCache) {
          var parsed = JSON.parse(rawCache);
          if (parsed && parsed.ts && Date.now() - parsed.ts < CHECK_INTERVAL_MS) {
            if (parsed.updateAvailable && parsed.latestTag && parsed.apkUrl) {
              renderUpdateBanner(parsed.latestTag, parsed.apkUrl);
            }
            return { checked: false, cached: parsed };
          }
        }
      }

      var installedVersion = "1.0.0";
      if (plugins.App && typeof plugins.App.getInfo === "function") {
        var info = await plugins.App.getInfo();
        if (info && info.version) installedVersion = info.version;
      }

      var res = await fetch(LATEST_API, { headers: { Accept: "application/vnd.github+json" } });
      if (!res.ok) return { checked: false, status: res.status };
      var rel = await res.json();
      var assets = Array.isArray(rel && rel.assets) ? rel.assets : [];
      var apk = null;
      for (var i = 0; i < assets.length; i++) {
        if (assets[i] && typeof assets[i].name === "string" && /\.apk$/i.test(assets[i].name)) {
          apk = assets[i];
          break;
        }
      }
      var tag = rel && rel.tag_name ? String(rel.tag_name) : "";
      var updateAvailable = Boolean(apk && tag && cmpSemver(tag, installedVersion) > 0);
      localStorage.setItem(
        CHECK_KEY,
        JSON.stringify({
          ts: Date.now(),
          installedVersion: installedVersion,
          latestTag: tag,
          apkUrl: apk ? apk.browser_download_url : "",
          updateAvailable: updateAvailable,
        }),
      );
      if (updateAvailable && apk) {
        renderUpdateBanner(tag, apk.browser_download_url);
      }
      return {
        checked: true,
        installedVersion: installedVersion,
        latestTag: tag,
        apkUrl: apk ? apk.browser_download_url : "",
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
  if (plugins.App && typeof plugins.App.addListener === "function") {
    plugins.App.addListener("backButton", function (evt) {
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
  }

  setTimeout(function () {
    void checkApkUpdate(false);
  }, 1500);
})();
