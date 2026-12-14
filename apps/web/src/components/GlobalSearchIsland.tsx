import { useEffect, useMemo, useRef, useState } from "preact/hooks";

interface SearchHit {
  kind: "Lesson" | "Paper" | "Exam" | "SCERT" | "CA 2026" | "Studio";
  title: string;
  subtitle: string;
  href: string;
  haystack: string;
}

const STATIC_STUDIO_HITS: SearchHit[] = [
  {
    kind: "Studio",
    title: "Statement-Type & Assertion-Reason Drills",
    subtitle: "Multi-statement (i)-(iv), Assertion-Reason, Match List I/II & Repeated 2x+ traps",
    href: "/drills/",
    haystack: "statement assertion reason match list trap drill post-2023 repeated kpsc പ്രസ്താവന",
  },
  {
    kind: "Studio",
    title: "Maths, Malayalam, English Trainers & Kerala Atlas",
    subtitle: "Worked Quantitative Aptitude generator, Language drills & 14-District/44-River Atlas",
    href: "/trainers/",
    haystack: "maths quantitative aptitude reasoning malayalam grammar sandhi samasam english idioms kerala atlas districts rivers dams reformers ഗണിതം മലയാളം ഇംഗ്ലീഷ്",
  },
  {
    kind: "Studio",
    title: "KPSC Cutoffs, Safe-Score Simulator & Physical Standards",
    subtitle: "14-district LDC/LGS cutoffs, safe scores & CPO/Fire/Excise/SI physical standards",
    href: "/cutoffs/",
    haystack: "cutoff ranklist district safe score simulator physical height chest running cpo fire excise si ldc lgs കട്ട് ഓഫ്",
  },
  {
    kind: "Studio",
    title: "Personal Mistake Vault, Bookmarks & Progress Backup",
    subtitle: "Re-drill wrong answers with 2-in-a-row mastery graduation & 1-tap JSON backup",
    href: "/mistakes/",
    haystack: "mistake vault bookmark error log re-drill graduation backup restore json export import",
  },
  {
    kind: "Studio",
    title: "Install KPSC Self-Study App (PWA)",
    subtitle: "Install free Android/Desktop app icon & check offline readiness cache",
    href: "/app/",
    haystack: "install app pwa android ios home screen offline cache icon apk",
  },
  {
    kind: "Studio",
    title: "Today's Adaptive Mission & Study Planner",
    subtitle: "Error-driven daily queue, 70% readiness score, auto review cards & sync",
    href: "/planner/",
    haystack: "planner today mission readiness mistake notebook error log backup sync",
  },
  {
    kind: "Studio",
    title: "Provisional Key Objection Helper",
    subtitle: "Generate formatted KPSC Thulasi complaint packet with SCERT/NCERT page proof",
    href: "/key-challenge/",
    haystack: "key challenge objection provisional thulasi complaint scert ncert proof",
  },
  {
    kind: "Studio",
    title: "Primary Government Source Dossiers",
    subtitle: "Census 2011, Panchayati Raj/RTI/DM/CPA/IT Acts, Economic Review, Budgets & Missions",
    href: "/dossiers/",
    haystack: "dossier census 2011 economic review budget rti panchayati raj act kudumbashree ksmart",
  },
  {
    kind: "Studio",
    title: "KAS & Degree Mains Descriptive Corner",
    subtitle: "50/100/150-word model answers with 10-mark rubrics, translation & precis lab",
    href: "/mains/",
    haystack: "kas mains degree mains secretariat descriptive translation precis essay rubric",
  },
];

function norm(s: string): string {
  return s.normalize("NFC").toLowerCase();
}

export default function GlobalSearchIsland() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<SearchHit[]>(STATIC_STUDIO_HITS);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((v) => !v);
      } else if (e.key === "Escape") {
        setOpen(false);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!open) return;
    setTimeout(() => inputRef.current?.focus(), 40);
    if (loaded || loading) return;
    setLoading(true);
    void (async () => {
      try {
        const [shellRes, tbRes] = await Promise.all([
          fetch("/data/index-shell.json"),
          fetch("/data/textbooks/index.json").catch(() => null),
        ]);
        const built: SearchHit[] = [...STATIC_STUDIO_HITS];
        if (shellRes.ok) {
          const shell = (await shellRes.json()) as {
            lessons?: Array<{ lesson_id: string; module_id: string; topic_id: string; title: { en?: string; ml?: string } }>;
            papers?: Array<{ paper_id: string; year: number; question_paper_code: string; exam_ids: string[] }>;
            coverage?: { exams?: Array<{ exam_id: string; level: string; title: { en?: string; ml?: string } }> };
            current_affairs?: { daily?: { items?: Array<{ title_en?: string; title_ml?: string; category?: string }> } };
          };
          for (const l of shell.lessons ?? []) {
            const en = l.title.en ?? l.lesson_id;
            const ml = l.title.ml ?? "";
            built.push({
              kind: "Lesson",
              title: en,
              subtitle: ml || l.module_id,
              href: `/lessons/${l.lesson_id}/`,
              haystack: norm(`${en} ${ml} ${l.module_id} ${l.topic_id}`),
            });
          }
          for (const p of shell.papers ?? []) {
            const label = `${p.year} · ${p.question_paper_code} (${p.paper_id.replace(/-/g, " ")})`;
            built.push({
              kind: "Paper",
              title: label,
              subtitle: `Exams: ${p.exam_ids.join(", ")}`,
              href: `/papers/${p.paper_id}/`,
              haystack: norm(`${p.paper_id} ${p.question_paper_code} ${p.year} ${p.exam_ids.join(" ")}`),
            });
          }
          for (const ex of shell.coverage?.exams ?? []) {
            const en = ex.title.en ?? ex.exam_id;
            const ml = ex.title.ml ?? "";
            built.push({
              kind: "Exam",
              title: en,
              subtitle: `${ex.level}${ml ? ` · ${ml}` : ""}`,
              href: `/exams/${encodeURIComponent(ex.exam_id)}/`,
              haystack: norm(`${ex.exam_id} ${en} ${ml} ${ex.level}`),
            });
          }
          for (const ca of (shell.current_affairs?.daily?.items ?? []).slice(0, 25)) {
            const en = ca.title_en ?? ca.title_ml ?? "";
            if (!en) continue;
            built.push({
              kind: "CA 2026",
              title: en,
              subtitle: ca.title_ml || ca.category || "Daily Current Affairs",
              href: "/current-affairs/",
              haystack: norm(`${en} ${ca.title_ml ?? ""} ${ca.category ?? ""}`),
            });
          }
        }
        if (tbRes && tbRes.ok) {
          const tbJson = (await tbRes.json()) as {
            textbooks?: Array<{ textbook_id: string; board?: string; class_level: number; subject: { en?: string; ml?: string }; medium: string; indexed_pages: number }>;
          };
          for (const tb of tbJson.textbooks ?? []) {
            const bTag = tb.board === "ncert" ? "NCERT" : "SCERT";
            const title = `${bTag} Std ${tb.class_level} ${tb.subject.en ?? tb.textbook_id} (${tb.medium.toUpperCase()})`;
            built.push({
              kind: "SCERT",
              title,
              subtitle: `${tb.subject.ml ?? ""} · ${tb.indexed_pages} indexed pages`,
              href: `/library/?book=${encodeURIComponent(tb.textbook_id)}`,
              haystack: norm(`${title} ${tb.subject.ml ?? ""} ${tb.textbook_id}`),
            });
          }
        }
        setItems(built);
        setLoaded(true);
      } finally {
        setLoading(false);
      }
    })();
  }, [open, loaded, loading]);

  const results = useMemo(() => {
    const q = norm(query).trim();
    if (!q) return items.slice(0, 10);
    const toks = q.split(/\s+/).filter(Boolean);
    return items.filter((it) => toks.every((t) => it.haystack.includes(t))).slice(0, 16);
  }, [query, items]);

  return (
    <>
      <button
        type="button"
        class="btn search-trigger"
        onClick={() => setOpen(true)}
        aria-label="Search lessons, past papers, SCERT books, and tools (Ctrl+K)"
        title="Global Search (Ctrl+K)"
      >
        🔍 Search <kbd class="search-kbd">Ctrl+K</kbd>
      </button>

      {open && (
        <div
          class="search-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Global KPSC Self-Study Search"
          onClick={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <div class="search-modal">
            <div style="display:flex; gap:0.5rem; align-items:center; border-bottom:1px solid var(--border); padding-bottom:0.65rem;">
              <input
                ref={inputRef}
                type="search"
                value={query}
                onInput={(e) => setQuery((e.target as HTMLInputElement).value)}
                placeholder="Search Lessons, 150+ Papers, SCERT & NCERT Books, Mistake Vault (EN / മലയാളം)…"
                style="flex:1; min-width:0; font-size:0.98rem; padding:0.55rem 0.75rem;"
              />
              <button type="button" class="btn" style="flex-shrink:0;" onClick={() => setOpen(false)}>
                Esc
              </button>
            </div>

            <div style="max-height:60vh; overflow-y:auto; overflow-x:hidden; margin-top:0.65rem; display:grid; grid-template-columns:minmax(0, 1fr); gap:0.4rem;">
              {loading && (
                <p style="margin:0.5rem 0; color:var(--muted); font-size:0.88rem;">Indexing platform catalog…</p>
              )}
              {!loading && results.length === 0 && (
                <p style="margin:0.5rem 0; color:var(--muted); font-size:0.9rem;">
                  No instant matches for “{query}”. Try searching inside{" "}
                  <a href={`/library/?q=${encodeURIComponent(query)}`}>SCERT Textbook Reader →</a>
                </p>
              )}
              {results.map((hit, idx) => (
                <a
                  key={`${hit.href}-${idx}`}
                  href={hit.href}
                  class="search-hit-row"
                  onClick={() => setOpen(false)}
                >
                  <span
                    class={`badge ${
                      hit.kind === "Studio"
                        ? "badge-gold"
                        : hit.kind === "SCERT"
                          ? "badge-cite"
                          : hit.kind === "Paper"
                            ? "badge-ok"
                            : "badge-accent"
                    }`}
                  >
                    {hit.kind}
                  </span>
                  <div style="min-width:0; flex:1;">
                    <div style="font-weight:700; color:var(--text); font-size:0.92rem; overflow-wrap:anywhere;">{hit.title}</div>
                    <div style="font-size:0.82rem; color:var(--muted); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">
                      {hit.subtitle}
                    </div>
                  </div>
                  <span style="color:var(--accent); font-weight:700; flex-shrink:0;">→</span>
                </a>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
