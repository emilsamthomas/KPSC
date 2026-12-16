export type QuotaType = "general" | "nca" | "by_transfer" | "special";

export type QualificationLevel = "degree" | "plus_two" | "sslc" | "technical" | "other";

export interface PostQualifications {
  level: QualificationLevel;
  education: { en: string; ml: string };
  age_limit: string;
  extra_requirements?: string | null;
  equivalent_qualifications?: string[];
  equivalency_pdf_url?: string | null;
  rule_10a_ii?: boolean;
}

export interface ExamCalendarEntry {
  entry_id: string;
  exam_id: string;
  category_no: string;
  title: { en: string; ml: string };
  department: string;
  quota_type: QuotaType;
  quota_label: string;
  is_general_direct: boolean;
  qualifications: PostQualifications;
  notification_date: string;
  application_start: string | null;
  last_date: string | null;
  exam_date: string | null;
  window_type: "application" | "confirmation" | "exam_scheduled";
  notification_pdf_url: string;
  source_url: string;
  verify_url: string;
  notes?: string;
}

export interface RankListValidityInfo {
  duration_label: string;
  rule_summary: string;
  estimated_expiry_window: string;
}

export interface ExpectedExamCycle {
  cycle_id: string;
  exam_id: string;
  title: { en: string; ml: string };
  quota_type: "general";
  quota_label: string;
  qualifications: PostQualifications;
  recurrence_pattern: string;
  last_exam_date: string;
  last_paper_code?: string;
  rank_list_validity: RankListValidityInfo;
  next_expected_window: string;
  official_reference_url: string;
  notes?: string;
}

export interface ExamCalendarDocument {
  curated_at: string;
  official_portal_url: string;
  official_notifications_url: string;
  entries: ExamCalendarEntry[];
  expected_cycles: ExpectedExamCycle[];
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

function toIcsDate(isoDate: string): string {
  return isoDate.replace(/-/g, "");
}

function nextIsoDay(isoDate: string): string {
  const [y = 2026, m = 1, d = 1] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + 1));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}${mm}${dd}`;
}

export function buildExamCalendarIcs(
  entries: ExamCalendarEntry[],
  nowIso: string = new Date().toISOString()
): string {
  const parsedNow = Date.parse(nowIso);
  const dtStamp = (Number.isNaN(parsedNow) ? new Date() : new Date(parsedNow))
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "Z");
  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//KPSC Self-Study//Exam Calendar//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:KPSC Exam Calendar (Curated)",
  ];

  for (const entry of entries) {
    const descBase = [
      `Category: ${entry.category_no}`,
      `Quota: ${entry.quota_label}`,
      `Department: ${entry.department}`,
      `Qualification: ${entry.qualifications.education.en} (Age: ${entry.qualifications.age_limit})`,
      entry.qualifications.extra_requirements
        ? `Extra: ${entry.qualifications.extra_requirements}`
        : null,
      `Notification Date: ${entry.notification_date}`,
      entry.application_start && entry.last_date
        ? `Window: ${entry.application_start} to ${entry.last_date}`
        : null,
      entry.notes ?? null,
      `Official Notification: ${entry.notification_pdf_url}`,
      `Verify on keralapsc.gov.in: ${entry.verify_url}`,
    ]
      .filter(Boolean)
      .join("\n");

    if (entry.last_date) {
      const label =
        entry.window_type === "confirmation"
          ? "Confirmation Last Date"
          : "Application Last Date";
      lines.push(
        "BEGIN:VEVENT",
        `UID:${entry.entry_id}-last-date@kpsc-self-study.web.app`,
        `DTSTAMP:${dtStamp}`,
        `DTSTART;VALUE=DATE:${toIcsDate(entry.last_date)}`,
        `DTEND;VALUE=DATE:${nextIsoDay(entry.last_date)}`,
        `SUMMARY:${escapeIcsText(`[KPSC ${label}] ${entry.title.en} (${entry.category_no})`)}`,
        `DESCRIPTION:${escapeIcsText(descBase)}`,
        `URL:${entry.notification_pdf_url}`,
        "END:VEVENT"
      );
    }

    if (entry.exam_date) {
      lines.push(
        "BEGIN:VEVENT",
        `UID:${entry.entry_id}-exam-date@kpsc-self-study.web.app`,
        `DTSTAMP:${dtStamp}`,
        `DTSTART;VALUE=DATE:${toIcsDate(entry.exam_date)}`,
        `DTEND;VALUE=DATE:${nextIsoDay(entry.exam_date)}`,
        `SUMMARY:${escapeIcsText(`[KPSC Exam] ${entry.title.en} (${entry.category_no})`)}`,
        `DESCRIPTION:${escapeIcsText(descBase)}`,
        `URL:${entry.notification_pdf_url}`,
        "END:VEVENT"
      );
    }
  }

  lines.push("END:VCALENDAR");
  return lines.join("\r\n") + "\r\n";
}
