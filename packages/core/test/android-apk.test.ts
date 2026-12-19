import assert from "node:assert/strict";
import { readdir, readFile, stat } from "node:fs/promises";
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
  assert.ok(errorHtml.includes("prefers-color-scheme: dark"));
  assert.ok(errorHtml.includes('addEventListener("online"'));
  assert.ok(errorHtml.includes("history.back"));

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
  assert.ok(wf.includes("testDebugUnitTest"));
  assert.ok(wf.includes("connectedDebugAndroidTest"));
  assert.ok(wf.includes("reactivecircus/android-emulator-runner@v2"));
  assert.ok(wf.includes("needs: android-tests"));

  // Native bridge + firebase no-cache rule + built /app & /index pages
  const bridge = await readFile(path.join(repoRoot, "apps", "web", "public", "native-bridge.js"), "utf8");
  assert.ok(bridge.includes("isNativePlatform"));
  assert.ok(bridge.includes("backButton"));
  assert.ok(bridge.includes("appStateChange"));
  assert.ok(bridge.includes("/version.json"));
  assert.ok(bridge.includes("ApkUpdater"));
  assert.ok(bridge.includes("api.github.com/repos/emilsamthomas/KPSC/releases/latest"));
  assert.ok(bridge.includes("kpsc_apk_last_check_v1") && bridge.includes("6 * 60 * 60 * 1000"));
  assert.ok(bridge.includes(".search-backdrop") && bridge.includes("Press Back again to leave mock"));
  assert.ok(bridge.includes("speechSynthesis") && bridge.includes("TEXTAREA"));

  // Native Java ApkUpdaterPlugin, FileExportPlugin & MainActivity registration
  const updaterJava = await readFile(
    path.join(androidRoot, "android", "app", "src", "main", "java", "com", "emilsamthomas", "kpscselfstudy", "ApkUpdaterPlugin.java"),
    "utf8",
  );
  assert.ok(updaterJava.includes('@CapacitorPlugin(name = "ApkUpdater")'));
  assert.ok(updaterJava.includes("https://github.com/emilsamthomas/KPSC/releases/download/"));
  assert.ok(updaterJava.includes("FileProvider"));
  assert.ok(updaterJava.includes("downloadAndInstall"));
  assert.ok(updaterJava.includes("MessageDigest") && updaterJava.includes("SHA-256"));
  assert.ok(updaterJava.includes("Missing required SHA-256 checksum URL"));
  assert.ok(updaterJava.includes("long actualSize = outFile.length()"));
  assert.ok(updaterJava.includes("cleanupStaleCachedApk") && updaterJava.includes("ACTION_SECURITY_SETTINGS"));
  assert.ok(updaterJava.includes("isInterrupted") && updaterJava.includes("CHUNKED_PROGRESS_STEP_BYTES"));
  assert.ok(updaterJava.includes("handleOnDestroy") && updaterJava.includes("AtomicBoolean"));
  assert.ok(updaterJava.includes("apk-updates"));

  const exportJava = await readFile(
    path.join(androidRoot, "android", "app", "src", "main", "java", "com", "emilsamthomas", "kpscselfstudy", "FileExportPlugin.java"),
    "utf8",
  );
  assert.ok(exportJava.includes('@CapacitorPlugin(name = "FileExport")'));
  assert.ok(exportJava.includes("saveAndShare") && exportJava.includes("FileProvider") && exportJava.includes("ClipData"));

  const filePathsXml = await readFile(
    path.join(androidRoot, "android", "app", "src", "main", "res", "xml", "file_paths.xml"),
    "utf8",
  );
  assert.ok(filePathsXml.includes("apk-updates/") && filePathsXml.includes("exports/") && !filePathsXml.includes("external-path"));

  const mainActivity = await readFile(
    path.join(androidRoot, "android", "app", "src", "main", "java", "com", "emilsamthomas", "kpscselfstudy", "MainActivity.java"),
    "utf8",
  );
  assert.ok(mainActivity.includes("registerPlugin(ApkUpdaterPlugin.class)"));
  assert.ok(mainActivity.includes("registerPlugin(FileExportPlugin.class)"));
  assert.ok(mainActivity.includes("CookieManager.getInstance().flush()"));
  assert.equal(mainActivity.includes("EdgeToEdge"), false);

  const capSettings = await readFile(path.join(androidRoot, "android", "capacitor.settings.gradle"), "utf8");
  assert.equal(/[A-Za-z]:\//.test(capSettings), false, "Expected relative paths in capacitor.settings.gradle");
  assert.ok(capSettings.includes("../../../node_modules/@capacitor/android"));

  const rootGradle = await readFile(path.join(androidRoot, "android", "build.gradle"), "utf8");
  assert.equal(rootGradle.includes("google-services"), false);
  assert.equal(appGradle.includes("google-services"), false);

  const unitTestJava = await readFile(
    path.join(androidRoot, "android", "app", "src", "test", "java", "com", "emilsamthomas", "kpscselfstudy", "NativePluginsUnitTest.java"),
    "utf8",
  );
  assert.ok(unitTestJava.includes("ApkUpdaterPlugin.validateReleaseUrl"));
  assert.ok(unitTestJava.includes("FileExportPlugin.sanitizeFilename"));
  assert.ok(unitTestJava.includes("FileExportPlugin.pruneStaleExportsInDir"));

  const instrTestJava = await readFile(
    path.join(androidRoot, "android", "app", "src", "androidTest", "java", "com", "emilsamthomas", "kpscselfstudy", "MainActivitySmokeInstrumentedTest.java"),
    "utf8",
  );
  assert.ok(instrTestJava.includes("ActivityScenario.launch(MainActivity.class)"));
  assert.ok(instrTestJava.includes("CookieManager.getInstance()"));
  assert.ok(instrTestJava.includes("FileExportPlugin.buildShareIntent"));
  assert.ok(instrTestJava.includes("public/error.html"));

  await assert.rejects(() =>
    stat(path.join(androidRoot, "android", "app", "src", "test", "java", "com", "emilsamthomas", "kpscselfstudy", "ExampleUnitTest.java")),
  );
  await assert.rejects(() =>
    stat(path.join(androidRoot, "android", "app", "src", "androidTest", "java", "com", "emilsamthomas", "kpscselfstudy", "ExampleInstrumentedTest.java")),
  );
  await assert.rejects(() => stat(path.join(androidRoot, "android", "app", "src", "test", "java", "com", "getcapacitor")));

  // Splash drawables size check (< 350 KB total)
  const resDir = path.join(androidRoot, "android", "app", "src", "main", "res");
  let splashTotal = 0;
  for (const dirEntry of await readdir(resDir, { withFileTypes: true })) {
    if (!dirEntry.isDirectory()) continue;
    const sp = path.join(resDir, dirEntry.name, "splash.png");
    try {
      const st = await stat(sp);
      splashTotal += st.size;
    } catch {}
  }
  assert.ok(splashTotal > 0 && splashTotal < 350_000, `Splash PNG total size too large: ${splashTotal}`);

  // CI workflow exists
  await stat(path.join(repoRoot, ".github", "workflows", "ci.yml"));

  const manifestXml = await readFile(
    path.join(androidRoot, "android", "app", "src", "main", "AndroidManifest.xml"),
    "utf8",
  );
  assert.ok(manifestXml.includes("REQUEST_INSTALL_PACKAGES"));

  // Web/APK adaptive chrome & Seamless Lesson Flow
  const chromeJs = await readFile(path.join(repoRoot, "apps", "web", "public", "app-chrome.js"), "utf8");
  assert.ok(chromeJs.includes("kpsc_theme") && chromeJs.includes("kpsc_text_size"));
  assert.ok(chromeJs.includes("apk-topbar") && chromeJs.includes("apk-bottom-nav"));
  assert.ok(chromeJs.includes("lesson-read-progress"));
  assert.ok(chromeJs.includes("84 Textbooks") && !chromeJs.includes("72 Textbooks"));

  const versionJson = JSON.parse(
    await readFile(path.join(repoRoot, "apps", "web", "public", "version.json"), "utf8"),
  ) as { build_id?: string; papers?: number; lessons?: number };
  assert.ok(Boolean(versionJson.build_id));
  assert.ok((versionJson.papers ?? 0) >= 154);

  const fb = JSON.parse(await readFile(path.join(repoRoot, "firebase.json"), "utf8")) as {
    hosting: { headers: Array<{ source: string; headers: Array<{ key: string; value: string }> }> };
  };
  for (const srcPath of ["/sw.js", "/version.json"]) {
    assert.ok(
      fb.hosting.headers.some(
        (h) => h.source === srcPath && h.headers.some((x) => x.key === "Cache-Control" && x.value.includes("no-cache")),
      ),
      `Missing no-cache header for ${srcPath}`,
    );
  }

  const appHtmlPath = path.join(repoRoot, "apps", "web", "dist", "app", "index.html");
  const appStat = await stat(appHtmlPath);
  assert.ok(appStat.size > 1000 && appStat.size < 120 * 1024);
  const appHtml = await readFile(appHtmlPath, "utf8");
  assert.ok(appHtml.includes("Android APK") && appHtml.includes("native-bridge.js") && appHtml.includes("app-chrome.js"));

  const homeHtmlPath = path.join(repoRoot, "apps", "web", "dist", "index.html");
  const homeStat = await stat(homeHtmlPath);
  assert.ok(homeStat.size > 1000 && homeStat.size < 200 * 1024, `/index.html size=${homeStat.size}`);
  const homeHtml = await readFile(homeHtmlPath, "utf8");
  assert.ok(homeHtml.includes("Select Target KPSC Exam") && homeHtml.includes("Exam-First Workspace") || homeHtml.includes("Focused Exam Workspace"));
});
