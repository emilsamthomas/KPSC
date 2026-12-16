import { useEffect, useMemo, useState } from "preact/hooks";
import type { ExamCalendarDocument } from "@kpsc/core/calendar-ics";
import { generateUserAlerts } from "@kpsc/core/alerts";
import { computeHonestReadiness, type ExamReadinessTargetMeta } from "@kpsc/core/readiness";
import { loadStudyState } from "../lib/studyEngine.ts";

interface Props {
  exams: ExamReadinessTargetMeta[];
  calendar: ExamCalendarDocument;
}

interface LastStudied {
  title: string;
  href: string;
  at: string;
}

export default function TodayPulseStripIsland({ exams, calendar }: Props) {
  const [hydrated, setHydrated] = useState(false);
  const [lastStudied, setLastStudied] = useState<LastStudied | null>(null);
  const [stateTick, setStateTick] = useState(0);

  useEffect(() => {
    setHydrated(true);
    setStateTick((t) => t + 1);
    try {
      const raw = window.localStorage.getItem("kpsc_last_studied");
      if (raw) {
        const parsed = JSON.parse(raw) as LastStudied;
        if (parsed?.title && parsed?.href) setLastStudied(parsed);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const summary = useMemo(() => {
    const st = loadStudyState();
    const targetId = st.candidate_profile?.target_exams?.[0] ?? st.profile?.exam_id ?? exams[0]?.exam_id ?? "degree-prelims";
    const targetExam = exams.find((e) => e.exam_id === targetId) ?? exams[0] ?? {
      exam_id: "degree-prelims",
      title_en: "Degree Level Prelims",
      topic_ids: [],
    };
    const readiness = computeHonestReadiness(st, targetExam);
    const alerts = generateUserAlerts(st, calendar, [readiness]);
    const topDeadline = alerts.find((a) => a.category === "deadline") ?? alerts[0] ?? null;
    const dueMistakes = st.error_log.filter((e) => !e.graduated).length;
    const dueCards = readiness.overdue_cards;
    return {
      readiness,
      topDeadline,
      dueMistakes,
      dueCards,
      totalDue: dueMistakes + dueCards,
    };
  }, [exams, calendar, stateTick]);

  return (
    <section
      class="card"
      aria-label="Today's Study Session"
      data-today-pulse="true"
      style="border-left:4px solid var(--accent); margin-bottom:1rem; padding:0.9rem 1rem;"
    >
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem; margin-bottom:0.65rem;">
        <div>
          <strong style="font-size:0.98rem;">Today&apos;s Study Pulse</strong>
          <span style="margin-left:0.5rem; font-size:0.82rem; color:var(--muted);">
            Target: {summary.readiness.exam_title}
          </span>
        </div>
        <a href="/account/" style="font-size:0.84rem; font-weight:700; text-decoration:none;">
          Full Readiness &amp; Alerts →
        </a>
      </div>

      <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(210px, 1fr)); gap:0.65rem;">
        {/* 1. Honest Readiness */}
        <div style="padding:0.65rem 0.75rem; border:1px solid var(--border); border-radius:9px; background:var(--surface-alt); display:flex; flex-direction:column; gap:0.35rem;">
          <div style="font-size:0.78rem; color:var(--muted); font-weight:700; text-transform:uppercase;">
            Honest Readiness
          </div>
          <div style="display:flex; align-items:baseline; gap:0.45rem;">
            <strong style="font-size:1.3rem;">{hydrated ? summary.readiness.score : "—"}/100</strong>
            <span class="badge badge-accent" style="font-size:0.75rem;">
              {summary.readiness.band_label}
            </span>
          </div>
          <a
            href={summary.readiness.bottleneck.action_href}
            style="font-size:0.82rem; font-weight:700; margin-top:auto; text-decoration:none;"
          >
            Fix #1 Gap: {summary.readiness.bottleneck.action_label} →
          </a>
        </div>

        {/* 2. Due Reviews */}
        <div style="padding:0.65rem 0.75rem; border:1px solid var(--border); border-radius:9px; background:var(--surface-alt); display:flex; flex-direction:column; gap:0.35rem;">
          <div style="font-size:0.78rem; color:var(--muted); font-weight:700; text-transform:uppercase;">
            Due Reviews Now
          </div>
          <div style="font-size:0.92rem;">
            <strong>{hydrated ? summary.dueMistakes : 0}</strong> mistakes ·{" "}
            <strong>{hydrated ? summary.dueCards : 0}</strong> flashcards
          </div>
          <a
            href={summary.dueMistakes > 0 ? "/mistakes/" : "/flashcards/"}
            style="font-size:0.82rem; font-weight:700; margin-top:auto; text-decoration:none;"
          >
            {summary.totalDue > 0 ? `Clear ${summary.totalDue} Due Items →` : "Start SM-2 Flashcard Session →"}
          </a>
        </div>

        {/* 3. Urgent Eligible Deadline */}
        <div style="padding:0.65rem 0.75rem; border:1px solid var(--border); border-radius:9px; background:var(--surface-alt); display:flex; flex-direction:column; gap:0.35rem;">
          <div style="font-size:0.78rem; color:var(--muted); font-weight:700; text-transform:uppercase;">
            Next Eligible Deadline
          </div>
          <div style="font-size:0.85rem; line-height:1.35;">
            {summary.topDeadline ? summary.topDeadline.title : "General/Direct Calendar active"}
          </div>
          <a
            href={summary.topDeadline?.action_href ?? "/calendar/"}
            style="font-size:0.82rem; font-weight:700; margin-top:auto; text-decoration:none;"
          >
            {summary.topDeadline?.action_label ?? "Check Eligible Dates"} →
          </a>
        </div>

        {/* 4. Resume Studying */}
        <div style="padding:0.65rem 0.75rem; border:1px solid var(--border); border-radius:9px; background:var(--surface-alt); display:flex; flex-direction:column; gap:0.35rem;">
          <div style="font-size:0.78rem; color:var(--muted); font-weight:700; text-transform:uppercase;">
            Resume Session
          </div>
          <div style="font-size:0.85rem; line-height:1.35;">
            {lastStudied ? lastStudied.title : "Jump straight into a 10-question diagnostic drill"}
          </div>
          <a
            href={lastStudied ? lastStudied.href : "/practice/?quick=10"}
            style="font-size:0.82rem; font-weight:700; margin-top:auto; text-decoration:none;"
          >
            {lastStudied ? "Continue Studying →" : "Start 10-Q Quick Drill →"}
          </a>
        </div>
      </div>
    </section>
  );
}
