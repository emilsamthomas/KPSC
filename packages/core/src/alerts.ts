import type { ExamCalendarDocument } from "./calendar-ics.ts";
import { evaluateCycleEligibility, evaluateEntryEligibility } from "./eligibility.ts";
import type { ExamReadinessTargetMeta, HonestReadinessReport } from "./readiness.ts";
import {
  createDefaultAlertPreferences,
  createDefaultCandidateProfile,
  type StudyEngineState,
} from "./study-state.ts";
import {
  canonicalCategoryKey,
  extractCategoryNumbersFromText,
  type ThulasiApplication,
} from "./thulasi-tracker.ts";

export type AlertSeverity = "urgent" | "warning" | "info";
export type AlertCategory = "deadline" | "eligible_post" | "expected_cycle" | "readiness";
export type AlertSourceKind =
  | "applied_exam"
  | "applied_confirmation"
  | "open_application"
  | "expected_cycle"
  | "readiness";

export interface UserAlert {
  alert_id: string;
  category: AlertCategory;
  severity: AlertSeverity;
  source_kind?: AlertSourceKind;
  title: string;
  body: string;
  action_label: string;
  action_href: string;
  external?: boolean;
  date_label?: string;
  dismissed: boolean;
}

export interface PrioritizedTargetExamOption {
  exam: ExamReadinessTargetMeta;
  group: "applied" | "eligible";
  days_until: number | null;
  next_date_iso: string | null;
  next_date_kind: "exam" | "confirmation" | null;
  applied_label: string | null;
  category_numbers: string[];
}

export interface PrioritizedTargetExamsResult {
  applied: PrioritizedTargetExamOption[];
  eligible: PrioritizedTargetExamOption[];
  all: PrioritizedTargetExamOption[];
  default_exam_id: string;
}

const CORE_EXAM_PRIORITY: readonly string[] = [
  "degree-prelims",
  "sslc-prelims-ldc",
  "plus-two-prelims",
  "secretariat-assistant-mains",
  "police-cpo-fire-excise",
  "kas-prelims-mains",
  "university-board-assistant",
  "company-corporation-board-assistant",
  "sslc-lgs",
  "lp-up-school-teacher",
  "hsa-social-science",
  "sub-inspector-police",
  "village-field-assistant",
  "civil-excise-officer",
  "beat-forest-officer",
];

function corePriorityRank(examId: string): number {
  const idx = CORE_EXAM_PRIORITY.indexOf(examId);
  return idx === -1 ? CORE_EXAM_PRIORITY.length + 1 : idx;
}

function diffDaysFromIso(isoDate: string | null | undefined, todayUtcMs: number): number | null {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return null;
  const [y = 2026, m = 1, d = 1] = isoDate.split("-").map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - todayUtcMs) / 86_400_000);
}

function isActiveThulasiApplication(app: ThulasiApplication): boolean {
  return app.status !== "disposed" && app.status !== "result_published";
}

function pickNearestUpcomingDate(
  candidates: Array<{ iso: string | null | undefined; kind: "exam" | "confirmation" }>,
  todayUtcMs: number,
): { days: number; iso: string; kind: "exam" | "confirmation" } | null {
  let best: { days: number; iso: string; kind: "exam" | "confirmation" } | null = null;
  for (const c of candidates) {
    const days = diffDaysFromIso(c.iso, todayUtcMs);
    if (days === null || days < 0 || !c.iso) continue;
    if (!best || days < best.days) {
      best = { days, iso: c.iso, kind: c.kind };
    }
  }
  return best;
}

/**
 * Sorts available exam tracks into two clear groups:
 * 1. `applied` — user's active Thulasi applications & applied calendar entries, ordered by nearest upcoming date first.
 * 2. `eligible` — remaining eligible exams from candidate profile (or catalog), ordered by core KPSC tracks first
 *    rather than alphabetical filename order (so Beat Forest Officer never randomly wins #1).
 */
export function prioritizeTargetExams(
  exams: ExamReadinessTargetMeta[],
  state: StudyEngineState,
  calendar: ExamCalendarDocument,
  thulasiApps: ThulasiApplication[] = [],
  nowDate: Date = new Date(),
  manualExamId?: string | null,
): PrioritizedTargetExamsResult {
  const todayUtcMs = Date.UTC(
    nowDate.getUTCFullYear(),
    nowDate.getUTCMonth(),
    nowDate.getUTCDate(),
  );
  const examById = new Map(exams.map((e) => [e.exam_id, e]));
  const calByCatKey = new Map<string, string>();
  const calById = new Map(calendar.entries.map((e) => [e.entry_id, e]));

  for (const entry of calendar.entries) {
    for (const cat of extractCategoryNumbersFromText(entry.category_no)) {
      const key = canonicalCategoryKey(cat);
      if (key && entry.exam_id && !calByCatKey.has(key)) {
        calByCatKey.set(key, entry.exam_id);
      }
    }
  }

  const appliedMap = new Map<
    string,
    {
      days_until: number | null;
      next_date_iso: string | null;
      next_date_kind: "exam" | "confirmation" | null;
      applied_label: string | null;
      category_numbers: Set<string>;
    }
  >();

  const upsertApplied = (
    examId: string,
    nearest: { days: number; iso: string; kind: "exam" | "confirmation" } | null,
    label: string | null,
    catNo?: string,
  ) => {
    if (!examById.has(examId)) return;
    const prev = appliedMap.get(examId);
    if (!prev) {
      const cats = new Set<string>();
      if (catNo) cats.add(catNo);
      appliedMap.set(examId, {
        days_until: nearest?.days ?? null,
        next_date_iso: nearest?.iso ?? null,
        next_date_kind: nearest?.kind ?? null,
        applied_label: label,
        category_numbers: cats,
      });
      return;
    }
    if (catNo) prev.category_numbers.add(catNo);
    if (nearest && (prev.days_until === null || nearest.days < prev.days_until)) {
      prev.days_until = nearest.days;
      prev.next_date_iso = nearest.iso;
      prev.next_date_kind = nearest.kind;
      if (label) prev.applied_label = label;
    }
  };

  // 1a. Active Thulasi applications
  for (const app of thulasiApps) {
    if (!isActiveThulasiApplication(app)) continue;
    const catKey = canonicalCategoryKey(app.category_no);
    const resolvedExamId =
      (app.exam_id && examById.has(app.exam_id) ? app.exam_id : null) ??
      (catKey ? calByCatKey.get(catKey) ?? null : null);
    if (!resolvedExamId) continue;

    const nearest = pickNearestUpcomingDate(
      [
        {
          iso:
            app.status === "applied_active" || app.status === "confirmation_pending"
              ? app.confirmation_window_end
              : null,
          kind: "confirmation",
        },
        { iso: app.exam_date, kind: "exam" },
      ],
      todayUtcMs,
    );
    upsertApplied(resolvedExamId, nearest, app.post_name || null, app.category_no);
  }

  // 1b. Applied calendar entries in StudyEngineState
  for (const [entryId, meta] of Object.entries(state.applied_calendar_entries ?? {})) {
    if (meta?.status !== "applied" && meta?.status !== "otr_confirmed") continue;
    const entry = calById.get(entryId);
    if (!entry?.exam_id) continue;
    const nearest = pickNearestUpcomingDate(
      [
        {
          iso:
            entry.window_type === "confirmation" && meta.status !== "otr_confirmed"
              ? entry.last_date
              : null,
          kind: "confirmation",
        },
        { iso: entry.exam_date, kind: "exam" },
      ],
      todayUtcMs,
    );
    upsertApplied(entry.exam_id, nearest, entry.title.en, entry.category_no);
  }

  const applied: PrioritizedTargetExamOption[] = Array.from(appliedMap.entries())
    .map(([examId, info]) => ({
      exam: examById.get(examId)!,
      group: "applied" as const,
      days_until: info.days_until,
      next_date_iso: info.next_date_iso,
      next_date_kind: info.next_date_kind,
      applied_label: info.applied_label,
      category_numbers: Array.from(info.category_numbers),
    }))
    .sort((a, b) => {
      const aHas = a.days_until !== null;
      const bHas = b.days_until !== null;
      if (aHas !== bHas) return aHas ? -1 : 1;
      if (a.days_until !== null && b.days_until !== null && a.days_until !== b.days_until) {
        return a.days_until - b.days_until;
      }
      const rankDiff = corePriorityRank(a.exam.exam_id) - corePriorityRank(b.exam.exam_id);
      if (rankDiff !== 0) return rankDiff;
      return a.exam.title_en.localeCompare(b.exam.title_en);
    });

  const appliedIds = new Set(applied.map((item) => item.exam.exam_id));
  const profileTargets = state.candidate_profile?.target_exams ?? [];
  const eligiblePool =
    profileTargets.length > 0
      ? exams.filter((e) => profileTargets.includes(e.exam_id) && !appliedIds.has(e.exam_id))
      : exams.filter((e) => !appliedIds.has(e.exam_id));

  const fallbackPool =
    eligiblePool.length > 0 ? eligiblePool : exams.filter((e) => !appliedIds.has(e.exam_id));

  const eligible: PrioritizedTargetExamOption[] = [...fallbackPool]
    .sort((a, b) => {
      const rankDiff = corePriorityRank(a.exam_id) - corePriorityRank(b.exam_id);
      if (rankDiff !== 0) return rankDiff;
      return a.title_en.localeCompare(b.title_en);
    })
    .map((exam) => ({
      exam,
      group: "eligible" as const,
      days_until: null,
      next_date_iso: null,
      next_date_kind: null,
      applied_label: null,
      category_numbers: [],
    }));

  const all = [...applied, ...eligible];
  const validIds = new Set(all.map((item) => item.exam.exam_id));

  let defaultExamId: string;
  if (manualExamId && validIds.has(manualExamId)) {
    defaultExamId = manualExamId;
  } else if (applied.length > 0) {
    defaultExamId = applied[0]!.exam.exam_id;
  } else if (eligible.length > 0) {
    defaultExamId = eligible[0]!.exam.exam_id;
  } else {
    defaultExamId = exams[0]?.exam_id ?? "degree-prelims";
  }

  return { applied, eligible, all, default_exam_id: defaultExamId };
}

export function generateUserAlerts(
  state: StudyEngineState,
  calendar: ExamCalendarDocument,
  readinessReports: HonestReadinessReport[] = [],
  nowDate: Date = new Date(),
  thulasiApps: ThulasiApplication[] = [],
): UserAlert[] {
  const profile = state.candidate_profile ?? createDefaultCandidateProfile();
  const prefs = state.alert_preferences ?? createDefaultAlertPreferences();
  const dismissed = new Set(state.dismissed_alert_ids ?? []);
  const appliedMap = state.applied_calendar_entries ?? {};
  const todayUtcMs = Date.UTC(
    nowDate.getUTCFullYear(),
    nowDate.getUTCMonth(),
    nowDate.getUTCDate(),
  );

  const activeThulasiApps = thulasiApps.filter(isActiveThulasiApplication);
  const appliedCatKeys = new Set<string>();
  const emittedThulasiExamKeys = new Set<string>();

  const alerts: UserAlert[] = [];

  // 0. Direct alerts from the user's tracked Thulasi applications (nearest confirmation & exam dates)
  for (const app of activeThulasiApps) {
    const catKey = canonicalCategoryKey(app.category_no);
    if (catKey) appliedCatKeys.add(catKey);

    const needsConfirm = app.status === "applied_active" || app.status === "confirmation_pending";
    const confDays = needsConfirm ? diffDaysFromIso(app.confirmation_window_end, todayUtcMs) : null;
    if (confDays !== null && confDays >= 0 && confDays <= 14 && (prefs.deadline_7d || prefs.deadline_3d || prefs.deadline_1d)) {
      const dayText = confDays === 0 ? "CLOSES TODAY" : `closes in ${confDays}d`;
      const alertId = `thulasi:confirm:${app.application_id}:${app.confirmation_window_end}`;
      alerts.push({
        alert_id: alertId,
        category: "deadline",
        severity: confDays <= 3 ? "urgent" : "warning",
        source_kind: "applied_confirmation",
        title: `OTR Confirmation ${dayText}: ${app.post_name}`,
        body: `Cat. ${app.category_no}${app.department_or_district ? ` · ${app.department_or_district}` : ""}. Confirm on Thulasi by ${app.confirmation_window_end}.`,
        action_label: "Manage Application →",
        action_href: "/applications/",
        date_label: app.confirmation_window_end ?? undefined,
        dismissed: dismissed.has(alertId),
      });
    }

    const examDays = diffDaysFromIso(app.exam_date, todayUtcMs);
    if (examDays !== null && examDays >= 0 && examDays <= 45 && prefs.deadline_7d) {
      if (catKey && app.exam_date) {
        emittedThulasiExamKeys.add(`${catKey}:${app.exam_date}`);
      }
      const alertId = `thulasi:exam:${app.application_id}:${app.exam_date}`;
      alerts.push({
        alert_id: alertId,
        category: "deadline",
        severity: examDays <= 7 ? "urgent" : "warning",
        source_kind: "applied_exam",
        title:
          examDays === 0
            ? `Applied Exam TODAY: ${app.post_name}`
            : `Applied Exam in ${examDays}d: ${app.post_name}`,
        body: `Cat. ${app.category_no} · Scheduled on ${app.exam_date}. Focus revision & Mistake Vault now.`,
        action_label: app.exam_id ? "Open Study Hub →" : "View Application →",
        action_href: app.exam_id ? `/exams/${app.exam_id}/` : "/applications/",
        date_label: app.exam_date ?? undefined,
        dismissed: dismissed.has(alertId),
      });
    }
  }

  // 1. Active calendar entries (eligibility-filtered open applications; exam/confirmation alerts ONLY if applied)
  for (const entry of calendar.entries) {
    const appliedStatus = appliedMap[entry.entry_id]?.status;
    const entryCatKeys = extractCategoryNumbersFromText(entry.category_no).map((c) =>
      canonicalCategoryKey(c),
    );
    const matchedThulasi = entryCatKeys.some((k) => k && appliedCatKeys.has(k));
    const isApplied =
      appliedStatus === "applied" || appliedStatus === "otr_confirmed" || matchedThulasi;

    const elig = evaluateEntryEligibility(entry, profile);
    if (elig.status === "not_eligible" && !isApplied) continue;

    const isConfirmWindow = entry.window_type === "confirmation";
    const deadlineCompleted = isConfirmWindow
      ? appliedStatus === "otr_confirmed"
      : isApplied;

    const lastDays = diffDaysFromIso(entry.last_date, todayUtcMs);
    const examDays = diffDaysFromIso(entry.exam_date, todayUtcMs);

    if (!deadlineCompleted && lastDays !== null && lastDays >= 0) {
      // Confirmation windows only matter if the user has actually applied to that post/category
      if (isConfirmWindow && !isApplied) {
        // Skip unapplied OTR confirmation alerts
      } else {
        const want1d = lastDays <= 1 && prefs.deadline_1d;
        const want3d = lastDays <= 3 && prefs.deadline_3d;
        const want7d = lastDays <= 7 && prefs.deadline_7d;

        if (want1d || want3d || want7d) {
          const dayText = lastDays === 0 ? "CLOSES TODAY" : `closes in ${lastDays}d`;
          alerts.push({
            alert_id: `deadline:${entry.entry_id}:${entry.last_date}`,
            category: "deadline",
            severity: lastDays <= 1 ? "urgent" : "warning",
            source_kind: isConfirmWindow ? "applied_confirmation" : "open_application",
            title: `${isConfirmWindow ? "OTR Confirmation" : "Application"} ${dayText}: ${entry.title.en}`,
            body: `Cat. ${entry.category_no} (${entry.quota_label}) · ${elig.status === "eligible" ? "Matches your profile" : elig.reasons[0]}. Deadline: ${entry.last_date}.`,
            action_label: "Official Notification PDF ↗",
            action_href: entry.notification_pdf_url,
            external: true,
            date_label: entry.last_date ?? undefined,
            dismissed: dismissed.has(`deadline:${entry.entry_id}:${entry.last_date}`),
          });
        } else if (!isConfirmWindow && prefs.new_eligible_posts && lastDays > 7 && lastDays <= 45) {
          alerts.push({
            alert_id: `eligible:${entry.entry_id}`,
            category: "eligible_post",
            severity: "info",
            source_kind: "open_application",
            title: `Eligible Open Post: ${entry.title.en}`,
            body: `Cat. ${entry.category_no} · Apply by ${entry.last_date} (${lastDays}d left). ${entry.qualifications.education.en}.`,
            action_label: "View on Calendar →",
            action_href: "/calendar/",
            date_label: entry.last_date ?? undefined,
            dismissed: dismissed.has(`eligible:${entry.entry_id}`),
          });
        }
      }
    }

    // Only alert about an upcoming scheduled exam if the user actually applied to it
    if (isApplied && examDays !== null && examDays >= 0 && examDays <= 30 && prefs.deadline_7d) {
      const alreadyEmitted = entryCatKeys.some(
        (k) => k && entry.exam_date && emittedThulasiExamKeys.has(`${k}:${entry.exam_date}`),
      );
      if (!alreadyEmitted) {
        alerts.push({
          alert_id: `exam:${entry.entry_id}:${entry.exam_date}`,
          category: "deadline",
          severity: examDays <= 7 ? "urgent" : "warning",
          source_kind: "applied_exam",
          title:
            examDays === 0
              ? `Applied Exam TODAY: ${entry.title.en}`
              : `Applied Exam in ${examDays}d: ${entry.title.en}`,
          body: `Scheduled on ${entry.exam_date} (${entry.department}). Review past papers and Mistake Vault.`,
          action_label: "Open Study Hub →",
          action_href: `/exams/${entry.exam_id}/`,
          date_label: entry.exam_date ?? undefined,
          dismissed: dismissed.has(`exam:${entry.entry_id}:${entry.exam_date}`),
        });
      }
    }
  }

  // 2. Expected recurring cycles (target exams & age-out warnings)
  if (prefs.expected_cycles) {
    const targetSet = new Set(profile.target_exams);
    for (const cycle of calendar.expected_cycles ?? []) {
      const elig = evaluateCycleEligibility(cycle, profile);
      if (elig.status === "not_eligible") continue;
      const isTarget = targetSet.has(cycle.exam_id);
      if (!isTarget && !elig.age_out_warning) continue;

      alerts.push({
        alert_id: `cycle:${cycle.cycle_id}`,
        category: "expected_cycle",
        severity: elig.age_out_warning ? "warning" : "info",
        source_kind: "expected_cycle",
        title: elig.age_out_warning
          ? `Age-Limit Watch: ${cycle.title.en}`
          : `Expected Cycle: ${cycle.title.en}`,
        body: `${elig.age_out_warning ? `${elig.age_out_warning} ` : ""}Next expected: ${cycle.next_expected_window}. Rank List validity: ${cycle.rank_list_validity.duration_label}.`,
        action_label: "View Cycle & Syllabus →",
        action_href: `/exams/${cycle.exam_id}/`,
        date_label: cycle.next_expected_window,
        dismissed: dismissed.has(`cycle:${cycle.cycle_id}`),
      });
    }
  }

  // 3. Honest Readiness & Study Nudges
  if (prefs.readiness_nudges) {
    const unresolvedMistakes = (state.error_log ?? []).filter((e) => !e.graduated).length;
    if (unresolvedMistakes >= 10) {
      alerts.push({
        alert_id: `readiness:mistakes:${Math.floor(unresolvedMistakes / 5) * 5}`,
        category: "readiness",
        severity: unresolvedMistakes >= 20 ? "warning" : "info",
        source_kind: "readiness",
        title: `Mistake Vault Backlog: ${unresolvedMistakes} ungraduated questions`,
        body: "Clear repeated errors with 2-in-a-row correct answers to stop losing -1/3 negative marks.",
        action_label: "Open Mistake Vault →",
        action_href: "/mistakes/",
        dismissed: dismissed.has(`readiness:mistakes:${Math.floor(unresolvedMistakes / 5) * 5}`),
      });
    }

    for (const rep of readinessReports.slice(0, 2)) {
      if (rep.confidence_cap_applied) {
        alerts.push({
          alert_id: `readiness:cap:${rep.exam_id}`,
          category: "readiness",
          severity: "info",
          source_kind: "readiness",
          title: `${rep.exam_title}: Readiness Capped at ${rep.score}/100`,
          body: rep.confidence_cap_reason ?? rep.bottleneck.summary,
          action_label: rep.bottleneck.action_label,
          action_href: rep.bottleneck.action_href,
          dismissed: dismissed.has(`readiness:cap:${rep.exam_id}`),
        });
      } else if (rep.cutoff_gap_marks < 0) {
        alerts.push({
          alert_id: `readiness:gap:${rep.exam_id}`,
          category: "readiness",
          severity: "warning",
          source_kind: "readiness",
          title: `${rep.exam_title}: ${Math.abs(rep.cutoff_gap_marks)} marks below General cutoff`,
          body: rep.bottleneck.summary,
          action_label: rep.bottleneck.action_label,
          action_href: rep.bottleneck.action_href,
          dismissed: dismissed.has(`readiness:gap:${rep.exam_id}`),
        });
      }
    }
  }

  const sevRank: Record<AlertSeverity, number> = { urgent: 0, warning: 1, info: 2 };
  const sourceRank = (kind?: AlertSourceKind): number => {
    if (kind === "applied_confirmation" || kind === "applied_exam") return 0;
    if (kind === "open_application") return 1;
    return 2;
  };
  alerts.sort((a, b) => {
    if (a.dismissed !== b.dismissed) return a.dismissed ? 1 : -1;
    const sevDiff = sevRank[a.severity] - sevRank[b.severity];
    if (sevDiff !== 0) return sevDiff;
    return sourceRank(a.source_kind) - sourceRank(b.source_kind);
  });
  return alerts;
}
