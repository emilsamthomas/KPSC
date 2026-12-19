import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../..");

test("module-sharded /data/bank/index.json + shards match practice-bank.json and slash payload size", async () => {
  const bankDir = path.join(repoRoot, "apps", "web", "public", "data", "bank");
  const idx = JSON.parse(await readFile(path.join(bankDir, "index.json"), "utf8")) as {
    total: number;
    verified_total: number;
    modules: Array<{ module_id: string; total: number; verified: number; topics: string[]; shard: string }>;
  };
  const mono = JSON.parse(
    await readFile(path.join(repoRoot, "apps", "web", "public", "data", "practice-bank.json"), "utf8"),
  ) as { total: number; verified_total: number; questions: unknown[] };

  assert.equal(idx.total, mono.total);
  assert.equal(idx.verified_total, mono.verified_total);
  assert.ok(idx.modules.length >= 20, `Expected >=20 module shards, got ${idx.modules.length}`);

  let sumQuestions = 0;
  let maxShardBytes = 0;
  for (const mod of idx.modules) {
    const shardPath = path.join(bankDir, `${mod.module_id}.json`);
    const st = await stat(shardPath);
    if (st.size > maxShardBytes) maxShardBytes = st.size;
    const shard = JSON.parse(await readFile(shardPath, "utf8")) as {
      module_id: string;
      total: number;
      questions: Array<{ module_id: string }>;
    };
    assert.equal(shard.module_id, mod.module_id);
    assert.equal(shard.total, mod.total);
    assert.equal(shard.questions.length, mod.total);
    assert.ok(shard.questions.every((q) => q.module_id === mod.module_id));
    sumQuestions += shard.questions.length;
  }

  assert.equal(sumQuestions, mono.total);
  assert.ok(
    maxShardBytes < 600_000,
    `Expected every module shard < 600 KB (vs 4.7 MB monolithic), largest was ${maxShardBytes} bytes`,
  );
});

test("MockRunnerIsland wires ms_spent pacing diagnosis and real past-paper explanations/distractor notes", async () => {
  const mockSrc = await readFile(
    path.join(repoRoot, "apps", "web", "src", "components", "MockRunnerIsland.tsx"),
    "utf8",
  );
  assert.ok(mockSrc.includes("flushActiveQuestionMs"));
  assert.ok(mockSrc.includes("data-pacing-diagnosis"));
  assert.ok(mockSrc.includes("data-q-time-badge"));
  assert.ok(mockSrc.includes("data-distractor-notes"));
  assert.ok(mockSrc.includes("q.explanation?.en"));
  assert.ok(mockSrc.includes("q.distractor_notes"));

  const practiceSrc = await readFile(
    path.join(repoRoot, "apps", "web", "src", "components", "TopicPracticeIsland.tsx"),
    "utf8",
  );
  assert.ok(practiceSrc.includes("/data/bank/index.json"));
  assert.ok(practiceSrc.includes("loadModuleShards"));
  assert.ok(practiceSrc.includes("controls mcq-options"));
});

test("global.css print/reduced-motion rules and sw.js v47 bank index precache are configured", async () => {
  const css = await readFile(path.join(repoRoot, "apps", "web", "src", "styles", "global.css"), "utf8");
  assert.ok(css.includes("@media (prefers-reduced-motion: reduce)"));
  assert.ok(css.includes(".controls:not(.mcq-options)"));
  assert.ok(css.includes("button:not(.mcq-opt):not(.print-keep)"));

  const sw = await readFile(path.join(repoRoot, "apps", "web", "public", "sw.js"), "utf8");
  assert.ok(sw.includes('const CACHE_VERSION = "kpsc-shell-v47"'));
  assert.ok(sw.includes('"/data/bank/index.json"'));
});
