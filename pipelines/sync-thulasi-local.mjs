#!/usr/bin/env node
/**
 * Private Local-Only KPSC Thulasi Full Dashboard Sync CLI (Human-in-the-Loop CAPTCHA)
 *
 * Security & Ethics Guardrails:
 * - Strictly local CLI — reads credentials ONLY from gitignored `.env.local` (or env vars).
 * - Never logs, prints, or persists passwords.
 * - Headed Chromium only: auto-fills User ID & Password, pauses for you to solve the
 *   official Thulasi CAPTCHA manually, and hard-aborts on any login error (zero retries).
 * - Read-only navigation with polite human-paced delays (1.5s–2.4s) and a 10-minute cooldown.
 * - Writes normalized, sorted snapshot to gitignored `storage/sync/thulasi-applications.local.json`
 *   and POSTs to localhost `http://127.0.0.1:8787/api/local/thulasi-sync` if running.
 *
 * Captures ALL Thulasi dashboard sections:
 * 1. My Profile (`scripts/ProfileLanding.php` + `profilemenu.php`): Personal, Education/Qualifications, Work Experience, Physical/Additional
 * 2. My Application (`scripts/application.php`): ALL year tabs (2026, 2025, 2024, ...)
 * 3. Confirmation for Exams (`scripts/Confirmation.php`): Active + Previous Confirmation (`#etype2`)
 * 4. Admission Ticket (`scripts/hallticket.php`): ALL year tabs (direct + Common Test tickets, centers, dates, register nos)
 * 5. My Results (`scripts/results.php`): ALL 4 tabs (Short List, Ranked List, Examination Mark, Advice Memo)
 * 6. Profile Messages (`scripts/message.php`)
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
const COOLDOWN_MS = 10 * 60 * 1000;

const args = new Set(process.argv.slice(2));
const DRY_RUN = args.has("--dry-run");
const FORCE = args.has("--force");
const DUMP_HTML = args.has("--dump-html");
const REPARSE_DEBUG = args.has("--reparse-debug");

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function randomHumanDelay(minMs = 1500, maxMs = 2400) {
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
 * Strict Kerala PSC Category Number matcher (forward slash + year 2010–2035, never matches DD/MM/YYYY dates).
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
  if (
    lower.includes("disposed") ||
    lower.includes("rejected") ||
    lower.includes("cancelled") ||
    lower.includes("not shortlisted") ||
    lower.includes("did not submit your confirmation")
  ) {
    return "disposed";
  }
  if (lower.includes("admission ticket") || lower.includes("hall ticket") || lower.includes("admitted")) {
    return "admitted";
  }
  if (lower.includes("confirm now") || lower.includes("confirmation pending") || lower.includes("pending confirmation")) {
    return "confirmation_pending";
  }
  if (lower.includes("confirmed") || lower.includes("confirmation received") || lower.includes("previous_confirmation")) {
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
 */
export function parseThulasiMyApplicationsHtml(html, yearLabel = "") {
  const rows = [];
  if (!/id="tabApplication"|Year-wise Applications submitted by you/i.test(html)) {
    return rows;
  }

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

    let appDate = null;
    let districtOrStatewide = selectionDistrict;
    let detailStatus = statusCellText;
    let examPreference = null;
    let detailRemarks = "";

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
 * Dedicated parser for KPSC Thulasi's "Confirmation for Exams" (`scripts/Confirmation.php`) —
 * handles both Active Confirmation and Previous Confirmation (`tabConfirmMsg_*` / `tabConfirmOTP_*`).
 */
export function parseThulasiConfirmationHtml(html, mode = "active") {
  const rows = [];
  if (!/tabConfirmMsg_/i.test(html)) {
    return rows;
  }

  const blocks = [
    ...html.matchAll(/<tr\b[^>]*id="tabConfirmMsg_([^"]+)"[^>]*>([\s\S]*?)(?=<tr\b[^>]*id="tabConfirmMsg_|<\/form>|<div id="footer")/gi),
  ];

  for (const blk of blocks) {
    const blockHtml = blk[2];
    const blockText = stripTags(blockHtml);
    const cat = normalizeCategoryNo(blockText);
    if (!cat) continue;

    // Extract Post Name cleanly from the first row's second cell
    const firstTr = blockHtml.match(/<tr\b[^>]*>([\s\S]*?)<\/tr>/i);
    const firstTds = firstTr ? [...firstTr[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map((c) => stripTags(c[1])) : [];
    const postRaw = (firstTds[1] ?? "").trim();
    const postName =
      postRaw && !/name of post|തസ്തികയുടെ പേര്/i.test(postRaw) ? postRaw : `KPSC Post (${cat})`;

    // Extract Confirmation Last Date
    const lastDateMatch = blockText.match(/Last Date for submitting confirmation[^0-9]*(\d{1,2}[/-]\d{1,2}[/-]\d{4})/i);
    const confirmation_window_end = lastDateMatch ? toIsoDate(lastDateMatch[1]) : null;

    // Extract Examination Date
    const examDateMatch = blockText.match(/Examination Date[^0-9]*(\d{1,2}[/-]\d{1,2}[/-]\d{4})/i);
    const exam_date = examDateMatch ? toIsoDate(examDateMatch[1]) : null;

    // Extract Confirmation received date & medium
    const confirmedMatch = blockText.match(/Confirmation received on\s*(\d{1,2}[/-]\d{1,2}[/-]\d{4})/i);
    const missedMatch = /did not submit your confirmation|not submitted/i.test(blockText);
    const mediumMatch = blockText.match(/opted\s+([A-Za-z]+)\s+as\s+medium/i);
    const mediumNote = mediumMatch ? ` · Medium: ${mediumMatch[1]}` : "";

    let status = mode === "active" ? "confirmation_pending" : "confirmed";
    let disposed_reason = null;
    let disposed_note = null;
    let status_note = `Synced from Thulasi Confirmation (${mode})`;

    if (confirmedMatch) {
      status = "confirmed";
      status_note = `Confirmation submitted on ${toIsoDate(confirmedMatch[1]) ?? confirmedMatch[1]}${mediumNote}`;
    } else if (missedMatch) {
      status = "disposed";
      disposed_reason = "other";
      disposed_note = `Confirmation window closed (${confirmation_window_end ?? "past"}) — not submitted`;
      status_note = disposed_note;
    }

    rows.push({
      category_no: cat,
      post_name: postName,
      department_or_district: "Kerala PSC / Statewide",
      application_date: null,
      exam_date,
      confirmation_window_start: null,
      confirmation_window_end,
      register_no: null,
      status,
      disposed_reason,
      disposed_note,
      status_note,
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
  const GENERIC_SINGLE = new Set(["assistant", "supervisor", "officer", "clerk", "attender", "trainee", "inspector"]);
  return rows.map((row) => {
    if (row.status === "disposed" || row.exam_date || row.register_no) return row;
    const postNorm = norm(row.post_name);
    if (!postNorm) return row;
    const match = commonTests.find((ct) => {
      if (ct.exam_date && row.application_date && ct.exam_date < row.application_date) return false;
      return ct.post_tokens.some((tok) => {
        const t = norm(tok);
        if (t.length < 6 || GENERIC_SINGLE.has(t)) return false;
        const words = t.split(" ").filter((w) => w.length >= 3);
        if (words.length === 1) return postNorm === t;
        return postNorm === t || postNorm.includes(t) || t.includes(postNorm);
      });
    });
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
 * Parse all 4 `#tabmain` panels of Thulasi `My Results` (`scripts/results.php`):
 * Panel 0 = Short List, Panel 1 = Ranked List, Panel 2 = Examination Mark, Panel 3 = Advice Memo.
 */
export function parseThulasiResultsAllTabsHtml(html) {
  const result = { shortlists: [], ranked_lists: [], marks: [], advice_memos: [] };
  const tabDivs = [
    ...html.matchAll(
      /<div\b[^>]*class="dhtmlgoodies_aTab"[^>]*>([\s\S]*?)(?=<div\b[^>]*class="dhtmlgoodies_aTab"|<div\b[^>]*id="footer"|<\/form>)/gi,
    ),
  ].map((m) => m[1]);
  if (tabDivs.length === 0) return result;

  const parseGenericListPanel = (panelHtml, tabLabel) => {
    const out = [];
    const text = stripTags(panelHtml);
    if (!text || /no\s+(?:short\s+lists|ranked\s+list|advice\s+memo|records)\s+available/i.test(text)) return out;
    const trMatches = panelHtml.match(/<tr\b[\s\S]*?<\/tr>/gi) ?? [];
    for (const tr of trMatches) {
      if (/<table\b/i.test(tr)) continue;
      const t = stripTags(tr);
      const cat = normalizeCategoryNo(t);
      if (!cat) continue;
      const dates = extractAllIsoDates(t);
      out.push({
        tab: tabLabel,
        category_no: cat,
        post_name: t.replace(/(?<!\d[/-])\b\d{1,4}\s*\/\s*20[1-3]\d\s*[-?:]?\s*/, "").trim(),
        exam_date: dates[0] ?? null,
      });
    }
    return out;
  };

  const parseMarksPanel = (panelHtml) => {
    const out = [];
    const text = stripTags(panelHtml);
    if (!text || /no\s+(?:examination\s+mark|marks|records)\s+available/i.test(text)) return out;
    const catRe = /(?<!\d[/-])\b(\d{1,4}\s*\/\s*20[1-3]\d)\b/g;
    const positions = [];
    let m;
    while ((m = catRe.exec(text)) !== null) {
      positions.push({ index: m.index, cat: normalizeCategoryNo(m[1]) });
    }
    for (let i = 0; i < positions.length; i++) {
      const start = positions[i].index;
      const end = i + 1 < positions.length ? positions[i + 1].index : text.length;
      const chunk = text.slice(start, end).trim();
      const cat = positions[i].cat;
      if (!cat) continue;
      const postPart = chunk
        .replace(/(?<!\d[/-])\b\d{1,4}\s*\/\s*20[1-3]\d\s*/, "")
        .replace(/OMR Examination.*$/i, "")
        .replace(/Online Examination.*$/i, "")
        .replace(/Reg\.?\s*No\.?.*$/i, "")
        .replace(/^[-?:\s]+/, "")
        .trim();
      const examDateMatch = chunk.match(/Examination\s+held\s+on\s+(\d{1,2}[/-]\d{1,2}[/-]\d{4})/i);
      const regMatch = chunk.match(/Reg\.?\s*No\.?\s*:\s*([A-Z]?\s*\d{5,10})/i);
      const markMatch = chunk.match(/Mark\s*:\s*([0-9]+(?:\.[0-9]+)?)(?:\s*\(([^)]+)\))?/i);
      const remarksMatch = chunk.match(/Remarks\s*:\s*(.+?)(?=\s+Status\s*:|$)/i);
      out.push({
        tab: "Examination Mark",
        category_no: cat,
        post_name: postPart || `KPSC Post (${cat})`,
        exam_date: examDateMatch ? toIsoDate(examDateMatch[1]) : null,
        register_no: regMatch ? regMatch[1].replace(/\s+/g, " ").trim() : null,
        marks_scored: markMatch ? Number(markMatch[1]).toFixed(2) : null,
        marks_raw: markMatch ? markMatch[1] : null,
        marks_words: markMatch?.[2]?.trim() ?? null,
        remarks: remarksMatch && remarksMatch[1].trim() !== "--" ? remarksMatch[1].trim() : null,
      });
    }
    return out;
  };

  if (tabDivs[0]) result.shortlists = parseGenericListPanel(tabDivs[0], "Short List");
  if (tabDivs[1]) result.ranked_lists = parseGenericListPanel(tabDivs[1], "Ranked List");
  if (tabDivs[2]) result.marks = parseMarksPanel(tabDivs[2]);
  if (tabDivs[3]) result.advice_memos = parseGenericListPanel(tabDivs[3], "Advice Memo");
  return result;
}

export function parseThulasiEducationHtml(html) {
  const quals = [];
  const tableMatches = html.match(/<table\b[\s\S]*?<\/table>/gi) ?? [];
  for (const tableHtml of tableMatches) {
    if (/<select\b|<input\b[^>]*type="text"/i.test(tableHtml)) continue;
    const text = stripTags(tableHtml);
    if (!/Qualification\s*:/i.test(text) || !/Issuing Authority\s*:/i.test(text)) continue;
    const record = {};
    const trMatches = tableHtml.match(/<tr\b[\s\S]*?<\/tr>/gi) ?? [];
    for (const tr of trMatches) {
      if (/<table\b/i.test(tr)) continue;
      const tds = [...tr.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map((c) => stripTags(c[1]));
      if (tds.length >= 3 && tds[1] === ":" && tds[0] && tds[2]) {
        const key = tds[0].replace(/\s+/g, " ").trim();
        const val = tds[2].replace(/\s+/g, " ").trim();
        if (val && val !== "*") record[key] = val;
      }
    }
    if (record["Qualification"]) {
      quals.push({
        qualification: record["Qualification"],
        subject: record["Subject"] ?? null,
        issuing_authority: record["Issuing Authority"] ?? null,
        stream: record["Stream"] ?? null,
        percentage: record["Percentage Mark"] ?? null,
        grade: record["Grade"] ?? null,
        passed_on: record["Month and Year of Passing"] ?? null,
        classification: record["Result Classification"] ?? null,
        register_no: record["Register No."] ?? null,
      });
    }
  }
  return quals;
}

export function parseThulasiExperienceHtml(html) {
  const entries = [];
  const trMatches = html.match(/<tr\b[^>]*class="row-[ab]"[^>]*>[\s\S]*?<\/tr>/gi) ?? [];
  let current = null;
  const flush = () => {
    if (current && current.institution && current.institution !== "*") entries.push(current);
    current = null;
  };
  for (const tr of trMatches) {
    if (/<table\b|<input\b|<textarea\b|<select\b/i.test(tr)) continue;
    const tds = [...tr.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map((c) => stripTags(c[1]));
    if (tds.length < 3 || tds[1] !== ":") continue;
    const label = tds[0].toLowerCase().trim();
    const val = tds[2].trim();
    if (!val || val === "*") continue;
    if (label === "institution") {
      flush();
      current = { institution: val, from: null, to: null, details: null };
    } else if (current && label === "from") {
      current.from = toIsoDate(val) ?? val;
    } else if (current && label === "to") {
      current.to = toIsoDate(val) ?? val;
    } else if (current && label.startsWith("details")) {
      current.details = val;
    }
  }
  flush();
  return entries;
}

export function parseThulasiProfileSectionHtml(html, sectionName = "profile") {
  const fields = {};
  const records = [];
  const tableMatches = html.match(/<table[\s\S]*?<\/table>/gi) ?? [];
  for (const tableHtml of tableMatches) {
    if (/<select\b|<input\b[^>]*type="text"/i.test(tableHtml)) continue;
    const trMatches = tableHtml.match(/<tr\b[\s\S]*?<\/tr>/gi) ?? [];
    for (const tr of trMatches) {
      if (/<table\b/i.test(tr)) continue;
      const tds = [...tr.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map((c) => stripTags(c[1]));
      if (tds.length < 2) continue;
      if (tds.length === 3 && tds[1] === ":" && tds[0].length > 1 && tds[0].length < 80 && tds[2] && tds[2] !== "*") {
        const k = tds[0].replace(/\s+/g, " ").trim();
        if (!/password|captcha|access code/i.test(k)) fields[k] = tds[2];
      } else if (tds.length === 2 && tds[0].length > 1 && tds[0].length < 70 && tds[1] && tds[1] !== "*") {
        const k = tds[0].replace(/:$/, "").trim();
        if (!/password|captcha|access code/i.test(k)) fields[k] = tds[1];
      }
    }
  }
  return { section: sectionName, fields, records };
}

/**
 * Header-aware fallback parser for generic HTML tables (dry-run fixtures, etc.).
 */
export function parseThulasiTablesFromHtml(html, tabHint = "active") {
  if (/id="tabApplication"|Year-wise Applications submitted by you/i.test(html)) {
    return parseThulasiMyApplicationsHtml(html, tabHint);
  }
  if (/tabConfirmMsg_/i.test(html)) {
    return parseThulasiConfirmationHtml(html, tabHint === "previous_confirmation" ? "previous" : "active");
  }
  if (/Admission Tickets Download Center/i.test(html)) {
    return parseThulasiHallTicketHtml(html).directRows;
  }

  const rows = [];
  const tableMatches = html.match(/<table[\s\S]*?<\/table>/gi) ?? [];

  for (const tableHtml of tableMatches) {
    const trMatches = tableHtml.match(/<tr\b[\s\S]*?<\/tr>/gi) ?? [];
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

      const dept = findByHeader(["department", "district", "office"]) || "Kerala PSC / Statewide";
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

function parseThulasiProfileMessagesHtml(html) {
  const messages = [];
  const trMatches = html.match(/<tr\b[\s\S]*?<\/tr>/gi) ?? [];
  for (const tr of trMatches) {
    if (/<table\b/i.test(tr)) continue;
    const tds = [...tr.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map((c) => stripTags(c[1]));
    if (tds.length < 2) continue;
    const joined = tds.join(" — ").trim();
    if (joined.length < 15 || /^(sl\.?\s*no|date|subject|message|messages for me)/i.test(joined)) continue;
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

/**
 * Sort applications cleanly for daily study & follow-up:
 * 1. Upcoming exam or open confirmation window (nearest date first)
 * 2. Active / Submitted applications (newest application_date first)
 * 3. Past Admitted / Confirmed / Result Published (newest exam_date / application_date first)
 * 4. Disposed / Missed confirmation (newest first)
 */
export function sortApplicationsForDashboard(apps, todayIso = new Date().toISOString().slice(0, 10)) {
  const tier = (a) => {
    const nextDate = a.exam_date && a.exam_date >= todayIso
      ? a.exam_date
      : a.confirmation_window_end && a.confirmation_window_end >= todayIso
        ? a.confirmation_window_end
        : null;
    if (nextDate && a.status !== "disposed") return 0;
    if (a.status === "confirmation_pending" || a.status === "applied_active") return 1;
    if (a.status === "result_published" || a.status === "admitted" || a.status === "confirmed") return 2;
    return 3;
  };

  return [...apps].sort((a, b) => {
    const ta = tier(a);
    const tb = tier(b);
    if (ta !== tb) return ta - tb;
    if (ta === 0) {
      const da = a.exam_date && a.exam_date >= todayIso ? a.exam_date : (a.confirmation_window_end ?? "9999-12-31");
      const db = b.exam_date && b.exam_date >= todayIso ? b.exam_date : (b.confirmation_window_end ?? "9999-12-31");
      return da.localeCompare(db);
    }
    const fa = a.exam_date ?? a.application_date ?? "0000-00-00";
    const fb = b.exam_date ?? b.application_date ?? "0000-00-00";
    return fb.localeCompare(fa);
  });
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
  return { applications: sortApplicationsForDashboard(Array.from(byKey.values())), added, updated };
}

async function checkCooldown() {
  if (FORCE || DRY_RUN || REPARSE_DEBUG) return;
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

async function openThulasiSection(page, phpScript, fallbackLabels = [], showSidebar = false, sidebarPhp = "") {
  const clicked = await page
    .evaluate(
      ({ script, sb, sbPhp }) => {
        const link = document.querySelector(`a[onclick*="${script}"]`);
        if (link) {
          link.click();
          return true;
        }
        if (typeof window.ShowPage === "function") {
          window.ShowPage(script, sb ? "true" : "false", sbPhp, "CloseAppNavi");
          return true;
        }
        return false;
      },
      { script: phpScript, sb: showSidebar, sbPhp: sidebarPhp },
    )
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
  await randomHumanDelay(1600, 2400);
}

async function iterateDhtmlGoodiesTabs(page, onTabHtml) {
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
      await randomHumanDelay(1500, 2200);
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
    profile: {
      personal: {},
      education: [],
      experience: [],
      other_sections: {},
    },
    common_tests: [],
    marks: [],
    shortlists: [],
    ranked_lists: [],
    advice_memos: [],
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

    console.log("[thulasi:sync:local] Logged in. Pulling ALL Thulasi dashboard sections politely...");
    await randomHumanDelay(1400, 2100);

    // 1. My Profile (`scripts/ProfileLanding.php` + `profilemenu.php`): Personal, Education, Work Experience, Physical
    await openThulasiSection(page, "scripts/ProfileLanding.php", ["My Profile"], true, "profilemenu.php");
    const profileLandingHtml = await page.content();
    if (DUMP_HTML) {
      await writeFile(path.join(DEBUG_DIR, "thulasi-profile-landing.html"), profileLandingHtml, "utf8");
    }
    const landingParsed = parseThulasiProfileSectionHtml(profileLandingHtml, "landing");
    Object.assign(dashboardExtras.profile.personal, landingParsed.fields);

    // Discover safe read-only links inside the Profile sidebar menu
    const profileLinks = await page
      .evaluate(() => {
        const links = Array.from(document.querySelectorAll('a[onclick*="ShowPage"]'));
        const out = [];
        const seen = new Set();
        for (const a of links) {
          const text = (a.textContent || "").replace(/\s+/g, " ").trim();
          const onclick = a.getAttribute("onclick") || "";
          const m = onclick.match(/ShowPage\s*\(\s*["']([^"']+)["']/i);
          if (!m) continue;
          const script = m[1];
          if (
            !/personal|basic|communication|address|qualif|educat|experien|work|service|physical|height|weight|prefer|special|categor|caste|community|declaration|view\s+profile|my\s+profile/i.test(
              `${text} ${script}`,
            )
          ) {
            continue;
          }
          if (/passwd|password|photo|sign|delete|logout|aadhaar|feedback|faq/i.test(`${text} ${script}`)) {
            continue;
          }
          if (seen.has(script)) continue;
          seen.add(script);
          out.push({ text: text || script, script });
        }
        return out;
      })
      .catch(() => []);

    for (const pl of profileLinks) {
      if (pl.script === "scripts/ProfileLanding.php") continue;
      await openThulasiSection(page, pl.script, [pl.text], true, "profilemenu.php");
      const secHtml = await page.content();
      const slug = pl.text.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 32) || "section";
      if (DUMP_HTML) {
        await writeFile(path.join(DEBUG_DIR, `thulasi-profile-${slug}.html`), secHtml, "utf8");
      }
      if (/qualif|educat/i.test(`${pl.text} ${pl.script}`)) {
        const quals = parseThulasiEducationHtml(secHtml);
        dashboardExtras.profile.education.push(...quals);
        console.log(`  - Profile [${pl.text}]: ${quals.length} qualification(s)`);
      } else if (/experien|work/i.test(`${pl.text} ${pl.script}`)) {
        const exps = parseThulasiExperienceHtml(secHtml);
        dashboardExtras.profile.experience.push(...exps);
        console.log(`  - Profile [${pl.text}]: ${exps.length} experience record(s)`);
      } else {
        const parsed = parseThulasiProfileSectionHtml(secHtml, pl.text);
        if (/personal|basic|comm|address|physique|physical/i.test(`${pl.text} ${pl.script}`)) {
          Object.assign(dashboardExtras.profile.personal, parsed.fields);
        } else if (Object.keys(parsed.fields).length) {
          dashboardExtras.profile.other_sections[pl.text] = parsed.fields;
        }
        console.log(`  - Profile [${pl.text}]: ${Object.keys(parsed.fields).length} field(s)`);
      }
    }

    // 2. My Application (`scripts/application.php`) — ALL Year Tabs (2026, 2025, 2024, ...)
    await openThulasiSection(page, "scripts/application.php", ["My Application", "My Applications"]);
    await iterateDhtmlGoodiesTabs(page, async (yearLabel, html) => {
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

    // 3. Confirmation for Exams (`scripts/Confirmation.php`) — Active + Previous Confirmation
    await openThulasiSection(page, "scripts/Confirmation.php", ["Confirmation for Exams", "Confirmation"]);
    const activeConfHtml = await page.content();
    if (DUMP_HTML) {
      await writeFile(path.join(DEBUG_DIR, "thulasi-confirmation-active.html"), activeConfHtml, "utf8");
    }
    const activeConfRows = parseThulasiConfirmationHtml(activeConfHtml, "active");
    console.log(`  - Confirmation [Active]: found ${activeConfRows.length} active confirmation call(s)`);
    extracted.push(...activeConfRows);

    const prevConfRadio = page.locator("#etype2").first();
    if (await prevConfRadio.isVisible().catch(() => false)) {
      await prevConfRadio.click().catch(() => {});
      await page.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => {});
      await randomHumanDelay(1500, 2200);
      const prevConfHtml = await page.content();
      if (DUMP_HTML) {
        await writeFile(path.join(DEBUG_DIR, "thulasi-confirmation-previous.html"), prevConfHtml, "utf8");
      }
      const prevConfRows = parseThulasiConfirmationHtml(prevConfHtml, "previous");
      console.log(`  - Confirmation [Previous]: found ${prevConfRows.length} past confirmation(s)`);
      extracted.push(...prevConfRows);
    }

    // 4. Admission Ticket (`scripts/hallticket.php`) — ALL Year Tabs (2026, 2025, ...)
    await openThulasiSection(page, "scripts/hallticket.php", ["Admission Ticket"]);
    await iterateDhtmlGoodiesTabs(page, async (yearLabel, html) => {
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

    // 5. My Results (`scripts/results.php`) — ALL 4 Tabs (Short List, Ranked List, Examination Mark, Advice Memo)
    await openThulasiSection(page, "scripts/results.php", ["My Results"]);
    let lastResultsHtml = "";
    await iterateDhtmlGoodiesTabs(page, async (tabLabel, html) => {
      lastResultsHtml = html;
      const slug = tabLabel.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") || "tab";
      if (DUMP_HTML) {
        await writeFile(path.join(DEBUG_DIR, `thulasi-results-${slug}.html`), html, "utf8");
      }
    });
    if (lastResultsHtml) {
      const resParsed = parseThulasiResultsAllTabsHtml(lastResultsHtml);
      dashboardExtras.shortlists = resParsed.shortlists;
      dashboardExtras.ranked_lists = resParsed.ranked_lists;
      dashboardExtras.marks = resParsed.marks;
      dashboardExtras.advice_memos = resParsed.advice_memos;
      console.log(`  - My Results: ${resParsed.shortlists.length} shortlist(s), ${resParsed.ranked_lists.length} ranked list(s), ${resParsed.marks.length} exam mark(s), ${resParsed.advice_memos.length} advice memo(s)`);
    }

    // 6. Profile Messages (`scripts/message.php`)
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
    rows: extracted,
    commonTests,
    dashboardExtras,
  };
}

async function reparseSavedDebugHtml() {
  const readDbg = async (name) => readFile(path.join(DEBUG_DIR, name), "utf8").catch(() => "");
  const { readdir } = await import("node:fs/promises");
  const files = (await readdir(DEBUG_DIR).catch(() => [])).sort();
  const extracted = [];
  const commonTests = [];
  const dashboardExtras = {
    profile: { personal: {}, education: [], experience: [], other_sections: {} },
    common_tests: [], marks: [], shortlists: [], ranked_lists: [], advice_memos: [], messages: [], years_synced: [],
  };
  for (const f of files) {
    if (!f.endsWith(".html")) continue;
    const html = await readDbg(f);
    if (!html) continue;
    if (f.startsWith("thulasi-my-application-20")) {
      const yr = f.match(/(20\d{2})/)?.[1] ?? "";
      if (yr && !dashboardExtras.years_synced.includes(yr)) dashboardExtras.years_synced.push(yr);
      extracted.push(...parseThulasiMyApplicationsHtml(html, yr));
    } else if (f === "thulasi-confirmation-active.html") {
      extracted.push(...parseThulasiConfirmationHtml(html, "active"));
    } else if (f === "thulasi-confirmation-previous.html") {
      extracted.push(...parseThulasiConfirmationHtml(html, "previous"));
    } else if (f.startsWith("thulasi-admitted-20")) {
      const hall = parseThulasiHallTicketHtml(html);
      extracted.push(...hall.directRows);
      for (const ct of hall.commonTests) {
        if (!commonTests.some((x) => x.raw_title === ct.raw_title && x.exam_date === ct.exam_date)) commonTests.push(ct);
      }
    } else if (f === "thulasi-profile-educational_qualifications.html") {
      dashboardExtras.profile.education = parseThulasiEducationHtml(html);
    } else if (f === "thulasi-profile-experience.html") {
      dashboardExtras.profile.experience = parseThulasiExperienceHtml(html);
    } else if (f.startsWith("thulasi-profile-") && !f.includes("declarations")) {
      const parsed = parseThulasiProfileSectionHtml(html, f);
      Object.assign(dashboardExtras.profile.personal, parsed.fields);
    } else if (f === "thulasi-results-examination_mark.html" || f === "thulasi-results-advice_memo.html") {
      const resParsed = parseThulasiResultsAllTabsHtml(html);
      if (resParsed.marks.length) dashboardExtras.marks = resParsed.marks;
      if (resParsed.shortlists.length) dashboardExtras.shortlists = resParsed.shortlists;
      if (resParsed.ranked_lists.length) dashboardExtras.ranked_lists = resParsed.ranked_lists;
      if (resParsed.advice_memos.length) dashboardExtras.advice_memos = resParsed.advice_memos;
    } else if (f === "thulasi-messages.html") {
      dashboardExtras.messages = parseThulasiProfileMessagesHtml(html);
    }
  }
  dashboardExtras.years_synced.sort().reverse();
  dashboardExtras.common_tests = commonTests;
  return { rows: extracted, commonTests, dashboardExtras };
}

async function main() {
  const config = await loadDotEnvLocal();
  await checkCooldown();

  const nowIso = new Date().toISOString();
  let syncedRows = [];
  let commonTests = [];
  let dashboardExtras = null;

  if (DRY_RUN) {
    console.log("[thulasi:sync:local] Running in --dry-run mode with sample Thulasi HTML fixtures...");
    for (const [tabKey, html] of Object.entries(DRY_RUN_SAMPLE_HTML)) {
      syncedRows.push(...parseThulasiTablesFromHtml(html, tabKey));
    }
  } else if (REPARSE_DEBUG) {
    console.log("[thulasi:sync:local] Re-parsing saved thulasi-debug/*.html offline (no login needed)...");
    const reparsed = await reparseSavedDebugHtml();
    syncedRows = reparsed.rows;
    commonTests = reparsed.commonTests ?? [];
    dashboardExtras = reparsed.dashboardExtras;
  } else {
    const live = await scrapeLiveWithPlaywright(config);
    syncedRows = live.rows;
    commonTests = live.commonTests ?? [];
    dashboardExtras = live.dashboardExtras;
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
  const markByKey = new Map();
  for (const mk of dashboardExtras?.marks ?? []) {
    const k = canonicalCatKey(mk.category_no);
    if (k) markByKey.set(k, mk);
  }
  const enrichedRows = applyCommonTestsToRows(Array.from(dedupedByKey.values()), commonTests).map((row) => {
    const mk = markByKey.get(canonicalCatKey(row.category_no));
    if (!mk) return row;
    return {
      ...row,
      register_no: row.register_no ?? mk.register_no ?? null,
      exam_date: row.exam_date ?? mk.exam_date ?? null,
      exam_mark: mk.marks_scored ?? null,
      status_note: mk.marks_scored ? `OMR Mark: ${mk.marks_scored} (Reg. ${mk.register_no ?? "?"})` : row.status_note,
    };
  });
  const finalRows = sortApplicationsForDashboard(enrichedRows);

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
        ...(dashboardExtras ? { dashboard_extras: dashboardExtras } : {}),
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

  // 2. Write sorted snapshot + full dashboard_extras to gitignored storage/sync/thulasi-applications.local.json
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
      `[thulasi:sync:local] Saved sorted local snapshot (${SNAPSHOT_FILE}): ` +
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
