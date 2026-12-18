import { useEffect, useMemo, useState } from "preact/hooks";
import type { PrioritizedTargetExamsResult } from "@kpsc/core/alerts";
import {
  computeStreak,
  createDefaultStudyState,
  loadStudyState,
  todayDateStr,
  type StudyEngineState,
} from "../lib/studyEngine.ts";
import {
  PRIORITIZED_EXAMS_EVENT,
  TARGET_EXAM_EVENT,
  formatAppliedExamOptionLabel,
  getPublishedPrioritizedTargetExams,
  readManualTargetExam,
  setGlobalTargetExamId,
} from "../lib/targetExamBus.ts";

export interface HomeExamSummary {
  exam_id: string;
  title_en: string;
  title_ml: string;
  level: string;
  module_ids: string[];
  published_lessons: number;
  safe_target: number;
}

export interface HomeLessonSummary {
  lesson_id: string;
  module_id: string;
  topic_id: string;
  title_en: string;
  title_ml: string;
  minutes: number;
}

export interface HomePaperRef {
  paper_id: string;
  year: number;
  code: string;
  exam_ids: string[];
  questions_count: number;
}

interface Props {
  exams: HomeExamSummary[];
  initialLessons: HomeLessonSummary[];
  initialPapers: HomePaperRef[];
  totals: {
    examsCount: number;
    lessonsCount: number;
    papersCount: number;
    totalPaperQuestions: number;
    textbooksCount: number;
    textbookPagesCount: number;
    caDailyCount: number;
    caStaticCount: number;
    caUpdated: string;
  };
}

export default function ExamHomeWorkspaceIsland({
  exams,
  initialLessons,
  initialPapers,
  totals,
}: Props) {
  const [state, setState] = useState<StudyEngineState>(() => createDefaultStudyState());
  const [prioritized, setPrioritized] = useState<PrioritizedTargetExamsResult | null>(null);
  const [manualExamId, setManualExamId] = useState<string | null>(null);
  const [lessons, setLessons] = useState<HomeLessonSummary[]>(initialLessons);
  const [papers, setPapers] = useState<HomePaperRef[]>(initialPapers);
  const [hydrated, setHydrated] = useState(false);

  const selectedExamId = useMemo(() => {
    if (manualExamId && exams.some((e) => e.exam_id === manualExamId)) {
      return manualExamId;
    }
    if (prioritized && exams.some((e) => e.exam_id === prioritized.default_exam_id)) {
      return prioritized.default_exam_id;
    }
    if (exams.some((e) => e.exam_id === "degree-prelims")) {
      return "degree-prelims";
    }
    if (exams.some((e) => e.exam_id === state.profile.exam_id)) {
      return state.profile.exam_id;
    }
    return exams[0]?.exam_id ?? "degree-prelims";
  }, [prioritized, manualExamId, state.profile.exam_id, exams]);

  useEffect(() => {
    const syncLocal = () => {
      setState(loadStudyState());
      setManualExamId(readManualTargetExam());
      setPrioritized(getPublishedPrioritizedTargetExams());
    };
    const syncPrioritized = () => {
      setPrioritized(getPublishedPrioritizedTargetExams());
    };
    syncLocal();
    setHydrated(true);
    window.addEventListener("storage", syncLocal);
    window.addEventListener(TARGET_EXAM_EVENT, syncLocal);
    window.addEventListener(PRIORITIZED_EXAMS_EVENT, syncPrioritized);

    void fetch("/data/index-shell.json")
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (
          shell: {
            lessons?: Array<{
              lesson_id: string;
              module_id: string;
              topic_id: string;
              title: { en?: string; ml?: string };
              estimated_read_minutes?: number;
            }>;
            papers?: Array<{
              paper_id: string;
              year: number;
              question_paper_code: string;
              exam_ids: string[];
              summary?: { total_questions?: number };
            }>;
          } | null,
        ) => {
          if (!shell) return;
          if (Array.isArray(shell.lessons) && shell.lessons.length > 0) {
            setLessons(
              shell.lessons.map((l) => ({
                lesson_id: l.lesson_id,
                module_id: l.module_id,
                topic_id: l.topic_id,
                title_en: l.title?.en ?? l.lesson_id,
                title_ml: l.title?.ml ?? "",
                minutes: l.estimated_read_minutes ?? 10,
              })),
            );
          }
          if (Array.isArray(shell.papers) && shell.papers.length > 0) {
            setPapers(
              shell.papers.map((p) => ({
                paper_id: p.paper_id,
                year: p.year,
                code: p.question_paper_code,
                exam_ids: p.exam_ids,
                questions_count: p.summary?.total_questions ?? 100,
              })),
            );
          }
        },
      )
      .catch(() => undefined);

    return () => {
      window.removeEventListener("storage", syncLocal);
      window.removeEventListener(TARGET_EXAM_EVENT, syncLocal);
      window.removeEventListener(PRIORITIZED_EXAMS_EVENT, syncPrioritized);
    };
  }, [exams]);

  function handleSelectExam(nextId: string) {
    setManualExamId(nextId);
    const updated = setGlobalTargetExamId(nextId);
    setState(updated);
  }

  const examById = useMemo(() => new Map(exams.map((ex) => [ex.exam_id, ex])), [exams]);

  const activeExam = useMemo(
    () => exams.find((e) => e.exam_id === selectedExamId) ?? exams[0],
    [exams, selectedExamId],
  );

  const examLessons = useMemo(() => {
    const modSet = new Set(activeExam?.module_ids ?? []);
    const matched = lessons.filter((l) => modSet.size === 0 || modSet.has(l.module_id));
    return matched.length > 0 ? matched : lessons;
  }, [lessons, activeExam]);

  const topRecommendedLessons = useMemo(() => {
    return [...examLessons]
      .sort((a, b) => {
        const sa = state.topic_stats[a.topic_id];
        const sb = state.topic_stats[b.topic_id];
        const attA = sa?.attempts ?? 0;
        const attB = sb?.attempts ?? 0;
        const accA = attA > 0 ? sa!.correct / attA : 0.5;
        const accB = attB > 0 ? sb!.correct / attB : 0.5;
        // Weak attempted topics (<70%) first, then untested, then mastered
        const prioA = attA > 0 && accA < 0.7 ? 0 : attA === 0 ? 1 : 2;
        const prioB = attB > 0 && accB < 0.7 ? 0 : attB === 0 ? 1 : 2;
        return prioA - prioB || accA - accB;
      })
      .slice(0, 3);
  }, [examLessons, state.topic_stats]);

  const matchingPapers = useMemo(() => {
    if (!activeExam) return papers.slice(0, 3);
    const exact = papers.filter((p) => p.exam_ids.includes(activeExam.exam_id));
    return exact.length > 0 ? exact : papers;
  }, [papers, activeExam]);

  const activeMistakesCount = useMemo(
    () => state.error_log.filter((e) => !e.graduated).length,
    [state.error_log],
  );
  const streak = useMemo(() => computeStreak(state.daily_log), [state.daily_log]);
  const todayQs = state.daily_log[todayDateStr()]?.questions_answered ?? 0;

  return (
    <section>
      {/* Target Exam Selector + Calm Hero Workspace */}
      <section class="card card-hero" style="margin-bottom:1rem;">
        <div style="display:flex; flex-wrap:wrap; gap:0.45rem; margin-bottom:0.5rem;">
          <span class="badge" style="background:rgba(255,255,255,0.2); color:#fff; border-color:rgba(255,255,255,0.38);">
            100% Free &amp; Open · No Login Needed
          </span>
          <span class="badge" style="background:rgba(255,255,255,0.16); color:#fff; border-color:rgba(255,255,255,0.34);">
            {totals.papersCount} Past Papers · {totals.textbooksCount} Books · {totals.lessonsCount} Lessons
          </span>
        </div>

        <h1 style="margin:0 0 0.3rem;">KPSC Self-Study — Focused Exam Workspace</h1>
        <p lang="ml" class="hero-sub" style="margin:0 0 0.85rem; font-size:0.98rem;">
          നിങ്ങളുടെ ലക്ഷ്യ പരീക്ഷ തിരഞ്ഞെടുക്കൂ — പാഠങ്ങൾ, മുൻവർഷ ചോദ്യപേപ്പറുകൾ, മോക്ക് ടെസ്റ്റ്, Mistake Vault എന്നിവയെല്ലാം ഒരൊറ്റ ഇടത്ത്.
        </p>

        <div style="background:rgba(255,255,255,0.12); border:1px solid rgba(255,255,255,0.28); border-radius:12px; padding:0.75rem 0.9rem;">
          <div style="display:flex; flex-wrap:wrap; gap:0.65rem; align-items:center; justify-content:space-between;">
            <label style="flex:1; min-width:min(240px, 100%); display:flex; flex-direction:column; gap:0.25rem; font-size:0.84rem; font-weight:700; color:#ccfbf1;">
              🎯 Target KPSC Exam ({exams.length} Official Syllabi):
              <select
                id="home-target-exam-select"
                data-target-exam-select="true"
                aria-label="Select Target KPSC Exam"
                value={selectedExamId}
                onChange={(e) => handleSelectExam((e.target as HTMLSelectElement).value)}
                style="background:#ffffff; color:#0f172a; font-weight:700; border:none;"
              >
                {prioritized ? (
                  <>
                    {prioritized.applied.length > 0 && (
                      <optgroup label={`Applied (${prioritized.applied.length}) — Nearest First`}>
                        {prioritized.applied.map((opt) => (
                          <option key={opt.exam.exam_id} value={opt.exam.exam_id}>
                            {formatAppliedExamOptionLabel(opt)}
                          </option>
                        ))}
                      </optgroup>
                    )}
                    {prioritized.eligible.length > 0 && (
                      <optgroup label={`Eligible Exams (${prioritized.eligible.length})`}>
                        {prioritized.eligible.map((opt) => {
                          const meta = examById.get(opt.exam.exam_id);
                          return (
                            <option key={opt.exam.exam_id} value={opt.exam.exam_id}>
                              {opt.exam.title_en} {meta?.title_ml ? `(${meta.title_ml})` : ""}
                            </option>
                          );
                        })}
                      </optgroup>
                    )}
                  </>
                ) : (
                  exams.map((ex) => (
                    <option key={ex.exam_id} value={ex.exam_id}>
                      {ex.title_en} {ex.title_ml ? `(${ex.title_ml})` : ""}
                    </option>
                  ))
                )}
              </select>
            </label>

            <div style="display:flex; flex-wrap:wrap; gap:0.45rem;">
              <a
                href={`/mocks/?exam=${encodeURIComponent(selectedExamId)}`}
                class="btn"
                style="background:#ffffff; color:#0f5132; border-color:#ffffff; font-weight:700;"
              >
                ⏱ Start Timed Mock →
              </a>
              <a
                href={`/exams/${encodeURIComponent(selectedExamId)}/`}
                class="btn"
                style="background:rgba(255,255,255,0.18); color:#ffffff; border-color:rgba(255,255,255,0.45);"
              >
                Syllabus Hub
              </a>
            </div>
          </div>

          <div style="display:flex; flex-wrap:wrap; gap:0.4rem; margin-top:0.65rem;">
            <span class="badge" style="background:rgba(255,255,255,0.2); color:#fff; border-color:rgba(255,255,255,0.35);">
              🔥 Streak: {hydrated ? `${streak}d` : "—"}
            </span>
            <span class="badge" style="background:rgba(255,255,255,0.2); color:#fff; border-color:rgba(255,255,255,0.35);">
              Today Qs: {hydrated ? todayQs : "—"}
            </span>
            <span class="badge" style="background:rgba(255,255,255,0.2); color:#fff; border-color:rgba(255,255,255,0.35);">
              Safe Cutoff Target: {activeExam?.safe_target ?? 65}/100
            </span>
            <span class="badge" style="background:rgba(255,255,255,0.2); color:#fff; border-color:rgba(255,255,255,0.35);">
              Active Mistakes: {hydrated ? activeMistakesCount : "—"}
            </span>
          </div>
        </div>
      </section>

      {/* Focused 3-Step Exam Workspace */}
      <div class="grid" style="margin-bottom:1rem;">
        {/* Card 1: Study & Absorb */}
        <article class="card" style="margin-bottom:0;">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:0.4rem; margin-bottom:0.35rem;">
            <span class="badge badge-accent">1. Study &amp; Absorb</span>
            <span class="badge">{examLessons.length} Exam Lessons</span>
          </div>
          <h2 style="margin:0.2rem 0 0.45rem; font-size:1.06rem;">Next Recommended Lessons</h2>
          <div style="display:grid; gap:0.45rem; margin-bottom:0.7rem;">
            {topRecommendedLessons.map((l) => {
              const st = state.topic_stats[l.topic_id];
              const pct = st && st.attempts > 0 ? Math.round((st.correct / st.attempts) * 100) : null;
              return (
                <a
                  key={l.lesson_id}
                  href={`/lessons/${l.lesson_id}/`}
                  style="display:flex; justify-content:space-between; align-items:center; gap:0.5rem; padding:0.5rem 0.65rem; border:1px solid var(--border); border-radius:8px; text-decoration:none; color:var(--text); background:var(--surface-alt);"
                >
                  <div style="min-width:0;">
                    <div style="font-weight:700; font-size:0.88rem; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">
                      {l.title_en}
                    </div>
                    <div style="font-size:0.78rem; color:var(--muted);">
                      {l.minutes} min {pct !== null ? `· ${pct}% accuracy` : "· Ready to learn"}
                    </div>
                  </div>
                  <span style="color:var(--accent-dark); font-weight:700;">→</span>
                </a>
              );
            })}
          </div>
          <div style="display:flex; flex-wrap:wrap; gap:0.45rem;">
            <a class="btn btn-primary" href="/lessons/" style="font-size:0.86rem;">
              Browse All {totals.lessonsCount} Lessons →
            </a>
            <a class="btn" href="/library/" style="font-size:0.86rem;">
              {totals.textbooksCount} SCERT Books
            </a>
          </div>
        </article>

        {/* Card 2: Practice & Test */}
        <article class="card" style="margin-bottom:0;">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:0.4rem; margin-bottom:0.35rem;">
            <span class="badge badge-ok">2. Practice &amp; Test</span>
            <span class="badge">{matchingPapers.length} Matching Papers</span>
          </div>
          <h2 style="margin:0.2rem 0 0.45rem; font-size:1.06rem;">PYQs &amp; +1 / −1/3 Mocks</h2>
          <div style="display:grid; gap:0.45rem; margin-bottom:0.7rem;">
            {matchingPapers.slice(0, 3).map((p) => (
              <a
                key={p.paper_id}
                href={`/papers/${p.paper_id}/`}
                style="display:flex; justify-content:space-between; align-items:center; gap:0.5rem; padding:0.5rem 0.65rem; border:1px solid var(--border); border-radius:8px; text-decoration:none; color:var(--text); background:var(--surface-alt);"
              >
                <div style="min-width:0;">
                  <div style="font-weight:700; font-size:0.88rem;">
                    {p.year} · Code {p.code}
                  </div>
                  <div style="font-size:0.78rem; color:var(--muted);">
                    {p.questions_count} official key Qs
                  </div>
                </div>
                <span style="color:var(--accent-dark); font-weight:700;">→</span>
              </a>
            ))}
          </div>
          <div style="display:flex; flex-wrap:wrap; gap:0.45rem;">
            <a class="btn btn-primary" href="/papers/" style="font-size:0.86rem;">
              All {totals.papersCount} Papers ({totals.totalPaperQuestions.toLocaleString()} Qs) →
            </a>
            <a class="btn" href="/drills/" style="font-size:0.86rem;">
              Statement Traps
            </a>
          </div>
        </article>

        {/* Card 3: Retain & Current Affairs */}
        <article class="card special-spotlight" style="margin-bottom:0;">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:0.4rem; margin-bottom:0.35rem;">
            <span class="badge badge-gold">3. Retain &amp; Revise</span>
            <span class="badge">CA Updated {totals.caUpdated}</span>
          </div>
          <h2 style="margin:0.2rem 0 0.45rem; font-size:1.06rem;">Daily Mastery &amp; Mistakes</h2>
          <p style="margin:0 0 0.7rem; font-size:0.88rem; color:var(--muted);">
            Clear wrong answers twice in a row inside your <strong>Mistake Vault</strong>, review SM-2 cards, and absorb {totals.caDailyCount} daily + {totals.caStaticCount} static CA dossiers.
          </p>
          <div style="display:flex; flex-wrap:wrap; gap:0.45rem;">
            <a class="btn btn-primary" href="/mistakes/" style="font-size:0.86rem;">
              🎯 Mistake Vault ({hydrated ? activeMistakesCount : 0})
            </a>
            <a class="btn" href="/current-affairs/" style="font-size:0.86rem;">
              CA 2026
            </a>
            <a class="btn" href="/flashcards/" style="font-size:0.86rem;">
              Flashcards
            </a>
            <a class="btn" href="/planner/" style="font-size:0.86rem;">
              Planner
            </a>
          </div>
        </article>
      </div>

      {/* Calm Quick Toolbox Strip */}
      <section class="card" style="margin-bottom:1rem;">
        <div style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:0.4rem; margin-bottom:0.6rem;">
          <h2 style="margin:0; font-size:1rem;">Specialized KPSC Prep Tools</h2>
          <span style="font-size:0.82rem; color:var(--muted);">Press <code>Ctrl+K</code> or 🔍 anytime to search everything</span>
        </div>
        <div style="display:flex; flex-wrap:wrap; gap:0.45rem;">
          <a class="btn" href="/library/" style="font-size:0.84rem;">📖 SCERT/NCERT Library ({totals.textbookPagesCount.toLocaleString()} pgs)</a>
          <a class="btn" href="/trainers/" style="font-size:0.84rem;">🧮 Maths, Language &amp; Kerala Atlas</a>
          <a class="btn" href="/cutoffs/" style="font-size:0.84rem;">📊 District Cutoffs &amp; PET</a>
          <a class="btn" href="/dossiers/" style="font-size:0.84rem;">🏛 Govt Source Dossiers</a>
          <a class="btn" href="/mains/" style="font-size:0.84rem;">✍ KAS &amp; Degree Mains</a>
          <a class="btn" href="/key-challenge/" style="font-size:0.84rem;">⚖ Provisional Key Objection</a>
          <a class="btn" href="/practice/" style="font-size:0.84rem;">📝 Topic MCQs</a>
          <a class="btn" href="/calendar/" style="font-size:0.84rem;">📅 Exam Calendar</a>
          <a class="btn" href="/app/" style="font-size:0.84rem;">📲 Android APK / App</a>
        </div>
      </section>
    </section>
  );
}
