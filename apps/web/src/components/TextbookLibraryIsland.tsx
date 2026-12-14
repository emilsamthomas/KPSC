import { useEffect, useMemo, useState } from "preact/hooks";

interface TextbookSummary {
  textbook_id: string;
  board: string;
  class_level: number;
  subject: { en?: string; ml?: string };
  part: string | null;
  medium: string;
  edition_year: number;
  total_pages: number;
  indexed_pages: number;
  linked_pyq_count?: number;
  gdrive_url: string | null;
}

interface LinkedPyq {
  question_id: string;
  paper_id: string;
  question_paper_code: string;
  year: number;
  qno: number;
  stem: { en?: string; ml?: string };
  options: {
    A: { en?: string; ml?: string };
    B: { en?: string; ml?: string };
    C: { en?: string; ml?: string };
    D: { en?: string; ml?: string };
  };
  final_answer: string;
  page_from: number;
  repeat_count?: number;
  explanation?: { en?: string; ml?: string };
}

interface TextbookPage {
  page_no: number;
  text_nfc: string;
}

interface TextbookChapter {
  chapter_no: number;
  title: { en?: string; ml?: string };
  page_start: number;
  page_end: number;
}

interface TextbookDetail {
  textbook_id: string;
  board: string;
  class_level: number;
  subject: { en?: string; ml?: string };
  part: string | null;
  medium: string;
  edition_year: number;
  total_pages: number;
  gdrive_url: string | null;
  chapters?: TextbookChapter[];
  chapter_pyqs?: Record<string, LinkedPyq[]>;
  pages: TextbookPage[];
}

const STOPWORDS = new Set([
  "the", "and", "for", "with", "that", "this", "from", "which", "what", "who", "was", "were",
  "are", "has", "have", "into", "about", "following", "correct", "statement", "statements",
  "kerala", "india", "indian", "not", "true", "false", "option", "question", "find",
]);

function extractTokens(q: string): string[] {
  return q
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOPWORDS.has(w))
    .slice(0, 14);
}

function splitParagraphs(text: string): string[] {
  const byBlank = text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (byBlank.length > 1) return byBlank;
  return text
    .split(/\n/)
    .map((p) => p.trim())
    .filter(Boolean);
}

function scoreParagraph(para: string, tokens: string[]): number {
  if (tokens.length === 0) return 0;
  const hay = para.normalize("NFC").toLowerCase();
  let score = 0;
  for (const tok of tokens) {
    if (hay.includes(tok)) {
      score += tok.length >= 5 ? 3 : 2;
    }
  }
  return score;
}

export default function TextbookLibraryIsland() {
  const [books, setBooks] = useState<TextbookSummary[]>([]);
  const [boardFilter, setBoardFilter] = useState<"all" | "scert_kerala" | "ncert">("all");
  const [bandFilter, setBandFilter] = useState<"all" | "5-7" | "8-10" | "11-12">("all");
  const [selectedBookId, setSelectedBookId] = useState<string>("");
  const [bookData, setBookData] = useState<TextbookDetail | null>(null);
  const [activePageNo, setActivePageNo] = useState<number>(1);
  const [highlightQuery, setHighlightQuery] = useState<string>("");
  const [fromLabel, setFromLabel] = useState<string>("");
  const [searchInput, setSearchInput] = useState<string>("");
  const [loadingBooks, setLoadingBooks] = useState(true);
  const [loadingBook, setLoadingBook] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [viewMode, setViewMode] = useState<"reader" | "capsule">("reader");
  const [capsuleAnswers, setCapsuleAnswers] = useState<Record<string, "A" | "B" | "C" | "D">>({});

  // Load index & read deep-link query params (?book=...&page=...&q=...&from=...)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const paramBook = params.get("book") ?? "";
    const paramPage = Number(params.get("page") ?? "0");
    const paramQ = params.get("q") ?? params.get("highlight") ?? "";
    const paramFrom = params.get("from") ?? "";

    if (paramQ) {
      setHighlightQuery(paramQ);
      setSearchInput(paramQ);
    }
    if (paramFrom) setFromLabel(paramFrom);

    void (async () => {
      try {
        setLoadError("");
        const res = await fetch("/data/textbooks/index.json");
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as { textbooks: TextbookSummary[] };
        const list = data.textbooks ?? [];
        setBooks(list);
        const initialBook =
          list.find((b) => b.textbook_id === paramBook)?.textbook_id ??
          list.find((b) => b.indexed_pages > 0)?.textbook_id ??
          list[0]?.textbook_id ??
          "";
        if (initialBook) {
          setSelectedBookId(initialBook);
          if (paramPage > 0) setActivePageNo(paramPage);
        }
      } catch (err) {
        setLoadError(err instanceof Error ? err.message : "Could not load textbook index.");
      } finally {
        setLoadingBooks(false);
      }
    })();
  }, []);

  // Load selected textbook shard
  useEffect(() => {
    if (!selectedBookId) return;
    setLoadingBook(true);
    setLoadError("");
    void (async () => {
      try {
        const res = await fetch(`/data/textbooks/${encodeURIComponent(selectedBookId)}.json`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const detail = (await res.json()) as TextbookDetail;
        setBookData(detail);
        if (detail.pages.length > 0) {
          setActivePageNo((prev) => {
            const exact = detail.pages.find((p) => p.page_no === prev);
            if (exact) return exact.page_no;
            // Nearest indexed page to requested page_no
            let best = detail.pages[0].page_no;
            let bestDiff = Math.abs(best - prev);
            for (const p of detail.pages) {
              const d = Math.abs(p.page_no - prev);
              if (d < bestDiff) {
                best = p.page_no;
                bestDiff = d;
              }
            }
            return best;
          });
        }
      } catch (err) {
        setLoadError(err instanceof Error ? err.message : "Failed to load textbook pages.");
        setBookData(null);
      } finally {
        setLoadingBook(false);
      }
    })();
  }, [selectedBookId]);

  const tokens = useMemo(() => extractTokens(highlightQuery), [highlightQuery]);

  const currentPageIndex = useMemo(() => {
    if (!bookData) return -1;
    return bookData.pages.findIndex((p) => p.page_no === activePageNo);
  }, [bookData, activePageNo]);

  const currentPage = currentPageIndex >= 0 && bookData ? bookData.pages[currentPageIndex] : null;

  const paragraphs = useMemo(() => {
    if (!currentPage) return [];
    const raw = splitParagraphs(currentPage.text_nfc);
    const scored = raw.map((text, idx) => ({
      idx,
      text,
      score: scoreParagraph(text, tokens),
    }));
    const maxScore = scored.reduce((m, s) => Math.max(m, s.score), 0);
    return scored.map((s) => ({
      ...s,
      isBestMatch: maxScore > 0 && s.score >= Math.max(2, maxScore * 0.75),
    }));
  }, [currentPage, tokens]);

  // Auto-scroll to highlighted passage when deep-linked
  useEffect(() => {
    if (!currentPage || tokens.length === 0) return;
    const timer = setTimeout(() => {
      const el = document.getElementById("cited-passage");
      if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 120);
    return () => clearTimeout(timer);
  }, [currentPage, tokens]);

  const searchHits = useMemo(() => {
    if (!bookData || tokens.length === 0) return [];
    return bookData.pages
      .map((p) => ({
        page_no: p.page_no,
        score: scoreParagraph(p.text_nfc, tokens),
        snippet: p.text_nfc.slice(0, 180),
      }))
      .filter((h) => h.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 8);
  }, [bookData, tokens]);

  const activeChapter = useMemo(() => {
    if (!bookData?.chapters || bookData.chapters.length === 0) return null;
    return (
      bookData.chapters.find((c) => activePageNo >= c.page_start && activePageNo <= c.page_end) ??
      bookData.chapters[0]
    );
  }, [bookData, activePageNo]);

  const activeChapterPyqs = useMemo(() => {
    if (!bookData?.chapter_pyqs || !activeChapter) return [];
    return bookData.chapter_pyqs[String(activeChapter.chapter_no)] ?? [];
  }, [bookData, activeChapter]);

  const capsuleBullets = useMemo(() => {
    if (!bookData || !activeChapter) return [];
    const chPages = bookData.pages.filter(
      (p) => p.page_no >= activeChapter.page_start && p.page_no <= activeChapter.page_end,
    );
    const out: Array<{ page_no: number; text: string }> = [];
    const seen = new Set<string>();
    for (const pg of chPages) {
      for (const rawLine of pg.text_nfc.split(/\n+/)) {
        const line = rawLine.replace(/\s+/g, " ").trim();
        if (line.length < 48 || line.length > 220) continue;
        if (/^(chapter|unit|activity|let us|fig\.|table|questions?|assessment|extended)/i.test(line)) continue;
        if (!/[a-zA-Z\u0D00-\u0D7F]{4,}/.test(line)) continue;
        const key = line.slice(0, 45).toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({ page_no: pg.page_no, text: line });
        if (out.length >= 8) return out;
      }
    }
    return out;
  }, [bookData, activeChapter]);

  const capsuleStats = useMemo(() => {
    let right = 0;
    let wrong = 0;
    for (const q of activeChapterPyqs) {
      const picked = capsuleAnswers[q.question_id];
      if (!picked) continue;
      if (picked === q.final_answer) right++;
      else wrong++;
    }
    const net = Number((right - wrong / 3).toFixed(2));
    return { attempted: right + wrong, right, wrong, net };
  }, [activeChapterPyqs, capsuleAnswers]);

  const filteredBooks = useMemo(() => {
    return books.filter((b) => {
      if (boardFilter !== "all" && b.board !== boardFilter) return false;
      if (bandFilter === "5-7" && !(b.class_level >= 5 && b.class_level <= 7)) return false;
      if (bandFilter === "8-10" && !(b.class_level >= 8 && b.class_level <= 10)) return false;
      if (bandFilter === "11-12" && !(b.class_level >= 11 && b.class_level <= 12)) return false;
      return true;
    });
  }, [books, boardFilter, bandFilter]);

  function onSearchSubmit(e: Event) {
    e.preventDefault();
    const q = searchInput.trim();
    setHighlightQuery(q);
    if (bookData && q) {
      const toks = extractTokens(q);
      let bestPage = activePageNo;
      let bestScore = 0;
      for (const p of bookData.pages) {
        const s = scoreParagraph(p.text_nfc, toks);
        if (s > bestScore) {
          bestScore = s;
          bestPage = p.page_no;
        }
      }
      if (bestScore > 0) setActivePageNo(bestPage);
    }
  }

  if (loadingBooks) {
    return (
      <section class="card">
        <p style="margin:0; color:var(--muted);">Loading SCERT textbook index...</p>
      </section>
    );
  }

  function applyFilters(nextBoard: "all" | "scert_kerala" | "ncert", nextBand: "all" | "5-7" | "8-10" | "11-12") {
    setBoardFilter(nextBoard);
    setBandFilter(nextBand);
    const nextList = books.filter((b) => {
      if (nextBoard !== "all" && b.board !== nextBoard) return false;
      if (nextBand === "5-7" && !(b.class_level >= 5 && b.class_level <= 7)) return false;
      if (nextBand === "8-10" && !(b.class_level >= 8 && b.class_level <= 10)) return false;
      if (nextBand === "11-12" && !(b.class_level >= 11 && b.class_level <= 12)) return false;
      return true;
    });
    if (nextList.length > 0 && !nextList.some((b) => b.textbook_id === selectedBookId)) {
      setSelectedBookId(nextList[0].textbook_id);
      setActivePageNo(1);
    }
  }

  return (
    <section>
      <div class="card">
        <div style="display:flex; flex-wrap:wrap; gap:0.55rem; align-items:center; margin-bottom:0.7rem; padding-bottom:0.6rem; border-bottom:1px solid var(--border);">
          <div style="display:flex; flex-wrap:wrap; gap:0.35rem; align-items:center;">
            <span style="font-size:0.84rem; color:var(--muted); font-weight:600;">Board:</span>
            {([
              ["all", "All Boards"],
              ["scert_kerala", "SCERT Kerala"],
              ["ncert", "NCERT (Std 6–12)"],
            ] as const).map(([val, lbl]) => (
              <button
                type="button"
                key={val}
                class={`btn ${boardFilter === val ? "btn-primary" : ""}`}
                style="padding:0.25rem 0.65rem; font-size:0.82rem;"
                onClick={() => applyFilters(val, bandFilter)}
              >
                {lbl}
              </button>
            ))}
          </div>
          <div style="display:flex; flex-wrap:wrap; gap:0.35rem; align-items:center; margin-left:auto;">
            <span style="font-size:0.84rem; color:var(--muted); font-weight:600;">Class:</span>
            {([
              ["all", "All Classes"],
              ["5-7", "Std 5–7"],
              ["8-10", "Std 8–10"],
              ["11-12", "+1 / +2"],
            ] as const).map(([val, lbl]) => (
              <button
                type="button"
                key={val}
                class={`btn ${bandFilter === val ? "btn-primary" : ""}`}
                style="padding:0.25rem 0.65rem; font-size:0.82rem;"
                onClick={() => applyFilters(boardFilter, val)}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>

        <div class="controls" style="align-items:flex-end;">
          <label style="flex:1; min-width:250px; font-weight:600; font-size:0.9rem;">
            Select Textbook ({filteredBooks.length} of {books.length} Books)
            <select
              value={selectedBookId}
              onChange={(e) => {
                setSelectedBookId((e.target as HTMLSelectElement).value);
                setActivePageNo(1);
              }}
              style="display:block; width:100%; margin-top:0.25rem;"
            >
              {filteredBooks.map((b) => {
                const tag = b.board === "ncert" ? "NCERT" : "SCERT";
                return (
                  <option key={b.textbook_id} value={b.textbook_id}>
                    [{tag}] Std {b.class_level} · {b.subject.en ?? b.subject.ml} ({b.medium.toUpperCase()}) — {b.indexed_pages}p{b.linked_pyq_count ? ` · ${b.linked_pyq_count} PYQs` : ""}
                  </option>
                );
              })}
            </select>
          </label>

          <form onSubmit={onSearchSubmit} style="display:flex; gap:0.45rem; flex:1; min-width:250px;">
            <input
              type="search"
              value={searchInput}
              onInput={(e) => setSearchInput((e.target as HTMLInputElement).value)}
              placeholder="Highlight / search phrase in book (EN / മലയാളം)..."
              style="flex:1;"
            />
            <button type="submit" class="btn btn-primary">Find &amp; Highlight</button>
          </form>
        </div>

        {fromLabel && (
          <div class="citation-bar" style="margin-bottom:0.5rem;">
            <div class="citation-bar-title">
              <span>Opened from Citation: {fromLabel}</span>
              <span class="badge badge-gold">Auto-Highlighted Passage Below</span>
            </div>
            {highlightQuery && (
              <div style="font-size:0.88rem; color:var(--text);">
                <strong>Question / Fact Reference:</strong> {highlightQuery}
              </div>
            )}
          </div>
        )}

        {bookData?.chapters && bookData.chapters.length > 1 && (
          <div style="display:flex; flex-wrap:wrap; gap:0.35rem; align-items:center; margin-top:0.55rem; padding-top:0.5rem; border-top:1px solid var(--border);">
            <span style="font-size:0.84rem; color:var(--muted); font-weight:600;">Chapters:</span>
            {bookData.chapters.map((ch) => {
              const isActive = activePageNo >= ch.page_start && activePageNo <= ch.page_end;
              const chTitle = ch.title.en && ch.title.ml && ch.title.en !== ch.title.ml
                ? `${ch.title.en} / ${ch.title.ml}`
                : (ch.title.ml ?? ch.title.en ?? `Ch.${ch.chapter_no}`);
              const chPyqCnt = bookData.chapter_pyqs?.[String(ch.chapter_no)]?.length ?? 0;
              return (
                <button
                  type="button"
                  key={ch.chapter_no}
                  class={`btn ${isActive ? "btn-primary" : ""}`}
                  style="padding:0.22rem 0.6rem; font-size:0.8rem;"
                  onClick={() => setActivePageNo(ch.page_start)}
                >
                  Ch.{ch.chapter_no}: {chTitle} (p.{ch.page_start}–{ch.page_end})
                  {chPyqCnt > 0 && (
                    <span class="badge badge-gold" style="font-size:0.72rem; margin-left:0.2rem;">🎯 {chPyqCnt} PYQs</span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {searchHits.length > 0 && (
          <div style="display:flex; flex-wrap:wrap; gap:0.35rem; align-items:center; margin-top:0.4rem;">
            <span style="font-size:0.84rem; color:var(--muted); font-weight:600;">Matching pages in this book:</span>
            {searchHits.map((h) => (
              <button
                type="button"
                key={h.page_no}
                class={`btn ${h.page_no === activePageNo ? "btn-primary" : ""}`}
                style="padding:0.2rem 0.55rem; font-size:0.82rem;"
                onClick={() => setActivePageNo(h.page_no)}
              >
                Page {h.page_no}
              </button>
            ))}
          </div>
        )}
      </div>

      {!loadingBook && bookData && (
        <div class="card" style="padding:0.65rem 0.9rem; margin-bottom:0.85rem; display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:0.5rem;">
          <div style="display:flex; flex-wrap:wrap; gap:0.4rem;">
            <button
              type="button"
              class={`btn ${viewMode === "reader" ? "btn-primary" : ""}`}
              style="padding:0.32rem 0.72rem; font-size:0.85rem;"
              onClick={() => setViewMode("reader")}
            >
              📖 Page Reader (Highlighted)
            </button>
            <button
              type="button"
              class={`btn ${viewMode === "capsule" ? "btn-primary" : ""}`}
              style="padding:0.32rem 0.72rem; font-size:0.85rem;"
              onClick={() => setViewMode("capsule")}
            >
              🎯 Chapter Capsule ({activeChapterPyqs.length} Linked PYQs)
            </button>
          </div>
          {activeChapter && (
            <span style="font-size:0.83rem; color:var(--muted);">
              Active: <strong>Ch.{activeChapter.chapter_no} — {activeChapter.title.en ?? activeChapter.title.ml}</strong> (p.{activeChapter.page_start}–{activeChapter.page_end})
            </span>
          )}
        </div>
      )}

      {loadError ? (
        <div class="card" style="background:var(--err-bg); color:var(--err-text); border-color:var(--err-border);">
          <p style="margin:0;">Unable to load textbook data ({loadError}). Check your connection and try another book.</p>
        </div>
      ) : loadingBook ? (
        <div class="card"><p style="margin:0; color:var(--muted);">Loading textbook pages...</p></div>
      ) : !bookData || !currentPage ? (
        <div class="card">
          <p style="margin:0; color:var(--muted);">
            This textbook does not have OCR text indexed yet.{" "}
            {bookData?.gdrive_url && (
              <a href={bookData.gdrive_url} target="_blank" rel="noopener noreferrer">Open Official PDF ↗</a>
            )}
          </p>
        </div>
      ) : viewMode === "capsule" ? (
        <section>
          <div class="card">
            <h2 style="margin-top:0;">
              Chapter {activeChapter?.chapter_no}: {activeChapter?.title.en ?? activeChapter?.title.ml}
              {activeChapter?.title.ml && activeChapter.title.ml !== activeChapter.title.en && (
                <span lang="ml" style="display:block; font-size:0.95rem; color:var(--accent-dark); margin-top:0.2rem;">
                  {activeChapter.title.ml}
                </span>
              )}
            </h2>
            {capsuleBullets.length > 0 && (
              <div style="background:var(--surface-subtle); border:1px solid var(--border); border-radius:8px; padding:0.75rem 0.95rem; margin-bottom:0.8rem;">
                <strong style="font-size:0.88rem; color:var(--accent-dark);">Key Concept Bullets from Indexed Pages:</strong>
                <ul style="margin:0.4rem 0 0; padding-left:1.15rem;">
                  {capsuleBullets.map((b, i) => (
                    <li key={i} style="margin-bottom:0.35rem; font-size:0.9rem;">
                      <span>{b.text}</span>{" "}
                      <button
                        type="button"
                        class="badge badge-cite"
                        style="cursor:pointer; border:none;"
                        onClick={() => {
                          setActivePageNo(b.page_no);
                          setHighlightQuery(b.text.slice(0, 60));
                          setViewMode("reader");
                        }}
                      >
                        p.{b.page_no} →
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:0.45rem;">
              <h3 style="margin:0;">Asked in KPSC from This Chapter ({activeChapterPyqs.length} PYQs)</h3>
              {capsuleStats.attempted > 0 && (
                <span class="badge badge-ok">
                  +1 / −1/3 Net Score: {capsuleStats.net} ({capsuleStats.right} ✓ / {capsuleStats.wrong} ✕)
                </span>
              )}
            </div>
          </div>

          {activeChapterPyqs.length === 0 ? (
            <div class="card">
              <p style="margin:0 0 0.65rem; color:var(--muted);">
                No direct KPSC past paper proofs mapped to Chapter {activeChapter?.chapter_no} yet. Use the Page Reader to study all {bookData.total_pages} pages or sharpen exam speed in Statement Drills.
              </p>
              <div class="controls" style="margin-bottom:0;">
                <button type="button" class="btn btn-primary" onClick={() => setViewMode("reader")}>
                  📖 Switch to Page Reader
                </button>
                <a class="btn" href="/drills/">🎯 Open Statement Drills →</a>
              </div>
            </div>
          ) : (
            activeChapterPyqs.map((pq) => {
              const picked = capsuleAnswers[pq.question_id];
              const stemTxt = pq.stem.ml ?? pq.stem.en ?? "";
              return (
                <article class="card" key={pq.question_id}>
                  <div style="display:flex; flex-wrap:wrap; gap:0.35rem; margin-bottom:0.4rem;">
                    <span class="badge badge-cite">{pq.question_paper_code} ({pq.year}) Q.{pq.qno}</span>
                    <span class="badge badge-gold">Proof p.{pq.page_from}</span>
                    {pq.repeat_count && pq.repeat_count >= 2 && (
                      <span class="badge badge-accent">🔥 Repeated {pq.repeat_count}x</span>
                    )}
                  </div>
                  <p style="margin:0 0 0.55rem; font-weight:600;">{pq.stem.en ?? pq.stem.ml}</p>
                  {pq.stem.ml && pq.stem.ml !== pq.stem.en && (
                    <p lang="ml" style="margin:0 0 0.6rem; color:var(--muted); font-size:0.93rem;">{pq.stem.ml}</p>
                  )}
                  <div class="controls" style="flex-direction:column; align-items:stretch; margin-bottom:0.55rem;">
                    {(["A", "B", "C", "D"] as const).map((opt) => {
                      const val = pq.options[opt];
                      const isSel = picked === opt;
                      const isAns = pq.final_answer === opt;
                      let bg = "var(--surface)";
                      let brd = "1px solid var(--border-subtle)";
                      if (picked) {
                        if (isAns) {
                          bg = "var(--ok-bg)";
                          brd = "1px solid var(--ok-border)";
                        } else if (isSel) {
                          bg = "var(--err-bg)";
                          brd = "1px solid var(--err-border)";
                        }
                      }
                      return (
                        <button
                          type="button"
                          key={opt}
                          class="btn"
                          style={`text-align:left; background:${bg}; border:${brd};`}
                          onClick={() => setCapsuleAnswers((prev) => ({ ...prev, [pq.question_id]: opt }))}
                        >
                          <strong>({opt})</strong> <span>{val.ml ?? val.en ?? ""}</span>
                        </button>
                      );
                    })}
                  </div>
                  {picked && pq.explanation && (pq.explanation.en || pq.explanation.ml) && (
                    <div style="background:var(--surface-subtle); border-left:3px solid var(--accent); padding:0.5rem 0.75rem; border-radius:6px; font-size:0.86rem; margin-bottom:0.5rem;">
                      {pq.explanation.en && <div>{pq.explanation.en}</div>}
                      {pq.explanation.ml && pq.explanation.ml !== pq.explanation.en && (
                        <div lang="ml" style="color:var(--muted); margin-top:0.2rem;">{pq.explanation.ml}</div>
                      )}
                    </div>
                  )}
                  <div style="display:flex; flex-wrap:wrap; gap:0.4rem;">
                    <button
                      type="button"
                      class="btn btn-primary"
                      style="font-size:0.82rem; padding:0.28rem 0.65rem;"
                      onClick={() => {
                        setActivePageNo(pq.page_from);
                        setHighlightQuery(stemTxt.slice(0, 120));
                        setSearchInput(stemTxt.slice(0, 120));
                        setViewMode("reader");
                      }}
                    >
                      📖 Jump to Proof Page p.{pq.page_from}
                    </button>
                    <a href={`/papers/${pq.paper_id}/`} class="btn" style="font-size:0.82rem; padding:0.28rem 0.65rem;">
                      Open Paper →
                    </a>
                  </div>
                </article>
              );
            })
          )}
        </section>
      ) : (
        <article class="card">
          <div style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:0.5rem; padding-bottom:0.75rem; border-bottom:1px solid var(--border); margin-bottom:0.9rem;">
            <div>
              <div style="display:flex; flex-wrap:wrap; gap:0.35rem; margin-bottom:0.25rem;">
                <span class="badge badge-cite">{bookData.board === "ncert" ? "NCERT" : "SCERT Kerala"}</span>
                <span class="badge">{bookData.textbook_id}</span>
                <span class="badge badge-accent">Std {bookData.class_level} · {bookData.medium.toUpperCase()}</span>
                <span class="badge badge-gold">Page {currentPage.page_no} of {bookData.total_pages}</span>
              </div>
              <h2 style="margin:0; font-size:1.1rem;">
                {bookData.subject.en ?? bookData.subject.ml} {bookData.part ? `(${bookData.part})` : ""} — Page {currentPage.page_no}
              </h2>
            </div>

            <div style="display:flex; flex-wrap:wrap; gap:0.4rem; align-items:center;">
              <button
                type="button"
                class="btn"
                disabled={currentPageIndex <= 0}
                onClick={() => {
                  if (currentPageIndex > 0) setActivePageNo(bookData.pages[currentPageIndex - 1].page_no);
                }}
              >
                ← Prev Page
              </button>
              <select
                aria-label="Jump to indexed page"
                value={currentPage.page_no}
                onChange={(e) => setActivePageNo(Number((e.target as HTMLSelectElement).value))}
              >
                {bookData.pages.map((p) => (
                  <option key={p.page_no} value={p.page_no}>Page {p.page_no}</option>
                ))}
              </select>
              <button
                type="button"
                class="btn"
                disabled={currentPageIndex >= bookData.pages.length - 1}
                onClick={() => {
                  if (currentPageIndex < bookData.pages.length - 1) {
                    setActivePageNo(bookData.pages[currentPageIndex + 1].page_no);
                  }
                }}
              >
                Next Page →
              </button>
              {bookData.gdrive_url && (
                <a class="btn" href={bookData.gdrive_url} target="_blank" rel="noopener noreferrer">
                  Official PDF ↗
                </a>
              )}
            </div>
          </div>

          <div
            lang={bookData.medium === "ml" ? "ml" : "en"}
            style="background:var(--surface-subtle); border:1px solid var(--border); border-radius:8px; padding:1.1rem 1.25rem; line-height:1.85; font-size:1.02rem;"
          >
            {(() => {
              let anchorAssigned = false;
              return paragraphs.map((p) => {
                if (p.isBestMatch) {
                  const idAttr = !anchorAssigned ? "cited-passage" : undefined;
                  anchorAssigned = true;
                  return (
                    <p key={p.idx} id={idAttr} style="margin:0 0 0.85rem;">
                      <mark
                        style="background:#fef08a; color:#0f172a; padding:0.2rem 0.4rem; border-radius:5px; border-left:4px solid #ca8a04; display:inline-block; font-weight:600;"
                      >
                        {p.text}
                      </mark>
                    </p>
                  );
                }
                return (
                  <p key={p.idx} style="margin:0 0 0.75rem; color:var(--text);">
                    {p.text}
                  </p>
                );
              });
            })()}
          </div>
        </article>
      )}
    </section>
  );
}
