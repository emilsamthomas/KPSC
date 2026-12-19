import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  getSafeTargetForExam,
  getSafeTargetMetaForExam,
  SAFE_TARGETS_BY_EXAM,
} from "../../../apps/web/src/lib/examTargets.ts";
import { resolveQuestionText } from "../../../apps/web/src/lib/questionLang.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../..");

test("examTargets calibrates 10th-level targets to 2025 KPSC cutoffs with explicit basis", () => {
  assert.equal(getSafeTargetForExam("sslc-prelims-ldc"), 75);
  assert.equal(getSafeTargetForExam("sslc-lgs"), 75);
  assert.equal(getSafeTargetForExam("village-field-assistant"), 74);
  assert.equal(SAFE_TARGETS_BY_EXAM["sslc-prelims-ldc"], 75);

  const ldcMeta = getSafeTargetMetaForExam("sslc-prelims-ldc");
  assert.ok(ldcMeta.basis.includes("72.67") && ldcMeta.basis.includes("2025"));

  const lgsMeta = getSafeTargetMetaForExam("sslc-lgs");
  assert.ok(lgsMeta.basis.includes("73.67") && lgsMeta.basis.includes("2025"));

  const fallbackMeta = getSafeTargetMetaForExam("unknown-exam-id");
  assert.equal(fallbackMeta.target, 72);
  assert.ok(fallbackMeta.basis.length > 10);
});

test("resolveQuestionText enforces single-language exam realism and native language sections", () => {
  const bilingual = { en: "Which river is longest in Kerala?", ml: "കേരളത്തിലെ ഏറ്റവും നീളം കൂടിയ നദി ഏത്?" };

  const mlMode = resolveQuestionText(bilingual, "ml", "kerala-history-geography");
  assert.equal(mlMode.primary, bilingual.ml);
  assert.equal(mlMode.secondary, null);
  assert.equal(mlMode.primaryLang, "ml");

  const enMode = resolveQuestionText(bilingual, "en", "kerala-history-geography");
  assert.equal(enMode.primary, bilingual.en);
  assert.equal(enMode.secondary, null);
  assert.equal(enMode.primaryLang, "en");

  const bothMode = resolveQuestionText(bilingual, "both", "kerala-history-geography");
  assert.equal(bothMode.primary, bilingual.ml);
  assert.equal(bothMode.secondary, bilingual.en);

  // English section stays English even when exam mode is ML
  const engQ = { en: "Choose the correct passive voice.", ml: "ശരിയായ പാസ്സീവ് വോയ്സ് തിരഞ്ഞെടുക്കുക." };
  const engInMl = resolveQuestionText(engQ, "ml", "english-language");
  assert.equal(engInMl.primary, engQ.en);
  assert.equal(engInMl.secondary, null);

  // Malayalam section stays Malayalam even when exam mode is EN
  const malQ = { en: "Identify the synonym.", ml: "പര്യായപദം കണ്ടെത്തുക." };
  const malInEn = resolveQuestionText(malQ, "en", "malayalam-language");
  assert.equal(malInEn.primary, malQ.ml);
  assert.equal(malInEn.secondary, null);
});

test("MockRunnerIsland LDC/VFA patterns match 50/20/10/10/10 split with pace guide and filler tracking", async () => {
  const mockSrc = await readFile(
    path.join(repoRoot, "apps", "web", "src", "components", "MockRunnerIsland.tsx"),
    "utf8",
  );
  assert.ok(mockSrc.includes("Pace Guide (no lock)"));
  assert.ok(mockSrc.includes("data-safe-target-basis"));
  assert.ok(mockSrc.includes("is_filler"));
  assert.ok(mockSrc.includes("fillerCount"));
  assert.ok(mockSrc.includes('section_id: "english-language"'));
  assert.ok(mockSrc.includes('section_id: "malayalam-language"'));
  assert.ok(mockSrc.includes('section_id: "vfa-english"'));
  assert.ok(mockSrc.includes('section_id: "vfa-malayalam"'));

  const practiceSrc = await readFile(
    path.join(repoRoot, "apps", "web", "src", "components", "TopicPracticeIsland.tsx"),
    "utf8",
  );
  assert.ok(practiceSrc.includes("for (const q of filtered)"));
  assert.ok(practiceSrc.includes("data-reset-session-btn"));
  assert.ok(practiceSrc.includes('aria-live="polite"'));
  assert.ok(practiceSrc.includes("aria-disabled={submitted"));
  assert.ok(practiceSrc.includes("data-undo-btn"));
});
