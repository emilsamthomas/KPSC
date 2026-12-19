package com.emilsamthomas.kpscselfstudy;

import android.app.Activity;
import android.content.ClipData;
import android.content.Intent;
import android.net.Uri;
import android.util.Base64;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "FileExport")
public class FileExportPlugin extends Plugin {

    static final int MAX_EXPORT_BYTES = 10 * 1024 * 1024;
    static final long STALE_EXPORT_AGE_MS = 24L * 60L * 60L * 1000L;
    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    @Override
    public void load() {
        super.load();
        executor.execute(this::pruneStaleExports);
    }

    @Override
    protected void handleOnDestroy() {
        executor.shutdownNow();
        super.handleOnDestroy();
    }

    private void pruneStaleExports() {
        try {
            pruneStaleExportsInDir(getContext().getCacheDir(), System.currentTimeMillis());
        } catch (Exception ignored) {
            // Best-effort cache cleanup
        }
    }

    static int pruneStaleExportsInDir(File cacheDir, long nowMs) {
        if (cacheDir == null) {
            return 0;
        }
        File dir = new File(cacheDir, "exports");
        if (!dir.isDirectory()) {
            return 0;
        }
        File[] files = dir.listFiles();
        if (files == null) {
            return 0;
        }
        long cutoff = nowMs - STALE_EXPORT_AGE_MS;
        int deleted = 0;
        for (File f : files) {
            if (f.isFile() && f.lastModified() < cutoff) {
                if (f.delete()) {
                    deleted++;
                }
            }
        }
        return deleted;
    }

    static String sanitizeFilename(String raw) {
        if (raw == null || raw.trim().isEmpty()) {
            return "kpsc-export.txt";
        }
        String base = raw.trim().replace('\\', '/');
        int slash = base.lastIndexOf('/');
        if (slash >= 0) {
            base = base.substring(slash + 1);
        }
        String safe = base.replaceAll("[^A-Za-z0-9._-]", "_").replaceAll("\\.{2,}", ".");
        while (safe.startsWith(".")) {
            safe = safe.substring(1);
        }
        if (safe.isEmpty()) {
            return "kpsc-export.txt";
        }
        if (safe.length() > 120) {
            safe = safe.substring(0, 120);
        }
        return safe;
    }

    static String sanitizeMimeType(String rawMime) {
        if (rawMime == null || rawMime.trim().isEmpty()) {
            return "text/plain";
        }
        String base = rawMime.trim().toLowerCase(Locale.ROOT);
        int semi = base.indexOf(';');
        if (semi >= 0) {
            base = base.substring(0, semi).trim();
        }
        if (!base.matches("^[a-z0-9.+-]+/[a-z0-9.+-]+$")) {
            return "application/octet-stream";
        }
        return base;
    }

    static File writeExportBytes(File cacheDir, String rawFilename, byte[] data) throws IOException {
        if (data == null) {
            throw new IllegalArgumentException("Missing export file content.");
        }
        if (data.length > MAX_EXPORT_BYTES) {
            throw new IllegalArgumentException("Export file exceeds maximum allowed size (10 MB).");
        }
        File exportsDir = new File(cacheDir, "exports");
        if (!exportsDir.exists() && !exportsDir.mkdirs()) {
            throw new IOException("Unable to create exports cache directory.");
        }
        File outFile = new File(exportsDir, sanitizeFilename(rawFilename));
        try (FileOutputStream fos = new FileOutputStream(outFile)) {
            fos.write(data);
            fos.flush();
        }
        return outFile;
    }

    static Intent buildShareIntent(Uri contentUri, String safeName, String mimeType) {
        Intent shareIntent = new Intent(Intent.ACTION_SEND);
        shareIntent.setType(sanitizeMimeType(mimeType));
        shareIntent.putExtra(Intent.EXTRA_STREAM, contentUri);
        shareIntent.putExtra(Intent.EXTRA_SUBJECT, safeName);
        shareIntent.setClipData(ClipData.newRawUri(safeName, contentUri));
        shareIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        return shareIntent;
    }

    @PluginMethod
    public void saveAndShare(PluginCall call) {
        final String safeName = sanitizeFilename(call.getString("filename", "kpsc-export.txt"));
        final String content = call.getString("content", null);
        final String mimeType = sanitizeMimeType(call.getString("mimeType", "text/plain"));
        final String encoding = call.getString("encoding", "utf8");
        final String chooserTitle = call.getString("title", "Save or Share " + safeName);

        if (content == null) {
            call.reject("Missing export file content.");
            return;
        }

        executor.execute(() -> {
            try {
                pruneStaleExports();
                byte[] data;
                if ("base64".equalsIgnoreCase(encoding)) {
                    data = Base64.decode(content, Base64.DEFAULT);
                } else {
                    data = content.getBytes(StandardCharsets.UTF_8);
                }
                if (data.length > MAX_EXPORT_BYTES) {
                    call.reject("Export file exceeds maximum allowed size (10 MB).");
                    return;
                }

                File outFile = writeExportBytes(getContext().getCacheDir(), safeName, data);

                Uri contentUri = FileProvider.getUriForFile(
                    getContext(),
                    getContext().getPackageName() + ".fileprovider",
                    outFile
                );

                Activity act = getActivity();
                if (act == null || act.isFinishing() || act.isDestroyed()) {
                    call.reject("Activity unavailable to share exported file.");
                    return;
                }

                final int byteCount = data.length;
                act.runOnUiThread(() -> {
                    try {
                        Intent shareIntent = buildShareIntent(contentUri, safeName, mimeType);
                        Intent chooser = Intent.createChooser(shareIntent, chooserTitle);
                        chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        act.startActivity(chooser);

                        JSObject ret = new JSObject();
                        ret.put("status", "shared");
                        ret.put("filename", safeName);
                        ret.put("bytes", byteCount);
                        call.resolve(ret);
                    } catch (Exception uiEx) {
                        call.reject("Unable to launch Android share sheet: " + uiEx.getMessage(), uiEx);
                    }
                });
            } catch (Exception ex) {
                call.reject("File export failed: " + ex.getMessage(), ex);
            }
        });
    }
}
