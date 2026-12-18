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
    title: "Timed KPSC Mock Tests (100 Q · 75 min)",
    subtitle: "Official tier-1 pattern mocks with +1 / −1/3 negative marking & cutoff verdict",
    href: "/mocks/",
    haystack: "mock test timed ldc lgs cpo veo si omr 100 questions മോക്ക് ടെസ്റ്റ്",
  },
  {
    kind: "Studio",
    title: "SM-2 Spaced Repetition Flashcards",
    subtitle: "600+ active-recall flashcards with scientific SuperMemo-2 scheduling",
    href: "/flashcards/",
    haystack: "flashcards sm2 spaced repetition active recall memory ഫ്ലാഷ്കാർഡ്",
  },
  {
    kind: "Studio",
    title: "All 56 KPSC Study Lessons",
    subtitle: "5-Line Must Know, Key Facts, Mnemonics, SCERT citations & practice MCQs",
    href: "/lessons/",
    haystack: "lessons notes modules syllabus kerala renaissance constitution history science പാഠങ്ങൾ",
  },
  {
    kind: "Studio",
    title: "SCERT & NCERT Textbook Reader",
    subtitle: "Full-text search across SCERT Kerala & NCERT pages (Malayalam + English)",
    href: "/library/",
    haystack: "textbook library scert ncert std 5 6 7 8 9 10 plus one two reader പാഠപുസ്തകം",
  },
  {
    kind: "Studio",
    title: "Past KPSC Question Papers (2016–2026)",
    subtitle: "Official question archive with Provisional vs Final Answer Key diff & explanations",
    href: "/papers/",
    haystack: "past papers previous question paper archive final key diff ചോദ്യപേപ്പർ",
  },
  {
    kind: "Studio",
    title: "Topic-Wise Practice Bank (2,400+ MCQs)",
    subtitle: "Filter by module, difficulty, or PYQ repeat year with +1 / −1/3 scoring",
    href: "/practice/",
    haystack: "topic practice mcq bank drill questions പരിശീലനം",
  },
  {
    kind: "Studio",
    title: "Current Affairs 2026 Hub (Daily + Static)",
    subtitle: "Daily PIB/Akashvani India & Kerala news bulletins + curated 2026 KPSC topics",
    href: "/current-affairs/",
    haystack: "current affairs 2026 news pib akashvani awards budget ആനുകാലികം",
  },
  {
    kind: "Studio",
    title: "KPSC Exam & Application Calendar (.ics)",
    subtitle: "Notification last dates, confirmation windows, exam dates & Google Calendar export",
    href: "/calendar/",
    haystack: "exam calendar schedule last date confirmation ics notification കലണ്ടർ",
  },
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
    title: "Install KPSC Self-Study App (PWA & Android APK)",
    subtitle: "Install free Android APK or desktop PWA & check offline readiness cache",
    href: "/app/",
    haystack: "install app pwa android ios home screen offline cache icon apk update",
  },
  {
    kind: "Studio",
    title: "Today's Adaptive Mission & Study Planner",
    subtitle: "Error-driven daily queue, 70% readiness score, auto review cards & optional cloud sync",
    href: "/planner/",
    haystack: "planner today mission readiness error log backup cloud sync",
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
  const [loadError, setLoadError] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const win = window as unknown as { __kpscSearchPending?: boolean };
    if (win.__kpscSearchPending) {
      win.__kpscSearchPending = false;
      setOpen(true);
    }

    function onOpenEvent() {
      win.__kpscSearchPending = false;
      setOpen(true);
    }

    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((v) => !v);
      } else if (e.key === "Escape") {
        setOpen(false);
      }
    }

    window.addEventListener("kpsc:open-search", onOpenEvent);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("kpsc:open-search", onOpenEvent);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  async function loadSearchCatalog(): Promise<void> {
    if (loaded || loading) return;
    setLoading(true);
    setLoadError("");
    try {
      const [shellRes, tbRes] = await Promise.all([
        fetch("/data/index-shell.json"),
        fetch("/data/textbooks/index.json").catch(() => null),
      ]);
      if (!shellRes.ok) {
        setLoadError(`Could not load full catalog (HTTP ${shellRes.status}). Showing studio shortcuts.`);
        return;
      }
      const built: SearchHit[] = STATIC_STUDIO_HITS.map((h) => ({ ...h }));
      const shell = (await shellRes.json()) as {
        lessons?: Array<{ lesson_id: string; module_id: string; topic_id: string; title: { en?: string; ml?: string } }>;
        papers?: Array<{ paper_id: string; year: number; question_paper_code: string; exam_ids: string[] }>;
        coverage?: { exams?: Array<{ exam_id: string; level: string; title: { en?: string; ml?: string } }> };
        current_affairs?: { daily?: { items?: Array<{ title_en?: string; title_ml?: string; category?: string }> } };
      };
      const liveLessonCount = shell.lessons?.length ?? 0;
      const livePaperCount = shell.papers?.length ?? 0;
      if (liveLessonCount > 0) {
        const lh = built.find((h) => h.href === "/lessons/");
        if (lh) lh.title = `All ${liveLessonCount} KPSC Study Lessons`;
      }
      if (livePaperCount > 0) {
        const ph = built.find((h) => h.href === "/papers/");
        const yrs = (shell.papers ?? []).map((p) => p.year).filter((y) => Number.isFinite(y));
        const span = yrs.length > 0 ? `${Math.min(...yrs)}–${Math.max(...yrs)}` : "2016–2026";
        if (ph) ph.title = `Past KPSC Question Papers (${livePaperCount} Papers · ${span})`;
      }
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
      if (tbRes && tbRes.ok) {
        const tbJson = (await tbRes.json()) as {
          total?: number;
          indexed_pages?: number;
          textbooks?: Array<{ textbook_id: string; board?: string; class_level: number | string; subject: { en?: string; ml?: string }; medium: string; indexed_pages: number }>;
        };
        const tbTotal = tbJson.total ?? tbJson.textbooks?.length ?? 0;
        const tbPages = tbJson.indexed_pages ?? 0;
        if (tbTotal > 0) {
          const libHit = built.find((h) => h.href === "/library/");
          if (libHit) {
            libHit.title = `SCERT & NCERT Textbook Reader (${tbTotal} Books)`;
            if (tbPages > 0) {
              libHit.subtitle = `Cross-book search across ${tbPages.toLocaleString()} SCERT Kerala & NCERT pages (Malayalam + English)`;
            }
          }
        }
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
    } catch {
      setLoadError("Offline or network error loading full catalog. Showing cached studio shortcuts.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!open) return;
    setTimeout(() => inputRef.current?.focus(), 40);
    if (!loaded && !loading) {
      void loadSearchCatalog();
    }
  }, [open, loaded, loading]);

  const results = useMemo(() => {
    const q = norm(query).trim();
    if (!q) return items.slice(0, 12);
    const toks = q.split(/\s+/).filter(Boolean);
    return items.filter((it) => toks.every((t) => it.haystack.includes(t))).slice(0, 16);
  }, [query, items]);

  if (!open) return null;

  return (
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
          {loadError && (
            <div style="display:flex; justify-content:space-between; align-items:center; gap:0.5rem; padding:0.45rem 0.6rem; border-radius:8px; background:var(--warn-bg); color:var(--warn-text); font-size:0.82rem;">
              <span>{loadError}</span>
              <button type="button" class="btn" style="padding:0.2rem 0.5rem; min-height:auto;" onClick={() => void loadSearchCatalog()}>
                Retry
              </button>
            </div>
          )}
          {!loading && results.length === 0 && (
            <p
              data-search-empty="true"
              style="margin:0.5rem 0; color:var(--muted); font-size:0.9rem; overflow-wrap:anywhere; word-break:break-word;"
            >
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
  );
}
