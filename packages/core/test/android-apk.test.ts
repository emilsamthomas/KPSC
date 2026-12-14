import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  ANDROID_PACKAGE_ID,
  compareSemver,
  formatApkSize,
  parseLatestApkRelease,
} from "../../../apps/web/src/lib/apkRelease.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../..");

test("APK release metadata helpers compare semver, format size, and extract .apk asset safely", () => {
  assert.equal(ANDROID_PACKAGE_ID, "com.emilsamthomas.kpscselfstudy");
  assert.equal(compareSemver("v1.2.0", "1.0.5"), 1);
  assert.equal(compareSemver("1.0.0", "v1.0.0"), 0);
  assert.equal(compareSemver("1.0.0", "1.1.0"), -1);

  assert.equal(formatApkSize(5_452_595), "5.2 MB");
  assert.equal(formatApkSize(0), "~5 MB");

  const parsed = parseLatestApkRelease({
    tag_name: "v1.2.0",
    html_url: "https://github.com/emilsamthomas/KPSC/releases/tag/v1.2.0",
    published_at: "2026-12-14T10:00:00Z",
    draft: false,
    assets: [
      {
        name: "KPSC-Self-Study-v1.2.0.apk.sha256",
        browser_download_url: "https://github.com/emilsamthomas/KPSC/releases/download/v1.2.0/KPSC-Self-Study-v1.2.0.apk.sha256",
        size: 92,
      },
      {
        name: "KPSC-Self-Study-v1.2.0.apk",
        browser_download_url: "https://github.com/emilsamthomas/KPSC/releases/download/v1.2.0/KPSC-Self-Study-v1.2.0.apk",
        size: 5_242_880,
      },
    ],
  });

  assert.ok(parsed);
  assert.equal(parsed.version, "1.2.0");
  assert.equal(parsed.apkName, "KPSC-Self-Study-v1.2.0.apk");
  assert.equal(parsed.sizeBytes, 5_242_880);
  assert.equal(parseLatestApkRelease({ tag_name: "v1.0.0", draft: true, assets: [] }), null);
  assert.equal(parseLatestApkRelease({ tag_name: "v1.0.0", assets: [] }), null);
});

test("Capacitor Android workspace, signing config, mipmaps, native-bridge, CI workflow & firebase no-cache SW", async () => {
  const androidRoot = path.join(repoRoot, "apps", "android");
  const capCfg = JSON.parse(await readFile(path.join(androidRoot, "capacitor.config.json"), "utf8")) as {
    appId: string;
    appName: string;
    server: { url: string; errorPath: string };
  };
  assert.equal(capCfg.appId, "com.emilsamthomas.kpscselfstudy");
  assert.equal(capCfg.appName, "KPSC Self-Study");
  assert.ok(capCfg.server.url.startsWith("https://kpsc-self-study.web.app"));
  assert.equal(capCfg.server.errorPath, "error.html");

  const errorHtml = await readFile(path.join(androidRoot, "web-fallback", "error.html"), "utf8");
  assert.ok(errorHtml.includes("Retry Connection"));

  const varsGradle = await readFile(path.join(androidRoot, "android", "variables.gradle"), "utf8");
  assert.ok(varsGradle.includes("minSdkVersion = 24"));

  const appGradle = await readFile(path.join(androidRoot, "android", "app", "build.gradle"), "utf8");
  assert.ok(appGradle.includes("ANDROID_KEYSTORE_PATH"));
  assert.ok(appGradle.includes("versionCode"));
  assert.ok(appGradle.includes("versionName"));

  // Branded launcher PNG icons generated in res/mipmap-xxxhdpi
  for (const fname of ["ic_launcher.png", "ic_launcher_round.png", "ic_launcher_foreground.png"]) {
    const p = path.join(androidRoot, "android", "app", "src", "main", "res", "mipmap-xxxhdpi", fname);
    const bytes = await readFile(p);
    assert.equal(bytes[0], 0x89);
    assert.equal(bytes[1], 0x50);
    assert.equal(bytes[2], 0x4e);
    assert.equal(bytes[3], 0x47);
  }

  // GitHub Actions release workflow
  const wf = await readFile(path.join(repoRoot, ".github", "workflows", "android-apk.yml"), "utf8");
  assert.ok(wf.includes("ANDROID_KEYSTORE_BASE64"));
  assert.ok(wf.includes("assembleRelease"));
  assert.ok(wf.includes("softprops/action-gh-release"));

  // Native bridge + firebase no-cache rule + built /app page
  const bridge = await readFile(path.join(repoRoot, "apps", "web", "public", "native-bridge.js"), "utf8");
  assert.ok(bridge.includes("isNativePlatform"));
  assert.ok(bridge.includes("backButton"));
  assert.ok(bridge.includes("api.github.com/repos/emilsamthomas/KPSC/releases/latest"));

  const fb = JSON.parse(await readFile(path.join(repoRoot, "firebase.json"), "utf8")) as {
    hosting: { headers: Array<{ source: string; headers: Array<{ key: string; value: string }> }> };
  };
  assert.ok(
    fb.hosting.headers.some(
      (h) => h.source === "/sw.js" && h.headers.some((x) => x.key === "Cache-Control" && x.value.includes("no-cache")),
    ),
  );

  const appHtmlPath = path.join(repoRoot, "apps", "web", "dist", "app", "index.html");
  const appStat = await stat(appHtmlPath);
  assert.ok(appStat.size > 1000 && appStat.size < 120 * 1024);
  const appHtml = await readFile(appHtmlPath, "utf8");
  assert.ok(appHtml.includes("Android APK") && appHtml.includes("native-bridge.js"));
});
