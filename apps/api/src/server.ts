import { readFileSync, realpathSync } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  extractSessionTokenFromHeaders,
  verifySessionToken,
  verifySessionTokenSignatureAndPeekUid,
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
const ERROR_REPORT_RATE_LIMIT_MAX = 10;
const MAX_TRACKED_IPS = 10_000;
const RATE_LIMITED_AUTH_PATHS = new Set([
  "/api/auth/login",
  "/api/auth/register",
  "/api/auth/recover",
]);
const SYNC_BODY_LIMIT_BYTES = 1_048_576; // 1 MB
const DEFAULT_BODY_LIMIT_BYTES = 65_536; // 64 KB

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

/**
 * Cloud Run / Google Frontend appends the true client IP to the right of X-Forwarded-For.
 * Always read the rightmost non-empty IP so callers cannot spoof the leftmost entry.
 */
function getClientIp(req: http.IncomingMessage): string {
  const fwd = req.headers["x-forwarded-for"];
  const raw = Array.isArray(fwd) ? fwd[fwd.length - 1] : fwd;
  if (raw) {
    const parts = raw.split(",").map((s) => s.trim()).filter(Boolean);
    const rightmost = parts[parts.length - 1];
    if (rightmost) return rightmost;
  }
  return (req.socket.remoteAddress ?? "local").trim();
}

class PayloadTooLargeError extends Error {
  constructor() {
    super("Request body exceeds maximum allowed size.");
    this.name = "PayloadTooLargeError";
  }
}

async function readJsonBodyWithLimit(
  req: http.IncomingMessage,
  maxBytes: number,
): Promise<{ ok: true; body: unknown } | { ok: false; status: number; error: string }> {
  const declaredLen = Number(req.headers["content-length"] ?? 0);
  if (Number.isFinite(declaredLen) && declaredLen > maxBytes) {
    req.resume();
    return { ok: false, status: 413, error: "payload_too_large" };
  }
  const chunks: Buffer[] = [];
  let totalBytes = 0;
  try {
    for await (const chunk of req) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += buf.byteLength;
      if (totalBytes > maxBytes) {
        req.destroy();
        throw new PayloadTooLargeError();
      }
      chunks.push(buf);
    }
  } catch (err) {
    if (err instanceof PayloadTooLargeError) {
      return { ok: false, status: 413, error: "payload_too_large" };
    }
    throw err;
  }
  if (chunks.length === 0) return { ok: true, body: undefined };
  try {
    const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
    return { ok: true, body };
  } catch {
    return { ok: false, status: 400, error: "invalid_json" };
  }
}

async function resolveStaticFile(
  webDistDir: string,
  pathname: string,
): Promise<{ path: string; size: number } | null> {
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
      if (info.isFile()) return { path: resolved, size: info.size };
    } catch {
      // try next candidate
    }
  }
  return null;
}

function sendJson(res: http.ServerResponse, status: number, body: Record<string, unknown>, extraHeaders: http.OutgoingHttpHeaders = {}): void {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "SAMEORIGIN",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    ...extraHeaders,
  });
  res.end(JSON.stringify(body));
}

/**
 * Creates the hardened HTTP server that derives caller identity strictly from
 * HMAC-SHA256 session cookies (never trusting `x-kpsc-role` headers).
 */
export function createKpscHttpServer(targetRepoRoot = repoRoot): http.Server {
  const webDistDir = path.join(targetRepoRoot, "apps", "web", "dist");
  const cookieName = getSessionCookieName(targetRepoRoot);
  const failedAuthByIp = new Map<string, number[]>();
  const errorReportByIp = new Map<string, number[]>();

  function pruneRateLimiter(map: Map<string, number[]>, nowMs: number): void {
    if (map.size <= MAX_TRACKED_IPS) return;
    for (const [ip, timestamps] of map.entries()) {
      const recent = timestamps.filter((ts) => nowMs - ts < AUTH_RATE_LIMIT_WINDOW_MS);
      if (recent.length === 0) map.delete(ip);
      else map.set(ip, recent);
    }
    if (map.size > MAX_TRACKED_IPS) {
      const overflow = map.size - MAX_TRACKED_IPS;
      let removed = 0;
      for (const ip of map.keys()) {
        map.delete(ip);
        if (++removed >= overflow) break;
      }
    }
  }

  return http.createServer(async (req, res) => {
    try {
      let url: URL;
      try {
        url = new URL(req.url ?? "/", "http://localhost");
      } catch {
        sendJson(res, 400, { error: "invalid_request_url" });
        return;
      }

      if (url.pathname === "/healthz") {
        sendJson(res, 200, { ok: true, service: "kpsc-self-study" });
        return;
      }

      if (url.pathname.startsWith("/api/")) {
        const originRaw = req.headers.origin;
        const origin = Array.isArray(originRaw) ? originRaw[0] : originRaw;
        const allowedCorsOrigin =
          origin &&
          (origin === "https://localhost" ||
            origin === "capacitor://localhost" ||
            origin === "https://kpsc-self-study.web.app" ||
            origin === "https://kpsc-self-study.firebaseapp.com" ||
            /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(origin))
            ? origin
            : null;
        const corsHeaders: http.OutgoingHttpHeaders = allowedCorsOrigin
          ? {
              "Access-Control-Allow-Origin": allowedCorsOrigin,
              "Access-Control-Allow-Credentials": "true",
              "Access-Control-Allow-Methods": "GET, POST, PUT, OPTIONS",
              "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Local-Sync-Token",
              Vary: "Origin",
            }
          : {};

        const method = req.method ?? "GET";
        if (method === "OPTIONS") {
          res.writeHead(204, corsHeaders);
          res.end();
          return;
        }
        const clientIp = getClientIp(req);
        const isAuthPost = method === "POST" && RATE_LIMITED_AUTH_PATHS.has(url.pathname);
        const isErrorReportPost = method === "POST" && url.pathname === "/api/error-reports";
        const nowMs = Date.now();

        if (isAuthPost) {
          pruneRateLimiter(failedAuthByIp, nowMs);
          const recent = (failedAuthByIp.get(clientIp) ?? []).filter(
            (ts) => nowMs - ts < AUTH_RATE_LIMIT_WINDOW_MS,
          );
          if (recent.length === 0) {
            failedAuthByIp.delete(clientIp);
          } else {
            failedAuthByIp.set(clientIp, recent);
          }
          if (recent.length >= AUTH_RATE_LIMIT_MAX_FAILS) {
            sendJson(res, 429, {
              error: "too_many_attempts",
              reason: "Too many failed authentication attempts. Please wait 15 minutes and retry.",
            }, corsHeaders);
            return;
          }
        }

        if (isErrorReportPost) {
          pruneRateLimiter(errorReportByIp, nowMs);
          const recent = (errorReportByIp.get(clientIp) ?? []).filter(
            (ts) => nowMs - ts < AUTH_RATE_LIMIT_WINDOW_MS,
          );
          if (recent.length >= ERROR_REPORT_RATE_LIMIT_MAX) {
            sendJson(res, 429, {
              error: "too_many_reports",
              reason: "Too many error reports submitted recently. Please wait 15 minutes and retry.",
            }, corsHeaders);
            return;
          }
          recent.push(nowMs);
          errorReportByIp.set(clientIp, recent);
        }

        const bodyLimit =
          (url.pathname === "/api/sync/study-state" || url.pathname === "/api/local/thulasi-sync")
            ? SYNC_BODY_LIMIT_BYTES
            : DEFAULT_BODY_LIMIT_BYTES;
        const parsedBody = await readJsonBodyWithLimit(req, bodyLimit);
        if (!parsedBody.ok) {
          sendJson(res, parsedBody.status, { error: parsedBody.error }, corsHeaders);
          return;
        }

        const token = extractSessionTokenFromHeaders(req.headers, cookieName);
        if (token) {
          await ensureCloudSessionSecret(targetRepoRoot);
          const verifiedUid = verifySessionTokenSignatureAndPeekUid(targetRepoRoot, token);
          if (verifiedUid) {
            await hydrateUserByIdFromCloud(targetRepoRoot, verifiedUid);
          }
        }
        const authUser = verifySessionToken(targetRepoRoot, token) ?? undefined;
        const resolvedRole: RoleName = authUser?.role ?? "public";
        const isSecure =
          process.env.NODE_ENV === "production" || req.headers["x-forwarded-proto"] === "https";

        const rawCronSecret = req.headers["x-cron-secret"];
        const cronSecret = Array.isArray(rawCronSecret) ? rawCronSecret[0] : rawCronSecret;
        const rawLocalSyncToken = req.headers["x-local-sync-token"];
        const localSyncToken = Array.isArray(rawLocalSyncToken) ? rawLocalSyncToken[0] : rawLocalSyncToken;
        const rawHost = req.headers.host;
        const hostHeader = Array.isArray(rawHost) ? rawHost[0] : rawHost;

        const out = await handleApiRequest(
          {
            method,
            pathname: url.pathname,
            searchParams: url.searchParams,
            role: resolvedRole,
            authUser,
            isSecure,
            cronSecret,
            clientIp,
            hostHeader,
            localSyncToken,
            body: parsedBody.body,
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

        const extraHeaders: http.OutgoingHttpHeaders = { ...corsHeaders };
        if (out.cookies && out.cookies.length > 0) {
          extraHeaders["Set-Cookie"] = out.cookies;
        }
        sendJson(res, out.status, out.body, extraHeaders);
        return;
      }

      if (req.method !== "GET" && req.method !== "HEAD") {
        res.writeHead(405, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Method Not Allowed");
        return;
      }

      const found = await resolveStaticFile(webDistDir, url.pathname);
      if (!found) {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Not Found");
        return;
      }

      const ext = path.extname(found.path).toLowerCase();
      const contentType = MIME_TYPES[ext] ?? "application/octet-stream";
      const isNoCache = url.pathname === "/sw.js" || url.pathname === "/version.json";
      const isImmutable = url.pathname.startsWith("/_astro/");
      const cacheControl = isNoCache
        ? "no-cache, no-store, must-revalidate"
        : isImmutable
          ? "public, max-age=31536000, immutable"
          : ext === ".html"
            ? "public, max-age=300"
            : "public, max-age=3600";

      const headers: http.OutgoingHttpHeaders = {
        "Content-Type": contentType,
        "Content-Length": found.size,
        "Cache-Control": cacheControl,
        "X-Content-Type-Options": "nosniff",
      };
      if (ext === ".html") {
        headers["X-Frame-Options"] = "SAMEORIGIN";
        headers["Referrer-Policy"] = "strict-origin-when-cross-origin";
      }

      res.writeHead(200, headers);
      if (req.method === "HEAD") {
        res.end();
        return;
      }
      const data = await readFile(found.path);
      res.end(data);
    } catch (err) {
      console.error("[http-server] unhandled request error:", err);
      if (!res.headersSent) {
        sendJson(res, 500, { error: "internal_error" });
      } else if (!res.writableEnded) {
        res.end();
      }
    }
  });
}

function safeRealpath(p: string): string {
  try {
    return realpathSync(p);
  } catch {
    return path.resolve(p);
  }
}

const isMainModule =
  process.argv[1] !== undefined &&
  safeRealpath(process.argv[1]) === safeRealpath(fileURLToPath(import.meta.url));

if (isMainModule) {
  const server = createKpscHttpServer(repoRoot);
  server.listen(port, host, () => {
    console.log(`KPSC Self-Study web + API listening on http://${host}:${port}`);
  });
}
