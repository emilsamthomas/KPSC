import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../..");

test("externalized /data/exam-calendar.json and /data/equivalency-orders.json shrink /calendar/ (<35 KB) and /account/ (<70 KB) HTML", async () => {
  const calDataPath = path.join(repoRoot, "apps", "web", "public", "data", "exam-calendar.json");
  const eqDataPath = path.join(repoRoot, "apps", "web", "public", "data", "equivalency-orders.json");

  const calJson = JSON.parse(await readFile(calDataPath, "utf8")) as {
    entries: Array<{ category_no?: string; exam_id?: string }>;
    expected_cycles?: unknown[];
  };
  const eqJson = JSON.parse(await readFile(eqDataPath, "utf8")) as {
    standing_orders: unknown[];
    category_equivalencies: unknown[];
  };

  assert.ok(Array.isArray(calJson.entries) && calJson.entries.length > 0);
  const cat227 = calJson.entries.find((e) => e.category_no === "227/2026");
  if (cat227) {
    assert.equal(cat227.exam_id, "police-cpo-fire-excise");
  }
  assert.ok(Array.isArray(eqJson.standing_orders) && eqJson.standing_orders.length > 0);

  const calHtml = await stat(path.join(repoRoot, "apps", "web", "dist", "calendar", "index.html"));
  const accHtml = await stat(path.join(repoRoot, "apps", "web", "dist", "account", "index.html"));
  assert.ok(calHtml.size < 35_000, `Expected /calendar/index.html < 35 KB, got ${calHtml.size} bytes`);
  assert.ok(accHtml.size < 70_000, `Expected /account/index.html < 70 KB, got ${accHtml.size} bytes`);
});

test("Batch E islands use sharded language banks, questionLang, +1/-1/3 net score, Mistake Vault logging, SCERT Std 10 default & SW v50", async () => {
  const trainerSrc = await readFile(
    path.join(repoRoot, "apps", "web", "src", "components", "SkillTrainersIsland.tsx"),
    "utf8",
  );
  assert.ok(trainerSrc.includes("/data/bank/${modId}.json"));
  assert.ok(!trainerSrc.includes("/data/practice-bank.json"), "SkillTrainersIsland must not load 4.7 MB practice-bank.json");
  assert.ok(trainerSrc.includes("options: q.options"));
  assert.ok(trainerSrc.includes("source_label:"));
  assert.ok(trainerSrc.includes("data-trainer-lang-net"));
  assert.ok(trainerSrc.includes("controls mcq-options"));
  assert.ok(trainerSrc.includes("aria-disabled={picked"));

  const lessonSrc = await readFile(
    path.join(repoRoot, "apps", "web", "src", "components", "LessonPracticeIsland.tsx"),
    "utf8",
  );
  assert.ok(lessonSrc.includes("resolveQuestionText"));
  assert.ok(lessonSrc.includes("data-lesson-net"));
  assert.ok(lessonSrc.includes("controls mcq-options"));
  assert.ok(lessonSrc.includes("aria-disabled={picked"));
  assert.ok(lessonSrc.includes('aria-live="polite"'));

  const libSrc = await readFile(
    path.join(repoRoot, "apps", "web", "src", "components", "TextbookLibraryIsland.tsx"),
    "utf8",
  );
  assert.ok(libSrc.includes("scert-kl-std10-social1-part1-ml"));
  assert.ok(libSrc.includes("recordQuestionAttempt"));
  assert.ok(libSrc.includes("resolveQuestionText"));
  assert.ok(libSrc.includes("controls mcq-options"));
  assert.ok(libSrc.includes("aria-disabled={picked"));

  const sw = await readFile(path.join(repoRoot, "apps", "web", "public", "sw.js"), "utf8");
  assert.match(sw, /const CACHE_VERSION = "kpsc-shell-v5\d"/);
  assert.ok(sw.includes('"/data/exam-calendar.json"'));
  assert.ok(sw.includes('"/data/equivalency-orders.json"'));
});
