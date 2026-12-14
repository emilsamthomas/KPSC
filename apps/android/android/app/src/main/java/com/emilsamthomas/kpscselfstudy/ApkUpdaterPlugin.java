package com.emilsamthomas.kpscselfstudy;

import android.app.Activity;
import android.content.Intent;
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
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "ApkUpdater")
public class ApkUpdaterPlugin extends Plugin {

    private static final String ALLOWED_URL_PREFIX =
        "https://github.com/emilsamthomas/KPSC/releases/download/";
    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    private boolean canRequestInstallsCompat() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            return true;
        }
        return getContext().getPackageManager().canRequestPackageInstalls();
    }

    @PluginMethod
    public void canInstallPackages(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("allowed", canRequestInstallsCompat());
        call.resolve(ret);
    }

    @PluginMethod
    public void openInstallPermissionSettings(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Intent intent = new Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:" + getContext().getPackageName())
            );
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
        }
        JSObject ret = new JSObject();
        ret.put("opened", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void downloadAndInstall(PluginCall call) {
        String urlStr = call.getString("url", "");
        if (urlStr == null || !urlStr.startsWith(ALLOWED_URL_PREFIX)) {
            call.reject("Invalid APK release URL; only official KPSC GitHub Release downloads are allowed.");
            return;
        }

        if (!canRequestInstallsCompat()) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                Intent settingsIntent = new Intent(
                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + getContext().getPackageName())
                );
                settingsIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(settingsIntent);
            }
            JSObject ret = new JSObject();
            ret.put("status", "permission_required");
            call.resolve(ret);
            return;
        }

        executor.execute(() -> {
            HttpURLConnection conn = null;
            try {
                String currentUrl = urlStr;
                int redirects = 0;
                while (redirects < 6) {
                    URL u = new URL(currentUrl);
                    if (!"https".equalsIgnoreCase(u.getProtocol())) {
                        throw new SecurityException("Only HTTPS APK downloads are permitted.");
                    }
                    conn = (HttpURLConnection) u.openConnection();
                    conn.setInstanceFollowRedirects(false);
                    conn.setConnectTimeout(15000);
                    conn.setReadTimeout(30000);
                    conn.setRequestProperty("User-Agent", "KPSC-Self-Study-Android");
                    int code = conn.getResponseCode();
                    if (
                        code == HttpURLConnection.HTTP_MOVED_PERM ||
                        code == HttpURLConnection.HTTP_MOVED_TEMP ||
                        code == 307 ||
                        code == 308
                    ) {
                        String loc = conn.getHeaderField("Location");
                        conn.disconnect();
                        if (loc == null || !loc.startsWith("https://")) {
                            throw new SecurityException("Blocked non-HTTPS redirect.");
                        }
                        currentUrl = loc;
                        redirects++;
                        continue;
                    }
                    if (code != HttpURLConnection.HTTP_OK) {
                        throw new RuntimeException("HTTP error downloading APK: " + code);
                    }
                    break;
                }

                if (conn == null) {
                    throw new RuntimeException("No HTTP connection established.");
                }

                long totalBytes = conn.getContentLengthLong();
                File outFile = new File(getContext().getCacheDir(), "kpsc-update.apk");
                if (outFile.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    outFile.delete();
                }

                long downloaded = 0;
                int lastReportedPct = -1;
                byte[] buf = new byte[16384];
                try (
                    InputStream in = new BufferedInputStream(conn.getInputStream());
                    FileOutputStream fos = new FileOutputStream(outFile)
                ) {
                    int n;
                    while ((n = in.read(buf)) != -1) {
                        fos.write(buf, 0, n);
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
                        }
                    }
                } finally {
                    conn.disconnect();
                }

                if (outFile.length() < 500_000L) {
                    throw new RuntimeException("Downloaded APK appears incomplete (" + outFile.length() + " bytes).");
                }
                byte[] header = new byte[2];
                try (FileInputStream fis = new FileInputStream(outFile)) {
                    if (fis.read(header) != 2 || header[0] != 0x50 || header[1] != 0x4B) {
                        throw new RuntimeException("Downloaded file is not a valid APK/ZIP archive.");
                    }
                }

                Uri apkUri = FileProvider.getUriForFile(
                    getContext(),
                    getContext().getPackageName() + ".fileprovider",
                    outFile
                );

                Activity act = getActivity();
                if (act != null) {
                    act.runOnUiThread(() -> {
                        Intent installIntent = new Intent(Intent.ACTION_VIEW);
                        installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
                        installIntent.addFlags(
                            Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK
                        );
                        act.startActivity(installIntent);
                    });
                }

                JSObject done = new JSObject();
                done.put("status", "installing");
                done.put("bytes", outFile.length());
                call.resolve(done);
            } catch (Exception ex) {
                if (conn != null) {
                    conn.disconnect();
                }
                call.reject("APK update failed: " + ex.getMessage(), ex);
            }
        });
    }
}
