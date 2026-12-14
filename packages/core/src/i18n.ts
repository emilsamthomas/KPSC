import { normalizeMalayalamText } from "./text-norm.ts";

export interface I18nParityResult {
  ok: boolean;
  missingInMl: string[];
  missingInEn: string[];
  nonNfcMlKeys: string[];
  emptyKeys: string[];
}

function flattenKeys(obj: Record<string, unknown>, prefix = ""): Map<string, string> {
  const out = new Map<string, string>();
  for (const [key, value] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (typeof value === "string") {
      out.set(fullKey, value);
    } else if (value && typeof value === "object" && !Array.isArray(value)) {
      for (const [nestedKey, nestedVal] of flattenKeys(value as Record<string, unknown>, fullKey)) {
        out.set(nestedKey, nestedVal);
      }
    }
  }
  return out;
}

/**
 * Checks deep key parity between English and Malayalam dictionaries and validates
 * that Malayalam strings are non-empty and Unicode NFC-normalized.
 */
export function verifyI18nParity(
  enDict: Record<string, unknown>,
  mlDict: Record<string, unknown>,
): I18nParityResult {
  const enMap = flattenKeys(enDict);
  const mlMap = flattenKeys(mlDict);

  const missingInMl: string[] = [];
  const missingInEn: string[] = [];
  const nonNfcMlKeys: string[] = [];
  const emptyKeys: string[] = [];

  for (const [k, v] of enMap.entries()) {
    if (!v.trim()) emptyKeys.push(`en:${k}`);
    if (!mlMap.has(k)) {
      missingInMl.push(k);
    }
  }

  for (const [k, v] of mlMap.entries()) {
    if (!v.trim()) emptyKeys.push(`ml:${k}`);
    if (!enMap.has(k)) {
      missingInEn.push(k);
    }
    if (normalizeMalayalamText(v) !== v) {
      nonNfcMlKeys.push(k);
    }
  }

  return {
    ok:
      missingInMl.length === 0 &&
      missingInEn.length === 0 &&
      nonNfcMlKeys.length === 0 &&
      emptyKeys.length === 0,
    missingInMl,
    missingInEn,
    nonNfcMlKeys,
    emptyKeys,
  };
}
