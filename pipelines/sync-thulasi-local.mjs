#!/usr/bin/env node
/**
 * Private Local-Only KPSC Thulasi Application Sync CLI (Human-in-the-Loop CAPTCHA)
 *
 * Security & Ethics Guardrails:
 * - Strictly local CLI — reads credentials ONLY from gitignored `.env.local` (or env vars).
 * - Never logs, prints, or persists passwords.
 * - Headed Chromium only: auto-fills User ID & Password, pauses for you to solve the
 *   official Thulasi CAPTCHA manually, and hard-aborts on any login error (zero retries).
 * - Read-only navigation with polite human-paced delays (1.5s–2.5s) and a 10-minute cooldown.
 * - Writes normalized snapshot to gitignored `storage/sync/thulasi-applications.local.json`
 *   and POSTs to localhost `http://127.0.0.1:8787/api/local/thulasi-sync` if running.
 *
 * Usage:
 *   npm run thulasi:sync:local                # Live headed Playwright sync
 *   npm run thulasi:sync:local -- --force     # Bypass 10-minute cooldown
 *   npm run thulasi:sync:local -- --dump-html # Also save post-login table HTML to storage/sync/thulasi-debug/
 *   npm run thulasi:sync:local -- --dry-run   # Test parser + local snapshot merge with built-in sample HTML
 */

import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const SYNC_DIR = path.join(REPO_ROOT, "storage", "sync");
const SNAPSHOT_FILE = path.join(SYNC_DIR, "thulasi-applications.local.json");
const META_FILE = path.join(SYNC_DIR, "thulasi-sync-meta.json");
const PROFILE_DIR = path.join(SYNC_DIR, "thulasi-browser-profile");
const DEBUG_DIR = path.join(SYNC_DIR, "thulasi-debug");

const THULASI_URL = "https://thulasi.psc.kerala.gov.in/thulasi/";
const COOLDOWN_MS = 10 * 60 * 1000; // 10 minutes polite minimum interval

const args = new Set(process.argv.slice(2));
const DRY_RUN = args.has("--dry-run");
const FORCE = args.has("--force");
const DUMP_HTML = args.has("--dump-html");

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function randomHumanDelay(minMs = 1500, maxMs = 2600) {
  return sleep(Math.floor(minMs + Math.random() * (maxMs - minMs)));
}

async function loadDotEnvLocal() {
  const envMap = {};
  try {
    const raw = await readFile(path.join(REPO_ROOT, ".env.local"), "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq === -1) continue;
      const key = trimmed.slice(0, eq).trim();
      let val = trimmed.slice(eq + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      envMap[key] = val;
    }
  } catch {
    // .env.local optional if env vars are exported directly
  }
  return {
    userId: (process.env.THULASI_USER_ID ?? envMap.THULASI_USER_ID ?? "").trim(),
    password: (process.env.THULASI_PASSWORD ?? envMap.THULASI_PASSWORD ?? "").trim(),
    syncToken: (process.env.THULASI_LOCAL_SYNC_TOKEN ?? envMap.THULASI_LOCAL_SYNC_TOKEN ?? "").trim(),
    apiBase: (process.env.KPSC_LOCAL_API_URL ?? envMap.KPSC_LOCAL_API_URL ?? "http://127.0.0.1:8787").replace(/\/+$/, ""),
  };
}

function normalizeCategoryNo(raw) {
  const m = String(raw ?? "").match(/(\d{1,4})\s*[/-]\s*(\d{4})/);
  if (!m) return "";
  return `${m[1].padStart(3, "0")}/${m[2]}`;
}

function canonicalCatKey(raw) {
  const m = String(raw ?? "").match(/(\d{1,4})\s*[/-]\s*(\d{4})/);
  if (!m) return "";
  return `${Number(m[1])}/${m[2]}`;
}

function toIsoDate(raw) {
  const s = String(raw ?? "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const dmy = s.match(/(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (!dmy) return null;
  return `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
}

function extractAllIsoDates(text) {
  const out = [];
  const re = /\b(\d{1,2}[/-]\d{1,2}[/-]\d{4}|\d{4}-\d{2}-\d{2})\b/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    const iso = toIsoDate(m[1]);
    if (iso && !out.includes(iso)) out.push(iso);
  }
  return out;
}

function inferStatusFromRow(text, tabHint) {
  const lower = `${tabHint} ${text}`.toLowerCase();
  if (lower.includes("disposed") || lower.includes("rejected") || lower.includes("cancelled") || lower.includes("not shortlisted")) {
    return "disposed";
  }
  if (lower.includes("admission ticket") || lower.includes("hall ticket") || lower.includes("admitted")) {
    return "admitted";
  }
  if (lower.includes("confirm now") || lower.includes("confirmation pending") || lower.includes("pending confirmation")) {
    return "confirmation_pending";
  }
  if (lower.includes("confirmed")) {
    return "confirmed";
  }
  if (lower.includes("shortlist") || lower.includes("ranked list") || lower.includes("probability list")) {
    return "result_published";
  }
  return "applied_active";
}

function inferDisposedReason(text) {
  const lower = String(text ?? "").toLowerCase();
  if (lower.includes("reject")) return "rejected";
  if (lower.includes("not shortlisted") || lower.includes("not included")) return "not_shortlisted";
  if (lower.includes("cancel")) return "cancelled";
  if (lower.includes("completed") || lower.includes("over") || lower.includes("attended")) return "exam_completed";
  return "other";
}

function stripTags(html) {
  return String(html ?? "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Header-aware parser for Thulasi HTML tables (used both in `--dry-run` and live Playwright scraping).
 */
export function parseThulasiTablesFromHtml(html, tabHint = "active") {
  const rows = [];
  const tableMatches = html.match(/<table[\s\S]*?<\/table>/gi) ?? [];

  for (const tableHtml of tableMatches) {
    const trMatches = tableHtml.match(/<tr[\s\S]*?<\/tr>/gi) ?? [];
    if (trMatches.length < 2) continue;

    let headers = [];
    for (const tr of trMatches) {
      const ths = (tr.match(/<th[\s\S]*?<\/th>/gi) ?? []).map((cell) => stripTags(cell).toLowerCase());
      if (ths.length >= 2) {
        headers = ths;
        continue;
      }
      const tds = (tr.match(/<td[\s\S]*?<\/td>/gi) ?? []).map((cell) => stripTags(cell));
      if (tds.length < 2) continue;

      const joined = tds.join(" | ");
      const cat = normalizeCategoryNo(joined);
      if (!cat) continue;

      const findByHeader = (patterns) => {
        for (let i = 0; i < headers.length && i < tds.length; i++) {
          if (patterns.some((p) => headers[i].includes(p))) {
            return tds[i];
          }
        }
        return "";
      };

      const postName =
        findByHeader(["post", "name of post", "designation", "exam"]) ||
        tds.find((c) => c.length > 4 && !/^\d+$/.test(c) && !normalizeCategoryNo(c) && !toIsoDate(c)) ||
        `KPSC Post (${cat})`;

      const dept =
        findByHeader(["department", "district", "office"]) ||
        "Kerala PSC / Statewide";

      const appDateRaw = findByHeader(["applied", "application date", "submitted"]);
      const examDateRaw = findByHeader(["exam date", "date of exam", "test date"]);
      const confWindowRaw = findByHeader(["confirmation", "confirm"]);
      const regRaw = findByHeader(["register", "reg no", "reg. no", "roll"]);
      const statusRaw = findByHeader(["status", "remark", "stage", "action"]);

      const allDates = extractAllIsoDates(joined);
      const application_date = toIsoDate(appDateRaw) ?? allDates[0] ?? null;
      const exam_date = toIsoDate(examDateRaw) ?? (allDates.length > 1 ? allDates[1] : null);
      const confDates = extractAllIsoDates(confWindowRaw);
      const confirmation_window_start = confDates.length >= 2 ? confDates[0] : null;
      const confirmation_window_end = confDates.length >= 2 ? confDates[1] : confDates[0] ?? null;

      const regMatch = (regRaw || joined).match(/\b(\d{6,10})\b/);
      const register_no = regMatch ? regMatch[1] : null;

      const status = inferStatusFromRow(`${statusRaw} ${joined}`, tabHint);
      const disposed_reason = status === "disposed" ? inferDisposedReason(`${statusRaw} ${joined}`) : null;
      const disposed_note = status === "disposed" ? (statusRaw || `Disposed on Thulasi (${tabHint} tab)`) : null;

      rows.push({
        category_no: cat,
        post_name: postName,
        department_or_district: dept,
        application_date,
        exam_date,
        confirmation_window_start,
        confirmation_window_end,
        register_no,
        status,
        disposed_reason,
        disposed_note,
        status_note: `Synced from Thulasi (${tabHint} tab)`,
      });
    }
  }
  return rows;
}

const DRY_RUN_SAMPLE_HTML = {
  active: `
    <table>
      <tr><th>Sl No</th><th>Category No</th><th>Name of Post</th><th>Department / District</th><th>Application Date</th><th>Confirmation Window</th><th>Status</th></tr>
      <tr><td>1</td><td>227/2026</td><td>Police Constable (Trainee)</td><td>Kerala Police / Armed Police Battalion</td><td>15/06/2026</td><td>18/12/2026 - 28/12/2026</td><td>Confirmation Pending</td></tr>
    </table>
  `,
  admitted: `
    <table>
      <tr><th>Sl No</th><th>Category No</th><th>Name of Post</th><th>Department</th><th>Exam Date</th><th>Register No</th><th>Status</th></tr>
      <tr><td>1</td><td>051/2026</td><td>Degree Level Common Preliminary Examination</td><td>Various Departments</td><td>11/02/2027</td><td>2048192</td><td>Admitted — Admission Ticket Available</td></tr>
    </table>
  `,
  disposed: `
    <table>
      <tr><th>Sl No</th><th>Category No</th><th>Name of Post</th><th>Department / District</th><th>Application Date</th><th>Remark</th></tr>
      <tr><td>1</td><td>503/2023</td><td>Lower Division Clerk (LDC)</td><td>Various / Ernakulam</td><td>20/12/2023</td><td>Disposed — Exam Completed</td></tr>
    </table>
  `,
};

function mergeRowsLocally(existingApps, syncedRows, nowIso) {
  const byKey = new Map();
  for (const app of existingApps) {
    const k = canonicalCatKey(app.category_no);
    if (k) byKey.set(k, { ...app });
  }
  let added = 0;
  let updated = 0;
  for (const row of syncedRows) {
    const k = canonicalCatKey(row.category_no);
    if (!k) continue;
    const prev = byKey.get(k);
    if (!prev) {
      byKey.set(k, {
        application_id: `thulasi-${k.replace(/[^a-z0-9]+/g, "-")}-${Date.now().toString(36)}`,
        category_no: row.category_no,
        post_name: row.post_name,
        department_or_district: row.department_or_district || "Kerala PSC / Statewide",
        application_date: row.application_date ?? null,
        exam_date: row.exam_date ?? null,
        confirmation_window_start: row.confirmation_window_start ?? null,
        confirmation_window_end: row.confirmation_window_end ?? null,
        register_no: row.register_no ?? null,
        status: row.status,
        disposed_reason: row.status === "disposed" ? (row.disposed_reason ?? "other") : null,
        disposed_note: row.status === "disposed" ? (row.disposed_note ?? null) : null,
        result_stage: null,
        result_url: null,
        exam_id: null,
        status_history: [
          {
            from_status: null,
            to_status: row.status,
            changed_at: nowIso,
            source: "import",
            note: row.status_note ?? "Synced from Thulasi portal",
          },
        ],
        created_at: nowIso,
        updated_at: nowIso,
      });
      added++;
    } else {
      const changed =
        prev.status !== row.status ||
        (row.exam_date && row.exam_date !== prev.exam_date) ||
        (row.register_no && row.register_no !== prev.register_no) ||
        (row.confirmation_window_end && row.confirmation_window_end !== prev.confirmation_window_end);
      if (changed) {
        if (prev.status !== row.status) {
          prev.status_history = [
            ...(prev.status_history ?? []),
            {
              from_status: prev.status,
              to_status: row.status,
              changed_at: nowIso,
              source: "import",
              note: row.status_note ?? "Synced from Thulasi portal",
            },
          ];
          prev.status = row.status;
        }
        prev.exam_date = row.exam_date ?? prev.exam_date;
        prev.register_no = row.register_no ?? prev.register_no;
        prev.confirmation_window_start = row.confirmation_window_start ?? prev.confirmation_window_start;
        prev.confirmation_window_end = row.confirmation_window_end ?? prev.confirmation_window_end;
        if (row.status === "disposed" && !prev.disposed_note && row.disposed_note) {
          prev.disposed_note = row.disposed_note;
          prev.disposed_reason = row.disposed_reason ?? "other";
        }
        prev.updated_at = nowIso;
        updated++;
      }
    }
  }
  return { applications: Array.from(byKey.values()), added, updated };
}

async function checkCooldown() {
  if (FORCE || DRY_RUN) return;
  try {
    const meta = JSON.parse(await readFile(META_FILE, "utf8"));
    const lastMs = Date.parse(meta?.last_sync_at ?? "");
    if (Number.isFinite(lastMs)) {
      const elapsed = Date.now() - lastMs;
      if (elapsed < COOLDOWN_MS) {
        const waitMin = Math.ceil((COOLDOWN_MS - elapsed) / 60_000);
        console.error(
          `[thulasi:sync:local] Polite cooldown active (${waitMin}m remaining). Use --force to override.`,
        );
        process.exit(1);
      }
    }
  } catch {
    // No previous run recorded
  }
}

async function scrapeLiveWithPlaywright(config) {
  let playwright;
  try {
    playwright = await import("playwright");
  } catch {
    console.error(
      "[thulasi:sync:local] Playwright is not installed locally.\n" +
        "Install once on your PC with:\n" +
        "  npm install --no-save playwright && npx playwright install chromium",
    );
    process.exit(1);
  }

  await mkdir(PROFILE_DIR, { recursive: true });
  if (DUMP_HTML) await mkdir(DEBUG_DIR, { recursive: true });

  console.log("[thulasi:sync:local] Launching visible Chromium window (human-in-the-loop CAPTCHA)...");
  const context = await playwright.chromium.launchPersistentContext(PROFILE_DIR, {
    headless: false,
    viewport: { width: 1280, height: 860 },
  });

  const page = context.pages()[0] ?? (await context.newPage());
  const extracted = [];

  try {
    await page.goto(THULASI_URL, { waitUntil: "domcontentloaded", timeout: 45_000 });
    await randomHumanDelay(1200, 1800);

    const loginFormVisible = await page.locator('input[type="password"]').first().isVisible().catch(() => false);

    if (loginFormVisible) {
      if (config.userId) {
        const userInput = page.locator('input[name*="user" i], input[id*="user" i], input[type="text"]').first();
        await userInput.fill(config.userId).catch(() => {});
      }
      if (config.password) {
        const passInput = page.locator('input[type="password"]').first();
        await passInput.fill(config.password).catch(() => {});
      }
      const captchaInput = page.locator('input[name*="captcha" i], input[id*="captcha" i], input[placeholder*="code" i]').first();
      await captchaInput.focus().catch(() => {});

      console.log("\n>>> Action required in the Chromium window:");
      console.log("    1. Type the Thulasi CAPTCHA (Access Code) and click Login.");
      console.log("    2. Dismiss any KPSC notice/pop-up if shown.");
      console.log("    Waiting up to 3 minutes for dashboard to load...\n");

      const deadline = Date.now() + 180_000;
      let loggedIn = false;
      while (Date.now() < deadline) {
        const bodyText = await page.locator("body").innerText().catch(() => "");
        if (/account\s+locked|invalid\s+user|wrong\s+password|incorrect\s+captcha|not\s+validating\s+data/i.test(bodyText)) {
          throw new Error(
            "Thulasi displayed a login error or validation warning — aborting immediately (no automatic retry to protect your account).",
          );
        }
        const stillHasPassword = await page.locator('input[type="password"]').first().isVisible().catch(() => false);
        if (!stillHasPassword && /my\s+applications|my\s+profile|admission\s+ticket|logout/i.test(bodyText)) {
          loggedIn = true;
          break;
        }
        await sleep(1500);
      }

      if (!loggedIn) {
        throw new Error("Timed out waiting for Thulasi login completion.");
      }
    }

    console.log("[thulasi:sync:local] Logged in. Reading My Applications tabs politely...");
    await randomHumanDelay(1500, 2400);

    const myAppsLink = page.locator('a:has-text("My Applications"), button:has-text("My Applications")').first();
    if (await myAppsLink.isVisible().catch(() => false)) {
      await myAppsLink.click();
      await page.waitForLoadState("domcontentloaded").catch(() => {});
      await randomHumanDelay(1800, 2600);
    }

    const tabsToCheck = [
      { key: "active", labels: ["Active", "Applied", "All Applications"] },
      { key: "admitted", labels: ["Admitted", "Admission Ticket"] },
      { key: "disposed", labels: ["Disposed", "Rejected"] },
      { key: "confirmation", labels: ["Confirmation"] },
    ];

    for (const tab of tabsToCheck) {
      for (const label of tab.labels) {
        const el = page.locator(`a:has-text("${label}"), button:has-text("${label}"), li:has-text("${label}")`).first();
        if (await el.isVisible().catch(() => false)) {
          await el.click().catch(() => {});
          await randomHumanDelay(1600, 2500);
          break;
        }
      }
      const html = await page.content();
      if (DUMP_HTML) {
        await writeFile(path.join(DEBUG_DIR, `thulasi-${tab.key}.html`), html, "utf8");
      }
      const parsed = parseThulasiTablesFromHtml(html, tab.key);
      console.log(`  - ${tab.key} tab: found ${parsed.length} application row(s)`);
      extracted.push(...parsed);
    }
  } finally {
    await context.close().catch(() => {});
  }

  return extracted;
}

async function main() {
  const config = await loadDotEnvLocal();
  await checkCooldown();

  const nowIso = new Date().toISOString();
  let syncedRows = [];

  if (DRY_RUN) {
    console.log("[thulasi:sync:local] Running in --dry-run mode with sample Thulasi HTML fixtures...");
    for (const [tabKey, html] of Object.entries(DRY_RUN_SAMPLE_HTML)) {
      syncedRows.push(...parseThulasiTablesFromHtml(html, tabKey));
    }
  } else {
    syncedRows = await scrapeLiveWithPlaywright(config);
  }

  const priority = {
    result_published: 5,
    admitted: 4,
    confirmation_pending: 3,
    confirmed: 2,
    disposed: 2,
    applied_active: 1,
  };
  const dedupedByKey = new Map();
  for (const row of syncedRows) {
    const k = canonicalCatKey(row.category_no);
    if (!k) continue;
    const prev = dedupedByKey.get(k);
    if (!prev || (priority[row.status] ?? 0) >= (priority[prev.status] ?? 0)) {
      dedupedByKey.set(k, {
        ...prev,
        ...row,
        application_date: row.application_date ?? prev?.application_date ?? null,
        exam_date: row.exam_date ?? prev?.exam_date ?? null,
        confirmation_window_start: row.confirmation_window_start ?? prev?.confirmation_window_start ?? null,
        confirmation_window_end: row.confirmation_window_end ?? prev?.confirmation_window_end ?? null,
        register_no: row.register_no ?? prev?.register_no ?? null,
      });
    }
  }
  const finalRows = Array.from(dedupedByKey.values());

  let syncedViaApi = false;
  try {
    const headers = { "Content-Type": "application/json" };
    if (config.syncToken) headers["X-Local-Sync-Token"] = config.syncToken;
    const res = await fetch(`${config.apiBase}/api/local/thulasi-sync`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        synced_at: nowIso,
        source: DRY_RUN ? "local_dry_run" : "local_playwright_sync",
        applications: finalRows,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      syncedViaApi = true;
      console.log(
        `[thulasi:sync:local] Synced via local API (${config.apiBase}): ` +
          `${data.added_count} added, ${data.updated_count} updated, ${data.total} total.`,
      );
    }
  } catch {
    // Local API not running — fall back to writing snapshot file directly
  }

  if (!syncedViaApi) {
    await mkdir(SYNC_DIR, { recursive: true });
    let existingApps = [];
    try {
      const prev = JSON.parse(await readFile(SNAPSHOT_FILE, "utf8"));
      if (Array.isArray(prev.applications)) existingApps = prev.applications;
    } catch {
      existingApps = [];
    }
    const merged = mergeRowsLocally(existingApps, finalRows, nowIso);
    await writeFile(
      SNAPSHOT_FILE,
      `${JSON.stringify({ version: 1, synced_at: nowIso, source: DRY_RUN ? "local_dry_run" : "local_playwright_sync", applications: merged.applications }, null, 2)}\n`,
      "utf8",
    );
    console.log(
      `[thulasi:sync:local] Saved local snapshot (${SNAPSHOT_FILE}): ` +
        `${merged.added} added, ${merged.updated} updated, ${merged.applications.length} total.`,
    );
  }

  if (!DRY_RUN) {
    await mkdir(SYNC_DIR, { recursive: true });
    await writeFile(META_FILE, `${JSON.stringify({ last_sync_at: nowIso }, null, 2)}\n`, "utf8");
  }
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isDirectRun) {
  main().catch((err) => {
    console.error(`[thulasi:sync:local] Error: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  });
}
