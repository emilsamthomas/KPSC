package com.emilsamthomas.kpscselfstudy;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@CapacitorPlugin(name = "ApkUpdater")
public class ApkUpdaterPlugin extends Plugin {

    private static final String ALLOWED_URL_PREFIX =
        "https://github.com/emilsamthomas/KPSC/releases/download/";
    private static final Pattern SHA256_PATTERN = Pattern.compile("\\b([0-9a-fA-F]{64})\\b");
    private static final long STALE_APK_AGE_MS = 24L * 60L * 60L * 1000L;
    private static final long CHUNKED_PROGRESS_STEP_BYTES = 256L * 1024L;
    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private final AtomicBoolean downloading = new AtomicBoolean(false);

    @Override
    public void load() {
        super.load();
        executor.execute(this::cleanupStaleCachedApk);
    }

    @Override
    protected void handleOnDestroy() {
        executor.shutdownNow();
        super.handleOnDestroy();
    }

    @SuppressWarnings("deprecation")
    private static long getVersionCodeCompat(PackageInfo info) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            return info.getLongVersionCode();
        }
        return info.versionCode;
    }

    @SuppressWarnings("deprecation")
    private void cleanupStaleCachedApk() {
        try {
            File cachedApk = new File(new File(getContext().getCacheDir(), "apk-updates"), "kpsc-update.apk");
            if (!cachedApk.isFile()) {
                return;
            }
            boolean isOld = (System.currentTimeMillis() - cachedApk.lastModified()) > STALE_APK_AGE_MS;
            if (isOld) {
                //noinspection ResultOfMethodCallIgnored
                cachedApk.delete();
                return;
            }
            PackageManager pm = getContext().getPackageManager();
            PackageInfo installed = pm.getPackageInfo(getContext().getPackageName(), 0);
            PackageInfo archive = pm.getPackageArchiveInfo(cachedApk.getAbsolutePath(), 0);
            if (archive == null || getVersionCodeCompat(archive) <= getVersionCodeCompat(installed)) {
                //noinspection ResultOfMethodCallIgnored
                cachedApk.delete();
            }
        } catch (Exception ignored) {
            // Best-effort cache cleanup
        }
    }

    private boolean canRequestInstallsCompat() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            return true;
        }
        return getContext().getPackageManager().canRequestPackageInstalls();
    }

    private boolean launchUnknownSourcesSettings() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            return true;
        }
        Intent[] candidates = new Intent[] {
            new Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:" + getContext().getPackageName())
            ),
            new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES),
            new Intent(Settings.ACTION_SECURITY_SETTINGS),
        };
        for (Intent intent : candidates) {
            try {
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(intent);
                return true;
            } catch (ActivityNotFoundException | SecurityException ignored) {
                // Try next OEM-compatible settings intent
            }
        }
        return false;
    }

    static boolean isAllowedHost(String host) {
        if (host == null) {
            return false;
        }
        String lower = host.toLowerCase(Locale.ROOT);
        return (
            "github.com".equals(lower) ||
            lower.endsWith(".github.com") ||
            lower.endsWith(".githubusercontent.com")
        );
    }

    static String validateReleaseUrl(String rawUrl) {
        if (rawUrl == null || rawUrl.trim().isEmpty()) {
            throw new SecurityException("Missing release URL.");
        }
        String trimmed = rawUrl.trim();
        if (trimmed.toLowerCase(Locale.ROOT).contains("%2e%2e")) {
            throw new SecurityException("Path traversal blocked in release URL.");
        }
        URI uri;
        try {
            uri = new URI(trimmed).normalize();
        } catch (Exception ex) {
            throw new SecurityException("Malformed release URL.");
        }
        if (!"https".equalsIgnoreCase(uri.getScheme())) {
            throw new SecurityException("Only HTTPS release URLs are permitted.");
        }
        String path = uri.getPath();
        if (path != null && (path.contains("/../") || path.endsWith("/.."))) {
            throw new SecurityException("Path traversal blocked in release URL.");
        }
        String normalized = uri.toString();
        if (!normalized.startsWith(ALLOWED_URL_PREFIX)) {
            throw new SecurityException("Only official KPSC GitHub Release downloads are allowed.");
        }
        return normalized;
    }

    private static HttpURLConnection openSafeHttpsConnection(String startUrl) throws Exception {
        String currentUrl = startUrl;
        for (int redirects = 0; redirects < 6; redirects++) {
            URI u = new URI(currentUrl).normalize();
            if (!"https".equalsIgnoreCase(u.getScheme())) {
                throw new SecurityException("Only HTTPS APK downloads are permitted.");
            }
            if (!isAllowedHost(u.getHost())) {
                throw new SecurityException("Blocked redirect host: " + u.getHost());
            }
            HttpURLConnection conn = (HttpURLConnection) u.toURL().openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(30000);
            conn.setRequestProperty("User-Agent", "KPSC-Self-Study-Android");
            int code = conn.getResponseCode();
            if (
                code == HttpURLConnection.HTTP_MOVED_PERM ||
                code == HttpURLConnection.HTTP_MOVED_TEMP ||
                code == HttpURLConnection.HTTP_SEE_OTHER ||
                code == 307 ||
                code == 308
            ) {
                String loc = conn.getHeaderField("Location");
                conn.disconnect();
                if (loc == null || loc.trim().isEmpty()) {
                    throw new SecurityException("Blocked empty redirect location.");
                }
                URI nextUri = u.resolve(loc.trim()).normalize();
                if (!"https".equalsIgnoreCase(nextUri.getScheme())) {
                    throw new SecurityException("Blocked non-HTTPS redirect.");
                }
                if (!isAllowedHost(nextUri.getHost())) {
                    throw new SecurityException("Blocked redirect host: " + nextUri.getHost());
                }
                currentUrl = nextUri.toString();
                continue;
            }
            if (code != HttpURLConnection.HTTP_OK) {
                conn.disconnect();
                throw new RuntimeException("HTTP error downloading APK: " + code);
            }
            return conn;
        }
        throw new RuntimeException("Too many HTTP redirects");
    }

    static String parseExpectedSha256(String manifestBody) {
        if (manifestBody == null || manifestBody.trim().isEmpty()) {
            throw new SecurityException("Checksum manifest does not contain a valid SHA-256 digest.");
        }
        Matcher m = SHA256_PATTERN.matcher(manifestBody);
        if (!m.find()) {
            throw new SecurityException("Checksum manifest does not contain a valid SHA-256 digest.");
        }
        return m.group(1).toLowerCase(Locale.ROOT);
    }

    static long validateDownloadedApkFile(File outFile) throws Exception {
        long actualSize = outFile.length();
        if (actualSize < 500_000L) {
            //noinspection ResultOfMethodCallIgnored
            outFile.delete();
            throw new RuntimeException("Downloaded APK appears incomplete (" + actualSize + " bytes).");
        }
        byte[] header = new byte[2];
        try (FileInputStream fis = new FileInputStream(outFile)) {
            if (fis.read(header) != 2 || header[0] != 0x50 || header[1] != 0x4B) {
                //noinspection ResultOfMethodCallIgnored
                outFile.delete();
                throw new RuntimeException("Downloaded file is not a valid APK/ZIP archive.");
            }
        }
        return actualSize;
    }

    private static String fetchExpectedSha256(String shaUrl) throws Exception {
        HttpURLConnection conn = openSafeHttpsConnection(shaUrl);
        try (InputStream in = new BufferedInputStream(conn.getInputStream())) {
            ByteArrayOutputStream baos = new ByteArrayOutputStream();
            byte[] buf = new byte[1024];
            int total = 0;
            int n;
            while (total < 4096 && (n = in.read(buf, 0, Math.min(buf.length, 4096 - total))) != -1) {
                if (Thread.currentThread().isInterrupted()) {
                    throw new InterruptedException("Checksum download cancelled.");
                }
                baos.write(buf, 0, n);
                total += n;
            }
            String body = baos.toString(StandardCharsets.UTF_8.name());
            return parseExpectedSha256(body);
        } finally {
            conn.disconnect();
        }
    }

    static String toHex(byte[] bytes) {
        StringBuilder sb = new StringBuilder(bytes.length * 2);
        for (byte b : bytes) {
            sb.append(Character.forDigit((b >> 4) & 0xF, 16));
            sb.append(Character.forDigit(b & 0xF, 16));
        }
        return sb.toString();
    }

    @PluginMethod
    public void canInstallPackages(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("allowed", canRequestInstallsCompat());
        call.resolve(ret);
    }

    @PluginMethod
    public void openInstallPermissionSettings(PluginCall call) {
        boolean opened = launchUnknownSourcesSettings();
        if (!opened) {
            call.reject("Unable to open Install Unknown Apps settings on this device.");
            return;
        }
        JSObject ret = new JSObject();
        ret.put("opened", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void downloadAndInstall(PluginCall call) {
        String safeUrl;
        String safeShaUrl;
        try {
            safeUrl = validateReleaseUrl(call.getString("url", ""));
            String rawSha = call.getString("sha256Url", null);
            if (rawSha == null || rawSha.trim().isEmpty()) {
                throw new SecurityException("Missing required SHA-256 checksum URL for APK verification.");
            }
            safeShaUrl = validateReleaseUrl(rawSha);
        } catch (SecurityException ex) {
            call.reject(ex.getMessage());
            return;
        }

        if (!canRequestInstallsCompat()) {
            boolean opened = launchUnknownSourcesSettings();
            if (!opened) {
                call.reject("Please enable 'Install unknown apps' for KPSC Self-Study in Android Settings.");
                return;
            }
            JSObject ret = new JSObject();
            ret.put("status", "permission_required");
            call.resolve(ret);
            return;
        }

        if (!downloading.compareAndSet(false, true)) {
            call.reject("An APK update download is already in progress.");
            return;
        }

        final String finalApkUrl = safeUrl;
        final String finalShaUrl = safeShaUrl;
        executor.execute(() -> {
            HttpURLConnection conn = null;
            File outFile = null;
            try {
                File updatesDir = new File(getContext().getCacheDir(), "apk-updates");
                if (!updatesDir.exists() && !updatesDir.mkdirs()) {
                    throw new RuntimeException("Unable to create apk-updates cache directory.");
                }
                outFile = new File(updatesDir, "kpsc-update.apk");
                if (outFile.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    outFile.delete();
                }

                conn = openSafeHttpsConnection(finalApkUrl);
                long totalBytes = conn.getContentLengthLong();
                long downloaded = 0;
                int lastReportedPct = -1;
                long lastReportedBytes = 0;
                byte[] buf = new byte[16384];
                MessageDigest md = MessageDigest.getInstance("SHA-256");

                try (
                    InputStream in = new BufferedInputStream(conn.getInputStream());
                    FileOutputStream fos = new FileOutputStream(outFile)
                ) {
                    int n;
                    while ((n = in.read(buf)) != -1) {
                        if (Thread.currentThread().isInterrupted()) {
                            throw new InterruptedException("APK download cancelled.");
                        }
                        fos.write(buf, 0, n);
                        md.update(buf, 0, n);
                        downloaded += n;
                        if (totalBytes > 0) {
                            int pct = (int) Math.min(100, (downloaded * 100L) / totalBytes);
                            if (pct != lastReportedPct && (pct % 5 == 0 || pct == 100)) {
                                lastReportedPct = pct;
                                JSObject prog = new JSObject();
                                prog.put("percent", pct);
                                prog.put("downloadedBytes", downloaded);
                                prog.put("totalBytes", totalBytes);
                                notifyListeners("downloadProgress", prog);
                            }
                        } else if (downloaded - lastReportedBytes >= CHUNKED_PROGRESS_STEP_BYTES) {
                            lastReportedBytes = downloaded;
                            JSObject prog = new JSObject();
                            prog.put("percent", -1);
                            prog.put("downloadedBytes", downloaded);
                            prog.put("totalBytes", -1);
                            notifyListeners("downloadProgress", prog);
                        }
                    }
                } finally {
                    conn.disconnect();
                    conn = null;
                }

                long actualSize = validateDownloadedApkFile(outFile);

                String actualHex = toHex(md.digest());
                String expectedHex = fetchExpectedSha256(finalShaUrl);
                if (!expectedHex.equals(actualHex)) {
                    //noinspection ResultOfMethodCallIgnored
                    outFile.delete();
                    throw new SecurityException("APK SHA-256 checksum verification failed.");
                }

                Uri apkUri = FileProvider.getUriForFile(
                    getContext(),
                    getContext().getPackageName() + ".fileprovider",
                    outFile
                );

                Activity act = getActivity();
                if (act == null || act.isFinishing() || act.isDestroyed()) {
                    call.reject("APK downloaded but Activity is unavailable to launch installer.");
                    return;
                }

                final long finalBytes = actualSize;
                act.runOnUiThread(() -> {
                    try {
                        Intent installIntent = new Intent(Intent.ACTION_VIEW);
                        installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
                        installIntent.addFlags(
                            Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK
                        );
                        act.startActivity(installIntent);
                        JSObject done = new JSObject();
                        done.put("status", "installing");
                        done.put("bytes", finalBytes);
                        done.put("sha256", actualHex);
                        call.resolve(done);
                    } catch (Exception uiEx) {
                        call.reject("Unable to launch Android installer: " + uiEx.getMessage(), uiEx);
                    }
                });
            } catch (Exception ex) {
                if (conn != null) {
                    conn.disconnect();
                }
                if (outFile != null && outFile.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    outFile.delete();
                }
                call.reject("APK update failed: " + ex.getMessage(), ex);
            } finally {
                downloading.set(false);
            }
        });
    }
}
