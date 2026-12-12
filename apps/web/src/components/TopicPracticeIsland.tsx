import { detectWeakTopics } from "@kpsc/core/mock-engine";
import { createEmptyProgressSnapshot, type UserProgressSnapshot } from "@kpsc/core/progress-sync";
import { useEffect, useMemo, useState } from "preact/hooks";
import { loadLocalProgress, saveLocalProgress } from "../lib/idb-progress.ts";

interface BilingualText {
  en: string;
  ml: string;
}

interface PracticeQuestion {
  question_id: string;
  lesson_id: string;
  module_id: string;
  topic_id: string;
  stem: BilingualText;
  options: {
    A: BilingualText;
    B: BilingualText;
    C: BilingualText;
    D: BilingualText;
  };
  correct_option: "A" | "B" | "C" | "D";
  explanation: BilingualText;
  citation_ids: string[];
}

export default function TopicPracticeIsland() {
  const [questions, setQuestions] = useState<PracticeQuestion[]>([]);
  const [loading, setLoading] = useState(true);
  const [moduleFilter, setModuleFilter] = useState("all");
  const [topicFilter, setTopicFilter] = useState("all");
  const [answers, setAnswers] = useState<Record<string, "A" | "B" | "C" | "D">>({});
  const [snapshot, setSnapshot] = useState<UserProgressSnapshot>(() => createEmptyProgressSnapshot());
  const [visibleCap, setVisibleCap] = useState(20);

  useEffect(() => {
    void loadLocalProgress().then(setSnapshot);
    fetch("/data/practice-bank.json")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((data: { questions?: PracticeQuestion[] }) => {
        setQuestions(Array.isArray(data.questions) ? data.questions : []);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  const modules = useMemo(
    () => Array.from(new Set(questions.map((q) => q.module_id))).sort(),
    [questions],
  );

  const topics = useMemo(() => {
    const s = new Set<string>();
    for (const q of questions) {
      if (moduleFilter !== "all" && q.module_id !== moduleFilter) continue;
      s.add(q.topic_id);
    }
    return Array.from(s).sort();
  }, [questions, moduleFilter]);

  const filtered = useMemo(
    () =>
      questions.filter((q) => {
        if (moduleFilter !== "all" && q.module_id !== moduleFilter) return false;
        if (topicFilter !== "all" && q.topic_id !== topicFilter) return false;
        return true;
      }),
    [questions, moduleFilter, topicFilter],
  );

  const weakInsights = useMemo(
    () => detectWeakTopics(Object.values(snapshot.topic_stats)),
    [snapshot.topic_stats],
  );

  function recordPick(q: PracticeQuestion, opt: "A" | "B" | "C" | "D") {
    const alreadyAnswered = Boolean(answers[q.question_id]);
    setAnswers((prev) => ({ ...prev, [q.question_id]: opt }));
    if (alreadyAnswered) return;

    const existing = snapshot.topic_stats[q.topic_id] ?? {
      topic_id: q.topic_id,
      attempted: 0,
      correct: 0,
      updated_at: new Date().toISOString(),
    };
    const isRight = opt === q.correct_option;
    const nextSnapshot: UserProgressSnapshot = {
      ...snapshot,
      updated_at: new Date().toISOString(),
      topic_stats: {
        ...snapshot.topic_stats,
        [q.topic_id]: {
          topic_id: q.topic_id,
          attempted: existing.attempted + 1,
          correct: existing.correct + (isRight ? 1 : 0),
          updated_at: new Date().toISOString(),
        },
      },
    };
    setSnapshot(nextSnapshot);
    void saveLocalProgress(nextSnapshot);
  }

  const visible = filtered.slice(0, visibleCap);

  return (
    <section>
      <div class="card">
        <div class="controls">
          <select
            aria-label="Filter by module"
            value={moduleFilter}
            onChange={(e) => {
              setModuleFilter((e.target as HTMLSelectElement).value);
              setTopicFilter("all");
              setVisibleCap(20);
            }}
          >
            <option value="all">All Modules ({modules.length})</option>
            {modules.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by topic"
            value={topicFilter}
            onChange={(e) => {
              setTopicFilter((e.target as HTMLSelectElement).value);
              setVisibleCap(20);
            }}
          >
            <option value="all">All Topics ({topics.length})</option>
            {topics.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>

        <p style="margin: 0; color: var(--muted);">
          {loading
            ? "Loading citation-backed practice bank..."
            : `Showing ${visible.length} of ${filtered.length} question(s). Progress saves offline in IndexedDB automatically.`}
        </p>
      </div>

      {weakInsights.length > 0 && (
        <div class="card">
          <h2 style="margin-top: 0;">Local Topic Mastery Tracker</h2>
          <div style="display: flex; flex-wrap: wrap; gap: 0.45rem;">
            {weakInsights.slice(0, 6).map((w) => (
              <span
                key={w.topic_id}
                class={`badge ${w.status === "strong" ? "badge-ok" : w.status === "weak" ? "badge-pending" : ""}`}
              >
                {w.topic_id}: {w.correct}/{w.attempted} ({Math.round(w.accuracy * 100)}% · {w.status})
              </span>
            ))}
          </div>
        </div>
      )}

      {visible.map((q, idx) => {
        const picked = answers[q.question_id];
        return (
          <article class="card" key={q.question_id}>
            <div style="display: flex; flex-wrap: wrap; gap: 0.35rem; margin-bottom: 0.45rem;">
              <span class="badge badge-accent">{q.module_id}</span>
              <span class="badge">{q.topic_id}</span>
              <a class="badge" href={`/lessons/${q.lesson_id}`}>
                Lesson &rarr;
              </a>
            </div>
            <p style="margin: 0 0 0.25rem; font-weight: 600;">
              {idx + 1}. {q.stem.en}
            </p>
            <p lang="ml" style="margin: 0 0 0.55rem; color: var(--muted);">
              {q.stem.ml}
            </p>
            <div class="controls" style="flex-direction: column; align-items: stretch;">
              {(["A", "B", "C", "D"] as const).map((opt) => {
                const isSelected = picked === opt;
                const isRight = q.correct_option === opt;
                let border = "1px solid #d6d3d1";
                let bg = "var(--surface)";
                if (picked) {
                  if (isRight) {
                    bg = "#dcfce7";
                    border = "1px solid #16a34a";
                  } else if (isSelected) {
                    bg = "#fee2e2";
                    border = "1px solid #dc2626";
                  }
                }
                const val = q.options[opt];
                return (
                  <button
                    type="button"
                    class="btn"
                    key={opt}
                    style={`text-align: left; border: ${border}; background: ${bg};`}
                    onClick={() => recordPick(q, opt)}
                  >
                    <strong style="margin-right: 0.4rem;">({opt})</strong>
                    <span>{val.en}</span>
                    {val.ml !== val.en && (
                      <span lang="ml" style="margin-left: 0.4rem; color: var(--muted);">
                        · {val.ml}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            {picked && (
              <div style="font-size: 0.9rem; background: #f5f5f4; padding: 0.5rem 0.7rem; border-radius: 6px;">
                <div>
                  <strong>Answer ({q.correct_option}):</strong> {q.explanation.en}
                </div>
                <div lang="ml" style="color: var(--muted);">
                  {q.explanation.ml}
                </div>
              </div>
            )}
          </article>
        );
      })}

      {filtered.length > visible.length && (
        <div class="card" style="text-align: center;">
          <button type="button" class="btn btn-primary" onClick={() => setVisibleCap((v) => v + 20)}>
            Load More Questions ({filtered.length - visible.length} remaining)
          </button>
        </div>
      )}
    </section>
  );
}
