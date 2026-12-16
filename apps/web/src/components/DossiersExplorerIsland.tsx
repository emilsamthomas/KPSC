import { useEffect, useMemo, useState } from "preact/hooks";
import AudioBriefingPlayer, { type AudioItem } from "./AudioBriefingPlayer.tsx";

interface StatRow {
  indicator_en: string;
  indicator_ml: string;
  value_en: string;
  value_ml: string;
}

interface DossierItem {
  dossier_id: string;
  category: string;
  source_tier: string;
  publisher: string;
  url: string;
  last_verified: string;
  title: { en: string; ml: string };
  summary: { en: string; ml: string };
  stats_table: StatRow[];
  key_bullets_en: string[];
  key_bullets_ml: string[];
}

export default function DossiersExplorerIsland() {
  const [dossiers, setDossiers] = useState<DossierItem[]>([]);
  const [activeCat, setActiveCat] = useState("all");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [openAudioId, setOpenAudioId] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch("/data/dossiers.json");
        if (res.ok) {
          const doc = (await res.json()) as { dossiers: DossierItem[] };
          setDossiers(doc.dossiers ?? []);
        }
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const categories = useMemo(
    () => Array.from(new Set(dossiers.map((d) => d.category))),
    [dossiers],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return dossiers.filter((d) => {
      if (activeCat !== "all" && d.category !== activeCat) return false;
      if (!q) return true;
      const hay = [
        d.title.en,
        d.title.ml,
        d.summary.en,
        d.summary.ml,
        d.publisher,
        ...d.stats_table.flatMap((r) => [r.indicator_en, r.value_en, r.indicator_ml, r.value_ml]),
        ...d.key_bullets_en,
        ...(d.key_bullets_ml ?? []),
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [dossiers, activeCat, query]);

  const audioItems = useMemo<AudioItem[]>(
    () =>
      filtered.flatMap((d) => [
        {
          id: `${d.dossier_id}-sum`,
          label: d.category,
          text_en: `${d.title.en}. ${d.summary.en}`,
          text_ml: `${d.title.ml}. ${d.summary.ml}`,
        },
        ...d.key_bullets_en.map((b, idx) => ({
          id: `${d.dossier_id}-b${idx}`,
          label: d.title.en,
          text_en: b,
          text_ml: d.key_bullets_ml[idx] ?? "",
        })),
      ]),
    [filtered],
  );

  if (loading) {
    return (
      <section class="card">
        <p style="margin:0; color:var(--muted);">Loading primary government source dossiers...</p>
      </section>
    );
  }

  return (
    <section>
      <div class="card no-print">
        <div style="display:flex; flex-wrap:wrap; gap:0.4rem; margin-bottom:0.7rem;">
          <button
            type="button"
            class={`btn ${activeCat === "all" ? "btn-primary" : ""}`}
            style="padding:0.28rem 0.65rem; font-size:0.84rem;"
            onClick={() => setActiveCat("all")}
          >
            All Dossiers ({dossiers.length})
          </button>
          {categories.map((cat) => (
            <button
              type="button"
              key={cat}
              class={`btn ${activeCat === cat ? "btn-primary" : ""}`}
              style="padding:0.28rem 0.65rem; font-size:0.84rem;"
              onClick={() => setActiveCat(cat)}
            >
              {cat}
            </button>
          ))}
        </div>

        <div class="controls" style="margin-bottom:0.75rem;">
          <input
            type="search"
            value={query}
            onInput={(e) => setQuery((e.target as HTMLInputElement).value)}
            placeholder="Filter census numbers, statutory sections, missions, or budgets (EN / മലയാളം)..."
            style="flex:1; min-width:240px;"
          />
          <button type="button" class="btn" onClick={() => window.print()}>
            🖨 Print Digest
          </button>
        </div>

        <AudioBriefingPlayer title="Commute Audio: Primary Government Dossiers" items={audioItems} compact />
      </div>

      {filtered.map((d) => {
        const isAudioOpen = openAudioId === d.dossier_id;
        const dossierAudioItems: AudioItem[] = [
          {
            id: `${d.dossier_id}-sum`,
            label: "Overview",
            text_en: `${d.title.en}. ${d.summary.en}`,
            text_ml: `${d.title.ml}. ${d.summary.ml}`,
          },
          ...d.stats_table.map((row, sIdx) => ({
            id: `${d.dossier_id}-s${sIdx}`,
            label: row.indicator_en,
            text_en: `${row.indicator_en}: ${row.value_en}`,
            text_ml: `${row.indicator_ml}: ${row.value_ml}`,
          })),
          ...d.key_bullets_en.map((b, bIdx) => ({
            id: `${d.dossier_id}-b${bIdx}`,
            label: `Takeaway ${bIdx + 1}`,
            text_en: b,
            text_ml: d.key_bullets_ml[bIdx] ?? "",
          })),
        ];
        return (
        <article class="card" key={d.dossier_id} id={d.dossier_id}>
          <div style="display:flex; flex-wrap:wrap; gap:0.4rem; align-items:center; justify-content:space-between; margin-bottom:0.45rem;">
            <div style="display:flex; flex-wrap:wrap; gap:0.4rem; align-items:center;">
              <span class="badge badge-cite">{d.source_tier}</span>
              <span class="badge badge-accent">{d.category}</span>
              <span class="badge badge-ok">Verified {d.last_verified}</span>
            </div>
            <button
              type="button"
              class={`btn no-print ${isAudioOpen ? "btn-primary" : ""}`}
              style="padding:0.24rem 0.6rem; font-size:0.8rem;"
              data-read-aloud="true"
              onClick={() => setOpenAudioId(isAudioOpen ? null : d.dossier_id)}
            >
              🔊 {isAudioOpen ? "Hide Audio" : "Listen (EN / ML)"}
            </button>
          </div>
          {isAudioOpen && (
            <div style="margin-bottom:0.7rem;">
              <AudioBriefingPlayer title={`Read-Aloud: ${d.title.en}`} items={dossierAudioItems} compact />
            </div>
          )}
          <h2 style="margin:0.15rem 0 0.25rem;">{d.title.en}</h2>
          <p lang="ml" style="margin:0 0 0.5rem; color:var(--accent-dark); font-weight:600;">{d.title.ml}</p>
          <p style="margin:0 0 0.35rem; font-size:0.95rem;">{d.summary.en}</p>
          <p lang="ml" style="margin:0 0 0.85rem; color:var(--muted); font-size:0.92rem;">{d.summary.ml}</p>

          <div class="table-scroll" style="margin-bottom:0.85rem;">
            <table>
              <thead>
                <tr>
                  <th>Indicator / Provision</th>
                  <th>Verified Exam Reference (EN / മലയാളം)</th>
                </tr>
              </thead>
              <tbody>
                {d.stats_table.map((row) => (
                  <tr key={row.indicator_en}>
                    <td>
                      <strong>{row.indicator_en}</strong>
                      <div lang="ml" style="font-size:0.88rem; color:var(--muted);">{row.indicator_ml}</div>
                    </td>
                    <td>
                      <div>{row.value_en}</div>
                      <div lang="ml" style="font-size:0.88rem; color:var(--muted);">{row.value_ml}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div style="background:var(--surface-subtle); border:1px solid var(--border); border-radius:8px; padding:0.75rem 0.9rem; margin-bottom:0.7rem;">
            <strong style="font-size:0.88rem;">High-Yield Exam Takeaways</strong>
            <ul style="margin:0.35rem 0 0; padding-left:1.15rem;">
              {d.key_bullets_en.map((b, idx) => (
                <li key={idx} style="margin-bottom:0.35rem; font-size:0.9rem;">
                  <div>{b}</div>
                  {d.key_bullets_ml[idx] && (
                    <div lang="ml" style="color:var(--muted); font-size:0.88rem;">{d.key_bullets_ml[idx]}</div>
                  )}
                </li>
              ))}
            </ul>
          </div>

          <div class="citation-item">
            <strong>Primary Source:</strong> {d.publisher} ·{" "}
            <a href={d.url} target="_blank" rel="noopener noreferrer">{d.url} ↗</a>
          </div>
        </article>
        );
      })}
    </section>
  );
}
