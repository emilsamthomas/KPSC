import { useEffect, useState } from "preact/hooks";
import { computeStreak, loadStudyState, todayDateStr } from "../lib/studyEngine.ts";

export default function HomeMissionBanner() {
  const [stats, setStats] = useState({
    streak: 0,
    todayQs: 0,
    errorsCount: 0,
    autoCardsCount: 0,
    examId: "sslc-prelims-ldc",
  });

  useEffect(() => {
    const st = loadStudyState();
    const today = todayDateStr();
    setStats({
      streak: computeStreak(st.daily_log),
      todayQs: st.daily_log[today]?.questions_answered ?? 0,
      errorsCount: st.error_log.length,
      autoCardsCount: st.auto_cards.length,
      examId: st.profile.exam_id,
    });
  }, []);

  return (
    <section class="card" style="border-left:5px solid var(--accent); background:linear-gradient(90deg, #f0fdfa 0%, #ffffff 70%);">
      <div style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:0.75rem;">
        <div>
          <div style="display:flex; flex-wrap:wrap; gap:0.4rem; margin-bottom:0.35rem;">
            <span class="badge badge-accent">Today's Study Mission ({stats.examId})</span>
            <span class="badge badge-ok">🔥 Streak: {stats.streak}d</span>
            <span class="badge">Today Qs: {stats.todayQs}</span>
            <span class="badge badge-pending">Mistake Notebook: {stats.errorsCount}</span>
            <span class="badge badge-gold">Auto Review Cards: {stats.autoCardsCount}</span>
          </div>
          <p style="margin:0; font-size:0.9rem; color:var(--text);">
            Jump straight into your daily adaptive queue or master Kerala PSC's highest-yield tools below.
          </p>
        </div>

        <div style="display:flex; flex-wrap:wrap; gap:0.45rem;">
          <a class="btn btn-primary" href="/planner/">Open Today's Mission →</a>
          <a class="btn" href="/drills/">Statement Traps</a>
          <a class="btn" href="/trainers/">Maths &amp; Atlas</a>
          <a class="btn" href="/cutoffs/">Cutoffs</a>
        </div>
      </div>
    </section>
  );
}
