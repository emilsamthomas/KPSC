import type {
  ExamCalendarDocument,
  ExamCalendarEntry,
  ExpectedExamCycle,
  PostQualifications,
  QuotaType,
} from "./calendar-ics.ts";
import type {
  CandidateEducation,
  CandidateProfile,
  CandidateQuotaCategory,
} from "./study-state.ts";

export type EligibilityStatus = "eligible" | "check_criteria" | "not_eligible";

export interface EligibilityResult {
  status: EligibilityStatus;
  reasons: string[];
  age_on_jan1: number | null;
  age_out_warning: string | null;
}

export const SPECIAL_CREDENTIAL_OPTIONS: Array<{ id: string; label: string }> = [
  { id: "plus_two_science", label: "Plus Two / CBSE 12th (Science Stream)" },
  { id: "bsc_life_science", label: "B.Sc. Botany / Zoology / Biology / Life Sciences" },
  { id: "agriculture_cert_degree", label: "Agriculture (Cert / VHSE / Diploma / B.Sc. / B.Tech / M.Sc.)" },
  { id: "it_cs_degree_diploma", label: "CS / IT / BCA / MCA / DCA / PGDCA / KGTE Word Processing" },
  { id: "commerce_accounting", label: "B.Com / M.Com / Accountancy / Tally" },
  { id: "bcom_coop", label: "B.Com (Co-operation) / HDC / JDC" },
  { id: "nursing_health_paramed", label: "Nursing / Pharmacy / ECG / Lab Tech / Health Inspector" },
  { id: "llb", label: "LLB (Law Degree) + Bar Practice" },
  { id: "mba_marketing", label: "MBA (Marketing / PG Diploma)" },
  { id: "bed_deled_ktet", label: "D.El.Ed / B.Ed + K-TET" },
  { id: "heavy_licence", label: "Valid Heavy Driving Licence" },
  { id: "civil_survey_iti", label: "Civil / Mech / Electrical Engg / Chain Survey / ITI" },
  { id: "physical_fit", label: "Meets Uniformed Physical / PET Standards" },
];

const CREDENTIAL_EQUIV_PATTERNS: Record<string, RegExp> = {
  plus_two_science: /plus\s*2\s*\(?science|plus\s*two\s*\(?science|12th\s*\(?science|hse\s*\(?science/i,
  bsc_life_science: /b\.?sc\.?\s*\(?(?:honours\s*)?(?:botany|zoology|biology|biotechnology|microbiology|life\s*science)/i,
  agriculture_cert_degree: /agricultur|horticultur|vhse\s*\(?\s*agri|b\.?voc\s*\(?sustainable\s*agri/i,
  it_cs_degree_diploma: /computer|bca|mca|b\.?tech.*(?:cs|it|computer)|pgdca|dca|kgte|word\s*processing|information\s*technology/i,
  commerce_accounting: /b\.?com|m\.?com|accountancy|commerce|tally/i,
  bcom_coop: /co-?operation|hdc|jdc/i,
  nursing_health_paramed: /nursing|gnm|b\.?sc\.?\s*nursing|pharmacy|d\.?pharm|b\.?pharm|ecg|mlt|lab\s*tech|health\s*inspector/i,
  llb: /\bllb\b|bachelor.*law|ba\s*llb/i,
  mba_marketing: /\bmba\b|pgdm|marketing/i,
  bed_deled_ktet: /b\.?ed|d\.?el\.?ed|ttc|k-?tet/i,
  heavy_licence: /heavy.*licence|hgv|hpv/i,
  civil_survey_iti: /civil\s*eng|mechanical\s*eng|electrical\s*eng|chain\s*survey|iti|ntc|diploma\s*in\s*eng/i,
};

const EDUCATION_RANK: Record<CandidateEducation, number> = {
  sslc: 1,
  plus_two: 2,
  diploma_iti: 2,
  degree: 3,
  pg: 4,
};

const QUOTA_AGE_RELAXATION: Record<CandidateQuotaCategory, number> = {
  general: 0,
  obc: 3,
  sc_st: 5,
  ex_servicemen: 5,
  differently_abled: 10,
};

/**
 * Kerala PSC official rule: candidate age is calculated as of January 1 of the notification year.
 */
export function computeKpscAgeOnJan1(dobIso: string | null, referenceYear: number): number | null {
  if (!dobIso || !/^\d{4}-\d{2}-\d{2}$/.test(dobIso)) return null;
  const [y, m, d] = dobIso.split("-").map(Number);
  if (!y || !m || !d) return null;
  let age = referenceYear - y;
  // Born after Jan 1 means they haven't completed that year yet on Jan 1
  if (m > 1 || d > 1) {
    age -= 1;
  }
  return age;
}

export function parseAgeRange(ageLimitStr: string): { min: number; max: number } | null {
  const m = ageLimitStr.match(/(\d{2})\s*[–-]\s*(\d{2})/);
  if (!m) return null;
  return { min: Number(m[1]), max: Number(m[2]) };
}

interface EvaluatablePost {
  exam_id: string;
  title_en: string;
  quota_type: QuotaType;
  quota_label: string;
  is_general_direct: boolean;
  qualifications: PostQualifications;
  reference_year: number;
}

function evaluateCore(post: EvaluatablePost, profile: CandidateProfile): EligibilityResult {
  const reasons: string[] = [];
  let status: EligibilityStatus = "eligible";
  let ageOutWarning: string | null = null;

  // 1. Quota check
  if (profile.quota_category === "general" && !post.is_general_direct) {
    return {
      status: "not_eligible",
      reasons: [`Restricted quota (${post.quota_label}) — General/Direct candidates cannot apply.`],
      age_on_jan1: computeKpscAgeOnJan1(profile.date_of_birth, post.reference_year),
      age_out_warning: null,
    };
  }
  if (!post.is_general_direct && post.quota_type === "nca") {
    status = "check_criteria";
    reasons.push(`NCA reserved post (${post.quota_label}) — confirm your exact community matches.`);
  }

  // 2. Age check (KPSC Jan 1 reference rule)
  const ageOnJan1 = computeKpscAgeOnJan1(profile.date_of_birth, post.reference_year);
  const parsedRange = parseAgeRange(post.qualifications.age_limit);
  if (ageOnJan1 !== null && parsedRange) {
    const relaxation = QUOTA_AGE_RELAXATION[profile.quota_category] ?? 0;
    const effectiveMax = Math.min(50, parsedRange.max + relaxation);
    if (ageOnJan1 < parsedRange.min) {
      return {
        status: "not_eligible",
        reasons: [
          `Age on Jan 1, ${post.reference_year} is ${ageOnJan1} (minimum required: ${parsedRange.min}).`,
        ],
        age_on_jan1: ageOnJan1,
        age_out_warning: null,
      };
    }
    if (ageOnJan1 > effectiveMax) {
      return {
        status: "not_eligible",
        reasons: [
          `Age on Jan 1, ${post.reference_year} is ${ageOnJan1} (exceeds max ${effectiveMax} for ${profile.quota_category.toUpperCase()}).`,
        ],
        age_on_jan1: ageOnJan1,
        age_out_warning: null,
      };
    }
    if (effectiveMax - ageOnJan1 <= 2) {
      ageOutWarning = `Approaching upper age limit (${ageOnJan1}/${effectiveMax} as of Jan 1, ${post.reference_year}) — likely your final cycle.`;
    }
  } else if (ageOnJan1 === null) {
    if (status === "eligible") status = "check_criteria";
    reasons.push("Add Date of Birth in Account Profile to verify exact KPSC age limit.");
  }

  // 3. Education & Special Quota checks (including LGS/Saddler non-graduate & Ex-Servicemen rules)
  const fullText = `${post.title_en} ${post.qualifications.education.en} ${post.qualifications.extra_requirements ?? ""}`.toLowerCase();
  const userRank = EDUCATION_RANK[profile.highest_education];

  if (
    /ex[-\s]*servicemen\s+only/i.test(fullText) &&
    profile.quota_category !== "ex_servicemen"
  ) {
    return {
      status: "not_eligible",
      reasons: ["Restricted to Ex-Servicemen candidates only."],
      age_on_jan1: ageOnJan1,
      age_out_warning: null,
    };
  }

  if (
    (post.exam_id === "sslc-lgs" ||
      fullText.includes("must not hold a degree") ||
      fullText.includes("graduation disqualifies") ||
      fullText.includes("should not have acquired graduation")) &&
    userRank >= EDUCATION_RANK.degree
  ) {
    return {
      status: "not_eligible",
      reasons: ["Non-graduate restriction: Graduates are disqualified from applying."],
      age_on_jan1: ageOnJan1,
      age_out_warning: null,
    };
  }

  // Medical PG (Assistant Professor in Medical Education — MD/MS/DNB/MBBS)
  const isMedicalPgPost =
    /assistant\s+professor\s+in\s+(?:orthopaedics|general\s+surgery|medicine|paediatrics|anatomy|pathology|pharmacology|anaesthesiology|radiodiagnosis|obstetrics|gynaecology|dermatology|psychiatry|ophthalmology|ent|microbiology|biochemistry|physiology|community\s+medicine)/i.test(
      fullText,
    ) ||
    /medical\s+education/i.test(fullText) ||
    /\b(?:mbbs|md\/ms|dnb|dm\/mch)\b/i.test(fullText);

  if (isMedicalPgPost) {
    return {
      status: "not_eligible",
      reasons: [
        "Requires Medical Postgraduate degree (MD / MS / DNB) & MBBS + TCMC registration (Medical Education).",
      ],
      age_on_jan1: ageOnJan1,
      age_out_warning: null,
    };
  }

  // Postgraduate (PG / M.Sc / M.A / MSW / Assistant Professor / Junior Chemist)
  const isPgPost =
    /\b(?:assistant\s+professor|junior\s+chemist|m\.?sc|m\.?a\.?|m\.?com|msw|m\.?tech|post\s*graduate|master'?s\s+degree)\b/i.test(
      fullText,
    ) && !/plus\s*two|sslc/i.test(post.qualifications.education.en.toLowerCase());

  if (isPgPost && userRank < EDUCATION_RANK.pg) {
    return {
      status: "not_eligible",
      reasons: [
        `Requires a Postgraduate degree (M.Sc / M.A / MSW / PG) — your profile is ${profile.highest_education.toUpperCase()}.`,
      ],
      age_on_jan1: ageOnJan1,
      age_out_warning: null,
    };
  }

  if (post.qualifications.level === "degree" && userRank < EDUCATION_RANK.degree) {
    return {
      status: "not_eligible",
      reasons: [`Requires a Bachelor's Degree (your profile: ${profile.highest_education.toUpperCase()}).`],
      age_on_jan1: ageOnJan1,
      age_out_warning: null,
    };
  }
  if (post.qualifications.level === "plus_two" && userRank < EDUCATION_RANK.plus_two) {
    return {
      status: "not_eligible",
      reasons: ["Requires Plus Two (HSE) or equivalent."],
      age_on_jan1: ageOnJan1,
      age_out_warning: null,
    };
  }

  // 4. Gender-specific restrictions
  if (
    (fullText.includes("male candidates only") ||
      (fullText.includes("police constable (trainee)") && !fullText.includes("woman police"))) &&
    profile.gender === "female"
  ) {
    return {
      status: "not_eligible",
      reasons: ["Notification specifies Male candidates only."],
      age_on_jan1: ageOnJan1,
      age_out_warning: null,
    };
  }
  if (post.title_en.toLowerCase().includes("woman police") && !post.title_en.toLowerCase().includes("/") && profile.gender === "male") {
    return {
      status: "not_eligible",
      reasons: ["Notification specifies Women candidates only."],
      age_on_jan1: ageOnJan1,
      age_out_warning: null,
    };
  }

  // 5. Special credential & KPSC Equivalent/Higher Qualification (ViewEQ / Rule 10 a (ii)) checks
  const creds = new Set(profile.special_credentials);
  const equivList = post.qualifications.equivalent_qualifications ?? [];
  const matchedEquivs: string[] = [];
  if (equivList.length > 0 && creds.size > 0) {
    for (const eqItem of equivList) {
      for (const credId of creds) {
        const pat = CREDENTIAL_EQUIV_PATTERNS[credId];
        if (pat && pat.test(eqItem)) {
          if (!matchedEquivs.includes(eqItem)) matchedEquivs.push(eqItem);
        }
      }
    }
  }

  const credentialRules: Array<{ match: RegExp; credId: string; label: string; strict: boolean }> = [
    { match: /agricultur|horticultur/i, credId: "agriculture_cert_degree", label: "Agriculture qualification (or KPSC accepted equivalent)", strict: true },
    { match: /\bllb\b|graduation in law|public\s+prosecutor/i, credId: "llb", label: "LLB + Bar/APP experience", strict: true },
    { match: /\bmba\b|marketing\s+executive|personnel\s+management|assistant\s+personnel\s+officer/i, credId: "mba_marketing", label: "MBA / MSW / Personnel Management PG", strict: true },
    { match: /k-tet|d\.el\.ed|b\.ed/i, credId: "bed_deled_ktet", label: "D.El.Ed / B.Ed + K-TET", strict: true },
    { match: /co-operation|hdc|jdc/i, credId: "bcom_coop", label: "B.Com (Co-op) / HDC / JDC", strict: true },
    { match: /b\.?com\b|accountancy|chartered accountant|cost accountant/i, credId: "commerce_accounting", label: "B.Com / Accountancy qualification", strict: true },
    { match: /e\.c\.g|nursing|pharmacist|laboratory technician|health inspector|paramedical|optometrist/i, credId: "nursing_health_paramed", label: "Nursing / Pharmacy / Paramedical qualification", strict: true },
    { match: /computer\s*science|information\s*technology|\bbca\b|\bmca\b|pgdca|kgte.*word\s*processing|systems\s*manager/i, credId: "it_cs_degree_diploma", label: "CS / IT / Computer qualification", strict: true },
    { match: /heavy.*driving licence|heavy duty driving|fire\s+and\s+rescue\s+officer\s*\(driver\)/i, credId: "heavy_licence", label: "Valid Heavy Driving Licence", strict: true },
    { match: /chain\s*survey|\biti\b|national\s+trade\s+certificate|civil\s+engineering|mechanic\s*(?:tractor|diesel|motor)|b\.f\.sc|overseer|draftsman|\bfitter\b|\bwelder\b|\belectrician\b|dredger\s+cleaner|mixingyard\s+supervisor/i, credId: "civil_survey_iti", label: "Technical ITI / Engineering Diploma / Trade Certificate", strict: true },
    { match: /palmgur\s+instructor|palm\s+products/i, credId: "agriculture_cert_degree", label: "Advanced Course in Palm Products Technology", strict: true },
    { match: /physical\s+measurement|pet\s+events|endurance\s+test|police\s+constable\s*\(trainee\)/i, credId: "physical_fit", label: "Uniformed Physical / PET standards", strict: false },
  ];

  const missingStrictReasons: string[] = [];
  for (const rule of credentialRules) {
    if (rule.match.test(fullText) && !creds.has(rule.credId)) {
      // If the candidate matches an official KPSC ViewEQ equivalent/higher qualification, treat strict credential as satisfied
      if (rule.strict && matchedEquivs.length > 0) {
        continue;
      }
      if (rule.strict) {
        const equivHint =
          equivList.length > 0
            ? ` (${equivList.length} KPSC equivalent/higher qualifications accepted, e.g., ${equivList.slice(0, 2).join(", ")})`
            : post.qualifications.rule_10a_ii
              ? " (Rule 10 a (ii) equivalent/higher qualifications applicable)"
              : "";
        missingStrictReasons.push(`Requires ${rule.label}${equivHint}.`);
      } else {
        if (status === "eligible") status = "check_criteria";
        reasons.push(`Includes ${rule.label} — verify you meet physical norms.`);
      }
    }
  }

  if (missingStrictReasons.length > 0) {
    return {
      status: "not_eligible",
      reasons: missingStrictReasons,
      age_on_jan1: ageOnJan1,
      age_out_warning: null,
    };
  }

  if (matchedEquivs.length > 0) {
    reasons.push(
      `Matches KPSC accepted Equivalent/Higher Qualification: ${matchedEquivs.slice(0, 3).join(", ")}${matchedEquivs.length > 3 ? ` (+${matchedEquivs.length - 3} more)` : ""}.`,
    );
  }

  if (reasons.length === 0) {
    reasons.push(
      `Matches ${profile.quota_category === "general" ? "General/Direct" : profile.quota_category.toUpperCase()} quota, age (${ageOnJan1} yrs), and education.`,
    );
  }

  return { status, reasons, age_on_jan1: ageOnJan1, age_out_warning: ageOutWarning };
}

export function evaluateEntryEligibility(
  entry: ExamCalendarEntry,
  profile: CandidateProfile,
): EligibilityResult {
  const refYear = Number((entry.notification_date || "2026-01-01").slice(0, 4)) || 2026;
  return evaluateCore(
    {
      exam_id: entry.exam_id,
      title_en: entry.title.en,
      quota_type: entry.quota_type,
      quota_label: entry.quota_label,
      is_general_direct: entry.is_general_direct,
      qualifications: entry.qualifications,
      reference_year: refYear,
    },
    profile,
  );
}

export function evaluateCycleEligibility(
  cycle: ExpectedExamCycle,
  profile: CandidateProfile,
  referenceYear: number = 2027,
): EligibilityResult {
  return evaluateCore(
    {
      exam_id: cycle.exam_id,
      title_en: cycle.title.en,
      quota_type: cycle.quota_type,
      quota_label: cycle.quota_label,
      is_general_direct: true,
      qualifications: cycle.qualifications,
      reference_year: referenceYear,
    },
    profile,
  );
}

export interface ExamTargetCandidate {
  exam_id: string;
  title_en: string;
}

const FALLBACK_EXAM_TARGET_RULES: Record<
  string,
  Omit<EvaluatablePost, "exam_id" | "title_en" | "reference_year">
> = {
  "company-corporation-board-assistant": {
    quota_type: "general",
    quota_label: "General / Direct",
    is_general_direct: true,
    qualifications: {
      level: "degree",
      education: {
        en: "Any Bachelor's Degree from a recognized University",
        ml: "അംഗീകൃത സർവകലാശാലയിൽ നിന്നുള്ള ഏതെങ്കിലും ബിരുദം",
      },
      age_limit: "18–36 (General)",
    },
  },
  "hsa-social-science": {
    quota_type: "general",
    quota_label: "General / Direct",
    is_general_direct: true,
    qualifications: {
      level: "degree",
      education: {
        en: "Bachelor's Degree in History / Economics / Politics / Geography + B.Ed + K-TET Category III",
        ml: "ബന്ധപ്പെട്ട വിഷയത്തിൽ ബിരുദം + ബി.എഡ് + കെ-ടെറ്റ് കാറ്റഗറി III",
      },
      age_limit: "18–40 (General)",
    },
  },
  "technical-overseer-civil": {
    quota_type: "general",
    quota_label: "General / Direct",
    is_general_direct: true,
    qualifications: {
      level: "technical",
      education: {
        en: "Diploma / ITI / NTC in Civil Engineering or Chain Survey",
        ml: "സിവിൽ എഞ്ചിനീയറിംഗ് ഡിപ്ലോമ / ഐ.ടി.ഐ / ചെയിൻ സർവേ",
      },
      age_limit: "18–36 (General)",
    },
  },
  "departmental-account-test": {
    quota_type: "by_transfer",
    quota_label: "Departmental (Serving Govt Employees Only)",
    is_general_direct: false,
    qualifications: {
      level: "other",
      education: {
        en: "Restricted to serving Kerala Government employees (Departmental Test)",
        ml: "സേവനത്തിലുള്ള കേരള സർക്കാർ ജീവനക്കാർക്ക് മാത്രം",
      },
      age_limit: "18–56",
    },
  },
};

const ELIGIBILITY_STATUS_RANK: Record<EligibilityStatus, number> = {
  eligible: 2,
  check_criteria: 1,
  not_eligible: 0,
};

/**
 * Evaluates whether a candidate is eligible for a catalog exam (used for auto-populating Target Exams).
 * Uses the exact same KPSC Jan-1 age, quota, education, non-graduate LGS, and credential rules as the Calendar.
 */
export function evaluateExamTargetEligibility(
  exam: ExamTargetCandidate,
  calendar: Pick<ExamCalendarDocument, "entries" | "expected_cycles">,
  profile: CandidateProfile,
  referenceYear: number = 2027,
): EligibilityResult {
  const matchingCycle = (calendar.expected_cycles ?? []).find((c) => c.exam_id === exam.exam_id);
  if (matchingCycle) {
    return evaluateCycleEligibility(matchingCycle, profile, referenceYear);
  }

  const fallbackRule = FALLBACK_EXAM_TARGET_RULES[exam.exam_id];
  if (fallbackRule) {
    return evaluateCore(
      {
        ...fallbackRule,
        exam_id: exam.exam_id,
        title_en: exam.title_en,
        reference_year: referenceYear,
      },
      profile,
    );
  }

  const matchingEntries = (calendar.entries ?? []).filter((e) => e.exam_id === exam.exam_id);
  const firstMatch = matchingEntries[0];
  if (firstMatch) {
    let best = evaluateEntryEligibility(firstMatch, profile);
    for (const entry of matchingEntries.slice(1)) {
      const res = evaluateEntryEligibility(entry, profile);
      if (ELIGIBILITY_STATUS_RANK[res.status] > ELIGIBILITY_STATUS_RANK[best.status]) {
        best = res;
      }
    }
    return best;
  }

  return {
    status: "check_criteria",
    reasons: ["Verify official KPSC notification criteria for this exam."],
    age_on_jan1: computeKpscAgeOnJan1(profile.date_of_birth, referenceYear),
    age_out_warning: null,
  };
}

/**
 * Returns all catalog exam IDs the candidate is eligible for (eligible or check_criteria).
 */
export function computeEligibleTargetExams(
  exams: readonly ExamTargetCandidate[],
  calendar: Pick<ExamCalendarDocument, "entries" | "expected_cycles">,
  profile: CandidateProfile,
  referenceYear: number = 2027,
): string[] {
  return exams
    .filter((ex) => evaluateExamTargetEligibility(ex, calendar, profile, referenceYear).status !== "not_eligible")
    .map((ex) => ex.exam_id);
}

/**
 * Synchronizes candidate_profile.target_exams with all eligible exams.
 * - In default "auto_eligible" mode (or when forceAuto is true), selects ALL eligible exams automatically.
 * - In "custom" mode (user manually opted out of specific eligible exams), keeps only still-eligible selections.
 */
export function syncProfileTargetExams(
  profile: CandidateProfile,
  exams: readonly ExamTargetCandidate[],
  calendar: Pick<ExamCalendarDocument, "entries" | "expected_cycles">,
  options?: { forceAuto?: boolean; referenceYear?: number },
): CandidateProfile {
  const eligibleIds = computeEligibleTargetExams(
    exams,
    calendar,
    profile,
    options?.referenceYear ?? 2027,
  );
  const mode = options?.forceAuto ? "auto_eligible" : (profile.target_exams_mode ?? "auto_eligible");
  if (mode === "auto_eligible") {
    return {
      ...profile,
      target_exams_mode: "auto_eligible",
      target_exams: eligibleIds,
    };
  }
  const eligibleSet = new Set(eligibleIds);
  const filtered = Array.from(new Set(profile.target_exams)).filter((id) => eligibleSet.has(id));
  if (filtered.length === 0 && eligibleIds.length > 0) {
    return {
      ...profile,
      target_exams_mode: "auto_eligible",
      target_exams: eligibleIds,
    };
  }
  return {
    ...profile,
    target_exams_mode: filtered.length === eligibleIds.length ? "auto_eligible" : "custom",
    target_exams: filtered,
  };
}

/**
 * Generates a personal .ics calendar containing ONLY eligible active entries
 * with built-in VALARM reminders at 7d, 3d, and 1d before deadlines.
 */
export function buildPersonalEligibleIcs(
  entries: ExamCalendarEntry[],
  profile: CandidateProfile,
  nowIso: string = new Date().toISOString(),
): string {
  const eligibleEntries = entries.filter(
    (e) => evaluateEntryEligibility(e, profile).status !== "not_eligible",
  );
  const parsedNow = Date.parse(nowIso);
  const dtStamp = (Number.isNaN(parsedNow) ? new Date() : new Date(parsedNow))
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "Z");

  const esc = (v: string) =>
    v.replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");
  const toDate = (iso: string) => iso.replace(/-/g, "");
  const nextDay = (iso: string) => {
    const [y = 2026, m = 1, d = 1] = iso.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + 1));
    return `${dt.getUTCFullYear()}${String(dt.getUTCMonth() + 1).padStart(2, "0")}${String(dt.getUTCDate()).padStart(2, "0")}`;
  };

  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//KPSC Self-Study//Personal Eligible Calendar//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:My Eligible KPSC Exams & Deadlines",
  ];

  const pushAlarms = (summary: string) => {
    for (const days of [7, 3, 1]) {
      lines.push(
        "BEGIN:VALARM",
        "ACTION:DISPLAY",
        `TRIGGER:-P${days}D`,
        `DESCRIPTION:${esc(`${days}d reminder: ${summary}`)}`,
        "END:VALARM",
      );
    }
  };

  for (const entry of eligibleEntries) {
    const desc = [
      `Category: ${entry.category_no}`,
      `Quota: ${entry.quota_label}`,
      `Qualification: ${entry.qualifications.education.en} (Age: ${entry.qualifications.age_limit})`,
      `Official Notification: ${entry.notification_pdf_url}`,
    ].join("\n");

    if (entry.last_date) {
      const summary = `[KPSC ${entry.window_type === "confirmation" ? "Confirm" : "Apply By"}] ${entry.title.en}`;
      lines.push(
        "BEGIN:VEVENT",
        `UID:personal-${entry.entry_id}-last@kpsc-self-study.web.app`,
        `DTSTAMP:${dtStamp}`,
        `DTSTART;VALUE=DATE:${toDate(entry.last_date)}`,
        `DTEND;VALUE=DATE:${nextDay(entry.last_date)}`,
        `SUMMARY:${esc(summary)}`,
        `DESCRIPTION:${esc(desc)}`,
        `URL:${entry.notification_pdf_url}`,
      );
      pushAlarms(summary);
      lines.push("END:VEVENT");
    }

    if (entry.exam_date) {
      const summary = `[KPSC Exam] ${entry.title.en}`;
      lines.push(
        "BEGIN:VEVENT",
        `UID:personal-${entry.entry_id}-exam@kpsc-self-study.web.app`,
        `DTSTAMP:${dtStamp}`,
        `DTSTART;VALUE=DATE:${toDate(entry.exam_date)}`,
        `DTEND;VALUE=DATE:${nextDay(entry.exam_date)}`,
        `SUMMARY:${esc(summary)}`,
        `DESCRIPTION:${esc(desc)}`,
        `URL:${entry.notification_pdf_url}`,
      );
      pushAlarms(summary);
      lines.push("END:VEVENT");
    }
  }

  lines.push("END:VCALENDAR");
  return lines.join("\r\n") + "\r\n";
}
