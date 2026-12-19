interface CapacitorFileExportPlugin {
  saveAndShare?: (opts: {
    filename: string;
    content: string;
    mimeType: string;
    encoding?: "utf8" | "base64";
    title?: string;
  }) => Promise<{ status?: string; filename?: string; bytes?: number }>;
}

interface CapacitorLike {
  isNativePlatform?: () => boolean;
  Plugins?: {
    FileExport?: CapacitorFileExportPlugin;
  };
}

interface MinimalAnchor {
  href: string;
  download: string;
  click: () => void;
  remove: () => void;
}

interface MinimalDocument {
  createElement: (tag: string) => MinimalAnchor;
  body?: { appendChild: (el: MinimalAnchor) => void };
}

interface MinimalFileReader {
  result: string | ArrayBuffer | null;
  error: Error | null;
  onload: (() => void) | null;
  onerror: (() => void) | null;
  readAsDataURL: (blob: Blob) => void;
}

interface BrowserGlobal {
  Capacitor?: CapacitorLike;
  document?: MinimalDocument;
  FileReader?: new () => MinimalFileReader;
}

function getBrowserGlobal(): BrowserGlobal {
  return globalThis as unknown as BrowserGlobal;
}

function getNativeFileExport(): CapacitorFileExportPlugin | null {
  const g = getBrowserGlobal();
  const cap = g.Capacitor;
  if (!cap || typeof cap.isNativePlatform !== "function" || !cap.isNativePlatform()) {
    return null;
  }
  const plugin = cap.Plugins?.FileExport;
  return plugin && typeof plugin.saveAndShare === "function" ? plugin : null;
}

function triggerBrowserBlobDownload(filename: string, blob: Blob): void {
  const doc = getBrowserGlobal().document;
  if (!doc) return;
  const url = URL.createObjectURL(blob);
  const a = doc.createElement("a");
  a.href = url;
  a.download = filename;
  doc.body?.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const ReaderCtor = getBrowserGlobal().FileReader;
    if (!ReaderCtor) {
      reject(new Error("FileReader unavailable."));
      return;
    }
    const reader = new ReaderCtor();
    reader.onload = () => {
      const result = String(reader.result ?? "");
      const comma = result.indexOf(",");
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(reader.error ?? new Error("Could not encode file."));
    reader.readAsDataURL(blob);
  });
}

export async function exportTextFile(
  filename: string,
  content: string,
  mimeType: string,
  title?: string,
): Promise<"native" | "browser"> {
  const native = getNativeFileExport();
  if (native?.saveAndShare) {
    try {
      await native.saveAndShare({
        filename,
        content,
        mimeType,
        encoding: "utf8",
        title: title ?? `Save or Share ${filename}`,
      });
      return "native";
    } catch {
      // Fall through to browser download if native share fails or is unavailable
    }
  }
  triggerBrowserBlobDownload(filename, new Blob([content], { type: mimeType }));
  return "browser";
}

export async function exportBlobFile(
  filename: string,
  blob: Blob,
  title?: string,
): Promise<"native" | "browser"> {
  const native = getNativeFileExport();
  if (native?.saveAndShare) {
    try {
      const base64 = await blobToBase64(blob);
      await native.saveAndShare({
        filename,
        content: base64,
        mimeType: blob.type || "application/octet-stream",
        encoding: "base64",
        title: title ?? `Save or Share ${filename}`,
      });
      return "native";
    } catch {
      // Fall through to browser download
    }
  }
  triggerBrowserBlobDownload(filename, blob);
  return "browser";
}
