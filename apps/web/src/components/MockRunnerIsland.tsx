import { useEffect, useState } from "preact/hooks";

interface ExamMeta {
  exam_id: string;
  title: { en: string; ml: string };
  pattern_status: string;
  scoring_status: string;
  total_questions: number;
  duration_minutes: number;
}

interface ScoreOutput {
  score: {
    exam_id: string;
    scoring_status: string;
    correct_count: number;
    wrong_count: number;
    unanswered_count: number;
    cancelled_count: number;
    net_score: number | null;
    max_marks: number;
    accuracy_pct: number;
    warnings: string[];
  };
  weak_topics: Array<{ topic_id: string; status: string; accuracy_pct: number }>;
}

export default function MockRunnerIsland() {
  const [role, setRole] = useState<string | null>(null);
  const [exams, setExams] = useState<ExamMeta[]>([]);
  const [poolSize, setPoolSize] = useState(0);
  const [selectedExam, setSelectedExam] = useState("");
  const [maxQuestions, setMaxQuestions] = useState(20);
  const [result, setResult] = useState<ScoreOutput | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void (async () => {
      try {
        const meRes = await fetch("/api/auth/me", { credentials: "include" });
        const me = (await meRes.json()) as { authenticated: boolean; role: string };
        if (!me.authenticated || me.role === "public") {
          setRole("public");
          return;
        }
        setRole(me.role);
        const listRes = await fetch("/api/mocks/list", { credentials: "include" });
        if (listRes.ok) {
          const data = (await listRes.json()) as { available_pool_size: number; exams: ExamMeta[] };
          setPoolSize(data.available_pool_size);
          setExams(data.exams);
          if (data.exams[0]) setSelectedExam(data.exams[0].exam_id);
        }
      } catch {
        setRole("public");
      }
    })();
  }, []);

  async function runDiagnosticMock() {
    if (!selectedExam) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/mocks/score", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ exam_id: selectedExam, max_questions: maxQuestions, responses: [] }),
      });
      const data = (await res.json()) as ScoreOutput & { reason?: string; error?: string };
      if (!res.ok) throw new Error(data.reason ?? data.error ?? `HTTP ${res.status}`);
      setResult(data);
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (role === null) {
    return (
      <section class="card">
        <p style="margin: 0; color: var(--muted);">Verifying member access...</p>
      </section>
    );
  }

  if (role === "public") {
    return (
      <section class="card" style="border-left: 4px solid var(--accent);">
        <h2 style="margin-top: 0;">Sign In or Redeem Invite to Unlock Mock Runner</h2>
        <p style="margin-bottom: 0.85rem;">
          Full exam-pattern mocks require a <code>member</code> session cookie. Public topic practice remains free
          without login.
        </p>
        <a
          href="/join"
          style="display:inline-block; background: var(--accent); color: #fff; text-decoration:none; padding:0.55rem 1rem; border-radius:8px; font-weight:700;"
        >
          Go to Sign In / Redeem Invite &rarr;
        </a>
      </section>
    );
  }

  return (
    <section class="card">
      <div style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:0.5rem;">
        <div>
          <span class="badge badge-ok">Member Active ({role})</span>
          <h2 style="margin:0.3rem 0 0;">Member Mock Test Runner ({poolSize} Verified Questions)</h2>
        </div>
      </div>

      {errorMsg && (
        <p style="color:#991b1b; background:#fef2f2; padding:0.55rem; border-radius:8px;">{errorMsg}</p>
      )}

      <div style="display:flex; flex-wrap:wrap; gap:0.75rem; align-items:end; margin-top:0.85rem;">
        <label style="font-weight:600; font-size:0.9rem;">
          Target Exam
          <select
            value={selectedExam}
            onChange={(e) => setSelectedExam((e.target as HTMLSelectElement).value)}
            style="display:block; margin-top:0.25rem; padding:0.5rem; border-radius:8px; border:1px solid var(--border);"
          >
            {exams.map((ex) => (
              <option key={ex.exam_id} value={ex.exam_id}>
                {ex.title.en} ({ex.scoring_status})
              </option>
            ))}
          </select>
        </label>

        <label style="font-weight:600; font-size:0.9rem;">
          Question Count
          <input
            type="number"
            min={5}
            max={100}
            value={maxQuestions}
            onInput={(e) => setMaxQuestions(Number((e.target as HTMLInputElement).value) || 20)}
            style="display:block; width:100px; margin-top:0.25rem; padding:0.5rem; border-radius:8px; border:1px solid var(--border);"
          />
        </label>

        <button
          type="button"
          onClick={runDiagnosticMock}
          disabled={busy}
          style="background:var(--accent); color:#fff; border:0; border-radius:8px; padding:0.55rem 1rem; font-weight:700; cursor:pointer;"
        >
          {busy ? "Scoring..." : "Assemble & Verify Scoring"}
        </button>
      </div>

      {result && (
        <div style="margin-top:1rem; padding:0.85rem; background:var(--surface-alt); border-radius:8px; border:1px solid var(--border);">
          <strong>Exam Scoring Verification ({result.score.exam_id})</strong>
          <p style="margin:0.35rem 0;">
            Policy: <code>{result.score.scoring_status}</code> · Net Score:{" "}
            <strong>{result.score.net_score ?? "Unconfirmed (raw only)"}</strong> / {result.score.max_marks} ·
            Cancelled excluded: {result.score.cancelled_count}
          </p>
          {result.score.warnings.length > 0 && (
            <p style="margin:0.25rem 0; color:var(--warn-text); font-size:0.88rem;">
              {result.score.warnings.join(" | ")}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
