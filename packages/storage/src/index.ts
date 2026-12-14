import { execFile as execFileCb } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const execFile = promisify(execFileCb);

export interface StoredObjectMeta {
  key: string;
  sizeBytes: number;
  sha256: string;
  gdriveFileId?: string;
  gdriveUrl?: string;
}

export interface ObjectStorageAdapter {
  putObject(key: string, data: Uint8Array): Promise<StoredObjectMeta>;
  getObject(key: string): Promise<Uint8Array>;
  hasObject(key: string): Promise<boolean>;
}

function validateDriveId(id: string): string {
  const clean = id.trim();
  if (!/^[A-Za-z0-9_-]{5,}$/.test(clean)) {
    throw new Error(`Invalid Google Drive file ID: ${id}`);
  }
  return clean;
}
/**
 * Validate relative object keys cleanly and block path traversal (`..` / backslashes).
 */
export function normalizeSafeStorageKey(key: string): string {
  const trimmed = key.trim().replace(/^\/+/, "");
  if (!trimmed || trimmed.includes("\\") || !/^[a-zA-Z0-9._/-]+$/.test(trimmed)) {
    throw new Error(`Unsafe object storage key: ${key}`);
  }
  const segments = trimmed.split("/");
  if (segments.some((s) => !s || s === "." || s === "..")) {
    throw new Error(`Unsafe object storage key: ${key}`);
  }
  return segments.join("/");
}

/**
 * Local filesystem object storage adapter for unit-test/offline sandboxes.
 */
export class LocalFsStorageAdapter implements ObjectStorageAdapter {
  private readonly rootDir: string;

  constructor(rootDir: string) {
    this.rootDir = path.resolve(rootDir);
  }

  private resolveSafeKey(key: string): string {
    const clean = normalizeSafeStorageKey(key);
    const resolved = path.resolve(this.rootDir, clean);
    if (!resolved.startsWith(this.rootDir + path.sep) && resolved !== this.rootDir) {
      throw new Error(`Unsafe object storage key outside root: ${key}`);
    }
    return resolved;
  }

  async putObject(key: string, data: Uint8Array): Promise<StoredObjectMeta> {
    const safeKey = normalizeSafeStorageKey(key);
    const targetPath = this.resolveSafeKey(safeKey);
    await mkdir(path.dirname(targetPath), { recursive: true });
    await writeFile(targetPath, data);
    const sha256 = createHash("sha256").update(data).digest("hex");
    return { key: safeKey, sizeBytes: data.byteLength, sha256 };
  }

  async getObject(key: string): Promise<Uint8Array> {
    const targetPath = this.resolveSafeKey(key);
    return new Uint8Array(await readFile(targetPath));
  }

  async hasObject(key: string): Promise<boolean> {
    try {
      await stat(this.resolveSafeKey(key));
      return true;
    } catch {
      return false;
    }
  }
}

export interface DriveManifestEntry {
  key: string;
  name: string;
  folder_key: string;
  parent_folder_id: string;
  gdrive_file_id: string;
  gdrive_url: string;
  mime_type: string;
  size_bytes: number;
  sha256: string;
  uploaded_at: string;
}

export interface DriveManifest {
  schema_version: number;
  provider: "google_drive";
  account: string;
  root_folder_id: string;
  root_folder_name: string;
  root_web_view_link: string;
  folders: Record<string, { id: string; web_view_link: string }>;
  updated_at: string;
  objects: Record<string, DriveManifestEntry>;
}

export interface GoogleDriveAdapterOptions {
  manifestPath: string;
  gdriveBin?: string;
}

/**
 * Ephemeral Google Drive object storage adapter backed by `config/gdrive-manifest.json` + `gdrive` CLI.
 * Streams downloads/uploads through `os.tmpdir()` and immediately deletes local temp files on exit.
 */
export class GoogleDriveStorageAdapter implements ObjectStorageAdapter {
  private readonly manifestPath: string;
  private readonly gdriveBin: string;
  private cachedManifest: DriveManifest | null = null;

  constructor(options: GoogleDriveAdapterOptions) {
    this.manifestPath = path.resolve(options.manifestPath);
    this.gdriveBin = options.gdriveBin ?? "gdrive";
  }

  private async loadManifest(): Promise<DriveManifest> {
    if (this.cachedManifest) return this.cachedManifest;
    const raw = await readFile(this.manifestPath, "utf8");
    this.cachedManifest = JSON.parse(raw) as DriveManifest;
    return this.cachedManifest;
  }

  private async saveManifest(manifest: DriveManifest): Promise<void> {
    manifest.updated_at = new Date().toISOString();
    this.cachedManifest = manifest;
    await mkdir(path.dirname(this.manifestPath), { recursive: true });
    await writeFile(this.manifestPath, JSON.stringify(manifest, null, 2) + "\n", "utf8");
  }

  private async runGdrive(args: string[]): Promise<{ stdout: string; stderr: string }> {
    const delaysMs = [0, 5_000, 15_000, 30_000];
    let lastErr: unknown;
    for (let attempt = 0; attempt < delaysMs.length; attempt++) {
      if (delaysMs[attempt]! > 0) {
        await new Promise((r) => setTimeout(r, delaysMs[attempt]));
      }
      try {
        if (process.platform === "win32" && this.gdriveBin === "gdrive") {
          const comSpec = process.env.ComSpec || "cmd.exe";
          const quotedArgs = args.map((a) =>
            /^[\w./:=+-]+$/.test(a) ? a : `"${a.replace(/"/g, '\\"')}"`,
          );
          return await execFile(comSpec, ["/d", "/s", "/c", `"gdrive.cmd ${quotedArgs.join(" ")}"`], {
            windowsVerbatimArguments: true,
            windowsHide: true,
          });
        }
        return await execFile(this.gdriveBin, args, { windowsHide: true });
      } catch (err) {
        lastErr = err;
        const msg = `${(err as { stderr?: string })?.stderr ?? ""} ${(err as Error)?.message ?? ""}`;
        if (!/rateLimitExceeded|RATE_LIMIT_EXCEEDED|Quota exceeded/i.test(msg)) {
          throw err;
        }
      }
    }
    throw lastErr;
  }

  async getEntry(key: string): Promise<DriveManifestEntry | undefined> {
    const safeKey = normalizeSafeStorageKey(key);
    const manifest = await this.loadManifest();
    return manifest.objects[safeKey];
  }

  async hasObject(key: string): Promise<boolean> {
    const entry = await this.getEntry(key);
    return Boolean(entry?.gdrive_file_id);
  }

  async verifyRemoteObject(key: string): Promise<boolean> {
    const entry = await this.getEntry(key);
    if (!entry?.gdrive_file_id) return false;
    const fileId = validateDriveId(entry.gdrive_file_id);
    const { stdout } = await this.runGdrive(["readonly", "info", fileId, "--json"]);
    const info = JSON.parse(stdout) as { id?: string; size?: string; trashed?: boolean };
    if (info.trashed) return false;
    return Number(info.size ?? -1) === entry.size_bytes;
  }

  async getObject(key: string): Promise<Uint8Array> {
    const safeKey = normalizeSafeStorageKey(key);
    const manifest = await this.loadManifest();
    const entry = manifest.objects[safeKey];
    if (!entry?.gdrive_file_id) {
      throw new Error(`Object not found in Google Drive manifest: ${safeKey}`);
    }
    const fileId = validateDriveId(entry.gdrive_file_id);
    const tmpDir = await mkdtemp(path.join(os.tmpdir(), "kpsc-gdrive-ts-"));
    try {
      const tmpFile = path.join(tmpDir, path.basename(safeKey));
      await this.runGdrive(["readonly", "download", fileId, "--out", tmpFile]);
      const data = new Uint8Array(await readFile(tmpFile));
      if (entry.sha256) {
        const actualSha = createHash("sha256").update(data).digest("hex");
        if (actualSha !== entry.sha256) {
          throw new Error(
            `SHA-256 mismatch for ${safeKey} (${fileId}): expected ${entry.sha256}, got ${actualSha}`,
          );
        }
      }
      return data;
    } finally {
      await rm(tmpDir, { recursive: true, force: true });
    }
  }

  async putObject(key: string, data: Uint8Array): Promise<StoredObjectMeta> {
    const safeKey = normalizeSafeStorageKey(key);
    const parts = safeKey.split("/");
    if (parts.length !== 2) {
      throw new Error(`GoogleDriveStorageAdapter requires '<folder>/<file>' key: ${safeKey}`);
    }
    const [folderKey, fileName] = parts as [string, string];
    const manifest = await this.loadManifest();
    const folder = manifest.folders[folderKey];
    if (!folder?.id) {
      throw new Error(`No Google Drive folder configured for '${folderKey}' in ${this.manifestPath}`);
    }
    const parentId = validateDriveId(folder.id);

    const sha256 = createHash("sha256").update(data).digest("hex");
    const mimeType = fileName.toLowerCase().endsWith(".pdf") ? "application/pdf" : "application/octet-stream";
    const tmpDir = await mkdtemp(path.join(os.tmpdir(), "kpsc-gdrive-up-"));
    try {
      const tmpFile = path.join(tmpDir, fileName);
      await writeFile(tmpFile, data);
      const existing = manifest.objects[safeKey];
      let fileId: string;
      if (existing?.gdrive_file_id) {
        fileId = validateDriveId(existing.gdrive_file_id);
        await this.runGdrive(["mutate", "update", fileId, tmpFile, "--mime-type", mimeType]);
      } else {
        const { stdout } = await this.runGdrive([
          "mutate",
          "upload",
          tmpFile,
          "--parent",
          parentId,
          "--mime-type",
          mimeType,
        ]);
        const match = stdout.match(/\(ID:\s*([A-Za-z0-9_-]+)\)/);
        if (!match?.[1]) {
          throw new Error(`Could not parse Google Drive file ID from output: ${stdout}`);
        }
        fileId = validateDriveId(match[1]);
      }

      const { stdout: infoRaw } = await this.runGdrive(["readonly", "info", fileId, "--json"]);
      const info = JSON.parse(infoRaw) as {
        id: string;
        size?: string;
        trashed?: boolean;
        webViewLink?: string;
        modifiedTime?: string;
      };
      if (info.trashed || Number(info.size ?? -1) !== data.byteLength) {
        throw new Error(`Drive upload verification failed for ${safeKey} (${fileId})`);
      }

      manifest.objects[safeKey] = {
        key: safeKey,
        name: fileName,
        folder_key: folderKey,
        parent_folder_id: folder.id,
        gdrive_file_id: fileId,
        gdrive_url: info.webViewLink ?? `https://drive.google.com/file/d/${fileId}/view`,
        mime_type: mimeType,
        size_bytes: data.byteLength,
        sha256,
        uploaded_at: info.modifiedTime ?? new Date().toISOString(),
      };
      await this.saveManifest(manifest);
      return {
        key: safeKey,
        sizeBytes: data.byteLength,
        sha256,
        gdriveFileId: fileId,
        gdriveUrl: manifest.objects[safeKey].gdrive_url,
      };
    } finally {
      await rm(tmpDir, { recursive: true, force: true });
    }
  }
}
