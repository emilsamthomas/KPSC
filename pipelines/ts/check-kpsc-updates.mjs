#!/usr/bin/env node
/**
 * Weekly Official Kerala PSC Watcher
 * Checks official keralapsc.gov.in Question Paper, Provisional Key, Final Key,
 * and Syllabus listing pages against registered URLs in content/sources/*.json,
 * updating config/kpsc-watcher-state.json with any newly discovered PDF links.
 *
 * Modes:
 *   node pipelines/ts/check-kpsc-updates.mjs --self-test
 *   node pipelines/ts/check-kpsc-updates.mjs --dry-run
 *   node pipelines/ts/check-kpsc-updates.mjs
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const WATCH_ENDPOINTS = [
  { id: "kpsc_qp", label: "KPSC Previous Question Papers", url: "https://www.keralapsc.gov.in/previous-question-papers" },
  { id: "kpsc_omr_key", label: "KPSC Answer Keys (OMR Exams)", url: "https://www.keralapsc.gov.in/answerkey_omrexams" },
  { id: "kpsc_syllabus", label: "KPSC Postwise Syllabus", url: "https://www.keralapsc.gov.in/syllabus1" },
  { id: "kpsc_dept_syllabus", label: "KPSC Departmental Syllabus", url: "https://www.keralapsc.gov.in/dept-syllabus" },
];

export function extractKpscPdfLinks(html, baseUrl) {
  const out = [];
  const seen = new Set();
  const anchorRe = /<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let match;
  while ((match = anchorRe.exec(String(html || ""))) !== null) {
    const rawHref = match[1].trim();
    const rawText = match[2].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    if (!rawHref) continue;
    let absUrl;
    try {
      absUrl = new URL(rawHref, baseUrl).toString();
    } catch {
      continue;
    }
    const lower = absUrl.toLowerCase();
    if (!lower.endsWith(".pdf") && !lower.includes("/sites/default/files/")) continue;
    if (seen.has(absUrl)) continue;
    seen.add(absUrl);
    out.push({
      url: absUrl,
      label: rawText || path.basename(new URL(absUrl).pathname),
    });
  }
  return out;
}

export function loadKnownSourceUrls(repoRoot) {
  const srcDir = path.join(repoRoot, "content", "sources");
  const urls = new Set();
  if (!fs.existsSync(srcDir)) return urls;
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile() && entry.name.endsWith(".json")) {
        try {
          const doc = JSON.parse(fs.readFileSync(full, "utf8"));
          if (typeof doc.url === "string" && doc.url.trim()) {
            urls.add(doc.url.trim().toLowerCase());
          }
        } catch {
          // Ignore malformed file in watcher helper; validate.ts handles schema checks
        }
      }
    }
  }
  walk(srcDir);
  return urls;
}

export function buildWatcherPrBody(statePayload) {
  const checkedAt = statePayload?.checked_at ?? new Date().toISOString();
  const count = Number(statePayload?.new_official_links_count ?? 0);
  const endpoints = Array.isArray(statePayload?.endpoints) ? statePayload.endpoints : [];
  const links = Array.isArray(statePayload?.sample_new_links) ? statePayload.sample_new_links : [];

  const rows = endpoints
    .map(
      (ep) =>
        `| \`${ep.id}\` | ${ep.status ?? "err"} | ${ep.pdf_links_seen ?? 0} | ${ep.new_links ?? 0} |`,
    )
    .join("\n");

  const linkList =
    links.length > 0
      ? links
          .slice(0, 35)
          .map((item) => `- [${item.label}](${item.url}) (\`${item.endpoint}\`)`)
          .join("\n")
      : "- No new PDF URLs detected in this run.";

  return [
    `## Weekly Official KPSC Release Snapshot (${checkedAt.slice(0, 10)})`,
    "",
    `Detected **${count}** new official PDF link(s) on \`keralapsc.gov.in\` compared against \`content/sources/*.json\`.`,
    "",
    "| Endpoint | HTTP | PDFs Seen | New Links |",
    "| :--- | :---: | :---: | :---: |",
    rows || "| (none) | — | 0 | 0 |",
    "",
    "### Newly Discovered Official PDFs",
    linkList,
    "",
    "### Ready-to-Merge Ingestion Checklist",
    "```bash",
    "python pipelines/py/ingest_2014_2025_expansion.py --refresh-catalog --tier A --batch-size 12",
    "python pipelines/py/enrich_pyq_explanations.py",
    "npm run build:web && npm run check && python pipelines/py/gdrive_sync.py --verify-only",
    "```",
    "",
    "This PR updates `config/kpsc-watcher-state.json` cleanly and can be merged after running ingestion or acknowledging the snapshot.",
  ].join("\n");
}

function runSelfTest() {
  const fixtureHtml = `
    <html><body>
      <ul>
        <li><a href="/sites/default/files/2026-12/ldc-105-2026-m.pdf">LDC 105/2026 Question Paper</a></li>
        <li><a href="https://www.keralapsc.gov.in/sites/default/files/2026-12/ldc-105-2026-final.pdf"><span>LDC Final Key</span></a></li>
        <li><a href="/sites/default/files/2026-12/ldc-105-2026-m.pdf">Duplicate Link</a></li>
        <li><a href="/about-us">About KPSC</a></li>
      </ul>
    </body></html>
  `;
  const links = extractKpscPdfLinks(fixtureHtml, "https://www.keralapsc.gov.in/question-papers");
  assert.equal(links.length, 2, "Expected deduplication to 2 PDF links");
  assert.equal(links[0].url, "https://www.keralapsc.gov.in/sites/default/files/2026-12/ldc-105-2026-m.pdf");
  assert.equal(links[0].label, "LDC 105/2026 Question Paper");
  assert.equal(links[1].label, "LDC Final Key");
  const prMd = buildWatcherPrBody({
    checked_at: "2026-12-14T00:00:00Z",
    endpoints: [{ id: "kpsc_omr_key", status: 200, pdf_links_seen: 2, new_links: 1 }],
    new_official_links_count: 1,
    sample_new_links: [{ endpoint: "kpsc_omr_key", url: links[1].url, label: links[1].label }],
  });
  assert.ok(prMd.includes("ingest_2014_2025_expansion.py"), "PR body missing ingestion command");
  assert.ok(prMd.includes(links[1].url), "PR body missing discovered URL");
  console.log("[kpsc-watcher] Self-test passed (2/2 PDF links extracted, deduplicated, and PR body verified).");
}

async function fetchPageHtml(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent": "KPSC-Self-Study-Watcher/1.0 (+https://kpsc-self-study.web.app)",
        Accept: "text/html,application/xhtml+xml",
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
  const rawArgs = process.argv.slice(2);
  const args = new Set(rawArgs);
  if (args.has("--self-test")) {
    runSelfTest();
    return;
  }

  let emitPrBodyPath = null;
  const prIdx = rawArgs.indexOf("--emit-pr-body");
  if (prIdx >= 0 && rawArgs[prIdx + 1]) {
    emitPrBodyPath = path.resolve(rawArgs[prIdx + 1]);
  }

  const dryRun = args.has("--dry-run");
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
  const knownUrls = loadKnownSourceUrls(repoRoot);
  const endpointsSummary = [];
  const newlyDiscovered = [];

  for (const ep of WATCH_ENDPOINTS) {
    const resp = await fetchPageHtml(ep.url);
    if (!resp.ok) {
      endpointsSummary.push({
        id: ep.id,
        url: ep.url,
        status: resp.status,
        error: resp.error ?? `HTTP ${resp.status}`,
        pdf_links_seen: 0,
        new_links: 0,
      });
      continue;
    }
    const links = extractKpscPdfLinks(resp.html, ep.url);
    const fresh = links.filter((l) => !knownUrls.has(l.url.toLowerCase()));
    for (const item of fresh.slice(0, 25)) {
      newlyDiscovered.push({ endpoint: ep.id, url: item.url, label: item.label });
    }
    endpointsSummary.push({
      id: ep.id,
      url: ep.url,
      status: resp.status,
      pdf_links_seen: links.length,
      new_links: fresh.length,
    });
  }

  const statePayload = {
    checked_at: new Date().toISOString(),
    known_sources_count: knownUrls.size,
    endpoints: endpointsSummary,
    new_official_links_count: newlyDiscovered.length,
    sample_new_links: newlyDiscovered.slice(0, 50),
  };

  if (!dryRun) {
    const outPath = path.join(repoRoot, "config", "kpsc-watcher-state.json");
    fs.writeFileSync(outPath, `${JSON.stringify(statePayload, null, 2)}\n`, "utf8");
  }
  if (emitPrBodyPath) {
    fs.writeFileSync(emitPrBodyPath, `${buildWatcherPrBody(statePayload)}\n`, "utf8");
  }
  console.log(JSON.stringify(statePayload, null, 2));
}

const invokedDirectly =
  Boolean(process.argv[1]) &&
  fs.realpathSync(fileURLToPath(import.meta.url)).toLowerCase() ===
    fs.realpathSync(path.resolve(process.argv[1])).toLowerCase();

if (invokedDirectly) {
  await main();
}
