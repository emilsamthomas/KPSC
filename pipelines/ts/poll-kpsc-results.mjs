#!/usr/bin/env node
/**
 * Server-Side Public Kerala PSC Result & Notification Feed Poller
 * Polls public keralapsc.gov.in listing pages (Shortlists, Probability Lists,
 * Ranked Lists, Provisional/Final Answer Keys, Exam Calendar) — zero Thulasi
 * passwords or captcha scraping — extracts Category Numbers (NNN/YYYY),
 * deduplicates, and writes content/calendar/kpsc-results-feed.json.
 *
 * Usage:
 *   node pipelines/ts/poll-kpsc-results.mjs --self-test
 *   node pipelines/ts/poll-kpsc-results.mjs --dry-run
 *   node pipelines/ts/poll-kpsc-results.mjs
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RESULT_ENDPOINTS = [
  { id: "kpsc_shortlist", default_type: "shortlist", url: "https://www.keralapsc.gov.in/shortlists" },
  { id: "kpsc_ranked_list", default_type: "ranked_list", url: "https://www.keralapsc.gov.in/rankedlist" },
  { id: "kpsc_omr_key", default_type: "final_key", url: "https://www.keralapsc.gov.in/answerkey_omrexams" },
  { id: "kpsc_online_key", default_type: "final_key", url: "https://www.keralapsc.gov.in/answerkey_onlineexams" },
  { id: "kpsc_exam_calendar", default_type: "exam_calendar", url: "https://www.keralapsc.gov.in/examinations" },
];

export function extractCategoryNos(text) {
  const out = [];
  const seen = new Set();
  const re = /\b(\d{1,4})\s*\/\s*(20\d{2})\b/g;
  let m;
  while ((m = re.exec(String(text || ""))) !== null) {
    const num = m[1].length < 3 ? m[1].padStart(3, "0") : m[1];
    const norm = `${num}/${m[2]}`;
    const key = `${Number(m[1])}/${m[2]}`;
    if (!seen.has(key)) {
      seen.add(key);
      out.push(norm);
    }
  }
  return out;
}

export function classifyFeedType(title, url, defaultType) {
  const text = `${title} ${url}`.toLowerCase();
  if (text.includes("provisional") && text.includes("key")) return "provisional_key";
  if (text.includes("final") && text.includes("key")) return "final_key";
  if (text.includes("ranked list") || text.includes("rank list") || text.includes("rl_")) return "ranked_list";
  if (text.includes("probability list") || text.includes("pl_")) return "probability_list";
  if (text.includes("short list") || text.includes("shortlist") || text.includes("sl_")) return "shortlist";
  if (text.includes("exam calendar") || text.includes("programme")) return "exam_calendar";
  return defaultType;
}

export function parsePublicFeedHtml(html, baseUrl, endpointId, defaultType, todayIso) {
  const items = [];
  const seenUrls = new Set();
  const anchorRe = /<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = anchorRe.exec(String(html || ""))) !== null) {
    const rawHref = m[1].trim();
    const rawText = m[2].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    if (!rawHref || rawText.length < 4) continue;
    let absUrl;
    try {
      absUrl = new URL(rawHref, baseUrl).toString();
    } catch {
      continue;
    }
    const lowerUrl = absUrl.toLowerCase();
    const isDoc = lowerUrl.endsWith(".pdf") || lowerUrl.includes("/sites/default/files/") || lowerUrl.includes("/node/");
    if (!isDoc) continue;
    if (seenUrls.has(lowerUrl)) continue;
    const cats = extractCategoryNos(`${rawText} ${decodeURIComponent(absUrl)}`);
    if (cats.length === 0 && defaultType !== "exam_calendar") continue;
    seenUrls.add(lowerUrl);

    const itemType = classifyFeedType(rawText, absUrl, defaultType);
    const slug = `${endpointId}-${cats[0] || "cal"}-${path.basename(new URL(absUrl).pathname)}`
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 72);

    items.push({
      feed_id: slug,
      item_type: itemType,
      category_numbers: cats,
      title: rawText,
      published_at: todayIso,
      url: absUrl,
      source_endpoint: endpointId,
    });
  }
  return items;
}

function runSelfTest() {
  const sampleHtml = `
    <html><body>
      <ul>
        <li><a href="/sites/default/files/2026-12/sl-227-2026.pdf">Short List - Police Constable (Cat. No. 227/2026)</a></li>
        <li><a href="/sites/default/files/2026-12/prov-key-227-2026.pdf">Provisional Answer Key - 227/2026</a></li>
        <li><a href="/sites/default/files/2026-12/rl-503-2023.pdf">Ranked List - Lower Division Clerk (Cat. No. 503/2023)</a></li>
        <li><a href="/about">About KPSC</a></li>
      </ul>
    </body></html>
  `;
  const parsed = parsePublicFeedHtml(
    sampleHtml,
    "https://www.keralapsc.gov.in/short-list",
    "kpsc_shortlist",
    "shortlist",
    "2026-12-17",
  );
  assert.equal(parsed.length, 3);
  assert.equal(parsed[0].item_type, "shortlist");
  assert.deepEqual(parsed[0].category_numbers, ["227/2026"]);
  assert.equal(parsed[1].item_type, "provisional_key");
  assert.equal(parsed[2].item_type, "ranked_list");
  assert.deepEqual(parsed[2].category_numbers, ["503/2023"]);
  console.log("[poll-kpsc-results] Self-test passed (3/3 public KPSC feed items classified & extracted).");
}

async function fetchHtml(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-IN,en;q=0.9",
      },
    });
    if (!res.ok) return { ok: false, status: res.status, html: "" };
    return { ok: true, status: res.status, html: await res.text() };
  } catch (err) {
    return { ok: false, status: 0, html: "", error: err instanceof Error ? err.message : String(err) };
  } finally {
    clearTimeout(timer);
  }
}

async function main() {
  const args = new Set(process.argv.slice(2));
  if (args.has("--self-test")) {
    runSelfTest();
    return;
  }

  const dryRun = args.has("--dry-run");
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
  const feedPath = path.join(repoRoot, "content", "calendar", "kpsc-results-feed.json");
  const todayIso = new Date().toISOString().slice(0, 10);

  let existingItems = [];
  if (fs.existsSync(feedPath)) {
    try {
      const existing = JSON.parse(fs.readFileSync(feedPath, "utf8"));
      if (Array.isArray(existing.items)) existingItems = existing.items;
    } catch {
      existingItems = [];
    }
  }

  const byUrl = new Map();
  for (const item of existingItems) {
    if (item?.url) byUrl.set(String(item.url).toLowerCase(), item);
  }

  let discoveredCount = 0;
  for (const ep of RESULT_ENDPOINTS) {
    const resp = await fetchHtml(ep.url);
    if (!resp.ok) continue;
    const parsed = parsePublicFeedHtml(resp.html, ep.url, ep.id, ep.default_type, todayIso);
    for (const item of parsed.slice(0, 40)) {
      const key = item.url.toLowerCase();
      if (!byUrl.has(key)) {
        byUrl.set(key, item);
        discoveredCount++;
      }
    }
  }

  const mergedItems = Array.from(byUrl.values())
    .sort((a, b) => String(b.published_at || "").localeCompare(String(a.published_at || "")))
    .slice(0, 250);

  const payload = {
    version: 1,
    polled_at: new Date().toISOString(),
    source: "keralapsc.gov.in (public result & answer key feeds)",
    items: mergedItems,
  };

  if (!dryRun && discoveredCount > 0) {
    fs.mkdirSync(path.dirname(feedPath), { recursive: true });
    fs.writeFileSync(feedPath, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  }
  console.log(JSON.stringify({ ok: true, discovered_new: discoveredCount, total_items: mergedItems.length }, null, 2));
}

const invokedDirectly =
  Boolean(process.argv[1]) &&
  fs.realpathSync(fileURLToPath(import.meta.url)).toLowerCase() ===
    fs.realpathSync(path.resolve(process.argv[1])).toLowerCase();

if (invokedDirectly) {
  await main();
}
