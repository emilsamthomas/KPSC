import type { ExamCalendarDocument } from "./calendar-ics.ts";
import { evaluateCycleEligibility, evaluateEntryEligibility } from "./eligibility.ts";
import type { HonestReadinessReport } from "./readiness.ts";
import {
  createDefaultAlertPreferences,
  createDefaultCandidateProfile,
  type StudyEngineState,
} from "./study-state.ts";

export type AlertSeverity = "urgent" | "warning" | "info";
export type AlertCategory = "deadline" | "eligible_post" | "expected_cycle" | "readiness";

export interface UserAlert {
  alert_id: string;
  category: AlertCategory;
  severity: AlertSeverity;
  title: string;
  body: string;
  action_label: string;
  action_href: string;
  external?: boolean;
  date_label?: string;
  dismissed: boolean;
}

function diffDaysFromIso(isoDate: string | null, todayUtcMs: number): number | null {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return null;
  const [y = 2026, m = 1, d = 1] = isoDate.split("-").map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - todayUtcMs) / 86_400_000);
}

export function generateUserAlerts(
  state: StudyEngineState,
  calendar: ExamCalendarDocument,
  readinessReports: HonestReadinessReport[] = [],
  nowDate: Date = new Date(),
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

  const alerts: UserAlert[] = [];

  // 1. Active calendar entries (eligibility-filtered deadlines & new notifications)
  for (const entry of calendar.entries) {
    const elig = evaluateEntryEligibility(entry, profile);
    if (elig.status === "not_eligible") continue;

    const appliedStatus = appliedMap[entry.entry_id]?.status;
    const isConfirmWindow = entry.window_type === "confirmation";
    const deadlineCompleted = isConfirmWindow
      ? appliedStatus === "otr_confirmed"
      : appliedStatus === "applied" || appliedStatus === "otr_confirmed";

    const lastDays = diffDaysFromIso(entry.last_date, todayUtcMs);
    const examDays = diffDaysFromIso(entry.exam_date, todayUtcMs);

    if (!deadlineCompleted && lastDays !== null && lastDays >= 0) {
      const want1d = lastDays <= 1 && prefs.deadline_1d;
      const want3d = lastDays <= 3 && prefs.deadline_3d;
      const want7d = lastDays <= 7 && prefs.deadline_7d;

      if (want1d || want3d || want7d) {
        const isConfirm = entry.window_type === "confirmation";
        const dayText = lastDays === 0 ? "CLOSES TODAY" : `closes in ${lastDays}d`;
        alerts.push({
          alert_id: `deadline:${entry.entry_id}:${entry.last_date}`,
          category: "deadline",
          severity: lastDays <= 1 ? "urgent" : "warning",
          title: `${isConfirm ? "OTR Confirmation" : "Application"} ${dayText}: ${entry.title.en}`,
          body: `Cat. ${entry.category_no} (${entry.quota_label}) · ${elig.status === "eligible" ? "Matches your profile" : elig.reasons[0]}. Deadline: ${entry.last_date}.`,
          action_label: "Official Notification PDF ↗",
          action_href: entry.notification_pdf_url,
          external: true,
          date_label: entry.last_date ?? undefined,
          dismissed: dismissed.has(`deadline:${entry.entry_id}:${entry.last_date}`),
        });
      } else if (prefs.new_eligible_posts && lastDays > 7 && lastDays <= 45) {
        alerts.push({
          alert_id: `eligible:${entry.entry_id}`,
          category: "eligible_post",
          severity: "info",
          title: `Eligible Open Post: ${entry.title.en}`,
          body: `Cat. ${entry.category_no} · Apply by ${entry.last_date} (${lastDays}d left). ${entry.qualifications.education.en}.`,
          action_label: "View on Calendar →",
          action_href: "/calendar/",
          date_label: entry.last_date ?? undefined,
          dismissed: dismissed.has(`eligible:${entry.entry_id}`),
        });
      }
    }

    if (examDays !== null && examDays >= 0 && examDays <= 30 && prefs.deadline_7d) {
      alerts.push({
        alert_id: `exam:${entry.entry_id}:${entry.exam_date}`,
        category: "deadline",
        severity: examDays <= 7 ? "urgent" : "info",
        title: `Upcoming Exam in ${examDays}d: ${entry.title.en}`,
        body: `Scheduled on ${entry.exam_date} (${entry.department}). Review past papers and Mistake Vault.`,
        action_label: "Open Study Hub →",
        action_href: `/exams/${entry.exam_id}/`,
        date_label: entry.exam_date ?? undefined,
        dismissed: dismissed.has(`exam:${entry.entry_id}:${entry.exam_date}`),
      });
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
  alerts.sort((a, b) => {
    if (a.dismissed !== b.dismissed) return a.dismissed ? 1 : -1;
    return sevRank[a.severity] - sevRank[b.severity];
  });
  return alerts;
}
