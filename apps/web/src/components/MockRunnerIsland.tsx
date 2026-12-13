import { useEffect, useMemo, useState } from "preact/hooks";

interface ExamProp {
  exam_id: string;
  title_en: string;
  title_ml: string;
  level: string;
  module_ids: string[];
}

interface BankQuestion {
  question_id: string;
  lesson_id: string;
  module_id: string;
  topic_id: string;
  stem: { en?: string; ml?: string };
  options: Record<"A" | "B" | "C" | "D", { en?: string; ml?: string }>;
  correct_option: "A" | "B" | "C" | "D";
  explanation: { en?: string; ml?: string };
}

interface Props {
  exams: ExamProp[];
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export default function MockRunnerIsland({ exams }: Props) {
  const [pool, setPool] = useState<BankQuestion[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedExamId, setSelectedExamId] = useState(exams[0]?.exam_id ?? "");
  const [qCount, setQCount] = useState(25);
  const [phase, setPhase] = useState<"setup" | "running" | "results">("setup");
  const [questions, setQuestions] = useState<BankQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<string, "A" | "B" | "C" | "D">>({});
  const [secondsLeft, setSecondsLeft] = useState(0);

  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch("/data/practice-bank.json");
        const data = (await res.json()) as { questions?: BankQuestion[] };
        setPool(data.questions ?? []);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  useEffect(() => {
    if (phase !== "running") return;
    if (secondsLeft <= 0) {
      setPhase("results");
      return;
    }
    const id = setInterval(() => setSecondsLeft((s) => (s > 0 ? s - 1 : 0)), 1000);
    return () => clearInterval(id);
  }, [phase, secondsLeft]);

  const activeExam = useMemo(
    () => exams.find((e) => e.exam_id === selectedExamId) ?? exams[0],
    [exams, selectedExamId],
  );

  function startMock() {
    const modSet = new Set(activeExam?.module_ids ?? []);
    const matched = pool.filter((q) => modSet.size === 0 || modSet.has(q.module_id));
    const source = matched.length >= qCount ? matched : pool;
    const picked = shuffle(source).slice(0, Math.min(qCount, source.length));
    setQuestions(picked);
    setAnswers({});
    setSecondsLeft(Math.max(10, Math.round(picked.length * 45))); // 45s per Q (75 min for 100 Qs)
    setPhase("running");
  }

  const scoreSummary = useMemo(() => {
    let correct = 0;
    let wrong = 0;
    let skipped = 0;
    const byModule = new Map<string, { correct: number; total: number; lesson_id: string }>();

    for (const q of questions) {
      const picked = answers[q.question_id];
      const entry = byModule.get(q.module_id) ?? { correct: 0, total: 0, lesson_id: q.lesson_id };
      entry.total += 1;
      if (!picked) {
        skipped += 1;
      } else if (picked === q.correct_option) {
        correct += 1;
        entry.correct += 1;
      } else {
        wrong += 1;
      }
      byModule.set(q.module_id, entry);
    }

    const net = Number((correct - wrong / 3).toFixed(2));
    const accuracy = correct + wrong > 0 ? Math.round((correct / (correct + wrong)) * 100) : 0;
    const weakModules = Array.from(byModule.entries())
      .map(([module_id, st]) => ({
        module_id,
        lesson_id: st.lesson_id,
        correct: st.correct,
        total: st.total,
        pct: Math.round((st.correct / st.total) * 100),
      }))
      .sort((a, b) => a.pct - b.pct);

    return { correct, wrong, skipped, net, accuracy, weakModules };
  }, [questions, answers]);

  const mins = Math.floor(secondsLeft / 60);
  const secs = String(secondsLeft % 60).padStart(2, "0");

  if (loading) {
    return (
      <section class="card">
        <p style="margin:0; color:var(--muted);">Loading verified question bank...</p>
      </section>
    );
  }

  if (phase === "setup") {
    return (
      <section class="card">
        <span class="badge badge-ok">Public Access · {pool.length} Verified Questions Ready</span>
        <h2 style="margin:0.35rem 0 0.75rem;">Configure Your Timed Mock Test</h2>
        <div class="controls" style="align-items:flex-end;">
          <label style="flex:1; min-width:240px; font-weight:600; font-size:0.9rem;">
            Target KPSC Exam
            <select
              value={selectedExamId}
              onChange={(e) => setSelectedExamId((e.target as HTMLSelectElement).value)}
              style="display:block; width:100%; margin-top:0.25rem;"
            >
              {exams.map((ex) => (
                <option key={ex.exam_id} value={ex.exam_id}>
                  {ex.title_en} ({ex.level})
                </option>
              ))}
            </select>
          </label>
          <label style="font-weight:600; font-size:0.9rem;">
            Questions (45s/Q)
            <select
              value={qCount}
              onChange={(e) => setQCount(Number((e.target as HTMLSelectElement).value))}
              style="display:block; margin-top:0.25rem;"
            >
              <option value={15}>15 Qs (11 min — Quick Drill)</option>
              <option value={25}>25 Qs (19 min — Mini Mock)</option>
              <option value={50}>50 Qs (38 min — Half Mock)</option>
              <option value={100}>100 Qs (75 min — Full PSC Paper)</option>
            </select>
          </label>
          <button type="button" class="btn btn-primary" onClick={startMock}>
            Start Timed Mock →
          </button>
        </div>
        <p style="margin:0; font-size:0.86rem; color:var(--muted);">
          Scoring: <strong>+1 mark</strong> per correct answer, <strong>−0.333 mark</strong> per wrong answer, <strong>0</strong> for unanswered.
        </p>
      </section>
    );
  }

  if (phase === "running") {
    const answeredCount = Object.keys(answers).length;
    return (
      <section>
        <div class="card" style="position:sticky; top:62px; z-index:20; display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:0.5rem; border-color:var(--accent);">
          <div>
            <strong>{activeExam?.title_en}</strong>
            <div style="font-size:0.84rem; color:var(--muted);">
              Answered: {answeredCount} / {questions.length}
            </div>
          </div>
          <div style="display:flex; align-items:center; gap:0.65rem;">
            <span class="badge badge-gold" style="font-size:0.95rem;">⏱ {mins}:{secs}</span>
            <button type="button" class="btn btn-primary" onClick={() => setPhase("results")}>
              Submit &amp; Score
            </button>
          </div>
        </div>

        {questions.map((q, idx) => {
          const picked = answers[q.question_id];
          return (
            <article class="card" key={q.question_id}>
              <div style="display:flex; flex-wrap:wrap; gap:0.35rem; margin-bottom:0.4rem;">
                <span class="badge badge-accent">Q{idx + 1}</span>
                <span class="badge">{q.module_id}</span>
              </div>
              <p style="margin:0.2rem 0 0.25rem; font-weight:600;">{q.stem.en}</p>
              {q.stem.ml && <p lang="ml" style="margin:0 0 0.5rem; color:var(--muted); font-size:0.93rem;">{q.stem.ml}</p>}
              <div class="controls" style="flex-direction:column; align-items:stretch;">
                {(["A", "B", "C", "D"] as const).map((opt) => (
                  <button
                    type="button"
                    key={opt}
                    class="btn"
                    style={`text-align:left; ${picked === opt ? "background:var(--accent-soft); border-color:var(--accent);" : ""}`}
                    onClick={() => setAnswers((prev) => ({ ...prev, [q.question_id]: opt }))}
                  >
                    <strong>({opt})</strong> {q.options[opt].en}
                    {q.options[opt].ml ? <span lang="ml" style="color:var(--muted); margin-left:0.35rem;">/ {q.options[opt].ml}</span> : null}
                  </button>
                ))}
              </div>
            </article>
          );
        })}
      </section>
    );
  }

  return (
    <section>
      <div class="card card-hero">
        <span class="badge" style="background:rgba(255,255,255,0.2); color:#fff; border-color:rgba(255,255,255,0.4);">
          Mock Test Completed
        </span>
        <h2 style="margin:0.35rem 0;">
          Net KPSC Score: {scoreSummary.net} / {questions.length}
        </h2>
        <div style="display:flex; flex-wrap:wrap; gap:0.5rem; margin-bottom:0.8rem;">
          <span class="badge badge-ok">Correct: {scoreSummary.correct}</span>
          <span class="badge badge-pending">Wrong: {scoreSummary.wrong} (−{(scoreSummary.wrong / 3).toFixed(2)})</span>
          <span class="badge">Skipped: {scoreSummary.skipped}</span>
          <span class="badge badge-cite">Accuracy: {scoreSummary.accuracy}%</span>
        </div>
        <button type="button" class="btn" style="background:#fff; color:#0f766e;" onClick={() => setPhase("setup")}>
          Take Another Mock →
        </button>
      </div>

      <div class="card">
        <h3 style="margin-top:0;">Weak-Topic Diagnosis (Revise These First)</h3>
        <div class="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Module</th>
                <th>Score</th>
                <th>Accuracy</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {scoreSummary.weakModules.map((m) => (
                <tr key={m.module_id}>
                  <td><code>{m.module_id}</code></td>
                  <td>{m.correct} / {m.total}</td>
                  <td>
                    <span class={`badge ${m.pct >= 70 ? "badge-ok" : "badge-pending"}`}>{m.pct}%</span>
                  </td>
                  <td>
                    <a href={`/lessons/${m.lesson_id}`}>Revise Lesson →</a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <h3 style="margin-top:0;">Answer Key &amp; Explanations</h3>
        {questions.map((q, idx) => {
          const picked = answers[q.question_id];
          const isRight = picked === q.correct_option;
          return (
            <div key={q.question_id} class="subtopic-card">
              <div style="display:flex; flex-wrap:wrap; gap:0.35rem; margin-bottom:0.25rem;">
                <span class="badge">Q{idx + 1}</span>
                <span class={`badge ${!picked ? "" : isRight ? "badge-ok" : "badge-pending"}`}>
                  {!picked ? "Skipped" : isRight ? "Correct (+1)" : `Wrong (${picked}) · −0.333`}
                </span>
                <span class="badge badge-cite">Key: {q.correct_option}</span>
              </div>
              <p style="margin:0.15rem 0; font-weight:600;">{q.stem.en}</p>
              <p style="margin:0.2rem 0 0; font-size:0.88rem; color:var(--muted);">
                {q.explanation.en}
              </p>
              {q.explanation.ml && (
                <p lang="ml" style="margin:0.15rem 0 0; font-size:0.86rem; color:var(--muted);">{q.explanation.ml}</p>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
