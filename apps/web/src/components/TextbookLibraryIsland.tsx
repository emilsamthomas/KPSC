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
  page_numbers: number[];
  gdrive_url: string | null;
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
        const res = await fetch("/data/textbooks/index.json");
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
      } finally {
        setLoadingBooks(false);
      }
    })();
  }, []);

  // Load selected textbook shard
  useEffect(() => {
    if (!selectedBookId) return;
    setLoadingBook(true);
    void (async () => {
      try {
        const res = await fetch(`/data/textbooks/${encodeURIComponent(selectedBookId)}.json`);
        if (!res.ok) return;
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

  const filteredBooks = useMemo(() => {
    return books.filter((b) => {
      if (boardFilter !== "all" && b.board !== boardFilter) return false;
      if (bandFilter === "5-7" && !(b.class_level >= 5 && b.class_level <= 7)) return false;
      if (bandFilter === "8-10" && !(b.class_level >= 8 && b.class_level <= 10)) return false;
      if (bandFilter === "11-12" && !(b.class_level >= 11 && b.class_level <= 12)) return false;
      return true;
    });
  }, [books, boardFilter, bandFilter]);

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
                    [{tag}] Std {b.class_level} · {b.subject.en ?? b.subject.ml} ({b.medium.toUpperCase()}) — {b.indexed_pages} indexed pages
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
              return (
                <button
                  type="button"
                  key={ch.chapter_no}
                  class={`btn ${isActive ? "btn-primary" : ""}`}
                  style="padding:0.22rem 0.6rem; font-size:0.8rem;"
                  onClick={() => setActivePageNo(ch.page_start)}
                >
                  Ch.{ch.chapter_no}: {chTitle} (p.{ch.page_start}–{ch.page_end})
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

      {loadingBook ? (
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
            style="background:#fffdf7; border:1px solid #e2e8f0; border-radius:8px; padding:1.1rem 1.25rem; line-height:1.85; font-size:1.02rem;"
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
                  <p key={p.idx} style="margin:0 0 0.75rem; color:#1e293b;">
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
