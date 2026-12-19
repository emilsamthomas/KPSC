package com.emilsamthomas.kpscselfstudy;

import static org.junit.Assert.*;

import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.security.MessageDigest;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

/**
 * JVM unit tests for ApkUpdaterPlugin security/integrity guards and FileExportPlugin
 * filename/MIME sanitization, 10 MB size cap, and stale export cache pruning.
 */
public class NativePluginsUnitTest {

    private static final String OFFICIAL_HOST = "github.com";
    private static final String OFFICIAL_PREFIX = "https://" + OFFICIAL_HOST + "/emilsamthomas/KPSC/releases/download/";

    @Rule
    public final TemporaryFolder tempFolder = new TemporaryFolder();

    // ---- ApkUpdaterPlugin tests ----

    @Test
    public void apkUpdater_allowsOnlyOfficialReleaseUrls() {
        String apkUrl = OFFICIAL_PREFIX + "v1.6.1/KPSC-Self-Study-v1.6.1.apk";
        String shaUrl = apkUrl + ".sha256";
        assertEquals(apkUrl, ApkUpdaterPlugin.validateReleaseUrl(apkUrl));
        assertEquals(shaUrl, ApkUpdaterPlugin.validateReleaseUrl("  " + shaUrl + "  "));
    }

    @Test
    public void apkUpdater_rejectsHttpForeignHostAndPathTraversalUrls() {
        String[] badUrls = new String[] {
            null,
            "",
            "   ",
            "http://" + OFFICIAL_HOST + "/emilsamthomas/KPSC/releases/download/v1.6.1/app.apk",
            "https://" + OFFICIAL_HOST + "/other-user/KPSC/releases/download/v1.6.1/app.apk",
            "https://untrusted.invalid/emilsamthomas/KPSC/releases/download/v1.6.1/app.apk",
            OFFICIAL_PREFIX + "v1.6.1/../../../other-user/repo/app.apk",
            OFFICIAL_PREFIX + "v1.6.1/%2e%2e/other.apk",
            "not a valid url with spaces",
        };
        for (String bad : badUrls) {
            try {
                ApkUpdaterPlugin.validateReleaseUrl(bad);
                fail("Expected SecurityException for URL: " + bad);
            } catch (SecurityException expected) {
                assertNotNull(expected.getMessage());
            }
        }
    }

    @Test
    public void apkUpdater_hostAllowlistMatchesOnlyGitHubReleaseHosts() {
        assertTrue(ApkUpdaterPlugin.isAllowedHost("github.com"));
        assertTrue(ApkUpdaterPlugin.isAllowedHost("GITHUB.COM"));
        assertTrue(ApkUpdaterPlugin.isAllowedHost("objects.githubusercontent.com"));
        assertTrue(ApkUpdaterPlugin.isAllowedHost("release-assets.githubusercontent.com"));
        assertTrue(ApkUpdaterPlugin.isAllowedHost("uploads.github.com"));

        assertFalse(ApkUpdaterPlugin.isAllowedHost(null));
        assertFalse(ApkUpdaterPlugin.isAllowedHost(""));
        assertFalse(ApkUpdaterPlugin.isAllowedHost("notgithub.invalid"));
        assertFalse(ApkUpdaterPlugin.isAllowedHost("github.com.invalid"));
        assertFalse(ApkUpdaterPlugin.isAllowedHost("githubusercontent.com.invalid"));
        assertFalse(ApkUpdaterPlugin.isAllowedHost("untrusted.invalid"));
    }

    @Test
    public void apkUpdater_parsesSha256ManifestAndRejectsInvalid() {
        String upperDigest = "96AE6E3910D72E7B95DC71DA29421A850E7C7905105623466C3BE71D045F17B0";
        String manifest = upperDigest + "  KPSC-Self-Study-v1.6.1.apk\n";
        assertEquals(upperDigest.toLowerCase(), ApkUpdaterPlugin.parseExpectedSha256(manifest));

        String[] invalidManifests = new String[] {
            null,
            "",
            "   ",
            "not-a-hash  KPSC-Self-Study-v1.6.1.apk",
            "96ae6e3910d72e7b95dc71da29421a85  short-32-char.apk",
            "<html><body>404 Not Found</body></html>",
        };
        for (String invalid : invalidManifests) {
            try {
                ApkUpdaterPlugin.parseExpectedSha256(invalid);
                fail("Expected SecurityException for invalid manifest: " + invalid);
            } catch (SecurityException expected) {
                assertTrue(expected.getMessage().contains("SHA-256"));
            }
        }
    }

    @Test
    public void apkUpdater_toHexFormatsDigestCorrectly() throws Exception {
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        byte[] digest = md.digest("kpsc-self-study".getBytes(StandardCharsets.UTF_8));
        String hex = ApkUpdaterPlugin.toHex(digest);
        assertEquals(64, hex.length());
        assertTrue(hex.matches("^[0-9a-f]{64}$"));
        assertEquals("00ff0a", ApkUpdaterPlugin.toHex(new byte[] { 0x00, (byte) 0xFF, 0x0A }));
    }

    @Test
    public void apkUpdater_validatesApkSizeAndZipMagicHeader() throws Exception {
        // 1. Truncated file (< 500 KB) must report actual byte size (not 0 bytes) and delete itself
        File tiny = tempFolder.newFile("tiny.apk");
        try (FileOutputStream fos = new FileOutputStream(tiny)) {
            fos.write(new byte[] { 0x50, 0x4B, 0x03, 0x04, 0x00 });
        }
        try {
            ApkUpdaterPlugin.validateDownloadedApkFile(tiny);
            fail("Expected RuntimeException for truncated APK");
        } catch (RuntimeException expected) {
            assertTrue(expected.getMessage().contains("5 bytes"));
            assertFalse("Truncated APK should be deleted", tiny.exists());
        }

        // 2. Large file without PK ZIP header must fail and delete itself
        File badHeader = tempFolder.newFile("html-error.apk");
        byte[] nonZip = new byte[512 * 1024];
        nonZip[0] = '<';
        nonZip[1] = 'h';
        Files.write(badHeader.toPath(), nonZip);
        try {
            ApkUpdaterPlugin.validateDownloadedApkFile(badHeader);
            fail("Expected RuntimeException for non-ZIP APK");
        } catch (RuntimeException expected) {
            assertTrue(expected.getMessage().contains("not a valid APK/ZIP"));
            assertFalse("Invalid APK should be deleted", badHeader.exists());
        }

        // 3. Valid >= 500 KB file with PK header passes and returns exact size
        File validApk = tempFolder.newFile("valid.apk");
        byte[] zipBytes = new byte[520 * 1024];
        zipBytes[0] = 0x50; // 'P'
        zipBytes[1] = 0x4B; // 'K'
        Files.write(validApk.toPath(), zipBytes);
        assertEquals(520L * 1024L, ApkUpdaterPlugin.validateDownloadedApkFile(validApk));
        assertTrue(validApk.exists());
    }

    // ---- FileExportPlugin tests ----

    @Test
    public void fileExport_sanitizesFilenamesAgainstTraversalAndSpecialChars() {
        assertEquals("kpsc-export.txt", FileExportPlugin.sanitizeFilename(null));
        assertEquals("kpsc-export.txt", FileExportPlugin.sanitizeFilename("   "));
        assertEquals("passwd", FileExportPlugin.sanitizeFilename("../../etc/passwd"));
        assertEquals("backup.json", FileExportPlugin.sanitizeFilename("C:\\Users\\test\\backup.json"));
        assertEquals("hidden.json", FileExportPlugin.sanitizeFilename("...hidden.json"));
        assertEquals("kpsc_key_q1_.txt", FileExportPlugin.sanitizeFilename("kpsc key?q1*.txt"));
        assertEquals("a.b.json", FileExportPlugin.sanitizeFilename("a..b...json"));

        StringBuilder longName = new StringBuilder();
        for (int i = 0; i < 150; i++) {
            longName.append('a');
        }
        assertEquals(120, FileExportPlugin.sanitizeFilename(longName.toString()).length());
    }

    @Test
    public void fileExport_sanitizesMimeTypesAndStripsParameters() {
        assertEquals("text/plain", FileExportPlugin.sanitizeMimeType(null));
        assertEquals("text/plain", FileExportPlugin.sanitizeMimeType("  "));
        assertEquals("text/calendar", FileExportPlugin.sanitizeMimeType("text/calendar; charset=utf-8"));
        assertEquals("application/json", FileExportPlugin.sanitizeMimeType("APPLICATION/JSON"));
        assertEquals("image/png", FileExportPlugin.sanitizeMimeType("image/png"));
        assertEquals("application/octet-stream", FileExportPlugin.sanitizeMimeType("not a mime type"));
        assertEquals("application/octet-stream", FileExportPlugin.sanitizeMimeType("text/plain\r\nHeader: 1"));
    }

    @Test
    public void fileExport_writesExportBytesAndEnforces10MbLimit() throws Exception {
        File cacheDir = tempFolder.newFolder("cache");
        byte[] payload = "{\"ok\":true,\"items\":42}".getBytes(StandardCharsets.UTF_8);

        File out = FileExportPlugin.writeExportBytes(cacheDir, "../backup-2026.json", payload);
        assertTrue(out.isFile());
        assertEquals("exports", out.getParentFile().getName());
        assertEquals("backup-2026.json", out.getName());
        assertArrayEquals(payload, Files.readAllBytes(out.toPath()));

        byte[] oversized = new byte[FileExportPlugin.MAX_EXPORT_BYTES + 1];
        try {
            FileExportPlugin.writeExportBytes(cacheDir, "huge.bin", oversized);
            fail("Expected IllegalArgumentException for > 10 MB export");
        } catch (IllegalArgumentException expected) {
            assertTrue(expected.getMessage().contains("10 MB"));
        }
    }

    @Test
    public void fileExport_prunesStaleExportsOlderThan24Hours() throws Exception {
        File cacheDir = tempFolder.newFolder("cache-prune");
        long nowMs = 1_800_000_000_000L;

        File stale = FileExportPlugin.writeExportBytes(cacheDir, "old.json", "old".getBytes(StandardCharsets.UTF_8));
        File fresh = FileExportPlugin.writeExportBytes(cacheDir, "new.json", "new".getBytes(StandardCharsets.UTF_8));

        assertTrue(stale.setLastModified(nowMs - FileExportPlugin.STALE_EXPORT_AGE_MS - 60_000L));
        assertTrue(fresh.setLastModified(nowMs - 60_000L));

        int deleted = FileExportPlugin.pruneStaleExportsInDir(cacheDir, nowMs);
        assertEquals(1, deleted);
        assertFalse("Stale export older than 24h must be deleted", stale.exists());
        assertTrue("Fresh export must be retained", fresh.exists());
    }
}
