import test from "node:test";
import assert from "node:assert/strict";
import { validateMcqOptionIntegrity } from "../src/validator.ts";
import type { PracticeMcq } from "../src/types.ts";

function makeBaseMcq(): PracticeMcq {
  return {
    mcq_id: "mcq-test-integrity-1",
    stem: { en: "Who led the Vaikom Satyagraha?", ml: "വൈക്കം സത്യഗ്രഹത്തിന് നേതൃത്വം നൽകിയത്?" },
    options: {
      A: { en: "T. K. Madhavan", ml: "ടി. കെ. മാധവൻ" },
      B: { en: "Ayyankali", ml: "അയ്യങ്കാളി" },
      C: { en: "Chattampi Swamikal", ml: "ചട്ടമ്പി സ്വാമികൾ" },
      D: { en: "Vagbhatananda", ml: "വാഗ്ഭടാനന്ദൻ" },
    },
    correct_option: "A",
    explanation: { en: "SCERT Std 10 Social Science I, p. 42.", ml: "SCERT 10-ാം ക്ലാസ്, പേജ് 42." },
    citation_ids: ["cit-vaikom-p42"],
    option_citations: {
      A: ["cit-vaikom-p42"],
      B: ["cit-ayyankali-p45"],
    },
    difficulty: "medium",
    last_appeared_year: 2024,
    self_audited: true,
  };
}

test("rejects MCQ when two options share a citation", () => {
  const bad = makeBaseMcq();
  bad.option_citations = {
    A: ["cit-vaikom-p42"],
    C: ["cit-vaikom-p42"],
  };
  const errs = validateMcqOptionIntegrity(bad, "content/lessons/test.json");
  assert.ok(errs.some((e) => e.includes("share citation") && e.includes("cit-vaikom-p42")));
});

test("rejects MCQ with duplicate option text", () => {
  const bad = makeBaseMcq();
  bad.options.D = { en: "Ayyankali", ml: "അയ്യങ്കാളി" };
  const errs = validateMcqOptionIntegrity(bad, "content/lessons/test.json");
  assert.ok(errs.length >= 1);
});

test("accepts clean MCQ with distinct options and distinct citations", () => {
  const good = makeBaseMcq();
  const errs = validateMcqOptionIntegrity(good, "content/lessons/test.json");
  assert.equal(errs.length, 0);
});
