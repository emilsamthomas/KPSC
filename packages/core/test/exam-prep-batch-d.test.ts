import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  computeHonestReadiness,
  DEFAULT_GENERAL_CUTOFFS,
} from "../src/readiness.ts";
import type { StudyEngineState } from "../src/study-state.ts";
import { SAFE_TARGETS_BY_EXAM } from "../../../apps/web/src/lib/examTargets.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../..");

test("DEFAULT_GENERAL_CUTOFFS aligns with 2025 calibrated targets in examTargets.ts", () => {
  for (const examId of [
    "sslc-prelims-ldc",
    "sslc-lgs",
    "village-field-assistant",
    "plus-two-prelims",
    "police-cpo-fire-excise",
    "civil-excise-officer",
    "beat-forest-officer",
    "degree-prelims",
    "sub-inspector-police",
    "university-board-assistant",
    "secretariat-assistant-mains",
  ]) {
    assert.equal(
      DEFAULT_GENERAL_CUTOFFS[examId],
      SAFE_TARGETS_BY_EXAM[examId],
      `Cutoff mismatch for ${examId}`,
    );
  }
  assert.equal(DEFAULT_GENERAL_CUTOFFS["sslc-prelims-ldc"], 75);
  assert.equal(DEFAULT_GENERAL_CUTOFFS["sslc-lgs"], 75);
  assert.equal(DEFAULT_GENERAL_CUTOFFS["village-field-assistant"], 74);
});

test("computeHonestReadiness averages the MOST RECENT 5 mocks (slice(-5)) rather than oldest 5", () => {
  const nowIso = new Date().toISOString();
  const state: StudyEngineState = {
    version: 1,
    profile: {
      exam_id: "sslc-prelims-ldc",
      exam_date: "2027-06-01",
      hours_per_day: 2,
      language: "ml",
      onboarded: true,
      updated_at: nowIso,
    },
    topic_stats: {},
    error_log: [],
    auto_cards: [],
    bookmarks: [],
    lesson_revisits: {},
    daily_log: {},
    mock_attempts: [],
  };
  state.topic_stats = {
    "kerala-renaissance-reformers": {
      topic_id: "kerala-renaissance-reformers",
      lesson_id: "lesson-kerala-renaissance-major-reformers",
      module_id: "kerala-renaissance",
      attempts: 120,
      correct: 100,
      wrong: 20,
      last_seen: new Date().toISOString(),
    },
  };
  // 5 old low mocks (40/100) followed by 5 recent strong mocks (82/100)
  state.mock_attempts = [
    ...Array.from({ length: 5 }, (_, i) => ({
      exam_id: "sslc-prelims-ldc",
      completed_at: `2026-10-0${i + 1}T10:00:00Z`,
      total_questions: 100,
      attempted: 80,
      correct: 50,
      wrong: 30,
      net_score: 40,
      max_score: 100,
      elapsed_seconds: 4000,
      duration_seconds: 4500,
    })),
    ...Array.from({ length: 5 }, (_, i) => ({
      exam_id: "sslc-prelims-ldc",
      completed_at: `2026-12-1${i + 1}T10:00:00Z`,
      total_questions: 100,
      attempted: 90,
      correct: 84,
      wrong: 6,
      net_score: 82,
      max_score: 100,
      elapsed_seconds: 4100,
      duration_seconds: 4500,
    })),
  ];

  const report = computeHonestReadiness(state, {
    exam_id: "sslc-prelims-ldc",
    title_en: "LDC",
    topic_ids: ["kerala-renaissance-reformers"],
  });

  const stamina = report.factors.find((f) => f.id === "stamina");
  assert.ok(stamina, "stamina factor missing");
  assert.equal(stamina.score_0_100, 82, `Expected stamina=82 from latest 5 mocks, got ${stamina.score_0_100}`);
  assert.equal(report.general_cutoff_benchmark, 75);
  assert.ok(report.estimated_net_score_100 >= 78, `Expected est net >= 78, got ${report.estimated_net_score_100}`);
});

test("Batch D islands unify readiness, 2027 KPSC age, questionLang, a11y/print & SW v49", async () => {
  const plannerSrc = await readFile(
    path.join(repoRoot, "apps", "web", "src", "components", "StudyPlannerIsland.tsx"),
    "utf8",
  );
  assert.ok(plannerSrc.includes("@kpsc/core/readiness"));
  assert.ok(plannerSrc.includes("TARGET_EXAM_EVENT"));
  assert.ok(plannerSrc.includes("saveQuestionLang"));
  assert.ok(plannerSrc.includes("data-planner-hub-links"));
  assert.ok(plannerSrc.includes("/account/#auth"));
  assert.ok(plannerSrc.includes("/mistakes/#backup"));
  assert.ok(!plannerSrc.includes("/api/auth/register"), "Duplicate cloud auth form should be removed from planner");

  const accountSrc = await readFile(
    path.join(repoRoot, "apps", "web", "src", "components", "AccountHubIsland.tsx"),
    "utf8",
  );
  assert.ok(accountSrc.includes("KPSC Age (Jan 1, 2027)"));
  assert.ok(accountSrc.includes("data-kpsc-age-2027"));

  const mistakeSrc = await readFile(
    path.join(repoRoot, "apps", "web", "src", "components", "MistakeVaultIsland.tsx"),
    "utf8",
  );
  assert.ok(mistakeSrc.includes("resolveQuestionText"));
  assert.ok(mistakeSrc.includes("controls mcq-options"));
  assert.ok(mistakeSrc.includes("btn mcq-opt"));
  assert.ok(mistakeSrc.includes("aria-disabled={picked"));
  assert.ok(mistakeSrc.includes('aria-live="polite"'));

  const sw = await readFile(path.join(repoRoot, "apps", "web", "public", "sw.js"), "utf8");
  assert.ok(sw.includes('const CACHE_VERSION = "kpsc-shell-v49"'));
});
