export interface SafeTargetMeta {
  target: number;
  basis: string;
}

export const SAFE_TARGET_META_BY_EXAM: Record<string, SafeTargetMeta> = {
  "sslc-prelims-ldc": {
    target: 75,
    basis: "2025 LDC (503/2023) top-district general cutoff + 2 (TVM 72.67; Palakkad 64.00; Kannur 57.00)",
  },
  "sslc-lgs": {
    target: 75,
    basis: "2025 LGS (535/2023) top-district general cutoff + 1.3 (Palakkad 73.67; TVM 71.00; Idukki 49.67)",
  },
  "village-field-assistant": {
    target: 74,
    basis: "2025 10th-level Revenue / VFA–VEO top-district general cutoff band + 2",
  },
  "plus-two-prelims": {
    target: 58,
    basis: "2024–25 Plus Two Common Prelims normalized cutoff + 3",
  },
  "police-cpo-fire-excise": {
    target: 66,
    basis: "2025 Police CPO / Fire battalion shortlist upper band + 2",
  },
  "civil-excise-officer": {
    target: 68,
    basis: "2025 Civil Excise Officer district shortlist upper band + 2",
  },
  "beat-forest-officer": {
    target: 68,
    basis: "2025 Beat Forest Officer shortlist upper band + 2",
  },
  "degree-prelims": {
    target: 58,
    basis: "2025 Degree Common Prelims normalized cutoff + 3",
  },
  "sub-inspector-police": {
    target: 66,
    basis: "2025 Sub Inspector shortlist upper band + 2",
  },
  "university-board-assistant": {
    target: 72,
    basis: "2024–25 University / Board Assistant statewide upper band + 2",
  },
  "secretariat-assistant-mains": {
    target: 74,
    basis: "2025 Secretariat Assistant statewide ranklist upper band + 2",
  },
  "kas-prelims-mains": {
    target: 108,
    basis: "KAS Prelims Paper I + II (200 marks) safe shortlist benchmark",
  },
};

export const SAFE_TARGETS_BY_EXAM: Record<string, number> = Object.fromEntries(
  Object.entries(SAFE_TARGET_META_BY_EXAM).map(([examId, meta]) => [examId, meta.target]),
);

export function getSafeTargetMetaForExam(examId: string, fallback = 72): SafeTargetMeta {
  return (
    SAFE_TARGET_META_BY_EXAM[examId] ?? {
      target: fallback,
      basis: "General KPSC −1/3 safe benchmark (verify latest district shortlist on keralapsc.gov.in)",
    }
  );
}

export function getSafeTargetForExam(examId: string, fallback = 72): number {
  return getSafeTargetMetaForExam(examId, fallback).target;
}
