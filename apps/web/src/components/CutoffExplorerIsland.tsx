import { useEffect, useMemo, useState } from "preact/hooks";

interface ExamCutoff {
  exam_id: string;
  title_en: string;
  title_ml: string;
  exam_level: string;
  net_score_general_low: number;
  net_score_general_high: number;
  net_score_obc_low: number;
  net_score_sc_low: number;
  safe_target_score: number;
  notes_en: string;
}

interface DistrictRow {
  district: string;
  district_ml: string;
  ldc_band: string;
  lgs_band: string;
  competition_tier: string;
}

interface PhysicalRow {
  post_en: string;
  post_ml: string;
  height_general: string;
  chest: string;
  pet_events: string;
}

interface CutoffsDoc {
  last_updated: string;
  disclaimer_en: string;
  disclaimer_ml: string;
  official_verify_url: string;
  exams: ExamCutoff[];
  district_ldc_lgs: DistrictRow[];
  physical_standards: PhysicalRow[];
}

export default function CutoffExplorerIsland() {
  const [data, setData] = useState<CutoffsDoc | null>(null);
  const [loadError, setLoadError] = useState("");
  const [tab, setTab] = useState<"simulator" | "districts" | "physical">("simulator");
  const [simExamId, setSimExamId] = useState<string>("sslc-prelims-ldc");
  const [attempted, setAttempted] = useState<number>(85);
  const [accuracy, setAccuracy] = useState<number>(80);
  const [districtFilter, setDistrictFilter] = useState<string>("");

  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch("/data/cutoffs.json");
        if (!res.ok) {
          setLoadError(`Could not load cutoff benchmarks (HTTP ${res.status}).`);
          return;
        }
        setData((await res.json()) as CutoffsDoc);
      } catch {
        setLoadError("Network error while loading cutoff benchmark tables.");
      }
    })();
  }, []);

  const simExam = useMemo(
    () => data?.exams.find((e) => e.exam_id === simExamId) ?? data?.exams[0],
    [data, simExamId],
  );

  const maxMarks = simExamId === "kas-prelims-mains" ? 200 : 100;

  useEffect(() => {
    if (simExamId === "kas-prelims-mains" && attempted <= 100) {
      setAttempted(155);
    } else if (simExamId !== "kas-prelims-mains" && attempted > 100) {
      setAttempted(85);
    }
  }, [simExamId]);

  const simResult = useMemo(() => {
    const safeAttempted = Math.min(maxMarks, Math.max(20, attempted));
    const correct = Math.round((safeAttempted * accuracy) / 100);
    const wrong = Math.max(0, safeAttempted - correct);
    const penalty = Number((wrong / 3).toFixed(2));
    const net = Number((correct - penalty).toFixed(2));
    const target = simExam?.safe_target_score ?? 65;
    const low = simExam?.net_score_general_low ?? 55;
    const verdict =
      net >= target
        ? "Safe Zone (Above Target Band)"
        : net >= low
          ? "Borderline (Within Historical Cutoff Band)"
          : "Below Historical Shortlist Band — Focus on Accuracy";
    return {
      attempted: safeAttempted,
      correct,
      wrong,
      skipped: Math.max(0, maxMarks - safeAttempted),
      penalty,
      net,
      target,
      verdict,
    };
  }, [attempted, accuracy, simExam, maxMarks]);

  const filteredDistricts = useMemo(() => {
    const q = districtFilter.trim().toLowerCase();
    if (!q || !data) return data?.district_ldc_lgs ?? [];
    return data.district_ldc_lgs.filter(
      (d) =>
        d.district.toLowerCase().includes(q) ||
        d.district_ml.includes(districtFilter.trim()) ||
        d.competition_tier.toLowerCase().includes(q),
    );
  }, [data, districtFilter]);

  if (loadError) {
    return (
      <section class="card">
        <p style="margin:0; color:var(--err-text); font-weight:600;">{loadError}</p>
      </section>
    );
  }

  if (!data) {
    return (
      <section class="card">
        <p style="margin:0; color:var(--muted);">Loading KPSC cutoff &amp; physical benchmark tables…</p>
      </section>
    );
  }

  return (
    <section>
      <div class="card">
        <div class="controls" style="margin-bottom:0.65rem;">
          <button
            type="button"
            class={`btn ${tab === "simulator" ? "btn-primary" : ""}`}
            onClick={() => setTab("simulator")}
          >
            🎯 Safe-Score &amp; −1/3 Simulator
          </button>
          <button
            type="button"
            class={`btn ${tab === "districts" ? "btn-primary" : ""}`}
            onClick={() => setTab("districts")}
          >
            🗺️ 14-District LDC / LGS Cutoffs
          </button>
          <button
            type="button"
            class={`btn ${tab === "physical" ? "btn-primary" : ""}`}
            onClick={() => setTab("physical")}
          >
            🏃 Uniformed PET / PST Standards
          </button>
        </div>
        <p style="margin:0; font-size:0.84rem; color:var(--muted);">
          {data.disclaimer_en}{" "}
          <a href={data.official_verify_url} target="_blank" rel="noopener noreferrer">
            Official Shortlists ↗
          </a>
        </p>
      </div>

      {tab === "simulator" && (
        <>
          <div class="card">
            <h2 style="margin-top:0;">KPSC +1 / −1/3 Attempt vs. Accuracy Simulator</h2>
            <div class="controls" style="align-items:flex-end;">
              <label style="flex:1; min-width:240px; font-weight:600; font-size:0.9rem;">
                Target Exam
                <select
                  value={simExamId}
                  onChange={(e) => setSimExamId((e.target as HTMLSelectElement).value)}
                  style="display:block; width:100%; margin-top:0.25rem;"
                >
                  {data.exams.map((ex) => (
                    <option key={ex.exam_id} value={ex.exam_id}>
                      {ex.title_en} ({ex.exam_level})
                    </option>
                  ))}
                </select>
              </label>

              <label style="min-width:190px; font-weight:600; font-size:0.9rem;">
                Questions Attempted: <strong>{simResult.attempted}/{maxMarks}</strong>
                <input
                  type="range"
                  min={20}
                  max={maxMarks}
                  value={simResult.attempted}
                  onInput={(e) => setAttempted(Number((e.target as HTMLInputElement).value))}
                  style="display:block; width:100%; margin-top:0.35rem;"
                />
              </label>

              <label style="min-width:190px; font-weight:600; font-size:0.9rem;">
                Accuracy: <strong>{accuracy}%</strong>
                <input
                  type="range"
                  min={40}
                  max={100}
                  value={accuracy}
                  onInput={(e) => setAccuracy(Number((e.target as HTMLInputElement).value))}
                  style="display:block; width:100%; margin-top:0.35rem;"
                />
              </label>
            </div>

            <div class="kpi-row" style="margin-top:0.85rem;">
              <div class="kpi-box">
                <strong>{simResult.correct}</strong>
                <span>Right (+{simResult.correct})</span>
              </div>
              <div class="kpi-box">
                <strong>{simResult.wrong}</strong>
                <span>Wrong (−{simResult.penalty} lost)</span>
              </div>
              <div class="kpi-box">
                <strong>{simResult.net}</strong>
                <span>Net Score / {maxMarks}</span>
              </div>
              <div class="kpi-box">
                <strong>{simResult.target}+</strong>
                <span>Safe Target</span>
              </div>
            </div>

            <div
              style="margin-top:0.85rem; padding:0.7rem 0.9rem; border-radius:8px; background:var(--surface-alt); border:1px solid var(--border);"
            >
              <strong>Verdict:</strong> {simResult.verdict}
              {simExam && (
                <div style="font-size:0.86rem; color:var(--muted); margin-top:0.25rem;">
                  {simExam.notes_en}
                </div>
              )}
            </div>
          </div>

          <div class="card">
            <h2 style="margin-top:0;">Historical KPSC Exam Cutoff Reference Matrix</h2>
            <div class="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Exam</th>
                    <th>Level</th>
                    <th>General Band</th>
                    <th>OBC / Ezhava Low</th>
                    <th>SC/ST Ref Low</th>
                    <th>Safe Mock Target</th>
                  </tr>
                </thead>
                <tbody>
                  {data.exams.map((ex) => (
                    <tr key={ex.exam_id}>
                      <td>
                        <strong>{ex.title_en}</strong>
                        <div lang="ml" style="font-size:0.82rem; color:var(--muted);">{ex.title_ml}</div>
                      </td>
                      <td>{ex.exam_level}</td>
                      <td>{ex.net_score_general_low} – {ex.net_score_general_high}</td>
                      <td>{ex.net_score_obc_low}</td>
                      <td>{ex.net_score_sc_low}</td>
                      <td><span class="badge badge-ok">{ex.safe_target_score}+</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {tab === "districts" && (
        <div class="card">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem; margin-bottom:0.75rem;">
            <h2 style="margin:0;">14-District LDC &amp; LGS Cutoff Reference Bands</h2>
            <input
              type="search"
              placeholder="Filter district (EN / മലയാളം)…"
              value={districtFilter}
              onInput={(e) => setDistrictFilter((e.target as HTMLInputElement).value)}
            />
          </div>
          <div class="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>District</th>
                  <th>LDC Mains Shortlist Band</th>
                  <th>LGS Rank/Shortlist Band</th>
                  <th>Trend Notes</th>
                </tr>
              </thead>
              <tbody>
                {filteredDistricts.map((d) => (
                  <tr key={d.district}>
                    <td>
                      <strong>{d.district}</strong> <span lang="ml" style="color:var(--muted);">({d.district_ml})</span>
                    </td>
                    <td><span class="badge badge-accent">{d.ldc_band}</span></td>
                    <td><span class="badge badge-ok">{d.lgs_band}</span></td>
                    <td>{d.competition_tier}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "physical" && (
        <div class="card">
          <h2 style="margin-top:0;">Uniformed Services Physical Measurement (PST) &amp; Endurance (PET)</h2>
          <div class="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Post</th>
                  <th>Height Requirement</th>
                  <th>Chest (Unexpanded + Expansion)</th>
                  <th>PET / Endurance Events</th>
                </tr>
              </thead>
              <tbody>
                {data.physical_standards.map((row) => (
                  <tr key={row.post_en}>
                    <td>
                      <strong>{row.post_en}</strong>
                      <div lang="ml" style="font-size:0.82rem; color:var(--muted);">{row.post_ml}</div>
                    </td>
                    <td>{row.height_general}</td>
                    <td>{row.chest}</td>
                    <td style="font-size:0.86rem;">{row.pet_events}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
