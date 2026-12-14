import { useEffect, useMemo, useState } from "preact/hooks";
import { buildExamCalendarIcs, type ExamCalendarEntry } from "@kpsc/core/calendar-ics";

interface Props {
  curatedAt: string;
  officialPortalUrl: string;
  officialNotificationsUrl: string;
  entries: ExamCalendarEntry[];
}

function daysUntil(isoDate: string | null, todayUtcMs: number | null): number | null {
  if (!isoDate || todayUtcMs === null) return null;
  const [y, m, d] = isoDate.split("-").map(Number);
  const targetUtc = Date.UTC(y, m - 1, d);
  return Math.round((targetUtc - todayUtcMs) / 86_400_000);
}

function formatCountdown(
  days: number | null,
  label: string,
  hasDate: boolean,
): { text: string; tone: "urgent" | "ok" | "muted" } {
  if (!hasDate) return { text: "Date TBA", tone: "muted" };
  if (days === null) return { text: `${label}: Scheduled`, tone: "ok" };
  if (days < 0) return { text: `${label}: closed (${Math.abs(days)}d ago)`, tone: "muted" };
  if (days === 0) return { text: `${label}: TODAY`, tone: "urgent" };
  if (days <= 7) return { text: `${label} in ${days}d`, tone: "urgent" };
  return { text: `${label} in ${days}d`, tone: "ok" };
}

function downloadEntryIcs(entry: ExamCalendarEntry) {
  const ics = buildExamCalendarIcs([entry]);
  const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${entry.entry_id}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export default function ExamCalendarIsland({
  curatedAt,
  officialPortalUrl,
  officialNotificationsUrl,
  entries,
}: Props) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "application" | "confirmation" | "exam_scheduled">("all");
  const [todayUtcMs, setTodayUtcMs] = useState<number | null>(null);

  useEffect(() => {
    const now = new Date();
    setTodayUtcMs(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return entries.filter((e) => {
      if (filter !== "all" && e.window_type !== filter) return false;
      if (!q) return true;
      const hay = `${e.title.en} ${e.title.ml} ${e.category_no} ${e.department} ${e.exam_id}`.toLowerCase();
      return hay.includes(q);
    });
  }, [entries, query, filter]);

  return (
    <section aria-label="KPSC Exam Calendar">
      <div
        class="card"
        style="background:var(--warn-bg);color:var(--warn-text);border-color:var(--warn-border)"
      >
        <strong>Manually curated dates (last checked {curatedAt}):</strong>{" "}
        Always verify official deadlines, confirmation windows, and exam schedules directly on{" "}
        <a href={officialPortalUrl} target="_blank" rel="noopener noreferrer" style="color:inherit;font-weight:700">
          keralapsc.gov.in/examinations ↗
        </a>{" "}
        and{" "}
        <a href={officialNotificationsUrl} target="_blank" rel="noopener noreferrer" style="color:inherit;font-weight:700">
          keralapsc.gov.in/notifications ↗
        </a>
        .
        <div lang="ml" style="margin-top:0.25rem;font-size:0.9rem">
          ഈ തീയതികൾ ഔദ്യോഗിക വിജ്ഞാപനങ്ങളിൽ നിന്ന് ശേഖരിച്ചതാണ്. അപേക്ഷിക്കുന്നതിന് മുമ്പ് എല്ലായ്പ്പോഴും keralapsc.gov.in-ൽ പരിശോധിക്കുക.
        </div>
      </div>

      <div class="controls">
        <input
          type="search"
          aria-label="Search exam calendar"
          placeholder="Search post, category no., or department..."
          value={query}
          onInput={(ev) => setQuery((ev.target as HTMLInputElement).value)}
          style="flex:1;min-width:210px"
        />
        <select
          aria-label="Filter calendar entries"
          value={filter}
          onChange={(ev) => setFilter((ev.target as HTMLSelectElement).value as typeof filter)}
        >
          <option value="all">All entries ({entries.length})</option>
          <option value="application">Application open</option>
          <option value="confirmation">Confirmation window</option>
          <option value="exam_scheduled">Scheduled exams</option>
        </select>
        <a
          href="/data/kpsc-exam-calendar.ics"
          download="kpsc-exam-calendar.ics"
          class="btn btn-primary"
          style="text-decoration:none;display:inline-flex;align-items:center"
        >
          Export All (.ics)
        </a>
      </div>

      <div class="grid">
        {filtered.map((entry) => {
          const lastDays = daysUntil(entry.last_date, todayUtcMs);
          const examDays = daysUntil(entry.exam_date, todayUtcMs);
          const primaryCountdown = entry.last_date
            ? todayUtcMs === null || (lastDays !== null && lastDays >= 0)
              ? formatCountdown(lastDays, entry.window_type === "confirmation" ? "Confirm" : "Last date", true)
              : formatCountdown(examDays, "Exam", Boolean(entry.exam_date))
            : formatCountdown(examDays, "Exam", Boolean(entry.exam_date));

          const badgeClass =
            primaryCountdown.tone === "urgent"
              ? "badge badge-pending"
              : primaryCountdown.tone === "ok"
                ? "badge badge-ok"
                : "badge";

          return (
            <article class="card" key={entry.entry_id} style="display:flex;flex-direction:column;gap:0.55rem">
              <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:0.4rem;flex-wrap:wrap">
                <span class="badge badge-accent">Cat. {entry.category_no}</span>
                <span class={badgeClass} data-countdown="true">{primaryCountdown.text}</span>
              </div>

              <div>
                <h2 style="margin:0;font-size:1.02rem">{entry.title.en}</h2>
                <div lang="ml" style="font-size:0.9rem;color:var(--muted)">{entry.title.ml}</div>
                <div style="font-size:0.82rem;color:var(--muted);margin-top:0.15rem">{entry.department}</div>
              </div>

              <dl style="display:grid;grid-template-columns:auto 1fr;gap:0.25rem 0.75rem;margin:0;font-size:0.86rem">
                <dt style="color:var(--muted)">Notification:</dt>
                <dd style="margin:0;font-weight:600">{entry.notification_date}</dd>

                <dt style="color:var(--muted)">Window:</dt>
                <dd style="margin:0">
                  {entry.application_start && entry.last_date
                    ? `${entry.application_start} → ${entry.last_date}`
                    : "Closed / Confirmation not required"}
                </dd>

                <dt style="color:var(--muted)">Last Date:</dt>
                <dd style="margin:0;font-weight:600">{entry.last_date ?? "—"}</dd>

                <dt style="color:var(--muted)">Exam Date:</dt>
                <dd style="margin:0;font-weight:600">{entry.exam_date ?? "TBA on KPSC programme"}</dd>
              </dl>

              {entry.notes && (
                <p style="margin:0;font-size:0.82rem;color:var(--muted)">{entry.notes}</p>
              )}

              <div style="display:flex;flex-wrap:wrap;gap:0.45rem;margin-top:auto;padding-top:0.35rem;border-top:1px solid var(--border)">
                <button
                  type="button"
                  class="btn"
                  style="font-size:0.8rem;padding:0.3rem 0.55rem"
                  onClick={() => downloadEntryIcs(entry)}
                >
                  + Add .ics
                </button>
                <a
                  href={entry.source_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  class="btn"
                  style="font-size:0.8rem;padding:0.3rem 0.55rem;text-decoration:none"
                >
                  Official Source ↗
                </a>
                <a
                  href={entry.verify_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  style="font-size:0.8rem;align-self:center;color:var(--accent);font-weight:600"
                >
                  Verify on keralapsc.gov.in ↗
                </a>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
