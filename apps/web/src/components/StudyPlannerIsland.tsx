import { useEffect, useState } from "preact/hooks";
import { loadLocalProgress } from "../lib/idb-progress.ts";

interface StudyBlock {
  block_type: string;
  title_en: string;
  minutes: number;
}

interface DayPlan {
  date_iso: string;
  total_minutes: number;
  blocks: StudyBlock[];
}

interface StudyPlanResult {
  total_days: number;
  hours_per_day: number;
  days: DayPlan[];
}

export default function StudyPlannerIsland() {
  const [role, setRole] = useState<string | null>(null);
  const [examId, setExamId] = useState("degree-prelims");
  const [hoursPerDay, setHoursPerDay] = useState(2);
  const [examDateIso, setExamDateIso] = useState("2027-03-01");
  const [plan, setPlan] = useState<StudyPlanResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch("/api/auth/me", { credentials: "include" });
        const data = (await res.json()) as { authenticated: boolean; role: string };
        setRole(data.authenticated && data.role !== "public" ? data.role : "public");
      } catch {
        setRole("public");
      }
    })();
  }, []);

  async function onGenerate(e: Event) {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    try {
      const local = await loadLocalProgress();
      const dueCount = local
        ? Object.keys(local.sm2_states ?? {}).length
        : 0;
      const res = await fetch("/api/planner/generate", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          target_exam_ids: [examId],
          hours_per_day: hoursPerDay,
          exam_date_iso: examDateIso,
          completed_lesson_ids: local?.completed_lesson_ids ?? [],
          due_flashcards_count: dueCount,
        }),
      });
      const data = (await res.json()) as StudyPlanResult & { reason?: string; error?: string };
      if (!res.ok) throw new Error(data.reason ?? data.error ?? `HTTP ${res.status}`);
      setPlan(data);
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (role === null) {
    return (
      <section class="card">
        <p style="margin:0; color:var(--muted);">Checking member session...</p>
      </section>
    );
  }

  if (role === "public") {
    return (
      <section class="card" style="border-left: 4px solid var(--accent);">
        <h2 style="margin-top:0;">Member Invite Required for Adaptive Planner</h2>
        <p style="margin-bottom:0.85rem;">
          Sign in or redeem an invite code on <code>/join</code> to personalize weekly study blocks from your
          IndexedDB mastery history and SM-2 card queue.
        </p>
        <a
          href="/join"
          style="display:inline-block; background: var(--accent); color: #fff; text-decoration:none; padding:0.55rem 1rem; border-radius:8px; font-weight:700;"
        >
          Sign In / Redeem Invite &rarr;
        </a>
      </section>
    );
  }

  return (
    <section class="card">
      <span class="badge badge-ok">Member Active ({role})</span>
      <h2 style="margin:0.3rem 0 0.75rem;">Generate Personalized 7-Day Study Schedule</h2>
      {errorMsg && (
        <p style="color:#991b1b; background:#fef2f2; padding:0.55rem; border-radius:8px;">{errorMsg}</p>
      )}
      <form onSubmit={onGenerate} style="display:flex; flex-wrap:wrap; gap:0.75rem; align-items:end;">
        <label style="font-weight:600; font-size:0.9rem;">
          Exam ID
          <input
            value={examId}
            onInput={(e) => setExamId((e.target as HTMLInputElement).value)}
            style="display:block; margin-top:0.25rem; padding:0.5rem; border-radius:8px; border:1px solid var(--border);"
          />
        </label>
        <label style="font-weight:600; font-size:0.9rem;">
          Hours / Day
          <input
            type="number"
            min={1}
            max={12}
            value={hoursPerDay}
            onInput={(e) => setHoursPerDay(Number((e.target as HTMLInputElement).value) || 2)}
            style="display:block; width:90px; margin-top:0.25rem; padding:0.5rem; border-radius:8px; border:1px solid var(--border);"
          />
        </label>
        <label style="font-weight:600; font-size:0.9rem;">
          Target Exam Date
          <input
            type="date"
            value={examDateIso}
            onInput={(e) => setExamDateIso((e.target as HTMLInputElement).value)}
            style="display:block; margin-top:0.25rem; padding:0.5rem; border-radius:8px; border:1px solid var(--border);"
          />
        </label>
        <button
          type="submit"
          disabled={busy}
          style="background:var(--accent); color:#fff; border:0; border-radius:8px; padding:0.55rem 1rem; font-weight:700; cursor:pointer;"
        >
          {busy ? "Generating..." : "Build Study Plan"}
        </button>
      </form>

      {plan && (
        <div style="margin-top:1rem; display:grid; gap:0.65rem;">
          {plan.days.map((d) => (
            <div key={d.date_iso} style="padding:0.75rem; background:var(--surface-alt); border-radius:8px; border:1px solid var(--border);">
              <strong>{d.date_iso}</strong> ({d.total_minutes} min)
              <ul style="margin:0.35rem 0 0; padding-left:1.25rem;">
                {d.blocks.map((b, idx) => (
                  <li key={idx}>
                    <code>{b.block_type}</code> — {b.title_en} ({b.minutes}m)
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
