/**
 * Malayalam Unicode normalization helpers for extracted text, citations, UI strings,
 * and bilingual search indexing.
 */

export const ZWJ_CHILLU_MAP: ReadonlyArray<readonly [RegExp, string]> = [
  [/\u0D23\u0D4D\u200D/g, "\u0D7A"], // ണ + ് + ZWJ -> ൺ
  [/\u0D28\u0D4D\u200D/g, "\u0D7B"], // ന + ് + ZWJ -> ൻ
  [/\u0D30\u0D4D\u200D/g, "\u0D7C"], // ര + ് + ZWJ -> ർ
  [/\u0D31\u0D4D\u200D/g, "\u0D7C"], // റ + ് + ZWJ (legacy) -> ർ
  [/\u0D32\u0D4D\u200D/g, "\u0D7D"], // ല + ് + ZWJ -> ൽ
  [/\u0D33\u0D4D\u200D/g, "\u0D7E"], // ള + ് + ZWJ -> ൾ
  [/\u0D15\u0D4D\u200D/g, "\u0D7F"], // ക + ് + ZWJ -> ൿ
];

/**
 * Normalizes Malayalam + English extracted or authored text:
 * 1. Applies Unicode NFC (canonicalizes decomposed vowel signs like െ + ാ -> ൊ).
 * 2. Converts legacy Unicode 5.0 ZWJ chillu sequences into atomic Unicode 5.1+ chillus (ൺ ൻ ർ ൽ ൾ ൿ).
 * 3. Preserves ZWNJ (U+200C) for half-u / samvruthokaram display fidelity.
 */
export function normalizeMalayalamText(input: string): string {
  let out = input.normalize("NFC");
  for (const [pattern, atomicChillu] of ZWJ_CHILLU_MAP) {
    out = out.replace(pattern, atomicChillu);
  }
  return out;
}

/**
 * Normalizes text for inverted/FTS5 search indexing and query matching:
 * - Applies normalizeMalayalamText (NFC + atomic chillu)
 * - Strips residual ZWJ/ZWNJ joiners so both "പിതാവ്‌" and "പിതാവ്" match identically
 * - Lowercases Latin tokens and collapses whitespace
 */
export function normalizeForSearchIndex(input: string): string {
  return normalizeMalayalamText(input)
    .replace(/[\u200C\u200D]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}
