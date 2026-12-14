export interface ExamCalendarEntry {
  entry_id: string;
  exam_id: string;
  category_no: string;
  title: { en: string; ml: string };
  department: string;
  notification_date: string;
  application_start: string | null;
  last_date: string | null;
  exam_date: string | null;
  window_type: "application" | "confirmation" | "exam_scheduled";
  source_url: string;
  verify_url: string;
  notes?: string;
}

export interface ExamCalendarDocument {
  curated_at: string;
  official_portal_url: string;
  official_notifications_url: string;
  entries: ExamCalendarEntry[];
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
      `Department: ${entry.department}`,
      `Notification Date: ${entry.notification_date}`,
      entry.application_start && entry.last_date
        ? `Window: ${entry.application_start} to ${entry.last_date}`
        : null,
      entry.notes ?? null,
      `Source: ${entry.source_url}`,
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
        `URL:${entry.source_url}`,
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
        `URL:${entry.source_url}`,
        "END:VEVENT"
      );
    }
  }

  lines.push("END:VCALENDAR");
  return lines.join("\r\n") + "\r\n";
}
