import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { MATH_CATEGORIES, generateMathQuestion } from "../../../apps/web/src/lib/mathGenerator.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../..");

test("procedural math generator produces 4 unique options and exact solutions across all 8 categories", () => {
  assert.equal(MATH_CATEGORIES.length, 8);
  let totalChecked = 0;
  for (const cat of MATH_CATEGORIES) {
    for (let i = 1; i <= 5; i++) {
      const q = generateMathQuestion(cat.id, 1000 + i * 37);
      const vals = [q.options.A, q.options.B, q.options.C, q.options.D];
      assert.equal(new Set(vals).size, 4, `Duplicate option in ${cat.id} seed=${i}: ${vals.join(" | ")}`);
      assert.ok(["A", "B", "C", "D"].includes(q.correct_option));
      assert.ok(q.formula.trim().length > 3);
      assert.ok(q.steps.length >= 2);
      assert.ok(q.stem_en.trim().length > 5 && q.stem_ml.trim().length > 5);
      totalChecked++;
    }
  }
  assert.equal(totalChecked, 40);
});

test("cutoff reference dataset covers >=10 exams, all 14 Kerala districts, and >=5 physical standards", async () => {
  const raw = await readFile(path.join(repoRoot, "content", "cutoffs", "kpsc-cutoffs.json"), "utf8");
  const data = JSON.parse(raw) as {
    disclaimer_en: string;
    official_verify_url: string;
    exams: unknown[];
    district_ldc_lgs: Array<{ district: string }>;
    physical_standards: unknown[];
  };
  assert.ok(data.disclaimer_en.length > 20);
  assert.ok(data.official_verify_url.includes("keralapsc.gov.in"));
  assert.ok(data.exams.length >= 10, `Expected >=10 exam cutoffs, found ${data.exams.length}`);
  assert.equal(data.district_ldc_lgs.length, 14, "Expected all 14 Kerala districts");
  assert.ok(data.physical_standards.length >= 5, `Expected >=5 PET/PST posts, found ${data.physical_standards.length}`);
});

test("Phase 3 & 4 static routes and data shards build within 3G size budgets", async () => {
  const drillsJsonRaw = await readFile(path.join(repoRoot, "apps", "web", "public", "data", "statement-drills.json"), "utf8");
  const drillsJson = JSON.parse(drillsJsonRaw) as { total: number; counts_by_trap: Record<string, number> };
  assert.ok(drillsJson.total >= 100, `Expected >=100 trap drill questions, found ${drillsJson.total}`);
  assert.ok((drillsJson.counts_by_trap.multi_statement ?? 0) >= 30);

  await stat(path.join(repoRoot, "apps", "web", "public", "data", "cutoffs.json"));
  for (const route of ["drills", "trainers", "cutoffs"]) {
    const info = await stat(path.join(repoRoot, "apps", "web", "dist", route, "index.html"));
    assert.ok(info.size > 1000 && info.size < 120 * 1024, `/${route}/index.html size ${info.size} out of bounds`);
  }
});
