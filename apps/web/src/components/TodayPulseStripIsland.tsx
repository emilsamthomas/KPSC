import { useEffect, useMemo, useState } from "preact/hooks";
import type { ExamCalendarDocument } from "@kpsc/core/calendar-ics";
import { generateUserAlerts } from "@kpsc/core/alerts";
import { computeHonestReadiness, type ExamReadinessTargetMeta } from "@kpsc/core/readiness";
import { computeStudyStreak } from "@kpsc/core/study-state";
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

interface InterruptedMockSummary {
  mockTitle: string;
  answeredCount: number;
  totalQuestions: number;
  secondsLeft: number;
}

interface NextBestAction {
  kind: "resume_mock" | "urgent_deadline" | "due_reviews" | "setup_profile" | "bottleneck";
  badge: string;
  headline: string;
  detail: string;
  cta: string;
  href: string;
  urgent?: boolean;
}

const ACTIVE_MOCK_STORAGE_KEY = "kpsc_active_mock_v1";
const ACTIVE_MOCK_MAX_AGE_MS = 6 * 60 * 60 * 1000;

function formatRemainingClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

function stripTrailingArrow(label: string): string {
  return label.replace(/\s*→\s*$/, "").trim();
}

export default function TodayPulseStripIsland({ exams, calendar }: Props) {
  const [hydrated, setHydrated] = useState(false);
  const [lastStudied, setLastStudied] = useState<LastStudied | null>(null);
  const [interruptedMock, setInterruptedMock] = useState<InterruptedMockSummary | null>(null);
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
    try {
      const rawMock = window.localStorage.getItem(ACTIVE_MOCK_STORAGE_KEY);
      if (rawMock) {
        const parsed = JSON.parse(rawMock) as {
          mockTitle?: unknown;
          questions?: unknown[];
          answers?: Record<string, unknown>;
          secondsLeft?: unknown;
          savedAt?: unknown;
        };
        const savedAtRaw = parsed?.savedAt;
        const savedAt =
          typeof savedAtRaw === "number"
            ? savedAtRaw
            : typeof savedAtRaw === "string"
              ? Date.parse(savedAtRaw)
              : 0;
        const isFresh = Number.isFinite(savedAt) && savedAt > 0 && Date.now() - savedAt < ACTIVE_MOCK_MAX_AGE_MS;
        if (isFresh && Array.isArray(parsed?.questions) && parsed.questions.length > 0) {
          const answeredCount =
            parsed.answers && typeof parsed.answers === "object"
              ? Object.keys(parsed.answers).length
              : 0;
          setInterruptedMock({
            mockTitle: String(parsed.mockTitle ?? "KPSC Mock Test"),
            answeredCount,
            totalQuestions: parsed.questions.length,
            secondsLeft: Number(parsed.secondsLeft ?? 0),
          });
        }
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
    const totalDue = dueMistakes + dueCards;
    const hasDob = Boolean(st.candidate_profile?.date_of_birth);
    const hasAttempts = (st.mock_attempts?.length ?? 0) > 0 || (st.topic_mastery && Object.keys(st.topic_mastery).length > 0);

    const deadlineSeverity = String((topDeadline as { severity?: string } | null)?.severity ?? "").toLowerCase();
    const isUrgentDeadline =
      topDeadline?.category === "deadline" &&
      (deadlineSeverity === "urgent" ||
        deadlineSeverity === "critical" ||
        /\b(today|tomorrow|[0-3]\s*day)/i.test(topDeadline.title));

    let nextBestAction: NextBestAction;
    if (interruptedMock) {
      nextBestAction = {
        kind: "resume_mock",
        badge: "Resume Mock",
        headline: `Resume Interrupted Mock: ${interruptedMock.mockTitle}`,
        detail: `${interruptedMock.answeredCount}/${interruptedMock.totalQuestions} answered · ${formatRemainingClock(interruptedMock.secondsLeft)} remaining`,
        cta: "Resume Mock →",
        href: "/mocks/",
        urgent: true,
      };
    } else if (isUrgentDeadline && topDeadline) {
      nextBestAction = {
        kind: "urgent_deadline",
        badge: "Closing Soon",
        headline: topDeadline.title,
        detail: "Eligible KPSC application deadline approaching — verify and submit on Thulasi.",
        cta: `${stripTrailingArrow(topDeadline.action_label)} →`,
        href: topDeadline.action_href,
        urgent: true,
      };
    } else if (totalDue >= 5) {
      nextBestAction = {
        kind: "due_reviews",
        badge: "Due Revision",
        headline: `Clear ${totalDue} Due Revisions (${dueMistakes} mistakes · ${dueCards} flashcards)`,
        detail: "Knock out your due queue in a 5-minute sprint before starting new chapters.",
        cta: dueMistakes > 0 ? "Clear Mistakes →" : "Review Cards →",
        href: dueMistakes > 0 ? "/mistakes/" : "/flashcards/",
      };
    } else if (!hasDob && !hasAttempts) {
      nextBestAction = {
        kind: "setup_profile",
        badge: "30-Sec Setup",
        headline: "Set Qualifications & DOB to Unlock Exact KPSC Eligibility",
        detail: "Auto-filter 30+ Gazette notifications & ViewEQ degree equivalents for your profile.",
        cta: "Set Profile →",
        href: "/account/#profile",
      };
    } else {
      nextBestAction = {
        kind: "bottleneck",
        badge: "Next Best Step",
        headline: `Fix #1 Readiness Gap: ${stripTrailingArrow(readiness.bottleneck.action_label)}`,
        detail: `Current honest readiness: ${readiness.score}/100 (${readiness.band_label}) for ${readiness.exam_title}.`,
        cta: "Start Now →",
        href: readiness.bottleneck.action_href,
      };
    }

    const nowLocal = new Date();
    const todayLocalIso = `${nowLocal.getFullYear()}-${String(nowLocal.getMonth() + 1).padStart(2, "0")}-${String(nowLocal.getDate()).padStart(2, "0")}`;
    const streak = computeStudyStreak(st.daily_log, st.daily_capsule_completed_dates, todayLocalIso);

    return {
      readiness,
      topDeadline,
      dueMistakes,
      dueCards,
      totalDue,
      nextBestAction,
      streak,
    };
  }, [exams, calendar, stateTick, interruptedMock]);

  return (
    <section
      class="card"
      aria-label="Today's Study Session"
      data-today-pulse="true"
      style="border-left:4px solid var(--accent); margin-bottom:1rem; padding:0.9rem 1rem;"
    >
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem; margin-bottom:0.65rem;">
        <div style="display:flex; align-items:center; flex-wrap:wrap; gap:0.45rem;">
          <strong style="font-size:0.98rem;">Today&apos;s Study Pulse</strong>
          <span style="font-size:0.82rem; color:var(--muted);">
            Target: {summary.readiness.exam_title}
          </span>
          <span
            class={summary.streak.current_streak > 0 ? "badge badge-ok" : "badge"}
            data-study-streak="true"
            style="font-size:0.74rem;"
          >
            🔥 {hydrated ? summary.streak.current_streak : 0}-day streak
            {hydrated && summary.streak.today_capsule_done ? " · ✓ Capsule Done" : ""}
          </span>
        </div>
        <div style="display:flex; flex-wrap:wrap; align-items:center; gap:0.65rem;">
          <a
            href="https://thulasi.psc.kerala.gov.in/thulasi/"
            target="_blank"
            rel="noopener noreferrer"
            style="font-size:0.82rem; font-weight:700; text-decoration:none;"
          >
            Apply on Thulasi ↗
          </a>
          <a href="/account/" style="font-size:0.84rem; font-weight:700; text-decoration:none;">
            Full Readiness &amp; Alerts →
          </a>
        </div>
      </div>

      {/* Adaptive Next Best Action Banner */}
      <div
        data-next-best-action="true"
        data-action-kind={summary.nextBestAction.kind}
        style={`display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.75rem; padding:0.7rem 0.85rem; margin-bottom:0.75rem; border-radius:9px; border:1px solid ${summary.nextBestAction.urgent ? "var(--warn, #d97706)" : "var(--accent)"}; background:var(--surface-alt);`}
      >
        <div style="min-width:0; flex:1 1 240px;">
          <div style="display:flex; align-items:center; gap:0.45rem; flex-wrap:wrap; margin-bottom:0.2rem;">
            <span
              class="badge"
              style={`font-size:0.72rem; font-weight:700; ${summary.nextBestAction.urgent ? "background:var(--warn, #d97706); color:#fff;" : "background:var(--accent); color:#fff;"}`}
            >
              {summary.nextBestAction.badge}
            </span>
            <strong style="font-size:0.92rem; line-height:1.3;">
              {summary.nextBestAction.headline}
            </strong>
          </div>
          <div style="font-size:0.82rem; color:var(--muted); line-height:1.35;">
            {summary.nextBestAction.detail}
          </div>
        </div>
        <a
          href={summary.nextBestAction.href}
          class="btn btn-primary"
          style="white-space:nowrap; font-size:0.84rem; padding:0.45rem 0.9rem; text-decoration:none;"
        >
          {summary.nextBestAction.cta}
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
            Fix #1 Gap: {stripTrailingArrow(summary.readiness.bottleneck.action_label)} →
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
            {stripTrailingArrow(summary.topDeadline?.action_label ?? "Check Eligible Dates")} →
          </a>
        </div>

        {/* 4. Daily 10-Q Capsule & Resume */}
        <div
          data-daily-capsule-cta="true"
          style="padding:0.65rem 0.75rem; border:1px solid var(--border); border-radius:9px; background:var(--surface-alt); display:flex; flex-direction:column; gap:0.35rem;"
        >
          <div style="font-size:0.78rem; color:var(--muted); font-weight:700; text-transform:uppercase;">
            Daily 10-Q Capsule
          </div>
          <div style="font-size:0.85rem; line-height:1.35;">
            {hydrated && summary.streak.today_capsule_done
              ? `✓ Completed today (${summary.streak.today_questions} Qs · Best streak: ${summary.streak.best_streak}d)`
              : "10 rotated KPSC Qs + Mistake Vault mix (6 min) to lock today's streak"}
          </div>
          <a
            href={
              hydrated && summary.streak.today_capsule_done
                ? lastStudied
                  ? lastStudied.href
                  : "/mocks/"
                : "/mocks/?mode=daily"
            }
            style="font-size:0.82rem; font-weight:700; margin-top:auto; text-decoration:none;"
          >
            {hydrated && summary.streak.today_capsule_done
              ? lastStudied
                ? "Continue Studying →"
                : "Take Full-Length Mock →"
              : "🔥 Start Today's 10-Q Capsule →"}
          </a>
        </div>
      </div>
    </section>
  );
}
