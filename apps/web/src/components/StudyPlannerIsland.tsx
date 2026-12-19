import {
  computeHonestReadiness as computeCoreHonestReadiness,
} from "@kpsc/core/readiness";
import { useEffect, useMemo, useState } from "preact/hooks";
import {
  saveQuestionLang,
  type QuestionLangMode,
} from "../lib/questionLang.ts";
import {
  computeDailyTargets,
  computeHonestReadiness as computeTopicMasteryReadiness,
  computeStreak,
  createDefaultStudyState,
  loadStudyState,
  markLessonRevisitCleared,
  saveStudyState,
  todayDateStr,
  type PlannerLessonRef,
  type StudyEngineState,
  type StudyLanguage,
} from "../lib/studyEngine.ts";
import {
  TARGET_EXAM_EVENT,
  readPreferredTargetExamId,
  setGlobalTargetExamId,
} from "../lib/targetExamBus.ts";

interface ExamProp {
  exam_id: string;
  title_en: string;
  title_ml: string;
  module_ids: string[];
}

interface Props {
  exams: ExamProp[];
  lessons: PlannerLessonRef[];
}

function toQuestionLang(lang: StudyLanguage): QuestionLangMode {
  if (lang === "ml") return "ml";
  if (lang === "en") return "en";
  return "both";
}

export default function StudyPlannerIsland({ exams, lessons }: Props) {
  const [state, setState] = useState<StudyEngineState>(() => createDefaultStudyState());
  const [hydrated, setHydrated] = useState(false);
  const [editingProfile, setEditingProfile] = useState(false);

  // Onboarding / profile form state
  const [examId, setExamId] = useState("sslc-prelims-ldc");
  const [examDate, setExamDate] = useState(state.profile.exam_date);
  const [hoursPerDay, setHoursPerDay] = useState(2);
  const [language, setLanguage] = useState<StudyLanguage>("bilingual");
  const [profileError, setProfileError] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState(true);

  useEffect(() => {
    const validIds = exams.map((e) => e.exam_id);
    const loaded = loadStudyState();
    const preferred = readPreferredTargetExamId(validIds);
    const resolvedExamId = preferred ?? loaded.profile.exam_id;
    const syncedLoaded =
      resolvedExamId !== loaded.profile.exam_id
        ? {
            ...loaded,
            profile: { ...loaded.profile, exam_id: resolvedExamId },
          }
        : loaded;

    setState(syncedLoaded);
    setExamId(resolvedExamId);
    setExamDate(syncedLoaded.profile.exam_date);
    setHoursPerDay(syncedLoaded.profile.hours_per_day);
    setLanguage(syncedLoaded.profile.language);
    setEditingProfile(!syncedLoaded.profile.onboarded);
    setHydrated(true);

    setIsOnline(typeof navigator !== "undefined" ? navigator.onLine : true);
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    const onTargetChanged = () => {
      const nextPreferred = readPreferredTargetExamId(validIds);
      if (!nextPreferred) return;
      setExamId(nextPreferred);
      setState((prev) => ({
        ...prev,
        profile: { ...prev.profile, exam_id: nextPreferred },
      }));
    };

    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    window.addEventListener(TARGET_EXAM_EVENT, onTargetChanged);
    window.addEventListener("storage", onTargetChanged);

    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener(TARGET_EXAM_EVENT, onTargetChanged);
      window.removeEventListener("storage", onTargetChanged);
    };
  }, [exams]);

  const activeExam = useMemo(
    () => exams.find((e) => e.exam_id === state.profile.exam_id) ?? exams[0],
    [exams, state.profile.exam_id],
  );

  const examLessons = useMemo(() => {
    const modSet = new Set(activeExam?.module_ids ?? []);
    const matched = lessons.filter((l) => modSet.size === 0 || modSet.has(l.module_id));
    return matched.length > 0 ? matched : lessons;
  }, [lessons, activeExam]);

  const lessonById = useMemo(() => new Map(lessons.map((l) => [l.lesson_id, l])), [lessons]);

  const topicMastery = useMemo(
    () => computeTopicMasteryReadiness(examLessons, state),
    [examLessons, state],
  );

  const coreReadiness = useMemo(
    () =>
      computeCoreHonestReadiness(state, {
        exam_id: activeExam?.exam_id ?? state.profile.exam_id,
        title_en: activeExam?.title_en ?? state.profile.exam_id,
        topic_ids: Array.from(new Set(examLessons.map((l) => l.topic_id))),
      }),
    [state, activeExam, examLessons],
  );

  const streak = useMemo(() => computeStreak(state.daily_log), [state.daily_log]);
  const targets = useMemo(
    () => computeDailyTargets(state.profile.hours_per_day),
    [state.profile.hours_per_day],
  );
  const todayStats = state.daily_log[todayDateStr()] ?? {
    questions_answered: 0,
    correct: 0,
    wrong: 0,
    cards_reviewed: 0,
    lessons_revisited: 0,
  };

  const daysRemaining = useMemo(() => {
    const targetMs = new Date(`${state.profile.exam_date}T00:00:00`).getTime();
    if (Number.isNaN(targetMs)) return 90;
    return Math.max(1, Math.ceil((targetMs - Date.now()) / 86400_000));
  }, [state.profile.exam_date]);

  const nextQueue = useMemo(() => {
    const pendingRevisits = Object.values(state.lesson_revisits)
      .filter((r) => !r.cleared)
      .sort((a, b) => b.wrong_count - a.wrong_count)
      .map((r) => ({
        lesson: lessonById.get(r.lesson_id),
        wrongCount: r.wrong_count,
        reason: `Auto-queued from ${r.wrong_count} wrong answer${r.wrong_count === 1 ? "" : "s"}`,
      }))
      .filter((x): x is { lesson: PlannerLessonRef; wrongCount: number; reason: string } => Boolean(x.lesson));

    const weakIds = new Set(pendingRevisits.map((x) => x.lesson.lesson_id));
    const weakList = [
      ...pendingRevisits.map((x) => {
        const st = state.topic_stats[x.lesson.topic_id];
        const acc = st && st.attempts > 0 ? Math.round((st.correct / st.attempts) * 100) : 0;
        return { lesson: x.lesson, accuracyPct: acc, wrongCount: x.wrongCount, reason: x.reason };
      }),
      ...topicMastery.weakTopics
        .filter((w) => !weakIds.has(w.lesson.lesson_id))
        .map((w) => ({
          lesson: w.lesson,
          accuracyPct: w.accuracyPct,
          wrongCount: w.wrongCount,
          reason: `Accuracy ${w.accuracyPct}% (below 70% mastery threshold)`,
        })),
    ].slice(0, Math.max(2, targets.lessonsTarget));

    const usedIds = new Set(weakList.map((w) => w.lesson.lesson_id));
    const newMaterial = examLessons
      .filter((l) => !usedIds.has(l.lesson_id) && !(state.topic_stats[l.topic_id]?.attempts > 0))
      .slice(0, targets.lessonsTarget);

    const drillModule =
      weakList[0]?.lesson.module_id ??
      newMaterial[0]?.module_id ??
      activeExam?.module_ids?.[0] ??
      "kerala-renaissance";

    const drillCount = state.profile.hours_per_day >= 3 ? 25 : 15;

    return {
      weakList,
      newMaterial,
      autoCardCount: state.auto_cards.length,
      drillModule,
      drillCount,
    };
  }, [state, lessonById, topicMastery.weakTopics, examLessons, targets.lessonsTarget, activeExam]);

  function handleSaveProfile(e: Event) {
    e.preventDefault();
    const formEl = e.currentTarget as HTMLFormElement | null;
    const domDate = formEl?.querySelector<HTMLInputElement>('input[type="date"]')?.value;
    const domHours = formEl?.querySelector<HTMLInputElement>('input[type="number"]')?.value;
    const todayIso = todayDateStr();
    const cleanedDate = (domDate !== undefined ? domDate : examDate || "").trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanedDate) || Number.isNaN(Date.parse(`${cleanedDate}T00:00:00`))) {
      setProfileError("Please choose a valid target exam date.");
      return;
    }
    if (cleanedDate < todayIso) {
      setProfileError(`Target exam date (${cleanedDate}) cannot be in the past. Please pick today (${todayIso}) or a future date.`);
      return;
    }
    const parsedHours = Number(domHours !== undefined && domHours !== "" ? domHours : hoursPerDay);
    if (!Number.isFinite(parsedHours) || parsedHours < 0.5 || parsedHours > 12) {
      setProfileError("Daily study hours must be between 0.5 and 12 hours.");
      return;
    }
    setProfileError(null);
    const next: StudyEngineState = {
      ...state,
      profile: {
        exam_id: examId,
        exam_date: cleanedDate,
        hours_per_day: Math.round(parsedHours * 2) / 2,
        language,
        onboarded: true,
        updated_at: new Date().toISOString(),
      },
    };
    saveStudyState(next);
    setGlobalTargetExamId(examId);
    saveQuestionLang(toQuestionLang(language));
    setState(next);
    setEditingProfile(false);
  }

  function handleClearRevisit(lessonId: string) {
    const next = markLessonRevisitCleared(lessonId);
    setState(next);
  }

  const showMl = state.profile.language !== "en";
  const showEn = state.profile.language !== "ml";

  if (!hydrated) {
    return (
      <section class="card">
        <p style="margin:0; color:var(--muted);">Loading your adaptive study queue...</p>
      </section>
    );
  }

  return (
    <section style="display:grid; gap:1rem;">
      {/* 1. Onboarding / Study Profile Setup */}
      {editingProfile ? (
        <form class="card" noValidate onSubmit={handleSaveProfile} style="border-left:4px solid var(--accent);">
          <h2 style="margin-top:0;">Set Up Your Decision-Free Study System (30 seconds)</h2>
          <p style="margin-top:0; font-size:0.92rem; color:var(--muted);">
            Answer 4 quick questions. We will decide what you study every day based on your actual accuracy and mistakes.
          </p>

          {profileError && (
            <div
              role="alert"
              data-planner-error="true"
              style="margin-bottom:0.75rem; padding:0.55rem 0.75rem; border-radius:8px; border:1px solid var(--err-border); background:var(--err-bg); color:var(--err-text); font-size:0.86rem; font-weight:600;"
            >
              ⚠️ {profileError}
            </div>
          )}

          <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:0.75rem; margin-bottom:0.85rem;">
            <label style="display:flex; flex-direction:column; gap:0.25rem; font-weight:600; font-size:0.9rem;">
              1. Which Exam?
              <select value={examId} onChange={(e) => setExamId((e.target as HTMLSelectElement).value)}>
                {exams.map((ex) => (
                  <option key={ex.exam_id} value={ex.exam_id}>
                    {ex.title_en}
                  </option>
                ))}
              </select>
            </label>

            <label style="display:flex; flex-direction:column; gap:0.25rem; font-weight:600; font-size:0.9rem;">
              2. Target Exam Date
              <input
                type="date"
                min={todayDateStr()}
                value={examDate}
                onInput={(e) => {
                  setExamDate((e.target as HTMLInputElement).value);
                  if (profileError) setProfileError(null);
                }}
                required
              />
            </label>

            <label style="display:flex; flex-direction:column; gap:0.25rem; font-weight:600; font-size:0.9rem;">
              3. Study Hours / Day
              <input
                type="number"
                min="0.5"
                max="12"
                step="0.5"
                value={hoursPerDay}
                onInput={(e) => {
                  setHoursPerDay(Number((e.target as HTMLInputElement).value));
                  if (profileError) setProfileError(null);
                }}
                required
              />
            </label>

            <label style="display:flex; flex-direction:column; gap:0.25rem; font-weight:600; font-size:0.9rem;">
              4. Question Script Preference
              <select
                value={language}
                onChange={(e) => setLanguage((e.target as HTMLSelectElement).value as StudyLanguage)}
              >
                <option value="ml">Malayalam Exam Mode (മലയാളം)</option>
                <option value="en">English Exam Mode</option>
                <option value="bilingual">Bilingual (Malayalam + English)</option>
              </select>
            </label>
          </div>

          <div style="display:flex; flex-wrap:wrap; gap:0.5rem;">
            <button type="submit" class="btn btn-primary">
              Generate My Daily Study Queue &rarr;
            </button>
            {state.profile.onboarded && (
              <button type="button" class="btn" onClick={() => setEditingProfile(false)}>
                Cancel
              </button>
            )}
          </div>
        </form>
      ) : (
        <div class="card" style="display:flex; flex-wrap:wrap; justify-content:space-between; gap:0.65rem; align-items:center;">
          <div>
            <div style="display:flex; flex-wrap:wrap; gap:0.4rem; margin-bottom:0.25rem;">
              <span class="badge badge-accent">{activeExam?.title_en}</span>
              <span class="badge">{daysRemaining} days left ({state.profile.exam_date})</span>
              <span class="badge">{state.profile.hours_per_day} hrs/day</span>
              <span class="badge">{state.profile.language}</span>
              <span class={isOnline ? "badge badge-ok" : "badge badge-pending"}>
                {isOnline ? "Online" : "Offline Mode"}
              </span>
            </div>
            {showMl && activeExam?.title_ml && (
              <div lang="ml" style="font-size:0.86rem; color:var(--muted);">{activeExam.title_ml}</div>
            )}
          </div>
          <button type="button" class="btn" onClick={() => setEditingProfile(true)}>
            Edit Goal / Hours
          </button>
        </div>
      )}

      {/* 2. Unified Honest Readiness Score, Streak & Daily Target */}
      <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(230px, 1fr)); gap:0.85rem;">
        <div class="card" data-planner-readiness="true" style="margin:0; border-top:4px solid var(--accent);">
          <div style="font-size:0.82rem; color:var(--muted); font-weight:600; text-transform:uppercase;">
            Honest Readiness Score
          </div>
          <div style="display:flex; align-items:baseline; gap:0.5rem; margin:0.2rem 0;">
            <span style="font-size:2rem; font-weight:800; color:var(--accent); line-height:1.2;">
              {coreReadiness.score}/100
            </span>
            <span class="badge">{coreReadiness.band_label}</span>
          </div>
          <div style="font-size:0.84rem; color:var(--muted);">
            Est. Net <strong>{coreReadiness.estimated_net_score_100}/100</strong> vs Safe Cutoff{" "}
            <strong>{coreReadiness.general_cutoff_benchmark}</strong> (
            {coreReadiness.cutoff_gap_marks >= 0
              ? `+${coreReadiness.cutoff_gap_marks}`
              : coreReadiness.cutoff_gap_marks}{" "}
            marks) · <strong>{topicMastery.masteredCount}/{topicMastery.totalTopics}</strong> topics ≥70%.
          </div>
          {coreReadiness.confidence_cap_applied && coreReadiness.confidence_cap_reason && (
            <div style="font-size:0.78rem; color:var(--warn-text); margin-top:0.35rem;">
              🔒 {coreReadiness.confidence_cap_reason}
            </div>
          )}
          <div style="display:flex; flex-wrap:wrap; gap:0.35rem; margin-top:0.5rem;">
            <span class="badge badge-ok">Mastered: {topicMastery.masteredCount}</span>
            <span class="badge badge-pending">Weak: {topicMastery.weakCount}</span>
            <span class="badge">Mocks: {coreReadiness.timed_mocks_completed}</span>
            <a href="/account/" class="badge badge-cite" style="text-decoration:none;">Full Breakdown →</a>
          </div>
        </div>

        <div class="card" style="margin:0; border-top:4px solid var(--ok-text);">
          <div style="font-size:0.82rem; color:var(--muted); font-weight:600; text-transform:uppercase;">
            Study Streak &amp; Pace
          </div>
          <div style="font-size:2rem; font-weight:800; color:var(--ok-text); line-height:1.2; margin:0.2rem 0;">
            {streak} {streak === 1 ? "day" : "days"}
          </div>
          <div style="font-size:0.84rem; color:var(--muted);">
            Auto-created error cards: <strong>{state.auto_cards.length}</strong> &middot; Pending lesson revisits: <strong>{Object.values(state.lesson_revisits).filter((r) => !r.cleared).length}</strong>
          </div>
        </div>

        <div class="card" style="margin:0; border-top:4px solid var(--warn-border);">
          <div style="font-size:0.82rem; color:var(--muted); font-weight:600; text-transform:uppercase;">
            Today&rsquo;s Target ({state.profile.hours_per_day} hr/day)
          </div>
          <div style="display:grid; gap:0.35rem; margin-top:0.45rem; font-size:0.88rem;">
            <div>
              Questions: <strong>{todayStats.questions_answered} / {targets.questionsTarget}</strong>
              {todayStats.wrong > 0 && <span style="color:var(--warn-text);"> ({todayStats.wrong} added to error log)</span>}
            </div>
            <div>
              Flashcards Reviewed: <strong>{todayStats.cards_reviewed} / {targets.cardsTarget}</strong>
            </div>
            <div>
              Lesson Revisits Cleared: <strong>{todayStats.lessons_revisited} / {targets.lessonsTarget}</strong>
            </div>
          </div>
        </div>
      </div>

      {/* 3. Auto-Generated Decision-Free Study Queue */}
      <section class="card">
        <h2 style="margin-top:0;">Next Session Queue (Generated Automatically From Your Error Log)</h2>
        <p style="margin-top:0; font-size:0.9rem; color:var(--muted);">
          Follow steps 1 to 4 in order. Every wrong answer in Practice, Lessons, or Mocks updates this queue automatically.
        </p>

        <div style="display:grid; gap:0.85rem;">
          {/* Step 1: Weak Topics & Lesson Revisits First */}
          <div style="border:1px solid var(--border); border-left:4px solid var(--err-border); border-radius:10px; padding:0.85rem;">
            <div style="display:flex; flex-wrap:wrap; justify-content:space-between; gap:0.4rem; align-items:center; margin-bottom:0.45rem;">
              <strong>1. Weak Topics &amp; Lesson Revisits First</strong>
              <span class="badge badge-pending">{nextQueue.weakList.length} priority item(s)</span>
            </div>
            {nextQueue.weakList.length === 0 ? (
              <p style="margin:0; font-size:0.88rem; color:var(--muted);">
                No weak topics logged yet! Answer questions in Step 2 or Step 4 &mdash; any wrong answer will appear here automatically.
              </p>
            ) : (
              <div style="display:grid; gap:0.5rem;">
                {nextQueue.weakList.map((item) => (
                  <div
                    key={item.lesson.lesson_id}
                    style="display:flex; flex-wrap:wrap; justify-content:space-between; gap:0.5rem; align-items:center; background:var(--bg); padding:0.55rem 0.7rem; border-radius:8px;"
                  >
                    <div>
                      {showEn && <div style="font-weight:600;">{item.lesson.title_en}</div>}
                      {showMl && <div lang="ml" style="font-size:0.85rem; color:var(--muted);">{item.lesson.title_ml}</div>}
                      <div style="font-size:0.82rem; color:var(--warn-text);">{item.reason}</div>
                    </div>
                    <div style="display:flex; flex-wrap:wrap; gap:0.4rem;">
                      <a href={`/lessons/${item.lesson.lesson_id}/`} class="btn btn-primary" style="text-decoration:none; font-size:0.84rem;">
                        Revisit Lesson &rarr;
                      </a>
                      {state.lesson_revisits[item.lesson.lesson_id] && !state.lesson_revisits[item.lesson.lesson_id]?.cleared && (
                        <button
                          type="button"
                          class="btn"
                          style="font-size:0.82rem;"
                          onClick={() => handleClearRevisit(item.lesson.lesson_id)}
                        >
                          Mark Done
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Step 2: New Material */}
          <div style="border:1px solid var(--border); border-left:4px solid var(--accent); border-radius:10px; padding:0.85rem;">
            <div style="display:flex; flex-wrap:wrap; justify-content:space-between; gap:0.4rem; align-items:center; margin-bottom:0.45rem;">
              <strong>2. New Syllabus Material</strong>
              <span class="badge badge-accent">{nextQueue.newMaterial.length} lesson(s) queued</span>
            </div>
            {nextQueue.newMaterial.length === 0 ? (
              <p style="margin:0; font-size:0.88rem; color:var(--muted);">
                You have attempted every syllabus topic for {activeExam?.title_en}! Focus on pushing weak topics past 70%.
              </p>
            ) : (
              <div style="display:grid; gap:0.5rem;">
                {nextQueue.newMaterial.map((l) => (
                  <div
                    key={l.lesson_id}
                    style="display:flex; flex-wrap:wrap; justify-content:space-between; gap:0.5rem; align-items:center; background:var(--bg); padding:0.55rem 0.7rem; border-radius:8px;"
                  >
                    <div>
                      {showEn && <div style="font-weight:600;">{l.title_en}</div>}
                      {showMl && <div lang="ml" style="font-size:0.85rem; color:var(--muted);">{l.title_ml}</div>}
                      <div style="font-size:0.82rem; color:var(--muted);">{l.module_id} &middot; ~{l.minutes} min read + quiz</div>
                    </div>
                    <a href={`/lessons/${l.lesson_id}/`} class="btn" style="text-decoration:none; font-size:0.84rem;">
                      Study &amp; Take Quiz &rarr;
                    </a>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Step 3: Flashcard Reviews */}
          <div style="border:1px solid var(--border); border-left:4px solid var(--ok-border); border-radius:10px; padding:0.85rem; display:flex; flex-wrap:wrap; justify-content:space-between; gap:0.5rem; align-items:center;">
            <div>
              <strong>3. Flashcard Reviews (SM-2 + Error-Log Cards)</strong>
              <div style="font-size:0.86rem; color:var(--muted); margin-top:0.2rem;">
                Target: {targets.cardsTarget} cards today &middot; <strong>{nextQueue.autoCardCount}</strong> auto-created from your wrong answers are pinned at the front.
              </div>
            </div>
            <a href="/flashcards/" class="btn btn-primary" style="text-decoration:none; font-size:0.86rem;">
              Review Flashcards &rarr;
            </a>
          </div>

          {/* Step 4: One Sectional Drill */}
          <div style="border:1px solid var(--border); border-left:4px solid var(--warn-border); border-radius:10px; padding:0.85rem; display:flex; flex-wrap:wrap; justify-content:space-between; gap:0.5rem; align-items:center;">
            <div>
              <strong>4. One Timed Sectional Drill</strong>
              <div style="font-size:0.86rem; color:var(--muted); margin-top:0.2rem;">
                Module: <code>{nextQueue.drillModule}</code> &middot; {nextQueue.drillCount} questions with +1 / &minus;1/3 negative marking.
              </div>
            </div>
            <a
              href={`/mocks/?module=${encodeURIComponent(nextQueue.drillModule)}&count=${nextQueue.drillCount}`}
              class="btn btn-primary"
              style="text-decoration:none; font-size:0.86rem;"
            >
              Start {nextQueue.drillCount} Q Drill &rarr;
            </a>
          </div>
        </div>
      </section>

      {/* 4. Recent Error Log */}
      {state.error_log.length > 0 && (
        <section class="card">
          <div style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:0.5rem; margin-bottom:0.55rem;">
            <h2 style="margin:0;">Recent Error Log ({state.error_log.filter((e) => !e.graduated).length} active)</h2>
            <a href="/mistakes/" class="btn btn-primary" style="font-size:0.84rem;">
              🎯 Open Mistake Vault &amp; Re-Drill →
            </a>
          </div>
          <div style="display:grid; gap:0.5rem;">
            {state.error_log.slice(0, 5).map((err) => (
              <div
                key={err.question_id}
                style="border:1px solid var(--border); border-radius:8px; padding:0.6rem 0.75rem; font-size:0.88rem;"
              >
                <div style="font-weight:600;">{err.stem_en}</div>
                <div style="margin-top:0.2rem; color:var(--muted);">
                  You picked <strong>{err.chosen_option}</strong> &middot; Correct: <strong style="color:var(--ok-text);">({err.correct_option}) {err.correct_text_en}</strong>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 5. Unified Sync, Backup & App Hub (links to single source of truth) */}
      <section class="card" data-planner-hub-links="true">
        <h2 style="margin-top:0; font-size:1.05rem;">Sync, Full Backup &amp; Offline App</h2>
        <p style="margin-top:0; font-size:0.88rem; color:var(--muted);">
          Your study progress lives locally on this device. Manage multi-device Cloud Sync, unified JSON backups, or Android APK install in one place:
        </p>
        <div style="display:flex; flex-wrap:wrap; gap:0.55rem; align-items:center;">
          <a href="/account/#auth" class="btn btn-primary" style="text-decoration:none; font-size:0.86rem;">
            ☁ Cloud Sync &amp; Readiness →
          </a>
          <a href="/mistakes/#backup" class="btn" style="text-decoration:none; font-size:0.86rem;">
            💾 Unified Backup &amp; Restore →
          </a>
          <a href="/app/" class="btn" style="text-decoration:none; font-size:0.86rem;">
            📲 Install App →
          </a>
        </div>
      </section>
    </section>
  );
}
