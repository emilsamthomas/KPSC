import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  buildPersonalEligibleIcs,
  computeEligibleTargetExams,
  computeHonestReadiness,
  computeKpscAgeOnJan1,
  createDefaultAlertPreferences,
  createDefaultCandidateProfile,
  createThulasiApplication,
  prioritizeTargetExams,
  evaluateCycleEligibility,
  evaluateEntryEligibility,
  generateUserAlerts,
  mergeStudyEngineStates,
  sanitizeStudyEngineState,
  syncProfileTargetExams,
  type ExamCalendarDocument,
  type StudyEngineState,
} from "../src/index.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../..");

function baseState(): StudyEngineState {
  return {
    version: 1,
    profile: {
      exam_id: "degree-prelims",
      exam_date: "2027-02-11",
      hours_per_day: 2,
      language: "bilingual",
      onboarded: true,
      updated_at: "2026-12-16T00:00:00Z",
    },
    topic_stats: {},
    error_log: [],
    bookmarks: [],
    auto_cards: [],
    lesson_revisits: {},
    daily_log: {},
    candidate_profile: {
      ...createDefaultCandidateProfile(),
      date_of_birth: "1998-05-10",
      quota_category: "general",
      highest_education: "degree",
      updated_at: "2026-12-16T00:00:00Z",
    },
    alert_preferences: createDefaultAlertPreferences(),
  };
}

test("KPSC Jan-1 reference age & eligibility engine enforce General quota, age limits, and LGS non-graduate cap", async () => {
  assert.equal(computeKpscAgeOnJan1("1998-01-01", 2026), 28);
  assert.equal(computeKpscAgeOnJan1("1998-05-10", 2026), 27);

  const raw = await readFile(path.join(repoRoot, "content", "calendar", "exam-calendar.json"), "utf8");
  const cal = JSON.parse(raw) as ExamCalendarDocument;
  const profile = baseState().candidate_profile!;

  // NCA entry must be not_eligible for General quota
  const ncaEntry = cal.entries.find((e) => !e.is_general_direct)!;
  const ncaRes = evaluateEntryEligibility(ncaEntry, profile);
  assert.equal(ncaRes.status, "not_eligible");

  // Degree Prelims confirmation entry must be eligible for a 27-yr-old General Degree holder
  const degEntry = cal.entries.find((e) => e.entry_id === "kpsc-2027-feb-prelims-confirmation")!;
  const degRes = evaluateEntryEligibility(degEntry, profile);
  assert.equal(degRes.status, "eligible");

  // LGS cycle must disqualify Degree holders (non-graduate rule)
  const lgsCycle = cal.expected_cycles.find((c) => c.exam_id === "sslc-lgs")!;
  const lgsRes = evaluateCycleEligibility(lgsCycle, profile, 2027);
  assert.equal(lgsRes.status, "not_eligible");
  assert.match(lgsRes.reasons[0] ?? "", /Graduates are disqualified/i);

  // Personal eligible ICS contains VALARM reminders and excludes NCA entries
  const ics = buildPersonalEligibleIcs(cal.entries, profile, "2026-12-16T00:00:00Z");
  assert.ok(ics.includes("BEGIN:VALARM"));
  assert.ok(ics.includes("TRIGGER:-P7D"));
  assert.ok(!ics.includes(ncaEntry.entry_id));
});

test("Honest Readiness Score applies 45/100 confidence cap without 2 timed mocks and unlocks above 75 when earned", () => {
  const st = baseState();
  // Small sample: 15/15 perfect answers, 0 mocks -> MUST be capped at <= 45
  st.topic_stats = {
    "polity-fr": {
      topic_id: "polity-fr",
      lesson_id: "lesson-constitution-fundamental-rights-dpsp",
      module_id: "indian-constitution",
      correct: 15,
      wrong: 0,
      attempts: 15,
      last_seen: "2026-12-16T00:00:00Z",
    },
  };
  st.daily_log = {
    "2026-12-16": { questions_answered: 15, correct: 15, wrong: 0, cards_reviewed: 0, lessons_revisited: 0 },
  };
  const capped = computeHonestReadiness(
    st,
    { exam_id: "degree-prelims", title_en: "Degree Prelims", topic_ids: ["polity-fr", "kerala-hist"] },
    Date.parse("2026-12-16T10:00:00Z"),
  );
  assert.equal(capped.confidence_cap_applied, true);
  assert.ok(capped.score <= 45, `Expected capped score <= 45, got ${capped.score}`);

  // Full verified preparation: 120 Qs across all topics, 88% net accuracy, 3 strong timed mocks -> uncapped Exam-Ready/Top-Rank
  st.topic_stats = {
    "polity-fr": { topic_id: "polity-fr", lesson_id: "l1", module_id: "m1", correct: 55, wrong: 5, attempts: 60, last_seen: "2026-12-16T00:00:00Z" },
    "kerala-hist": { topic_id: "kerala-hist", lesson_id: "l2", module_id: "m2", correct: 54, wrong: 6, attempts: 60, last_seen: "2026-12-16T00:00:00Z" },
  };
  st.mock_attempts = [
    { exam_id: "degree-prelims", completed_at: "2026-12-14T10:00:00Z", total_questions: 100, attempted: 95, correct: 85, wrong: 10, net_score: 81.67, max_score: 100, elapsed_seconds: 4000, duration_seconds: 4500 },
    { exam_id: "degree-prelims", completed_at: "2026-12-15T10:00:00Z", total_questions: 100, attempted: 96, correct: 88, wrong: 8, net_score: 85.33, max_score: 100, elapsed_seconds: 3900, duration_seconds: 4500 },
    { exam_id: "degree-prelims", completed_at: "2026-12-16T08:00:00Z", total_questions: 100, attempted: 96, correct: 87, wrong: 9, net_score: 84.0, max_score: 100, elapsed_seconds: 3800, duration_seconds: 4500 },
  ];
  const earned = computeHonestReadiness(
    st,
    { exam_id: "degree-prelims", title_en: "Degree Prelims", topic_ids: ["polity-fr", "kerala-hist"] },
    Date.parse("2026-12-16T10:00:00Z"),
  );
  assert.equal(earned.confidence_cap_applied, false);
  assert.ok(earned.score >= 80, `Expected earned score >= 80, got ${earned.score}`);
  assert.ok(earned.cutoff_gap_marks > 0);
});

test("Automated Alerts & StudyEngineState sanitize/merge preserve candidate_profile, alerts, and mock_attempts", async () => {
  const raw = await readFile(path.join(repoRoot, "content", "calendar", "exam-calendar.json"), "utf8");
  const cal = JSON.parse(raw) as ExamCalendarDocument;
  const st = baseState();
  const rep = computeHonestReadiness(
    st,
    { exam_id: "degree-prelims", title_en: "Degree Prelims", topic_ids: ["polity-fr"] },
    Date.parse("2026-12-16T00:00:00Z"),
  );
  const alerts = generateUserAlerts(st, cal, [rep], new Date("2026-12-16T00:00:00Z"));
  assert.ok(alerts.some((a) => a.category === "deadline" && a.severity === "urgent"));
  assert.ok(alerts.some((a) => a.category === "expected_cycle"));
  assert.ok(alerts.some((a) => a.category === "readiness"));

  const sanitized = sanitizeStudyEngineState(st);
  assert.ok(sanitized?.candidate_profile?.date_of_birth === "1998-05-10");
  const merged = mergeStudyEngineStates(sanitized, {
    ...st,
    dismissed_alert_ids: ["cycle:cycle-degree-prelims"],
  });
  assert.ok(merged.dismissed_alert_ids?.includes("cycle:cycle-degree-prelims"));
});

test("Real Student Persona Regression: 20yo General Degree + Plus Two Science + B.Ed has zero specialist false positives", async () => {
  const raw = await readFile(path.join(repoRoot, "content", "calendar", "exam-calendar.json"), "utf8");
  const cal = JSON.parse(raw) as ExamCalendarDocument;
  const studentProfile = {
    ...createDefaultCandidateProfile(),
    date_of_birth: "2005-03-24",
    highest_education: "degree" as const,
    quota_category: "general" as const,
    gender: "male" as const,
    special_credentials: ["plus_two_science", "bed_deled_ktet"],
  };

  const mustRejectCats = [
    "193/2026", // Assistant Professor in General Surgery (Medical PG)
    "194/2026", // Assistant Professor in Orthopaedics (Medical PG)
    "195/2026", // Public Prosecutor (LLB)
    "196/2026", // Fire and Rescue Officer Driver (Heavy Licence)
    "197/2026", // Fitter Grade II (ITI)
    "198/2026", // Dredger Cleaner (NTC Mechanic)
    "199/2026", // Fitter (SKB)
    "200/2026", // Welder (ITI)
    "201/2026", // Electrician Gr II (ITI)
    "221/2026", // Junior Chemist (M.Sc PG)
    "222/2026", // Junior Overseer Civil (Technical)
    "223/2026", // Assistant Personnel Officer (MSW/PG)
    "225/2026", // Mixingyard Supervisor (Technical)
    "183/2026", // Saddler (Ex-Servicemen Only + Non-Graduate)
  ];

  for (const cat of mustRejectCats) {
    const entry = cal.entries.find((e) => e.category_no === cat);
    if (!entry) continue;
    const res = evaluateEntryEligibility(entry, studentProfile);
    assert.equal(
      res.status,
      "not_eligible",
      `Expected ${cat} (${entry.title.en}) to be not_eligible for 20yo Degree+B.Ed, got ${res.status}: ${res.reasons.join("; ")}`,
    );
  }

  // CPO 227/2026 (Plus Two, Age 18-30, General Male) MUST remain eligible/check_criteria (PET note)
  const cpo = cal.entries.find((e) => e.category_no === "227/2026");
  assert.ok(cpo, "Expected Cat. No. 227/2026 (CPO) in exam-calendar.json");
  const cpoRes = evaluateEntryEligibility(cpo, studentProfile);
  assert.notEqual(cpoRes.status, "not_eligible", "20yo General Male Degree holder must be eligible for CPO 227/2026");

  // Field Supervisor 181/2026 MUST unlock via ViewEQ Plus Two Science equivalence
  const fsEntry = cal.entries.find((e) => e.category_no === "181/2026");
  if (fsEntry) {
    const fsRes = evaluateEntryEligibility(fsEntry, studentProfile);
    assert.equal(fsRes.status, "eligible", "Plus Two Science must unlock Field Supervisor 181/2026 via ViewEQ");
  }
});

test("Target Exams auto-includes all eligible exams without 5-exam cap and excludes ineligible exams", async () => {
  const raw = await readFile(path.join(repoRoot, "content", "calendar", "exam-calendar.json"), "utf8");
  const cal = JSON.parse(raw) as ExamCalendarDocument;
  const catalogExams = [
    { exam_id: "beat-forest-officer", title_en: "Beat Forest Officer (BFO)" },
    { exam_id: "civil-excise-officer", title_en: "Civil Excise Officer (CEO)" },
    { exam_id: "company-corporation-board-assistant", title_en: "Company / Corporation / Board Assistant" },
    { exam_id: "degree-prelims", title_en: "Degree Level Common Preliminary Examination" },
    { exam_id: "departmental-account-test", title_en: "Departmental Tests" },
    { exam_id: "hsa-social-science", title_en: "High School Teacher (HSA) — Social Science" },
    { exam_id: "junior-cooperative-inspector", title_en: "Junior Co-operative Inspector" },
    { exam_id: "kas-prelims-mains", title_en: "Kerala Administrative Service (KAS)" },
    { exam_id: "lp-up-school-teacher", title_en: "LP / UP School Teacher" },
    { exam_id: "plus-two-prelims", title_en: "Plus Two (12th) Level Preliminary" },
    { exam_id: "police-cpo-fire-excise", title_en: "Civil Police Officer, Fire & Rescue Officer and Civil Excise Officer" },
    { exam_id: "secretariat-assistant-mains", title_en: "Secretariat Assistant / Degree Level Mains" },
    { exam_id: "sslc-lgs", title_en: "Last Grade Servants (LGS)" },
    { exam_id: "sslc-prelims-ldc", title_en: "10th Level Preliminary & Lower Division Clerk (LDC)" },
    { exam_id: "sub-inspector-police", title_en: "Sub Inspector of Police (SI)" },
    { exam_id: "technical-overseer-civil", title_en: "Technical Posts — Overseer (Civil)" },
    { exam_id: "university-board-assistant", title_en: "University / Company / Corporation / Board Assistant" },
    { exam_id: "village-field-assistant", title_en: "Village Field Assistant (VFA)" },
  ];

  const studentProfile = {
    ...createDefaultCandidateProfile(),
    date_of_birth: "2005-03-24",
    highest_education: "degree" as const,
    quota_category: "general" as const,
    gender: "male" as const,
    special_credentials: ["plus_two_science", "bed_deled_ktet", "physical_fit"],
  };

  const eligible = computeEligibleTargetExams(catalogExams, cal, studentProfile, 2027);
  assert.ok(eligible.length > 10, `Expected >10 eligible exams, got ${eligible.length}`);
  assert.ok(eligible.includes("degree-prelims"));
  assert.ok(eligible.includes("kas-prelims-mains"));
  assert.ok(eligible.includes("lp-up-school-teacher"));
  assert.ok(eligible.includes("hsa-social-science"));
  assert.ok(eligible.includes("company-corporation-board-assistant"));
  assert.ok(eligible.includes("police-cpo-fire-excise"));

  // Must automatically exclude ineligible exams
  assert.ok(!eligible.includes("sslc-lgs"), "Degree holders must be excluded from LGS");
  assert.ok(!eligible.includes("junior-cooperative-inspector"), "Must require B.Com Co-op / HDC / JDC");
  assert.ok(!eligible.includes("technical-overseer-civil"), "Must require Civil Engg / ITI");
  assert.ok(!eligible.includes("departmental-account-test"), "Must exclude Departmental Tests for General direct");

  // sanitizeStudyEngineState must preserve all >10 auto-synced target exams
  const synced = syncProfileTargetExams(studentProfile, catalogExams, cal);
  const st = baseState();
  st.candidate_profile = synced;
  const sanitized = sanitizeStudyEngineState(st);
  assert.equal(sanitized?.candidate_profile?.target_exams.length, eligible.length);
  assert.equal(sanitized?.candidate_profile?.target_exams_mode, "auto_eligible");

  // Switching to SSLC automatically includes LGS and excludes Degree/Plus Two exams
  const sslcSynced = syncProfileTargetExams(
    { ...studentProfile, highest_education: "sslc", special_credentials: [] },
    catalogExams,
    cal,
    { forceAuto: true },
  );
  assert.ok(sslcSynced.target_exams.includes("sslc-lgs"));
  assert.ok(sslcSynced.target_exams.includes("sslc-prelims-ldc"));
  assert.ok(sslcSynced.target_exams.includes("village-field-assistant"));
  assert.ok(!sslcSynced.target_exams.includes("degree-prelims"));
  assert.ok(!sslcSynced.target_exams.includes("plus-two-prelims"));
});

test("Unapplied upcoming exams are suppressed from alerts while applied exams and Thulasi deadlines surface first", async () => {
  const raw = await readFile(path.join(repoRoot, "content", "calendar", "exam-calendar.json"), "utf8");
  const cal = JSON.parse(raw) as ExamCalendarDocument;
  const st = baseState();

  // On 2026-12-17, Assistant Director of National Savings (exam_date 2027-01-12, 26d away) is NOT applied
  const unappliedAlerts = generateUserAlerts(st, cal, [], new Date("2026-12-17T00:00:00Z"));
  assert.ok(
    !unappliedAlerts.some((a) => a.title.includes("Assistant Director of National Savings")),
    "Unapplied upcoming exam must not generate an exam study alert",
  );
  assert.ok(
    !unappliedAlerts.some((a) => a.source_kind === "applied_exam"),
    "No applied_exam alerts should fire when user has not applied to any exam",
  );

  // Once marked applied in calendar entries, it MUST emit an applied_exam alert
  const appliedState: StudyEngineState = {
    ...st,
    applied_calendar_entries: {
      "kpsc-2027-jan-asst-director-national-savings": {
        status: "applied",
        updated_at: "2026-12-17T00:00:00Z",
      },
    },
  };
  const appliedAlerts = generateUserAlerts(appliedState, cal, [], new Date("2026-12-17T00:00:00Z"));
  assert.ok(
    appliedAlerts.some(
      (a) => a.source_kind === "applied_exam" && a.title.includes("Assistant Director of National Savings"),
    ),
    "Applied upcoming exam must emit an applied_exam alert",
  );

  // Direct Thulasi application with upcoming exam_date & confirmation_window_end
  const appClose = createThulasiApplication({
    category_no: "227/2026",
    post_name: "Police Constable Trainee",
    department_or_district: "Kerala Police",
    exam_date: "2027-01-05",
    confirmation_window_end: "2026-12-22",
    status: "confirmation_pending",
    exam_id: "police-cpo-fire-excise",
  });
  const appFar = createThulasiApplication({
    category_no: "051/2026",
    post_name: "Degree Level Prelims",
    department_or_district: "Various",
    exam_date: "2027-02-11",
    status: "confirmed",
    exam_id: "degree-prelims",
  });
  const thulasiAlerts = generateUserAlerts(st, cal, [], new Date("2026-12-17T00:00:00Z"), [appFar, appClose]);
  assert.ok(
    thulasiAlerts.some((a) => a.source_kind === "applied_confirmation" && a.title.includes("Police Constable Trainee")),
  );
  assert.ok(
    thulasiAlerts.some((a) => a.source_kind === "applied_exam" && a.title.includes("Police Constable Trainee")),
  );

  // Target exam prioritization: never alphabetical BFO; nearest applied exam wins
  const exams = [
    { exam_id: "beat-forest-officer", title_en: "Beat Forest Officer (BFO)", topic_ids: [] },
    { exam_id: "degree-prelims", title_en: "Degree Level Prelims", topic_ids: [] },
    { exam_id: "police-cpo-fire-excise", title_en: "CPO / Fire / Excise", topic_ids: [] },
    { exam_id: "sslc-prelims-ldc", title_en: "10th Level Prelims & LDC", topic_ids: [] },
  ];

  // Without applied apps: core track (degree-prelims) wins over alphabetical beat-forest-officer
  const noApplied = prioritizeTargetExams(exams, st, cal, [], new Date("2026-12-17T00:00:00Z"));
  assert.equal(noApplied.applied.length, 0);
  assert.equal(noApplied.default_exam_id, "degree-prelims");
  assert.equal(noApplied.eligible[0]?.exam.exam_id, "degree-prelims");

  // With applied apps: nearest applied exam (police-cpo-fire-excise, 5d to confirm) wins over degree-prelims (56d)
  const withApplied = prioritizeTargetExams(
    exams,
    st,
    cal,
    [appFar, appClose],
    new Date("2026-12-17T00:00:00Z"),
  );
  assert.deepEqual(
    withApplied.applied.map((x) => x.exam.exam_id),
    ["police-cpo-fire-excise", "degree-prelims"],
  );
  assert.equal(withApplied.default_exam_id, "police-cpo-fire-excise");
  assert.ok(!withApplied.eligible.some((x) => x.exam.exam_id === "police-cpo-fire-excise"));
  assert.ok(!withApplied.eligible.some((x) => x.exam.exam_id === "degree-prelims"));

  // Explicit manual selection overrides default
  const manual = prioritizeTargetExams(
    exams,
    st,
    cal,
    [appFar, appClose],
    new Date("2026-12-17T00:00:00Z"),
    "sslc-prelims-ldc",
  );
  assert.equal(manual.default_exam_id, "sslc-prelims-ldc");
});
