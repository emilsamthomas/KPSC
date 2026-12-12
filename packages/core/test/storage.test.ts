import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { GoogleDriveStorageAdapter, LocalFsStorageAdapter, normalizeSafeStorageKey } from "../../storage/src/index.ts";

test("LocalFsStorageAdapter stores, retrieves, hashes, and blocks path traversal", async () => {
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), "kpsc-storage-test-"));
  try {
    const store = new LocalFsStorageAdapter(tmpDir);
    const payload = new TextEncoder().encode("SCERT Kerala PDF sample bytes");
    const meta = await store.putObject("textbooks/sample.bin", payload);

    assert.equal(meta.sizeBytes, payload.byteLength);
    assert.equal(meta.sha256.length, 64);
    assert.equal(await store.hasObject("textbooks/sample.bin"), true);

    const readBack = await store.getObject("textbooks/sample.bin");
    assert.deepEqual(readBack, payload);

    await assert.rejects(() => store.getObject("../../etc/passwd"), /Unsafe object storage key/);
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
});

test("GoogleDriveStorageAdapter enforces safe keys and reads manifest entries", async () => {
  assert.equal(normalizeSafeStorageKey("/keys/test.pdf"), "keys/test.pdf");
  assert.throws(() => normalizeSafeStorageKey("../secret.pdf"), /Unsafe object storage key/);
  assert.throws(() => normalizeSafeStorageKey("textbooks\\a.pdf"), /Unsafe object storage key/);

  const tmpDir = await mkdtemp(path.join(os.tmpdir(), "kpsc-gdrive-unit-"));
  try {
    const { writeFile } = await import("node:fs/promises");
    const manifestPath = path.join(tmpDir, "gdrive-manifest.json");
    await writeFile(
      manifestPath,
      JSON.stringify({
        schema_version: 1,
        provider: "google_drive",
        account: "emilsamthomas@gmail.com",
        root_folder_id: "root1",
        root_folder_name: "KPSC-Self-Study",
        root_web_view_link: "https://drive.google.com/drive/folders/root1",
        folders: { keys: { id: "k1", web_view_link: "https://drive.google.com/drive/folders/k1" } },
        updated_at: "2026-12-06T00:00:00Z",
        objects: {
          "keys/sample.pdf": {
            key: "keys/sample.pdf",
            name: "sample.pdf",
            folder_key: "keys",
            parent_folder_id: "k1",
            gdrive_file_id: "fake-id-123",
            gdrive_url: "https://drive.google.com/file/d/fake-id-123/view",
            mime_type: "application/pdf",
            size_bytes: 12,
            sha256: "a".repeat(64),
            uploaded_at: "2026-12-06T00:00:00Z",
          },
        },
      }),
      "utf8",
    );
    const adapter = new GoogleDriveStorageAdapter({ manifestPath });
    assert.equal(await adapter.hasObject("keys/sample.pdf"), true);
    assert.equal(await adapter.hasObject("keys/missing.pdf"), false);
    await assert.rejects(() => adapter.getObject("../../etc/passwd"), /Unsafe object storage key/);
    await assert.rejects(() => adapter.getObject("keys/missing.pdf"), /Object not found in Google Drive manifest/);
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
});
