import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../..");

test("per-trap /data/drills/index.json + shards match statement-drills.json counts and shrink focused payloads", async () => {
  const drillsDir = path.join(repoRoot, "apps", "web", "public", "data", "drills");
  const idx = JSON.parse(await readFile(path.join(drillsDir, "index.json"), "utf8")) as {
    total: number;
    counts_by_trap: Record<string, number>;
    modules: string[];
    traps: Array<{ trap_type: string; total: number; modules: string[]; shard: string }>;
  };
  const mono = JSON.parse(
    await readFile(path.join(repoRoot, "apps", "web", "public", "data", "statement-drills.json"), "utf8"),
  ) as { total: number; counts_by_trap: Record<string, number>; questions: unknown[] };

  assert.equal(idx.total, mono.total);
  assert.deepEqual(idx.counts_by_trap, mono.counts_by_trap);
  assert.ok(idx.traps.length >= 5, `Expected >=5 trap shards, got ${idx.traps.length}`);

  for (const trap of idx.traps) {
    const shardPath = path.join(drillsDir, `${trap.trap_type}.json`);
    const st = await stat(shardPath);
    assert.ok(st.size > 0);
    const shard = JSON.parse(await readFile(shardPath, "utf8")) as {
      trap_type: string;
      total: number;
      questions: Array<{ trap_types: string[] }>;
    };
    assert.equal(shard.trap_type, trap.trap_type);
    assert.equal(shard.total, trap.total);
    assert.equal(shard.questions.length, trap.total);
    assert.equal(shard.total, mono.counts_by_trap[trap.trap_type]);
    assert.ok(shard.questions.every((q) => q.trap_types.includes(trap.trap_type)));
  }

  const arStat = await stat(path.join(drillsDir, "assertion_reason.json"));
  assert.ok(arStat.size < 400_000, `Expected assertion_reason shard < 400 KB, got ${arStat.size}`);
});

test("Batch C islands wire questionLang, calibrated safeTarget100, scoped scores, undo, cap & a11y/print", async () => {
  const drillSrc = await readFile(
    path.join(repoRoot, "apps", "web", "src", "components", "StatementDrillIsland.tsx"),
    "utf8",
  );
  assert.ok(drillSrc.includes("/data/drills/index.json"));
  assert.ok(drillSrc.includes("loadTrapShards"));
  assert.ok(drillSrc.includes("resolveQuestionText"));
  assert.ok(drillSrc.includes("for (const d of filtered)"));
  assert.ok(drillSrc.includes("data-undo-btn"));
  assert.ok(drillSrc.includes("controls mcq-options"));
  assert.ok(drillSrc.includes("aria-disabled={picked"));
  assert.ok(drillSrc.includes('aria-live="polite"'));

  const flashSrc = await readFile(
    path.join(repoRoot, "apps", "web", "src", "components", "FlashcardsSm2Island.tsx"),
    "utf8",
  );
  assert.ok(flashSrc.includes("DAILY_NEW_CARD_CAP = 20"));
  assert.ok(flashSrc.includes("data-study-all-toggle"));
  assert.ok(flashSrc.includes("data-undo-rating-btn"));
  assert.ok(flashSrc.includes("filteredReviewedCount"));
  assert.ok(flashSrc.includes("resolveQuestionText"));
  assert.ok(flashSrc.includes('aria-live="polite"'));

  const paperSrc = await readFile(
    path.join(repoRoot, "apps", "web", "src", "components", "PastPaperPracticeIsland.tsx"),
    "utf8",
  );
  assert.ok(paperSrc.includes("getSafeTargetForExam"));
  assert.ok(!paperSrc.includes("safeTarget100: 62"), "Hardcoded safeTarget100: 62 must be removed");
  assert.ok(paperSrc.includes("resolveQuestionText"));
  assert.ok(paperSrc.includes("controls mcq-options"));
  assert.ok(paperSrc.includes("aria-disabled={picked"));
  assert.ok(paperSrc.includes('aria-live="polite"'));

  const papersAstro = await readFile(
    path.join(repoRoot, "apps", "web", "src", "pages", "papers.astro"),
    "utf8",
  );
  assert.ok(papersAstro.includes('id="paper-grid-expand"'));
  assert.ok(papersAstro.includes("idx >= 12"));

  const sw = await readFile(path.join(repoRoot, "apps", "web", "public", "sw.js"), "utf8");
  assert.ok(sw.includes('const CACHE_VERSION = "kpsc-shell-v48"'));
  assert.ok(sw.includes('"/data/drills/index.json"'));
});
