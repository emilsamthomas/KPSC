import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PORT = 9229;
const URLS = process.argv.slice(2).length
  ? process.argv.slice(2)
  : [
      "https://kpsc-self-study.web.app/",
      "https://kpsc-self-study.web.app/lessons/lesson-kerala-renaissance-foundations/",
    ];

const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "kpsc-lcp-chrome-"));
const chrome = spawn(
  CHROME,
  [
    "--headless=new",
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${userDataDir}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-gpu",
    "about:blank",
  ],
  { stdio: "ignore" }
);

async function waitForDevTools() {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      const targets = await res.json();
      const page = targets.find((t) => t.type === "page" && t.webSocketDebuggerUrl);
      if (page) return page.webSocketDebuggerUrl;
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("Timed out waiting for Chrome DevTools");
}

function createCdp(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    let nextId = 1;
    const pending = new Map();
    const listeners = new Map();
    ws.addEventListener("open", () => {
      resolve({
        send(method, params = {}) {
          const id = nextId++;
          return new Promise((res, rej) => {
            pending.set(id, { res, rej });
            ws.send(JSON.stringify({ id, method, params }));
          });
        },
        on(event, fn) {
          if (!listeners.has(event)) listeners.set(event, []);
          listeners.get(event).push(fn);
        },
        close() {
          ws.close();
        },
      });
    });
    ws.addEventListener("error", reject);
    ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && pending.has(msg.id)) {
        const { res, rej } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) rej(new Error(msg.error.message));
        else res(msg.result);
      } else if (msg.method && listeners.has(msg.method)) {
        for (const fn of listeners.get(msg.method)) fn(msg.params);
      }
    });
  });
}

try {
  const wsUrl = await waitForDevTools();
  const cdp = await createCdp(wsUrl);
  await cdp.send("Page.enable");
  await cdp.send("Network.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width: 360,
    height: 800,
    deviceScaleFactor: 2,
    mobile: true,
  });
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  // Chrome DevTools Slow 3G: 400ms RTT, 500 Kbps down/up (~64 KB/s)
  await cdp.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: 400,
    downloadThroughput: (500 * 1024) / 8,
    uploadThroughput: (500 * 1024) / 8,
    connectionType: "cellular3g",
  });

  await cdp.send("Page.addScriptToEvaluateOnNewDocument", {
    source: `
      window.__perf = { lcp: null, lcpElement: null, fcp: null };
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          window.__perf.lcp = Math.round(entry.startTime);
          window.__perf.lcpElement = entry.element ? entry.element.tagName + (entry.element.className ? '.' + String(entry.element.className).trim().replace(/\\s+/g,'.') : '') : null;
        }
      }).observe({ type: 'largest-contentful-paint', buffered: true });
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (entry.name === 'first-contentful-paint') window.__perf.fcp = Math.round(entry.startTime);
        }
      }).observe({ type: 'paint', buffered: true });
    `,
  });

  const results = [];
  for (const url of URLS) {
    let loadedResolve;
    const loaded = new Promise((r) => (loadedResolve = r));
    cdp.on("Page.loadEventFired", () => loadedResolve?.());

    const fontBytes = [];
    cdp.on("Network.loadingFinished", (p) => {
      fontBytes.push(p);
    });

    await cdp.send("Page.navigate", { url });
    await Promise.race([loaded, new Promise((r) => setTimeout(r, 25000))]);
    await new Promise((r) => setTimeout(r, 1200));

    const evalRes = await cdp.send("Runtime.evaluate", {
      awaitPromise: true,
      returnByValue: true,
      expression: `(async () => {
        await document.fonts.ready;
        const fonts = [...document.fonts].map(f => ({
          family: f.family,
          weight: f.weight,
          status: f.status
        }));
        const resources = performance.getEntriesByType('resource').map(r => ({
          name: r.name.replace(/^https?:\\/\\/[^/]+/, ''),
          type: r.initiatorType,
          transferSize: r.transferSize,
          duration: Math.round(r.duration)
        }));
        return { perf: window.__perf, fonts, resources };
      })()`,
    });
    results.push({ url, ...evalRes.result.value });
  }

  console.log(JSON.stringify(results, null, 2));
  cdp.close();
} finally {
  chrome.kill();
  try {
    fs.rmSync(userDataDir, { recursive: true, force: true });
  } catch {}
}
