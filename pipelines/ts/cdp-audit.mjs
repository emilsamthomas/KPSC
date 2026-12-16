#!/usr/bin/env node
/** Headless Chrome CDP browser audit against apps/web/dist (desktop + mobile). */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";

const DIST = path.resolve("apps/web/dist");
const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".webmanifest": "application/manifest+json",
};

const routes = process.argv.slice(2);
if (routes.length === 0) {
  routes.push("/", "/papers/", "/lessons/", "/flashcards/", "/dossiers/", "/mains/");
}

function startStaticServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = (req.url || "/").split("?")[0];
      let filePath = path.join(DIST, decodeURIComponent(urlPath));
      if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
        filePath = path.join(filePath, "index.html");
      }
      if (!fs.existsSync(filePath)) {
        res.writeHead(404);
        res.end("Not Found");
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      resolve({ server, port: addr.port });
    });
  });
}

async function waitForCdp(port) {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      if (res.ok) {
        const list = await res.json();
        const page = list.find((t) => t.type === "page" && t.webSocketDebuggerUrl);
        if (page) return page.webSocketDebuggerUrl;
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("Timed out waiting for Chrome CDP");
}

function createCdpClient(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    let nextId = 1;
    const pending = new Map();
    const listeners = [];
    ws.addEventListener("open", () => {
      resolve({
        send(method, params = {}) {
          const id = nextId++;
          return new Promise((res, rej) => {
            pending.set(id, { res, rej });
            ws.send(JSON.stringify({ id, method, params }));
          });
        },
        onEvent(fn) {
          listeners.push(fn);
        },
        close() {
          try { ws.close(); } catch {}
        },
      });
    });
    ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && pending.has(msg.id)) {
        const { res, rej } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) rej(new Error(msg.error.message));
        else res(msg.result);
      } else if (msg.method) {
        for (const fn of listeners) fn(msg);
      }
    });
    ws.addEventListener("error", reject);
  });
}

const { server, port: httpPort } = await startStaticServer();
const cdpPort = 9222 + Math.floor(Math.random() * 500);
const userDataDir = path.join(process.env.TEMP || "C:\\Temp", `kpsc-cdp-${Date.now()}`);
const chrome = spawn(CHROME, [
  "--headless=new",
  "--disable-gpu",
  "--no-first-run",
  "--no-default-browser-check",
  `--remote-debugging-port=${cdpPort}`,
  `--user-data-dir=${userDataDir}`,
  "about:blank",
], { stdio: "ignore" });

try {
  const wsUrl = await waitForCdp(cdpPort);
  const cdp = await createCdpClient(wsUrl);
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Log.enable");

  const results = [];
  for (const route of routes) {
    const consoleErrors = [];
    const pageErrors = [];
    const handler = (msg) => {
      if (msg.method === "Runtime.exceptionThrown") {
        pageErrors.push(msg.params?.exceptionDetails?.text || "exception");
      } else if (msg.method === "Runtime.consoleAPICalled" && msg.params?.type === "error") {
        consoleErrors.push((msg.params.args || []).map((a) => a.value || a.description).join(" "));
      }
    };
    cdp.onEvent(handler);

    // Desktop 1280x800
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    await cdp.send("Page.navigate", { url: `http://127.0.0.1:${httpPort}${route}` });
    await new Promise((r) => setTimeout(r, 1100));

    const desktopCheck = await cdp.send("Runtime.evaluate", {
      expression: `JSON.stringify({
        title: document.title,
        h1: document.querySelector("h1")?.textContent?.trim() || "",
        overflowX: document.documentElement.scrollWidth > window.innerWidth + 2,
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth,
        bodyLen: document.body?.innerText?.length || 0,
        hasAudioBtn: !!document.querySelector('[aria-label*="Audio"], [aria-label*="Read"], [data-read-aloud]'),
        paperCards: document.querySelectorAll('a[href^="/papers/"]').length,
        askedBefore: document.body?.innerText?.includes("Asked Before") || false,
        bhashaNighandu: document.body?.innerText?.includes("Bhasha Nighandu") || false,
        caseStudies: document.body?.innerText?.includes("Case Studies") || false
      })`,
      returnByValue: true,
    });

    // Mobile 390x844
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await new Promise((r) => setTimeout(r, 250));
    const mobileCheck = await cdp.send("Runtime.evaluate", {
      expression: `JSON.stringify({
        overflowX: document.documentElement.scrollWidth > window.innerWidth + 2,
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth
      })`,
      returnByValue: true,
    });

    results.push({
      route,
      desktop: JSON.parse(desktopCheck.result.value),
      mobile: JSON.parse(mobileCheck.result.value),
      consoleErrors,
      pageErrors,
    });
  }

  console.log(JSON.stringify(results, null, 2));
  cdp.close();
  const anyErr = results.some((r) => r.consoleErrors.length > 0 || r.pageErrors.length > 0 || r.desktop.overflowX || r.mobile.overflowX);
  if (anyErr) process.exitCode = 1;
} finally {
  chrome.kill();
  server.close();
  try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
}
