export const GITHUB_REPO = "emilsamthomas/KPSC";
export const GITHUB_RELEASES_PAGE = `https://github.com/${GITHUB_REPO}/releases`;
export const GITHUB_LATEST_RELEASE_API = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`;
export const ANDROID_PACKAGE_ID = "com.emilsamthomas.kpscselfstudy";

export interface ApkReleaseInfo {
  version: string;
  tag: string;
  apkUrl: string;
  apkName: string;
  sizeBytes: number;
  publishedAt: string;
  releasePageUrl: string;
}

export function stripVersionPrefix(v: string): string {
  return String(v || "").trim().replace(/^v/i, "");
}

export function compareSemver(a: string, b: string): number {
  const pa = stripVersionPrefix(a)
    .split(/[^0-9]+/)
    .filter(Boolean)
    .map((n) => Number.parseInt(n, 10) || 0);
  const pb = stripVersionPrefix(b)
    .split(/[^0-9]+/)
    .filter(Boolean)
    .map((n) => Number.parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const na = pa[i] ?? 0;
    const nb = pb[i] ?? 0;
    if (na > nb) return 1;
    if (na < nb) return -1;
  }
  return 0;
}

export function formatApkSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "~5 MB";
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function parseLatestApkRelease(payload: unknown): ApkReleaseInfo | null {
  if (!payload || typeof payload !== "object") return null;
  const rel = payload as {
    tag_name?: unknown;
    html_url?: unknown;
    published_at?: unknown;
    draft?: unknown;
    prerelease?: unknown;
    assets?: unknown;
  };
  if (rel.draft === true) return null;
  const tag = typeof rel.tag_name === "string" ? rel.tag_name.trim() : "";
  if (!tag) return null;
  const assets = Array.isArray(rel.assets) ? rel.assets : [];
  const apkAsset = assets.find((item) => {
    if (!item || typeof item !== "object") return false;
    const a = item as { name?: unknown; browser_download_url?: unknown };
    return (
      typeof a.name === "string" &&
      a.name.toLowerCase().endsWith(".apk") &&
      typeof a.browser_download_url === "string" &&
      a.browser_download_url.startsWith("https://")
    );
  }) as { name: string; browser_download_url: string; size?: number } | undefined;

  if (!apkAsset) return null;

  return {
    version: stripVersionPrefix(tag),
    tag,
    apkUrl: apkAsset.browser_download_url,
    apkName: apkAsset.name,
    sizeBytes: typeof apkAsset.size === "number" ? apkAsset.size : 0,
    publishedAt: typeof rel.published_at === "string" ? rel.published_at : "",
    releasePageUrl:
      typeof rel.html_url === "string" && rel.html_url.startsWith("https://")
        ? rel.html_url
        : GITHUB_RELEASES_PAGE,
  };
}
