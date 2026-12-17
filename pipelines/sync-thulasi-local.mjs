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
 * Captures full Thulasi dashboard data across ALL year tabs:
 * - My Application (`scripts/application.php`) — every year tab (2026, 2025, 2024, ...)
 * - Admission Ticket (`scripts/hallticket.php`) — every year tab (direct + Common Test tickets, centers, dates, register nos)
 * - Confirmation for Exams (`scripts/Confirmation.php`) — Active Confirmation + Previous Confirmation history
 * - My Results (`scripts/results.php`) — personal published result entries
 * - Profile Messages (`scripts/message.php`) — official KPSC profile messages
 *
 * Usage:
 *   npm run thulasi:sync:local                # Live headed Playwright sync
 *   npm run thulasi:sync:local -- --force     # Bypass 10-minute cooldown
 *   npm run thulasi:sync:local -- --dump-html # Also save post-login HTML to storage/sync/thulasi-debug/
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

function randomHumanDelay(minMs = 1500, maxMs = 2500) {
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
    syncToken: (
      process.env.THULASI_LOCAL_SYNC_TOKEN ??
      envMap.THULASI_LOCAL_SYNC_TOKEN ??
      process.env.KPSC_LOCAL_SYNC_TOKEN ??
      envMap.KPSC_LOCAL_SYNC_TOKEN ??
      ""
    ).trim(),
    apiBase: (process.env.KPSC_LOCAL_API_URL ?? envMap.KPSC_LOCAL_API_URL ?? "http://127.0.0.1:8787").replace(/\/+$/, ""),
  };
}

/**
 * Strict Kerala PSC Category Number matcher:
 * - Requires forward slash `/` and realistic KPSC notification year (2010–2035)
 * - Uses negative lookbehind `(?<!\d[/-])` so DD/MM/YYYY dates like `17/12/2026` NEVER match `12/2026`!
 */
export function normalizeCategoryNo(raw) {
  const m = String(raw ?? "").match(/(?<!\d[/-])\b(\d{1,4})\s*\/\s*(20[1-3]\d)\b/);
  if (!m) return "";
  return `${m[1].padStart(3, "0")}/${m[2]}`;
}

function canonicalCatKey(raw) {
  const m = String(raw ?? "").match(/(?<!\d[/-])\b(\d{1,4})\s*\/\s*(20[1-3]\d)\b/);
  if (!m) return "";
  return `${Number(m[1])}/${m[2]}`;
}

function toIsoDate(raw) {
  const s = String(raw ?? "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const dmy = s.match(/(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (!dmy) return null;
  const day = Number(dmy[1]);
  const month = Number(dmy[2]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return `${dmy[3]}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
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
  if (lower.includes("confirmed") || lower.includes("previous_confirmation")) {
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
 * Dedicated parser for KPSC Thulasi's "My Application" (`scripts/application.php`) year tabs.
 *
 * Exact Thulasi DOM structure:
 * - Summary row (`tr.row-a` / `tr.row-b`):
 *   - Cell 1: `<b>227/2026 - POLICE CONSTABLE (TRAINEE)</b> ... Department ... Selection for : THRISSUR`
 *   - Cell 2: `Submitted` / `Disposed` / `Rejected` / `Admitted`
 * - Detail row (`<tr id="app227_2026_08" ...>`) right below it:
 *   - `Category Code District/Statewide : 227/2026 THRISSUR`
 *   - `Application submitted on : 17/12/2026 08:48:23`
 *   - `Application Status : Submitted`
 *   - `Place where you prefer to write the Examination : District - THRISSUR Taluk - TALAPPILLY ...`
 */
export function parseThulasiMyApplicationsHtml(html, yearLabel = "") {
  const rows = [];
  if (!/id="tabApplication"|Year-wise Applications submitted by you/i.test(html)) {
    return rows;
  }

  // Pair each summary row (`tr.row-a` / `tr.row-b`) with its following detail row (`tr[id^="app"]`)
  const trRegex = /<tr\b([^>]*)>([\s\S]*?)<\/tr>/gi;
  const allTrs = [];
  let m;
  while ((m = trRegex.exec(html)) !== null) {
    allTrs.push({ attrs: m[1], inner: m[2] });
  }

  for (let i = 0; i < allTrs.length; i++) {
    const { attrs, inner } = allTrs[i];
    if (!/class="row-[ab]"/i.test(attrs)) continue;
    if (/<table\b/i.test(inner)) continue;

    const tds = [...inner.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map((c) => c[1]);
    if (tds.length < 2) continue;

    const postCellHtml = tds[1] ?? "";
    const statusCellText = stripTags(tds[2] ?? "");
    const postCellText = stripTags(postCellHtml);
    const cat = normalizeCategoryNo(postCellText);
    if (!cat) continue;

    // Extract Post Name from <b>...</b> and Department from text after </b>
    const boldMatch = postCellHtml.match(/<b\b[^>]*>([\s\S]*?)<\/b>/i);
    let postName = boldMatch ? stripTags(boldMatch[1]) : postCellText;
    postName = postName.replace(/(?<!\d[/-])\b\d{1,4}\s*\/\s*20[1-3]\d\s*[-–:]?\s*/, "").trim();

    let afterBold = boldMatch ? stripTags(postCellHtml.slice(postCellHtml.indexOf(boldMatch[0]) + boldMatch[0].length)) : "";
    let selectionDistrict = "";
    const selMatch = afterBold.match(/Selection\s+for\s*:\s*([A-Z\s/]+)/i);
    if (selMatch) {
      selectionDistrict = selMatch[1].trim();
      afterBold = afterBold.replace(/Selection\s+for\s*:.*$/i, "").trim();
    }
    const department = afterBold || "Kerala PSC";

    // Look ahead for nested detail rows inside the following `<tr id="app...">`
    let appDate = null;
    let districtOrStatewide = selectionDistrict;
    let detailStatus = statusCellText;
    let examPreference = null;
    let detailRemarks = "";

    // Find matching detail block `id="app<catNum>_<year>_..."` in the full HTML
    const catParts = cat.split("/");
    const appRowIdRe = new RegExp(
      `<tr\\b[^>]*id="app0*${Number(catParts[0])}_${catParts[1]}[^"]*"[^>]*>([\\s\\S]*?)<\\/table>\\s*<\\/div>\\s*<\\/td>\\s*<\\/tr>`,
      "i",
    );
    const detailMatch = html.match(appRowIdRe);
    if (detailMatch) {
      const detailHtml = detailMatch[1];
      const detailTrs = [...detailHtml.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)];
      for (const dtr of detailTrs) {
        const dcells = [...dtr[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map((c) => stripTags(c[1]));
        if (dcells.length < 3) continue;
        const label = dcells[0].toLowerCase();
        const val = dcells[2];
        if (label.includes("category code") && !districtOrStatewide) {
          districtOrStatewide = val.replace(/(?<!\d[/-])\b\d{1,4}\s*\/\s*20[1-3]\d\b/, "").trim();
        } else if (label.includes("application submitted on")) {
          appDate = toIsoDate(val);
        } else if (label.includes("application status")) {
          if (val) detailStatus = val;
        } else if (label.includes("place where you prefer")) {
          examPreference = val.replace(/\(Examination center allotment.*\)/i, "").trim();
        } else if (label.includes("remark") || label.includes("reason") || label.includes("rejection")) {
          if (val) detailRemarks = val;
        }
      }
    }

    const deptDisplay = districtOrStatewide
      ? `${department} / ${districtOrStatewide}`
      : department || "Kerala PSC / Statewide";

    const combinedStatusText = `${detailStatus} ${detailRemarks}`.trim();
    const status = inferStatusFromRow(combinedStatusText, "active");
    const disposed_reason = status === "disposed" ? inferDisposedReason(combinedStatusText) : null;
    const disposed_note =
      status === "disposed" ? (detailRemarks || detailStatus || `Disposed on Thulasi (${yearLabel || "My Application"})`) : null;

    rows.push({
      category_no: cat,
      post_name: postName || `KPSC Post (${cat})`,
      department_or_district: deptDisplay,
      application_date: appDate,
      exam_date: null,
      confirmation_window_start: null,
      confirmation_window_end: null,
      register_no: null,
      status,
      disposed_reason,
      disposed_note,
      exam_preference: examPreference,
      thulasi_raw_status: detailStatus || "Submitted",
      status_note: `Synced from Thulasi My Application${yearLabel ? ` (${yearLabel})` : ""} — ${detailStatus || "Submitted"}`,
    });
  }

  return rows;
}

/**
 * Dedicated parser for KPSC Thulasi's "Admission Tickets Download Center" (`scripts/hallticket.php`).
 */
export function parseThulasiHallTicketHtml(html) {
  const directRows = [];
  const commonTests = [];
  if (!/Admission Tickets Download Center/i.test(html)) {
    return { directRows, commonTests };
  }

  const trMatches = html.match(/<tr\b[\s\S]*?<\/tr>/gi) ?? [];
  let currentHeader = null;

  const flushCurrent = () => {
    if (!currentHeader) return;
    const { cat, postName, registerNo, examDate, examCenter } = currentHeader;
    if (cat) {
      directRows.push({
        category_no: cat,
        post_name: postName || `KPSC Post (${cat})`,
        department_or_district: "Kerala PSC / Statewide",
        application_date: null,
        exam_date: examDate ?? null,
        confirmation_window_start: null,
        confirmation_window_end: null,
        register_no: registerNo ?? null,
        exam_center: examCenter ?? null,
        status: "admitted",
        disposed_reason: null,
        disposed_note: null,
        status_note: examCenter
          ? `Synced from Thulasi Admission Ticket (${examCenter.slice(0, 80)})`
          : "Synced from Thulasi (Admission Ticket Download Center)",
      });
    } else if (postName && (examDate || registerNo)) {
      commonTests.push({
        post_tokens: postName
          .split(/,|\/|\band\b/i)
          .map((s) => s.replace(/\d+\s+Post\(s\).*/i, "").replace(/OMR Examination.*/i, "").trim())
          .filter((s) => s.length >= 4),
        raw_title: postName,
        exam_date: examDate ?? null,
        register_no: registerNo ?? null,
        exam_center: examCenter ?? null,
      });
    }
    currentHeader = null;
  };

  for (const tr of trMatches) {
    const text = stripTags(tr);
    if (!text) continue;

    if (/<table\b/i.test(tr) && /Examination Details/i.test(text)) {
      const cat = normalizeCategoryNo(text);
      if (cat && !/Register No\./i.test(text)) {
        flushCurrent();
        const cleaned = text
          .replace(/^\s*(?:20\d{2}\s+)+/, "")
          .replace(/(?<!\d[/-])\b\d{1,4}\s*\/\s*20[1-3]\d\s*[-–:]?\s*/, "")
          .replace(/OMR Examination.*$/i, "")
          .replace(/Online Examination.*$/i, "")
          .trim();
        currentHeader = { cat, postName: cleaned, registerNo: null, examDate: null, examCenter: null };
      }
      continue;
    }

    const cat = normalizeCategoryNo(text);
    const isCommonTestHeader = /Post\(s\)\s+applied\s+by\s+you/i.test(text);
    if (cat || isCommonTestHeader) {
      flushCurrent();
      const cleaned = text
        .replace(/^\s*(?:20\d{2}\s+)+/, "")
        .replace(/(?<!\d[/-])\b\d{1,4}\s*\/\s*20[1-3]\d\s*[-–:]?\s*/, "")
        .replace(/\d+\s+Post\(s\)\s+applied\s+by\s+you.*$/i, "")
        .replace(/OMR Examination.*$/i, "")
        .replace(/Online Examination.*$/i, "")
        .trim();
      currentHeader = { cat: cat || "", postName: cleaned, registerNo: null, examDate: null, examCenter: null };
      continue;
    }

    if (currentHeader) {
      if (/^Register\s*No\.?/i.test(text)) {
        const regMatch = text.match(/:\s*([A-Z]?\s*\d{5,10})/i);
        if (regMatch) currentHeader.registerNo = regMatch[1].replace(/\s+/g, " ").trim();
      } else if (/^Date\s*&\s*Time/i.test(text)) {
        const iso = toIsoDate(text);
        if (iso) currentHeader.examDate = iso;
      } else if (/^Exam\s*Center/i.test(text)) {
        const c = text.replace(/^Exam\s*Center\s*:\s*/i, "").replace(/Land\s*Phone\s*:.*$/i, "").trim();
        if (c) currentHeader.examCenter = c;
      }
    }
  }
  flushCurrent();

  return { directRows, commonTests };
}

/**
 * Enrich `My Application` rows with Common Test exam dates & register numbers from `hallticket.php`.
 */
export function applyCommonTestsToRows(rows, commonTests) {
  if (!commonTests.length) return rows;
  const norm = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  return rows.map((row) => {
    if (row.status === "disposed") return row;
    const postNorm = norm(row.post_name);
    if (!postNorm) return row;
    const match = commonTests.find((ct) =>
      ct.post_tokens.some((tok) => {
        const t = norm(tok);
        return t.length >= 5 && (postNorm.includes(t) || t.includes(postNorm));
      }),
    );
    if (!match) return row;
    return {
      ...row,
      status: row.status === "result_published" ? "result_published" : "admitted",
      exam_date: match.exam_date ?? row.exam_date,
      register_no: match.register_no ?? row.register_no,
      exam_center: match.exam_center ?? row.exam_center ?? null,
      status_note: "Matched Common Test Admission Ticket on Thulasi",
    };
  });
}

/**
 * Header-aware fallback parser for Thulasi HTML tables (Confirmation, Results, dry-run fixtures).
 */
export function parseThulasiTablesFromHtml(html, tabHint = "active") {
  if (/id="tabApplication"|Year-wise Applications submitted by you/i.test(html)) {
    return parseThulasiMyApplicationsHtml(html, tabHint);
  }
  if (/Admission Tickets Download Center/i.test(html)) {
    return parseThulasiHallTicketHtml(html).directRows;
  }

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
      if (
        headers.length === 0 &&
        /cat\.?\s*no|category/i.test(joined) &&
        /post|department|status|applied|confirm/i.test(joined)
      ) {
        headers = tds.map((c) => c.toLowerCase());
        continue;
      }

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

      const appDateRaw = findByHeader(["applied", "application date", "submitted", "date of application"]);
      const examDateRaw = findByHeader(["exam date", "date of exam", "test date"]);
      const confWindowRaw = findByHeader(["confirmation", "confirm", "last date"]);
      const regRaw = findByHeader(["register", "reg no", "reg. no", "roll"]);
      const statusRaw = findByHeader(["status", "remark", "stage", "action"]);

      const allDates = extractAllIsoDates(joined);
      const application_date = toIsoDate(appDateRaw) ?? (tabHint === "active" ? allDates[0] ?? null : null);
      const exam_date = toIsoDate(examDateRaw) ?? (tabHint !== "active" ? allDates[0] ?? null : allDates[1] ?? null);
      const confDates = extractAllIsoDates(confWindowRaw);
      const confirmation_window_start = confDates.length >= 2 ? confDates[0] : null;
      const confirmation_window_end = confDates.length >= 2 ? confDates[1] : confDates[0] ?? null;

      const regMatch = (regRaw || "").match(/\b([A-Z]?\s*\d{5,10})\b/i);
      const register_no = regMatch ? regMatch[1].replace(/\s+/g, " ").trim() : null;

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

/**
 * Extract recent Profile Messages from `scripts/message.php` (text summary + date + any Category No).
 */
function parseThulasiProfileMessagesHtml(html) {
  const messages = [];
  const trMatches = html.match(/<tr\b[\s\S]*?<\/tr>/gi) ?? [];
  for (const tr of trMatches) {
    if (/<table\b/i.test(tr)) continue;
    const tds = [...tr.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map((c) => stripTags(c[1]));
    if (tds.length < 2) continue;
    const joined = tds.join(" — ").trim();
    if (joined.length < 15 || /^(sl\.?\s*no|date|subject|message)/i.test(joined)) continue;
    const dates = extractAllIsoDates(joined);
    const cat = normalizeCategoryNo(joined) || null;
    if (dates.length > 0 || cat || /exam|confirm|ticket|shortlist|rank|application|post/i.test(joined)) {
      messages.push({
        date: dates[0] ?? null,
        category_no: cat,
        text: joined.slice(0, 260),
      });
    }
    if (messages.length >= 30) break;
  }
  return messages;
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
        (row.application_date && row.application_date !== prev.application_date) ||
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
        prev.application_date = row.application_date ?? prev.application_date;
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

async function openThulasiSection(page, phpScript, fallbackLabels = []) {
  const clicked = await page
    .evaluate((script) => {
      const link = document.querySelector(`a[onclick*="${script}"]`);
      if (link) {
        link.click();
        return true;
      }
      if (typeof window.ShowPage === "function") {
        window.ShowPage(script, "false", "", "CloseAppNavi");
        return true;
      }
      return false;
    }, phpScript)
    .catch(() => false);

  if (!clicked) {
    for (const label of fallbackLabels) {
      const el = page.locator(`a:has-text("${label}"), button:has-text("${label}")`).first();
      if (await el.isVisible().catch(() => false)) {
        await el.click().catch(() => {});
        break;
      }
    }
  }
  await page.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => {});
  await randomHumanDelay(1700, 2500);
}

/**
 * Click every year tab inside `.dhtmlgoodies_tabPane > div` (e.g. 2026, 2025, 2024)
 * so all AJAX-loaded year tables populate into the DOM.
 */
async function iterateDhtmlGoodiesYearTabs(page, onTabHtml) {
  const tabs = page.locator(".dhtmlgoodies_tabPane > div");
  const count = await tabs.count().catch(() => 0);
  if (count === 0) {
    await onTabHtml("default", await page.content());
    return;
  }
  for (let i = 0; i < count; i++) {
    const tab = tabs.nth(i);
    const label = ((await tab.innerText().catch(() => "")) || `tab${i}`).trim();
    if (i > 0) {
      await tab.click().catch(() => {});
      await page.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => {});
      await randomHumanDelay(1500, 2300);
    }
    const html = await page.content();
    await onTabHtml(label, html);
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
  const commonTests = [];
  const dashboardExtras = {
    common_tests: [],
    results: [],
    messages: [],
    years_synced: [],
  };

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
        if (!stillHasPassword && /my\s+application|my\s+profile|admission\s+ticket|logout/i.test(bodyText)) {
          loggedIn = true;
          break;
        }
        await sleep(1500);
      }

      if (!loggedIn) {
        throw new Error("Timed out waiting for Thulasi login completion.");
      }
    }

    console.log("[thulasi:sync:local] Logged in. Reading ALL Thulasi dashboard sections politely...");
    await randomHumanDelay(1500, 2200);

    // 1. My Application (`scripts/application.php`) — ALL Year Tabs (2026, 2025, 2024, ...)
    await openThulasiSection(page, "scripts/application.php", ["My Application", "My Applications"]);
    await iterateDhtmlGoodiesYearTabs(page, async (yearLabel, html) => {
      if (DUMP_HTML) {
        await writeFile(path.join(DEBUG_DIR, `thulasi-my-application-${yearLabel.replace(/[^a-z0-9]/gi, "_")}.html`), html, "utf8");
      }
      const parsed = parseThulasiMyApplicationsHtml(html, yearLabel);
      console.log(`  - My Application [${yearLabel}]: found ${parsed.length} application(s)`);
      if (yearLabel && !dashboardExtras.years_synced.includes(yearLabel)) {
        dashboardExtras.years_synced.push(yearLabel);
      }
      extracted.push(...parsed);
    });

    // 2. Confirmation for Exams (`scripts/Confirmation.php`) — Active + Previous Confirmation
    await openThulasiSection(page, "scripts/Confirmation.php", ["Confirmation for Exams", "Confirmation"]);
    const activeConfHtml = await page.content();
    if (DUMP_HTML) {
      await writeFile(path.join(DEBUG_DIR, "thulasi-confirmation-active.html"), activeConfHtml, "utf8");
    }
    const activeConfRows = parseThulasiTablesFromHtml(activeConfHtml, "confirmation_pending");
    console.log(`  - Confirmation [Active]: found ${activeConfRows.length} active confirmation call(s)`);
    extracted.push(...activeConfRows);

    const prevConfRadio = page.locator("#etype2").first();
    if (await prevConfRadio.isVisible().catch(() => false)) {
      await prevConfRadio.click().catch(() => {});
      await page.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => {});
      await randomHumanDelay(1500, 2300);
      const prevConfHtml = await page.content();
      if (DUMP_HTML) {
        await writeFile(path.join(DEBUG_DIR, "thulasi-confirmation-previous.html"), prevConfHtml, "utf8");
      }
      const prevConfRows = parseThulasiTablesFromHtml(prevConfHtml, "previous_confirmation");
      console.log(`  - Confirmation [Previous]: found ${prevConfRows.length} past confirmation(s)`);
      extracted.push(...prevConfRows);
    }

    // 3. Admission Ticket (`scripts/hallticket.php`) — ALL Year Tabs (2026, 2025, ...)
    await openThulasiSection(page, "scripts/hallticket.php", ["Admission Ticket"]);
    await iterateDhtmlGoodiesYearTabs(page, async (yearLabel, html) => {
      if (DUMP_HTML) {
        await writeFile(path.join(DEBUG_DIR, `thulasi-admitted-${yearLabel.replace(/[^a-z0-9]/gi, "_")}.html`), html, "utf8");
      }
      const hall = parseThulasiHallTicketHtml(html);
      console.log(
        `  - Admission Ticket [${yearLabel}]: found ${hall.directRows.length} direct ticket(s) + ${hall.commonTests.length} Common Test(s)`,
      );
      extracted.push(...hall.directRows);
      for (const ct of hall.commonTests) {
        if (!commonTests.some((x) => x.raw_title === ct.raw_title && x.exam_date === ct.exam_date)) {
          commonTests.push(ct);
        }
      }
    });
    dashboardExtras.common_tests = commonTests;

    // 4. My Results (`scripts/results.php`)
    await openThulasiSection(page, "scripts/results.php", ["My Results"]);
    const resHtml = await page.content();
    if (DUMP_HTML) {
      await writeFile(path.join(DEBUG_DIR, "thulasi-results.html"), resHtml, "utf8");
    }
    const resultRows = parseThulasiTablesFromHtml(resHtml, "result_published");
    console.log(`  - My Results: found ${resultRows.length} result row(s)`);
    dashboardExtras.results = resultRows;
    extracted.push(...resultRows);

    // 5. Profile Messages (`scripts/message.php`)
    await openThulasiSection(page, "scripts/message.php", ["Profile Messages"]);
    const msgHtml = await page.content();
    if (DUMP_HTML) {
      await writeFile(path.join(DEBUG_DIR, "thulasi-messages.html"), msgHtml, "utf8");
    }
    const messages = parseThulasiProfileMessagesHtml(msgHtml);
    console.log(`  - Profile Messages: captured ${messages.length} message(s)`);
    dashboardExtras.messages = messages;
  } finally {
    await context.close().catch(() => {});
  }

  return {
    rows: applyCommonTestsToRows(extracted, commonTests),
    dashboardExtras,
  };
}

async function main() {
  const config = await loadDotEnvLocal();
  await checkCooldown();

  const nowIso = new Date().toISOString();
  let syncedRows = [];
  let dashboardExtras = null;

  if (DRY_RUN) {
    console.log("[thulasi:sync:local] Running in --dry-run mode with sample Thulasi HTML fixtures...");
    for (const [tabKey, html] of Object.entries(DRY_RUN_SAMPLE_HTML)) {
      syncedRows.push(...parseThulasiTablesFromHtml(html, tabKey));
    }
  } else {
    const live = await scrapeLiveWithPlaywright(config);
    syncedRows = live.rows;
    dashboardExtras = live.dashboardExtras;
  }

  // Deduplicate rows across tabs (preferring higher-specificity status)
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
        post_name: row.post_name && !row.post_name.startsWith("KPSC Post (") ? row.post_name : (prev?.post_name ?? row.post_name),
        department_or_district:
          row.department_or_district && row.department_or_district !== "Kerala PSC / Statewide"
            ? row.department_or_district
            : (prev?.department_or_district ?? row.department_or_district),
        application_date: row.application_date ?? prev?.application_date ?? null,
        exam_date: row.exam_date ?? prev?.exam_date ?? null,
        confirmation_window_start: row.confirmation_window_start ?? prev?.confirmation_window_start ?? null,
        confirmation_window_end: row.confirmation_window_end ?? prev?.confirmation_window_end ?? null,
        register_no: row.register_no ?? prev?.register_no ?? null,
      });
    } else if (prev) {
      // Preserve richer metadata from lower-priority row (e.g. application_date / department from My Application when status is admitted)
      dedupedByKey.set(k, {
        ...prev,
        post_name: prev.post_name && !prev.post_name.startsWith("KPSC Post (") ? prev.post_name : row.post_name,
        department_or_district:
          prev.department_or_district && prev.department_or_district !== "Kerala PSC / Statewide"
            ? prev.department_or_district
            : row.department_or_district,
        application_date: prev.application_date ?? row.application_date ?? null,
        exam_date: prev.exam_date ?? row.exam_date ?? null,
        confirmation_window_start: prev.confirmation_window_start ?? row.confirmation_window_start ?? null,
        confirmation_window_end: prev.confirmation_window_end ?? row.confirmation_window_end ?? null,
        register_no: prev.register_no ?? row.register_no ?? null,
      });
    }
  }
  const finalRows = Array.from(dedupedByKey.values());

  // 1. Try POSTing to running local API server first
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

  // 2. Write snapshot (plus dashboard_extras if present) to gitignored storage/sync/thulasi-applications.local.json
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
      `${JSON.stringify(
        {
          version: 1,
          synced_at: nowIso,
          source: DRY_RUN ? "local_dry_run" : "local_playwright_sync",
          applications: merged.applications,
          ...(dashboardExtras ? { dashboard_extras: dashboardExtras } : {}),
        },
        null,
        2,
      )}\n`,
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
