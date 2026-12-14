export const SAFE_TARGETS_BY_EXAM: Record<string, number> = {
  "sslc-prelims-ldc": 66,
  "sslc-lgs": 70,
  "village-field-assistant": 68,
  "plus-two-prelims": 55,
  "police-cpo-fire-excise": 60,
  "civil-excise-officer": 62,
  "beat-forest-officer": 63,
  "degree-prelims": 56,
  "sub-inspector-police": 62,
  "university-board-assistant": 66,
  "secretariat-assistant-mains": 69,
  "kas-prelims-mains": 105,
};

export function getSafeTargetForExam(examId: string, fallback = 64): number {
  return SAFE_TARGETS_BY_EXAM[examId] ?? fallback;
}
