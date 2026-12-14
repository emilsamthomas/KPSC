import { execSync } from "node:child_process";
import crypto from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../..");
const firebaseJson = JSON.parse(await readFile(path.join(repoRoot, "firebase.json"), "utf8"));
const firebaserc = JSON.parse(await readFile(path.join(repoRoot, ".firebaserc"), "utf8").catch(() => "{}"));
const hosting = firebaseJson.hosting;
const distDir = path.resolve(repoRoot, hosting.public ?? "apps/web/dist");
const projectId =
  process.env.GCP_PROJECT ??
  process.env.GOOGLE_CLOUD_PROJECT ??
  firebaserc?.projects?.default ??
  "";
if (!projectId) {
  throw new Error("Missing GCP_PROJECT / GOOGLE_CLOUD_PROJECT and no default project found in .firebaserc");
}
const siteId = process.env.FIREBASE_SITE ?? hosting.site ?? "kpsc-self-study";

const hostingConfig = {
  cleanUrls: Boolean(hosting.cleanUrls),
  rewrites: (hosting.rewrites ?? []).map((r) => ({
    glob: r.source,
    ...(r.run ? { run: r.run } : {}),
    ...(r.destination ? { path: r.destination } : {}),
  })),
  headers: (hosting.headers ?? []).map((h) => ({
    glob: h.source,
    headers: Object.fromEntries((h.headers ?? []).map((pair) => [pair.key, pair.value])),
  })),
};

const token = execSync("gcloud auth print-access-token", { encoding: "utf8" }).trim();
const baseHeaders = {
  Authorization: `Bearer ${token}`,
  "x-goog-user-project": projectId,
  "Content-Type": "application/json",
};

async function walk(dir, prefix = "") {
  const entries = await readdir(dir, { withFileTypes: true });
  const out = [];
  for (const e of entries) {
    const full = path.join(dir, e.name);
    const rel = `${prefix}/${e.name}`;
    if (e.isDirectory()) out.push(...(await walk(full, rel)));
    else if (e.isFile()) out.push({ full, rel });
  }
  return out;
}

async function api(url, init = {}) {
  const res = await fetch(url, init);
  const text = await res.text();
  if (!res.ok) throw new Error(`${init.method ?? "GET"} ${url} -> ${res.status}: ${text}`);
  return text ? JSON.parse(text) : {};
}

const files = await walk(distDir);
const filesMap = {};
const gzipByHash = new Map();
for (const f of files) {
  const raw = await readFile(f.full);
  const gz = gzipSync(raw, { level: 9 });
  const hash = crypto.createHash("sha256").update(gz).digest("hex");
  filesMap[f.rel] = hash;
  gzipByHash.set(hash, gz);
}
console.log(`Prepared ${files.length} static files (${gzipByHash.size} unique blobs).`);

const version = await api(
  `https://firebasehosting.googleapis.com/v1beta1/sites/${siteId}/versions`,
  {
    method: "POST",
    headers: baseHeaders,
    body: JSON.stringify({ config: hostingConfig }),
  },
);
console.log(`Created version: ${version.name}`);

const pop = await api(
  `https://firebasehosting.googleapis.com/v1beta1/${version.name}:populateFiles`,
  {
    method: "POST",
    headers: baseHeaders,
    body: JSON.stringify({ files: filesMap }),
  },
);
const requiredHashes = pop.uploadRequiredHashes ?? [];
console.log(`Uploading ${requiredHashes.length} files to ${pop.uploadUrl ?? "n/a"}...`);

for (let i = 0; i < requiredHashes.length; i += 12) {
  const batch = requiredHashes.slice(i, i + 12);
  await Promise.all(
    batch.map(async (hash) => {
      const gz = gzipByHash.get(hash);
      const res = await fetch(`${pop.uploadUrl}/${hash}`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/octet-stream",
        },
        body: gz,
      });
      if (!res.ok) {
        throw new Error(`Upload failed for ${hash}: ${res.status} ${await res.text()}`);
      }
    }),
  );
}

await api(
  `https://firebasehosting.googleapis.com/v1beta1/${version.name}?update_mask=status`,
  {
    method: "PATCH",
    headers: baseHeaders,
    body: JSON.stringify({ status: "FINALIZED" }),
  },
);
console.log("Finalized version.");

const release = await api(
  `https://firebasehosting.googleapis.com/v1beta1/sites/${siteId}/releases?versionName=${encodeURIComponent(version.name)}`,
  {
    method: "POST",
    headers: baseHeaders,
    body: JSON.stringify({ message: "Deploy KPSC Self-Study to Firebase Hosting + Cloud Run" }),
  },
);
console.log(`Released: ${release.name}`);
console.log(`Live URL: https://${siteId}.web.app`);
