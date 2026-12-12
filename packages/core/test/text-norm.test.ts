import assert from "node:assert/strict";
import test from "node:test";
import { normalizeForSearchIndex, normalizeMalayalamText } from "../src/text-norm.ts";

test("converts all legacy ZWJ chillu sequences to atomic Unicode chillu letters", () => {
  const legacy = [
    "\u0D23\u0D4D\u200D", // ണ്‍ -> ൺ
    "\u0D28\u0D4D\u200D", // ന് -> ൻ
    "\u0D30\u0D4D\u200D", // ര് -> ർ
    "\u0D31\u0D4D\u200D", // റ് -> ർ
    "\u0D32\u0D4D\u200D", // ല് -> ൽ
    "\u0D33\u0D4D\u200D", // ള് -> ൾ
    "\u0D15\u0D4D\u200D", // ക് -> ൿ
  ].join(" ");

  const normalized = normalizeMalayalamText(legacy);
  assert.equal(normalized, "ൺ ൻ ർ ർ ൽ ൾ ൿ");
});

test("canonicalizes Tesseract ZWJ chillu output and decomposed vowel signs via NFC", () => {
  const tesseractSample = "ചട്ടമ്പിസ്വാമിക\u0D33\u0D4D\u200D ക\u0D46\u0D3E\u0D1F\u0D41\u0D15";
  assert.equal(normalizeMalayalamText(tesseractSample), "ചട്ടമ്പിസ്വാമികൾ കൊടുക");
});

test("preserves ZWNJ in display text while unifying ZWNJ/ZWJ forms in search indexing", () => {
  const withZwnj = "പിതാവ്\u200C Kerala PSC 1888";
  const withoutZwnj = "പിതാവ് kerala psc 1888";

  // Display preserves ZWNJ
  assert.equal(normalizeMalayalamText(withZwnj), withZwnj);

  // Search indexing normalizes both to the exact same token string
  assert.equal(normalizeForSearchIndex(withZwnj), normalizeForSearchIndex(withoutZwnj));
  assert.equal(normalizeForSearchIndex("ചട്ടമ്പിസ്വാമിക\u0D33\u0D4D\u200D"), "ചട്ടമ്പിസ്വാമികൾ");
});

test("does not corrupt real Malayalam conjuncts like ന്ത, ള്ള, ന്ന, ന്റ", () => {
  const words = "സ്വാതന്ത്ര്യം വെള്ളം ചെന്നൈ എന്റെ കേരളം";
  assert.equal(normalizeMalayalamText(words), words);
  assert.equal(normalizeForSearchIndex(words), words);
  // Explicitly verify individual conjuncts have no ZWJ and are untouched
  for (const conjunct of ["ന്ത", "ള്ള", "ന്ന", "ന്റ", "ണ്ട", "ക്ക"]) {
    assert.equal(normalizeMalayalamText(conjunct), conjunct);
    assert.equal(normalizeForSearchIndex(conjunct), conjunct);
  }
});
