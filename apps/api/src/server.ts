import { readFile, stat } from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { RoleName } from "../../../packages/core/src/index.ts";
import { handleApiRequest } from "./app.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../..");
const webDistDir = path.join(repoRoot, "apps", "web", "dist");
const host = process.env.HOST ?? "0.0.0.0";
const port = Number(process.env.PORT ?? 8787);

const MIME_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
};

async function resolveStaticFile(pathname: string): Promise<string | null> {
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  const cleanRel = decoded.replace(/^\/+/, "");
  const candidates =
    cleanRel === ""
      ? [path.join(webDistDir, "index.html")]
      : [
          path.join(webDistDir, cleanRel),
          path.join(webDistDir, cleanRel, "index.html"),
          path.join(webDistDir, `${cleanRel}.html`),
        ];

  for (const candidate of candidates) {
    const resolved = path.resolve(candidate);
    if (!resolved.startsWith(webDistDir + path.sep) && resolved !== webDistDir) {
      continue;
    }
    try {
      const info = await stat(resolved);
      if (info.isFile()) return resolved;
    } catch {
      // try next candidate
    }
  }
  return null;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://${req.headers.host ?? `127.0.0.1:${port}`}`);

  if (url.pathname === "/healthz") {
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ ok: true, service: "kpsc-self-study" }));
    return;
  }

  if (url.pathname.startsWith("/api/")) {
    const roleHeader = (req.headers["x-kpsc-role"] ?? "public") as RoleName;
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    let body: unknown;
    if (chunks.length > 0) {
      try {
        body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      } catch {
        body = undefined;
      }
    }

    const out = await handleApiRequest(
      {
        method: req.method ?? "GET",
        pathname: url.pathname,
        searchParams: url.searchParams,
        role: roleHeader,
        body,
      },
      repoRoot,
    );
    res.writeHead(out.status, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify(out.body));
    return;
  }

  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Method Not Allowed");
    return;
  }

  const filePath = await resolveStaticFile(url.pathname);
  if (!filePath) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not Found");
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] ?? "application/octet-stream";
  const isImmutable = url.pathname.startsWith("/_astro/");
  const cacheControl = isImmutable
    ? "public, max-age=31536000, immutable"
    : ext === ".html"
      ? "public, max-age=300"
      : "public, max-age=3600";

  const data = await readFile(filePath);
  res.writeHead(200, {
    "Content-Type": contentType,
    "Cache-Control": cacheControl,
    "X-Content-Type-Options": "nosniff",
  });
  if (req.method === "HEAD") {
    res.end();
    return;
  }
  res.end(data);
});

server.listen(port, host, () => {
  console.log(`KPSC Self-Study web + API listening on http://${host}:${port}`);
});
