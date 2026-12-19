package com.emilsamthomas.kpscselfstudy;

import static org.junit.Assert.*;

import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.ProviderInfo;
import android.net.Uri;
import android.os.Build;
import android.webkit.CookieManager;
import android.webkit.WebView;
import androidx.core.content.FileProvider;
import androidx.lifecycle.Lifecycle;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import com.getcapacitor.Bridge;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.List;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.Test;
import org.junit.runner.RunWith;

/**
 * Android instrumentation smoke tests running on a real Android emulator/device.
 * Verifies MainActivity plugin registration, CookieManager.flush() on pause,
 * FileExport FileProvider URI + share Intent, ApkUpdater cache FileProvider path,
 * and packaged dark-mode error.html fallback asset.
 */
@RunWith(AndroidJUnit4.class)
public class MainActivitySmokeInstrumentedTest {

    private static final String APP_ORIGIN = "https://kpsc-self-study.web.app";

    private static String readAllUtf8(InputStream in) throws Exception {
        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        byte[] buf = new byte[4096];
        int n;
        while ((n = in.read(buf)) != -1) {
            baos.write(buf, 0, n);
        }
        return baos.toString(StandardCharsets.UTF_8.name());
    }

    @Test
    @SuppressWarnings("deprecation")
    public void appContextManifestPermissionsAndFileProviderConfigured() throws Exception {
        Context appContext = InstrumentationRegistry.getInstrumentation().getTargetContext();
        assertEquals("com.emilsamthomas.kpscselfstudy", appContext.getPackageName());

        PackageManager pm = appContext.getPackageManager();
        PackageInfo pkgInfo = pm.getPackageInfo(appContext.getPackageName(), PackageManager.GET_PERMISSIONS);
        assertNotNull(pkgInfo.requestedPermissions);
        List<String> perms = Arrays.asList(pkgInfo.requestedPermissions);
        assertTrue(perms.contains("android.permission.INTERNET"));
        assertTrue(perms.contains("android.permission.REQUEST_INSTALL_PACKAGES"));

        String authority = appContext.getPackageName() + ".fileprovider";
        ProviderInfo provider = pm.resolveContentProvider(authority, 0);
        assertNotNull("FileProvider must be registered for " + authority, provider);
        assertFalse("FileProvider must not be exported", provider.exported);
        assertTrue("FileProvider must allow grantUriPermissions", provider.grantUriPermissions);
    }

    @Test
    public void mainActivityLaunchesRegistersNativePluginsAndFlushesCookiesOnPause() {
        final String testCookieName = "kpsc_ci_smoke";
        final String testCookieVal = "persisted_on_pause";

        try (ActivityScenario<MainActivity> scenario = ActivityScenario.launch(MainActivity.class)) {
            scenario.onActivity(activity -> {
                Bridge bridge = activity.getBridge();
                assertNotNull("Capacitor Bridge must initialize in MainActivity.onCreate", bridge);

                WebView webView = bridge.getWebView();
                assertNotNull("Capacitor WebView must be attached", webView);

                assertNotNull("ApkUpdater plugin must be registered", bridge.getPlugin("ApkUpdater"));
                assertNotNull("FileExport plugin must be registered", bridge.getPlugin("FileExport"));

                CookieManager cm = CookieManager.getInstance();
                cm.setAcceptCookie(true);
                cm.setCookie(APP_ORIGIN, testCookieName + "=" + testCookieVal + "; Path=/; Secure; HttpOnly");
            });

            // Moving to STARTED invokes MainActivity.onPause(), which calls CookieManager.getInstance().flush()
            scenario.moveToState(Lifecycle.State.STARTED);

            AtomicReference<String> cookieHeader = new AtomicReference<>();
            InstrumentationRegistry.getInstrumentation().runOnMainSync(() -> {
                CookieManager cm = CookieManager.getInstance();
                cookieHeader.set(cm.getCookie(APP_ORIGIN));
                cm.setCookie(APP_ORIGIN, testCookieName + "=; Path=/; Max-Age=0");
                cm.flush();
            });

            String persisted = cookieHeader.get();
            assertNotNull("Expected CookieManager cookie header after onPause flush", persisted);
            assertTrue(
                "Expected test session cookie to persist after MainActivity.onPause()",
                persisted.contains(testCookieName + "=" + testCookieVal)
            );
        }
    }

    @Test
    @SuppressWarnings("deprecation")
    public void fileExportWritesCacheFileResolvesFileProviderUriAndBuildsShareIntent() throws Exception {
        Context appContext = InstrumentationRegistry.getInstrumentation().getTargetContext();
        String jsonPayload = "{\"backup\":\"kpsc-smoke\",\"version\":1}";
        File outFile = FileExportPlugin.writeExportBytes(
            appContext.getCacheDir(),
            "kpsc-smoke-backup.json",
            jsonPayload.getBytes(StandardCharsets.UTF_8)
        );
        try {
            Uri uri = FileProvider.getUriForFile(
                appContext,
                appContext.getPackageName() + ".fileprovider",
                outFile
            );
            assertEquals("content", uri.getScheme());
            assertEquals(appContext.getPackageName() + ".fileprovider", uri.getAuthority());

            try (InputStream in = appContext.getContentResolver().openInputStream(uri)) {
                assertNotNull("FileProvider ContentResolver stream must be readable", in);
                assertEquals(jsonPayload, readAllUtf8(in));
            }

            Intent shareIntent = FileExportPlugin.buildShareIntent(
                uri,
                "kpsc-smoke-backup.json",
                "application/json; charset=utf-8"
            );
            assertEquals(Intent.ACTION_SEND, shareIntent.getAction());
            assertEquals("application/json", shareIntent.getType());
            assertEquals("kpsc-smoke-backup.json", shareIntent.getStringExtra(Intent.EXTRA_SUBJECT));

            Uri streamUri = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                ? shareIntent.getParcelableExtra(Intent.EXTRA_STREAM, Uri.class)
                : shareIntent.getParcelableExtra(Intent.EXTRA_STREAM);
            assertEquals(uri, streamUri);

            ClipData clip = shareIntent.getClipData();
            assertNotNull("Share intent must attach ClipData for URI read permission grant", clip);
            assertEquals(1, clip.getItemCount());
            assertEquals(uri, clip.getItemAt(0).getUri());
            assertTrue(
                "Share intent must set FLAG_GRANT_READ_URI_PERMISSION",
                (shareIntent.getFlags() & Intent.FLAG_GRANT_READ_URI_PERMISSION) != 0
            );
        } finally {
            //noinspection ResultOfMethodCallIgnored
            outFile.delete();
        }
    }

    @Test
    public void apkUpdaterCachePathResolvesViaFileProvider() throws Exception {
        Context appContext = InstrumentationRegistry.getInstrumentation().getTargetContext();
        File updatesDir = new File(appContext.getCacheDir(), "apk-updates");
        if (!updatesDir.exists()) {
            assertTrue(updatesDir.mkdirs());
        }
        File dummyApk = new File(updatesDir, "smoke-test.apk");
        try (FileOutputStream fos = new FileOutputStream(dummyApk)) {
            fos.write(new byte[] { 0x50, 0x4B, 0x03, 0x04 });
        }
        try {
            Uri apkUri = FileProvider.getUriForFile(
                appContext,
                appContext.getPackageName() + ".fileprovider",
                dummyApk
            );
            assertEquals("content", apkUri.getScheme());
            assertEquals(appContext.getPackageName() + ".fileprovider", apkUri.getAuthority());
        } finally {
            //noinspection ResultOfMethodCallIgnored
            dummyApk.delete();
        }
    }

    @Test
    public void errorHtmlAssetPackagedWithDarkModeAndOnlineAutoReconnect() throws Exception {
        Context appContext = InstrumentationRegistry.getInstrumentation().getTargetContext();

        String errorHtml;
        try (InputStream in = appContext.getAssets().open("public/error.html")) {
            errorHtml = readAllUtf8(in);
        }
        assertTrue(errorHtml.contains("Retry Connection"));
        assertTrue(errorHtml.contains("prefers-color-scheme: dark"));
        assertTrue(errorHtml.contains("addEventListener(\"online\""));
        assertTrue(errorHtml.contains("history.back"));
        assertTrue(errorHtml.contains("https://kpsc-self-study.web.app/?source=android-apk"));

        String capConfig;
        try (InputStream in = appContext.getAssets().open("capacitor.config.json")) {
            capConfig = readAllUtf8(in);
        }
        assertTrue(capConfig.contains("\"errorPath\": \"error.html\"") || capConfig.contains("\"errorPath\":\"error.html\""));
        assertTrue(capConfig.contains("https://kpsc-self-study.web.app"));
    }
}
