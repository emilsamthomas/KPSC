import { readFileSync } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  extractSessionTokenFromHeaders,
  peekSessionTokenUid,
  verifySessionToken,
  type AccessRulesConfig,
  type RoleName,
} from "../../../packages/core/src/index.ts";
import { handleApiRequest } from "./app.ts";
import {
  ensureCloudSessionSecret,
  hydrateUserByIdFromCloud,
} from "./firestoreStore.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../..");
const host = process.env.HOST ?? "0.0.0.0";
const port = Number(process.env.PORT ?? 8787);

const AUTH_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const AUTH_RATE_LIMIT_MAX_FAILS = 10;
const RATE_LIMITED_AUTH_PATHS = new Set([
  "/api/auth/login",
  "/api/auth/redeem",
  "/api/auth/recover",
]);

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

function getSessionCookieName(targetRoot: string): string {
  try {
    const raw = readFileSync(path.join(targetRoot, "config", "access-rules.json"), "utf8");
    const parsed = JSON.parse(raw) as AccessRulesConfig;
    return parsed.auth?.session_cookie_name || "kpsc_session";
  } catch {
    return "kpsc_session";
  }
}

function getClientIp(req: http.IncomingMessage): string {
  const fwd = req.headers["x-forwarded-for"];
  const first = Array.isArray(fwd) ? fwd[0] : fwd?.split(",")[0];
  return (first ?? req.socket.remoteAddress ?? "local").trim();
}

async function resolveStaticFile(webDistDir: string, pathname: string): Promise<string | null> {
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

/**
 * Creates the hardened HTTP server that derives caller identity strictly from
 * HMAC-SHA256 session cookies (never trusting `x-kpsc-role` headers).
 */
export function createKpscHttpServer(targetRepoRoot = repoRoot): http.Server {
  const webDistDir = path.join(targetRepoRoot, "apps", "web", "dist");
  const cookieName = getSessionCookieName(targetRepoRoot);
  const failedAuthByIp = new Map<string, number[]>();

  return http.createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", `http://${req.headers.host ?? `127.0.0.1:${port}`}`);

    if (url.pathname === "/healthz") {
      res.writeHead(200, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "private, no-store",
      });
      res.end(JSON.stringify({ ok: true, service: "kpsc-self-study" }));
      return;
    }

    if (url.pathname.startsWith("/api/")) {
      const method = req.method ?? "GET";
      const clientIp = getClientIp(req);
      const isAuthPost = method === "POST" && RATE_LIMITED_AUTH_PATHS.has(url.pathname);

      if (isAuthPost) {
        const nowMs = Date.now();
        const recent = (failedAuthByIp.get(clientIp) ?? []).filter(
          (ts) => nowMs - ts < AUTH_RATE_LIMIT_WINDOW_MS,
        );
        failedAuthByIp.set(clientIp, recent);
        if (recent.length >= AUTH_RATE_LIMIT_MAX_FAILS) {
          res.writeHead(429, {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
          });
          res.end(
            JSON.stringify({
              error: "too_many_attempts",
              reason: "Too many failed authentication attempts. Please wait 15 minutes and retry.",
            }),
          );
          return;
        }
      }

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

      const token = extractSessionTokenFromHeaders(req.headers, cookieName);
      if (token) {
        await ensureCloudSessionSecret(targetRepoRoot);
        const maybeUid = peekSessionTokenUid(token);
        if (maybeUid) {
          await hydrateUserByIdFromCloud(targetRepoRoot, maybeUid);
        }
      }
      const authUser = verifySessionToken(targetRepoRoot, token) ?? undefined;
      const resolvedRole: RoleName = authUser?.role ?? "public";
      const isSecure =
        process.env.NODE_ENV === "production" || req.headers["x-forwarded-proto"] === "https";

      const out = await handleApiRequest(
        {
          method,
          pathname: url.pathname,
          searchParams: url.searchParams,
          role: resolvedRole,
          authUser,
          isSecure,
          body,
        },
        targetRepoRoot,
      );

      if (isAuthPost) {
        if (out.status >= 400) {
          const list = failedAuthByIp.get(clientIp) ?? [];
          list.push(Date.now());
          failedAuthByIp.set(clientIp, list);
        } else {
          failedAuthByIp.delete(clientIp);
        }
      }

      const headers: http.OutgoingHttpHeaders = {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      };
      if (out.cookies && out.cookies.length > 0) {
        headers["Set-Cookie"] = out.cookies;
      }

      res.writeHead(out.status, headers);
      res.end(JSON.stringify(out.body));
      return;
    }

    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Method Not Allowed");
      return;
    }

    const filePath = await resolveStaticFile(webDistDir, url.pathname);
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
}

const isMainModule =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMainModule) {
  const server = createKpscHttpServer(repoRoot);
  server.listen(port, host, () => {
    console.log(`KPSC Self-Study web + API listening on http://${host}:${port}`);
  });
}
