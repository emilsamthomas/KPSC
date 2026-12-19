#!/usr/bin/env node
/**
 * Sync local Thulasi snapshot (applications, OMR marks, education, experience, safe physique & eligibility profile)
 * into your authenticated KPSC Self-Study Cloud Account (/api/sync/study-state on Cloud Run).
 *
 * Privacy Guardrails:
 * - NEVER uploads Thulasi credentials, passwords, parents' names, home address, religion, caste, or ID numbers.
 * - Reads KPSC_CLOUD_HANDLE & KPSC_CLOUD_PASSPHRASE from gitignored .env.local (or prompts in terminal).
 * - Merges non-destructively with your existing Cloud StudyEngineState (preserves all streaks, flashcards, error logs).
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const SNAPSHOT_FILE = path.join(REPO_ROOT, "storage", "sync", "thulasi-applications.local.json");
const CLOUD_API = (process.env.KPSC_CLOUD_API_URL ?? "https://kpsc-5aroq6nuza-el.a.run.app").replace(/\/+$/, "");

async function loadEnvLocal() {
  const map = {};
  try {
    const raw = await readFile(path.join(REPO_ROOT, ".env.local"), "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const t = line.trim();
      if (!t || t.startsWith("#")) continue;
      const eq = t.indexOf("=");
      if (eq === -1) continue;
      const k = t.slice(0, eq).trim();
      const v = t.slice(eq + 1).trim().replace(/^['"]|['"]$/g, "");
      map[k] = v;
    }
  } catch {
    // optional
  }
  return map;
}

function toIsoDate(raw) {
  const s = String(raw ?? "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const m = s.match(/(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (!m) return null;
  return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
}

function deriveHighestEducation(eduList) {
  const joined = (eduList ?? []).map((e) => String(e.qualification ?? "")).join(" ").toLowerCase();
  if (/\b(ma|msc|mcom|mtech|mba|mca|phd|post\s*grad)/i.test(joined)) return "pg";
  if (/\b(ba|bsc|bcom|btech|bba|bca|degree|grad)/i.test(joined)) return "degree";
  if (/\b(diploma|iti|polytechnic)/i.test(joined)) return "diploma_iti";
  if (/\b(plus\s*2|plus\s*two|vhse|12th|hsc)/i.test(joined)) return "plus_two";
  return "sslc";
}

function deriveGender(raw) {
  const g = String(raw ?? "").toLowerCase();
  if (g.includes("female")) return "female";
  if (g.includes("male")) return "male";
  return "prefer_not_to_say";
}

async function promptHidden(question) {
  if (!input.isTTY) {
    const rl = readline.createInterface({ input, output });
    try {
      return (await rl.question(question)).trim();
    } finally {
      rl.close();
    }
  }
  return new Promise((resolve) => {
    output.write(question);
    const wasRaw = input.isRaw;
    let buf = "";
    input.setRawMode(true);
    input.resume();
    const onData = (chunk) => {
      const str = chunk.toString("utf8");
      for (const ch of str) {
        if (ch === "\r" || ch === "\n") {
          input.removeListener("data", onData);
          input.setRawMode(Boolean(wasRaw));
          input.pause();
          output.write("\n");
          resolve(buf.trim());
          return;
        }
        if (ch === "\u0003") {
          input.setRawMode(Boolean(wasRaw));
          output.write("\n");
          process.exit(130);
        }
        if (ch === "\u007f" || ch === "\b") {
          buf = buf.slice(0, -1);
        } else {
          buf += ch;
        }
      }
    };
    input.on("data", onData);
  });
}

async function main() {
  const env = await loadEnvLocal();
  const snap = JSON.parse(await readFile(SNAPSHOT_FILE, "utf8"));
  const apps = Array.isArray(snap.applications) ? snap.applications : [];
  const ex = snap.dashboard_extras ?? {};
  const personal = ex.profile?.personal ?? {};

  let handle = (process.env.KPSC_CLOUD_HANDLE ?? env.KPSC_CLOUD_HANDLE ?? "").trim();
  let passphrase = (process.env.KPSC_CLOUD_PASSPHRASE ?? env.KPSC_CLOUD_PASSPHRASE ?? "").trim();

  if (!handle) {
    const rl = readline.createInterface({ input, output });
    try {
      handle = (await rl.question("KPSC Self-Study Cloud Handle: ")).trim();
    } finally {
      rl.close();
    }
  }
  if (!passphrase) {
    passphrase = await promptHidden("KPSC Self-Study Cloud Passphrase (hidden): ");
  }
  if (!handle || !passphrase) {
    throw new Error("Both handle and passphrase are required to sync to your Cloud Account.");
  }

  console.log(`[thulasi:sync:cloud] Signing into ${CLOUD_API} as @${handle}...`);
  const loginRes = await fetch(`${CLOUD_API}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ handle, passphrase }),
  });
  if (!loginRes.ok) {
    const errBody = await loginRes.text().catch(() => "");
    throw new Error(`Cloud login failed (HTTP ${loginRes.status}): ${errBody.slice(0, 160)}`);
  }
  const loginData = await loginRes.json();
  const token = loginData.session_token;
  if (!token) throw new Error("Cloud login succeeded but returned no session_token.");

  const authHeaders = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${token}`,
  };

  // Fetch existing cloud study state so we preserve all streaks, flashcards, bookmarks, error logs
  const getRes = await fetch(`${CLOUD_API}/api/sync/study-state`, { headers: authHeaders });
  const getData = getRes.ok ? await getRes.json() : {};
  const existing = getData?.state ?? {
    version: 1,
    profile: {
      exam_id: "police-cpo-fire-excise",
      exam_date: "",
      hours_per_day: 2,
      language: "bilingual",
      onboarded: true,
      updated_at: new Date().toISOString(),
    },
    topic_stats: {},
    error_log: [],
    bookmarks: [],
    auto_cards: [],
    lesson_revisits: {},
    daily_log: {},
  };

  const nowIso = new Date().toISOString();
  const safePhysique = {};
  for (const k of [
    "Native District",
    "Residing District",
    "Height (in cms)",
    "Chest cms (Before Expansion)",
    "Chest cms (After Expansion)",
    "Vision",
  ]) {
    if (personal[k]) safePhysique[k] = String(personal[k]);
  }

  const safeEducation = (ex.profile?.education ?? []).map((e) => ({
    qualification: e.qualification ?? null,
    subject: e.subject ?? null,
    issuing_authority: e.issuing_authority ?? null,
    percentage: e.percentage ?? null,
    passed_on: e.passed_on ?? null,
    classification: e.classification ?? null,
  }));

  const safeExperience = (ex.profile?.experience ?? []).map((e) => ({
    institution: e.institution ?? null,
    from: e.from ?? null,
    to: e.to ?? null,
    details: e.details ?? null,
  }));

  const dobIso = toIsoDate(personal["Date Of Birth"]) ?? existing.candidate_profile?.date_of_birth ?? null;
  const highestEdu = deriveHighestEducation(safeEducation);
  const gender = deriveGender(personal["Gender"]);

  const nextState = {
    ...existing,
    version: 1,
    candidate_profile: {
      ...(existing.candidate_profile ?? {
        quota_category: "general",
        special_credentials: [],
        target_exams: ["police-cpo-fire-excise", "sslc-prelims-ldc", "degree-prelims"],
        target_exams_mode: "auto_eligible",
      }),
      date_of_birth: dobIso,
      highest_education: highestEdu,
      gender,
      updated_at: nowIso,
    },
    thulasi_sync_bundle: {
      synced_at: snap.synced_at ?? nowIso,
      years_synced: ex.years_synced ?? [],
      applications: apps,
      marks: ex.marks ?? [],
      education: safeEducation,
      experience: safeExperience,
      physique: safePhysique,
    },
  };

  const postRes = await fetch(`${CLOUD_API}/api/sync/study-state`, {
    method: "POST",
    headers: authHeaders,
    body: JSON.stringify({ state: nextState }),
  });
  if (!postRes.ok) {
    const errBody = await postRes.text().catch(() => "");
    throw new Error(`Cloud sync failed (HTTP ${postRes.status}): ${errBody.slice(0, 160)}`);
  }
  const postData = await postRes.json();
  console.log(`[thulasi:sync:cloud] Synced to Cloud Account (@${handle}) via ${postData.storage}:`);
  console.log(`  - Applications: ${apps.length}`);
  console.log(`  - Examination Marks: ${(ex.marks ?? []).length}`);
  console.log(`  - Education: ${safeEducation.length} (highest: ${highestEdu})`);
  console.log(`  - Experience: ${safeExperience.length}`);
  console.log(`  - Physique & District fields: ${Object.keys(safePhysique).length}`);
}

main().catch((err) => {
  console.error(`[thulasi:sync:cloud] Error: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
