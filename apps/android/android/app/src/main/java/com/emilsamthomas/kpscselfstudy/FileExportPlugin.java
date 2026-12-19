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
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "FileExport")
public class FileExportPlugin extends Plugin {

    private static final int MAX_EXPORT_BYTES = 10 * 1024 * 1024;
    private static final long STALE_EXPORT_AGE_MS = 24L * 60L * 60L * 1000L;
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
            File dir = new File(getContext().getCacheDir(), "exports");
            if (!dir.isDirectory()) {
                return;
            }
            File[] files = dir.listFiles();
            if (files == null) {
                return;
            }
            long cutoff = System.currentTimeMillis() - STALE_EXPORT_AGE_MS;
            for (File f : files) {
                if (f.isFile() && f.lastModified() < cutoff) {
                    //noinspection ResultOfMethodCallIgnored
                    f.delete();
                }
            }
        } catch (Exception ignored) {
            // Best-effort cache cleanup
        }
    }

    private static String sanitizeFilename(String raw) {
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

    private static String sanitizeMimeType(String rawMime) {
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

                File exportsDir = new File(getContext().getCacheDir(), "exports");
                if (!exportsDir.exists() && !exportsDir.mkdirs()) {
                    throw new RuntimeException("Unable to create exports cache directory.");
                }
                File outFile = new File(exportsDir, safeName);
                try (FileOutputStream fos = new FileOutputStream(outFile)) {
                    fos.write(data);
                    fos.flush();
                }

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
                        Intent shareIntent = new Intent(Intent.ACTION_SEND);
                        shareIntent.setType(mimeType);
                        shareIntent.putExtra(Intent.EXTRA_STREAM, contentUri);
                        shareIntent.putExtra(Intent.EXTRA_SUBJECT, safeName);
                        shareIntent.setClipData(ClipData.newRawUri(safeName, contentUri));
                        shareIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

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
