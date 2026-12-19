import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import {
  loadQuestionLang,
  resolveQuestionText,
  saveQuestionLang,
  type QuestionLangMode,
} from "../lib/questionLang.ts";
import { recordQuestionAttempt } from "../lib/studyEngine.ts";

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

interface ChapterSearchEntry {
  tb: string;
  n: number;
  p: number;
  e: number;
  en: string;
  ml?: string;
  k: string;
}

interface CrossBookChapterHit {
  tb: string;
  bookLabel: string;
  board: string;
  class_level: number;
  medium: string;
  chapter_no: number;
  page_start: number;
  page_end: number;
  title_en: string;
  title_ml?: string;
  score: number;
}

interface DeepScanPageHit {
  tb: string;
  bookLabel: string;
  page_no: number;
  score: number;
  snippet: string;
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

function formatBookShortLabel(b: TextbookSummary): string {
  const tag = b.board === "ncert" ? "NCERT" : "SCERT";
  return `${tag} Std ${b.class_level} · ${b.subject.en ?? b.subject.ml} (${b.medium.toUpperCase()})`;
}

function rankCrossBookChapters(
  rawQuery: string,
  entries: ChapterSearchEntry[],
  bookMap: Map<string, TextbookSummary>,
  allowedBookIds?: Set<string>,
): CrossBookChapterHit[] {
  const qNorm = rawQuery.normalize("NFC").trim().toLowerCase();
  if (!qNorm) return [];
  const rawTokens = qNorm
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 2)
    .slice(0, 12);
  if (rawTokens.length === 0) return [];
  const contentTokens = extractTokens(qNorm);
  const queryTokens = contentTokens.length > 0 ? contentTokens : rawTokens;
  const queryHasMl = /[\u0D00-\u0D7F]/.test(qNorm);

  const hits: CrossBookChapterHit[] = [];
  for (const ch of entries) {
    if (allowedBookIds && !allowedBookIds.has(ch.tb)) continue;
    const book = bookMap.get(ch.tb);
    if (!book) continue;
    const titleHay = `${ch.en} ${ch.ml ?? ""}`.normalize("NFC").toLowerCase();
    const bookHay = `${book.subject.en ?? ""} ${book.subject.ml ?? ""} ${book.textbook_id}`.normalize("NFC").toLowerCase();
    const keyHay = ch.k;

    let score = 0;
    let matchedToks = 0;
    if (titleHay.includes(qNorm)) score += 12;
    else if (bookHay.includes(qNorm)) score += 6;

    for (const tok of queryTokens) {
      let tokHit = false;
      if (titleHay.includes(tok)) {
        score += 6;
        tokHit = true;
      }
      if (bookHay.includes(tok)) {
        score += 3;
        tokHit = true;
      }
      if (keyHay.includes(tok)) {
        score += tok.length >= 5 ? 4 : 2;
        tokHit = true;
      }
      if (tokHit) matchedToks++;
    }

    if (score === 0) continue;
    if (matchedToks === queryTokens.length) score += 8;
    if (queryHasMl && book.medium === "ml") score += 2;
    if (!queryHasMl && book.medium === "en") score += 1;

    hits.push({
      tb: ch.tb,
      bookLabel: formatBookShortLabel(book),
      board: book.board,
      class_level: book.class_level,
      medium: book.medium,
      chapter_no: ch.n,
      page_start: ch.p,
      page_end: ch.e,
      title_en: ch.en,
      title_ml: ch.ml,
      score,
    });
  }

  return hits
    .sort((a, b) => b.score - a.score || a.class_level - b.class_level || a.chapter_no - b.chapter_no)
    .slice(0, 12);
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
  const [questionLang, setQuestionLang] = useState<QuestionLangMode>("ml");
  const [capsuleAnswers, setCapsuleAnswers] = useState<Record<string, "A" | "B" | "C" | "D">>({});

  function changeQuestionLang(next: QuestionLangMode) {
    setQuestionLang(next);
    saveQuestionLang(next);
  }

  // Offline cross-book chapter index + progressive deep-scan state (Proposal 4A)
  const [chapterIndex, setChapterIndex] = useState<ChapterSearchEntry[]>([]);
  const [loadingCrossBook, setLoadingCrossBook] = useState(false);
  const [crossBookQuery, setCrossBookQuery] = useState<string>("");
  const [deepScanning, setDeepScanning] = useState(false);
  const [deepScanHits, setDeepScanHits] = useState<DeepScanPageHit[]>([]);
  const [deepScanDone, setDeepScanDone] = useState(false);

  const chapterIndexPromiseRef = useRef<Promise<ChapterSearchEntry[]> | null>(null);
  const bookShardCacheRef = useRef<Map<string, TextbookDetail>>(new Map());
  const pendingBestPageRef = useRef<{
    query: string;
    pageStart?: number;
    pageEnd?: number;
  } | null>(null);

  function ensureChapterIndex(): Promise<ChapterSearchEntry[]> {
    if (chapterIndex.length > 0) return Promise.resolve(chapterIndex);
    if (!chapterIndexPromiseRef.current) {
      setLoadingCrossBook(true);
      chapterIndexPromiseRef.current = fetch("/data/textbooks/search-index.json")
        .then((r) => (r.ok ? r.json() : { chapters: [] }))
        .then((json: { chapters?: ChapterSearchEntry[] }) => {
          const list = Array.isArray(json.chapters) ? json.chapters : [];
          setChapterIndex(list);
          return list;
        })
        .catch(() => [])
        .finally(() => {
          setLoadingCrossBook(false);
        });
    }
    return chapterIndexPromiseRef.current;
  }

  async function fetchBookShard(bookId: string): Promise<TextbookDetail | null> {
    const cached = bookShardCacheRef.current.get(bookId);
    if (cached) return cached;
    const res = await fetch(`/data/textbooks/${encodeURIComponent(bookId)}.json`);
    if (!res.ok) return null;
    const detail = (await res.json()) as TextbookDetail;
    bookShardCacheRef.current.set(bookId, detail);
    return detail;
  }

  function findBestMatchingPage(
    detail: TextbookDetail,
    query: string,
    pageStart?: number,
    pageEnd?: number,
  ): number | null {
    const toks = extractTokens(query);
    const fallbackToks =
      toks.length > 0
        ? toks
        : query
            .normalize("NFC")
            .toLowerCase()
            .replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ")
            .split(/\s+/)
            .filter((w) => w.length >= 2);
    if (fallbackToks.length === 0) return null;

    const scanRange = (pages: TextbookPage[]) => {
      let bestPage: number | null = null;
      let bestScore = 0;
      for (const p of pages) {
        const s = scoreParagraph(p.text_nfc, fallbackToks);
        if (s > bestScore) {
          bestScore = s;
          bestPage = p.page_no;
        }
      }
      return bestPage;
    };

    if (pageStart && pageEnd) {
      const inChapter = detail.pages.filter((p) => p.page_no >= pageStart && p.page_no <= pageEnd);
      const chapterBest = scanRange(inChapter);
      if (chapterBest !== null) return chapterBest;
    }
    return scanRange(detail.pages);
  }

  // Load index & read deep-link query params (?book=...&page=...&q=...&from=...)
  useEffect(() => {
    setQuestionLang(loadQuestionLang("ml"));
    const params = new URLSearchParams(window.location.search);
    const paramBook = params.get("book") ?? "";
    const paramPage = Number(params.get("page") ?? "0");
    const paramQ = params.get("q") ?? params.get("highlight") ?? "";
    const paramFrom = params.get("from") ?? "";

    if (paramQ) {
      setHighlightQuery(paramQ);
      setSearchInput(paramQ);
      setCrossBookQuery(paramQ);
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

        let initialBook =
          list.find((b) => b.textbook_id === paramBook)?.textbook_id ?? "";

        if (!initialBook && paramQ.trim()) {
          const entries = await ensureChapterIndex();
          const bMap = new Map(list.map((b) => [b.textbook_id, b]));
          const hits = rankCrossBookChapters(paramQ, entries, bMap);
          if (hits.length > 0) {
            initialBook = hits[0].tb;
            pendingBestPageRef.current = {
              query: paramQ,
              pageStart: hits[0].page_start,
              pageEnd: hits[0].page_end,
            };
          }
        }

        if (!initialBook) {
          initialBook =
            list.find((b) => b.textbook_id === "scert-kl-std10-social1-part1-ml" && b.indexed_pages > 0)?.textbook_id ??
            list.find((b) => b.board === "scert_kerala" && b.class_level === 10 && b.indexed_pages > 0)?.textbook_id ??
            list.find((b) => b.indexed_pages > 0)?.textbook_id ??
            list[0]?.textbook_id ??
            "";
        }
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
    let active = true;
    setLoadingBook(true);
    setLoadError("");
    void (async () => {
      try {
        const detail = await fetchBookShard(selectedBookId);
        if (!active) return;
        if (!detail) throw new Error("Could not fetch textbook shard");
        setBookData(detail);
        if (detail.pages.length > 0) {
          const pending = pendingBestPageRef.current;
          pendingBestPageRef.current = null;
          if (pending) {
            const best = findBestMatchingPage(detail, pending.query, pending.pageStart, pending.pageEnd);
            if (best !== null) {
              setActivePageNo(best);
              return;
            }
            if (pending.pageStart) {
              const nearestToStart = detail.pages.find((p) => p.page_no >= pending.pageStart!);
              if (nearestToStart) {
                setActivePageNo(nearestToStart.page_no);
                return;
              }
            }
          }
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
        if (!active) return;
        setLoadError(err instanceof Error ? err.message : "Failed to load textbook pages.");
        setBookData(null);
      } finally {
        if (active) setLoadingBook(false);
      }
    })();
    return () => {
      active = false;
    };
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

  const bookMap = useMemo(() => new Map(books.map((b) => [b.textbook_id, b])), [books]);

  const filteredBooks = useMemo(() => {
    return books.filter((b) => {
      if (boardFilter !== "all" && b.board !== boardFilter) return false;
      if (bandFilter === "5-7" && !(b.class_level >= 5 && b.class_level <= 7)) return false;
      if (bandFilter === "8-10" && !(b.class_level >= 8 && b.class_level <= 10)) return false;
      if (bandFilter === "11-12" && !(b.class_level >= 11 && b.class_level <= 12)) return false;
      return true;
    });
  }, [books, boardFilter, bandFilter]);

  const filteredBookIds = useMemo(
    () => (boardFilter === "all" && bandFilter === "all" ? undefined : new Set(filteredBooks.map((b) => b.textbook_id))),
    [filteredBooks, boardFilter, bandFilter],
  );

  const crossBookHits = useMemo(() => {
    if (!crossBookQuery.trim() || chapterIndex.length === 0) return [];
    return rankCrossBookChapters(crossBookQuery, chapterIndex, bookMap, filteredBookIds);
  }, [crossBookQuery, chapterIndex, bookMap, filteredBookIds]);

  function openCrossBookChapter(hit: CrossBookChapterHit) {
    setViewMode("reader");
    setHighlightQuery(crossBookQuery || searchInput.trim());
    if (hit.tb === selectedBookId && bookData) {
      const best = findBestMatchingPage(bookData, crossBookQuery || searchInput, hit.page_start, hit.page_end);
      setActivePageNo(best ?? hit.page_start);
      return;
    }
    pendingBestPageRef.current = {
      query: crossBookQuery || searchInput.trim(),
      pageStart: hit.page_start,
      pageEnd: hit.page_end,
    };
    setSelectedBookId(hit.tb);
  }

  function openDeepScanHit(hit: DeepScanPageHit) {
    setViewMode("reader");
    setHighlightQuery(crossBookQuery || searchInput.trim());
    if (hit.tb === selectedBookId) {
      setActivePageNo(hit.page_no);
      return;
    }
    pendingBestPageRef.current = null;
    setActivePageNo(hit.page_no);
    setSelectedBookId(hit.tb);
  }

  async function handleDeepScan() {
    const q = (crossBookQuery || searchInput).trim();
    if (!q || deepScanning) return;
    setDeepScanning(true);
    setDeepScanDone(false);
    try {
      const entries = await ensureChapterIndex();
      const hits = rankCrossBookChapters(q, entries, bookMap, filteredBookIds);
      const candidateBookIds: string[] = [];
      const seen = new Set<string>();
      for (const h of hits) {
        if (!seen.has(h.tb)) {
          seen.add(h.tb);
          candidateBookIds.push(h.tb);
          if (candidateBookIds.length >= 5) break;
        }
      }
      if (candidateBookIds.length < 5) {
        const queryHasMl = /[\u0D00-\u0D7F]/.test(q);
        const fallback = [...filteredBooks]
          .sort((a, b) => {
            const aMed = (queryHasMl ? a.medium === "ml" : a.medium === "en") ? 1 : 0;
            const bMed = (queryHasMl ? b.medium === "ml" : b.medium === "en") ? 1 : 0;
            return bMed - aMed || (b.linked_pyq_count ?? 0) - (a.linked_pyq_count ?? 0);
          });
        for (const b of fallback) {
          if (!seen.has(b.textbook_id)) {
            seen.add(b.textbook_id);
            candidateBookIds.push(b.textbook_id);
            if (candidateBookIds.length >= 5) break;
          }
        }
      }

      const toks = extractTokens(q);
      const effectiveToks =
        toks.length > 0
          ? toks
          : q
              .normalize("NFC")
              .toLowerCase()
              .replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ")
              .split(/\s+/)
              .filter((w) => w.length >= 2);

      const shards = await Promise.all(candidateBookIds.map((id) => fetchBookShard(id)));
      const pageHits: DeepScanPageHit[] = [];
      for (const detail of shards) {
        if (!detail) continue;
        const meta = bookMap.get(detail.textbook_id);
        const label = meta ? formatBookShortLabel(meta) : detail.textbook_id;
        let bookBest = 0;
        const perBook: DeepScanPageHit[] = [];
        for (const pg of detail.pages) {
          const s = scoreParagraph(pg.text_nfc, effectiveToks);
          if (s <= 0) continue;
          const paras = splitParagraphs(pg.text_nfc);
          const bestPara = paras
            .map((p) => ({ p, sc: scoreParagraph(p, effectiveToks) }))
            .sort((a, b) => b.sc - a.sc)[0]?.p ?? pg.text_nfc;
          perBook.push({
            tb: detail.textbook_id,
            bookLabel: label,
            page_no: pg.page_no,
            score: s,
            snippet: bestPara.replace(/\s+/g, " ").trim().slice(0, 180),
          });
          if (s > bookBest) bookBest = s;
        }
        perBook.sort((a, b) => b.score - a.score);
        pageHits.push(...perBook.slice(0, 2));
      }

      pageHits.sort((a, b) => b.score - a.score);
      setDeepScanHits(pageHits.slice(0, 8));
      setDeepScanDone(true);
    } finally {
      setDeepScanning(false);
    }
  }

  async function onSearchSubmit(e: Event) {
    e.preventDefault();
    const formEl = e.currentTarget as HTMLFormElement | null;
    const domInput = formEl?.querySelector<HTMLInputElement>('[data-library-search-input="true"]');
    const q = (domInput ? domInput.value : searchInput).trim();
    if (domInput && domInput.value !== searchInput) setSearchInput(domInput.value);
    setHighlightQuery(q);
    setCrossBookQuery(q);
    setDeepScanHits([]);
    setDeepScanDone(false);
    if (!q) return;

    const entries = await ensureChapterIndex();
    const hits = rankCrossBookChapters(q, entries, bookMap, filteredBookIds);

    const currentBookInTopHits = hits.slice(0, 3).some((h) => h.tb === selectedBookId);
    if (bookData && (currentBookInTopHits || hits.length === 0)) {
      const currentBookBest = findBestMatchingPage(bookData, q);
      if (currentBookBest !== null) {
        setActivePageNo(currentBookBest);
        return;
      }
    }

    if (hits.length > 0 && hits[0].tb !== selectedBookId) {
      pendingBestPageRef.current = {
        query: q,
        pageStart: hits[0].page_start,
        pageEnd: hits[0].page_end,
      };
      setSelectedBookId(hits[0].tb);
      setViewMode("reader");
    } else if (bookData) {
      const fallbackBest = findBestMatchingPage(bookData, q);
      if (fallbackBest !== null) setActivePageNo(fallbackBest);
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

          <form onSubmit={(e) => void onSearchSubmit(e)} style="display:flex; gap:0.45rem; flex:1; min-width:min(250px, 100%);">
            <input
              type="search"
              data-library-search-input="true"
              value={searchInput}
              onInput={(e) => setSearchInput((e.target as HTMLInputElement).value)}
              placeholder={`Search across all ${books.length} books & highlight (EN / മലയാളം)...`}
              style="flex:1; min-width:0;"
            />
            <button type="submit" class="btn btn-primary" style="flex-shrink:0;">Find Across Books</button>
          </form>
        </div>

        {crossBookQuery.trim() && (
          <div
            data-cross-book-results="true"
            style="margin-top:0.65rem; padding:0.7rem 0.85rem; border:1px solid var(--border); border-left:4px solid var(--accent); border-radius:9px; background:var(--surface-alt);"
          >
            <div style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:0.45rem; margin-bottom:0.45rem;">
              <div style="font-size:0.86rem; font-weight:700; overflow-wrap:anywhere;">
                {loadingCrossBook
                  ? `Searching across all ${books.length} textbooks for “${crossBookQuery}”…`
                  : crossBookHits.length > 0
                    ? `Matched ${crossBookHits.length} chapter${crossBookHits.length === 1 ? "" : "s"} across ${books.length} SCERT/NCERT books for “${crossBookQuery}”`
                    : `No chapter-index matches for “${crossBookQuery}” across ${books.length} books`}
              </div>
              <div style="display:flex; flex-wrap:wrap; gap:0.35rem;">
                <button
                  type="button"
                  data-deep-scan-btn="true"
                  class="btn"
                  disabled={deepScanning}
                  style="font-size:0.78rem; padding:0.25rem 0.58rem;"
                  onClick={() => void handleDeepScan()}
                >
                  {deepScanning ? "Scanning 5 Books…" : "🔍 Deep-Scan Top 5 Books"}
                </button>
                <button
                  type="button"
                  class="btn"
                  style="font-size:0.78rem; padding:0.25rem 0.55rem;"
                  onClick={() => {
                    setCrossBookQuery("");
                    setHighlightQuery("");
                    setSearchInput("");
                    setDeepScanHits([]);
                    setDeepScanDone(false);
                  }}
                >
                  Clear
                </button>
              </div>
            </div>

            {crossBookHits.length > 0 && (
              <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(min(260px, 100%), 1fr)); gap:0.45rem;">
                {crossBookHits.slice(0, 6).map((hit) => {
                  const isCurrent = hit.tb === selectedBookId;
                  return (
                    <button
                      type="button"
                      key={`${hit.tb}-${hit.chapter_no}`}
                      data-cross-book-hit={hit.tb}
                      class="btn"
                      style={`display:flex; flex-direction:column; align-items:flex-start; text-align:left; gap:0.18rem; padding:0.5rem 0.65rem; background:var(--surface); border:${isCurrent ? "1.5px solid var(--accent)" : "1px solid var(--border)"};`}
                      onClick={() => openCrossBookChapter(hit)}
                    >
                      <div style="display:flex; flex-wrap:wrap; gap:0.3rem; align-items:center; width:100%;">
                        <span class="badge badge-cite" style="font-size:0.72rem;">{hit.bookLabel}</span>
                        {isCurrent && <span class="badge badge-ok" style="font-size:0.7rem;">Viewing</span>}
                      </div>
                      <div style="font-weight:700; font-size:0.84rem; color:var(--text);">
                        Ch.{hit.chapter_no}: {hit.title_en}
                      </div>
                      {hit.title_ml && (
                        <div lang="ml" style="font-size:0.78rem; color:var(--muted);">
                          {hit.title_ml}
                        </div>
                      )}
                      <div style="font-size:0.76rem; color:var(--accent-dark); font-weight:600;">
                        Pages {hit.page_start}–{hit.page_end} · Open &amp; Highlight →
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {deepScanHits.length > 0 && (
              <div data-deep-scan-results="true" style="margin-top:0.6rem; padding-top:0.55rem; border-top:1px solid var(--border);">
                <div style="font-size:0.8rem; font-weight:700; color:var(--muted); margin-bottom:0.35rem;">
                  Deep-Scan Exact Page Hits ({deepScanHits.length}):
                </div>
                <div style="display:grid; gap:0.35rem;">
                  {deepScanHits.map((dh, i) => (
                    <button
                      type="button"
                      key={`${dh.tb}-${dh.page_no}-${i}`}
                      class="btn"
                      style="display:flex; flex-direction:column; align-items:flex-start; text-align:left; gap:0.15rem; padding:0.42rem 0.6rem; background:var(--surface); border:1px solid var(--border);"
                      onClick={() => openDeepScanHit(dh)}
                    >
                      <div style="display:flex; flex-wrap:wrap; gap:0.35rem; align-items:center;">
                        <span class="badge badge-accent" style="font-size:0.72rem;">{dh.bookLabel}</span>
                        <span class="badge badge-gold" style="font-size:0.72rem;">Page {dh.page_no}</span>
                      </div>
                      <div style="font-size:0.8rem; color:var(--muted); font-weight:400; overflow-wrap:anywhere;">
                        {dh.snippet}…
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {deepScanDone && deepScanHits.length === 0 && (
              <p style="margin:0.45rem 0 0; font-size:0.82rem; color:var(--muted);">
                No exact page text matched “{crossBookQuery}” in the top 5 candidate books. Try a shorter root keyword or switch Board/Class filters above.
              </p>
            )}
          </div>
        )}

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
              <div style="display:flex; flex-wrap:wrap; align-items:center; gap:0.4rem;">
                <div aria-live="polite" aria-atomic="true">
                  {capsuleStats.attempted > 0 && (
                    <span class="badge badge-ok" data-capsule-net="true">
                      +1 / −⅓ Net Score: {capsuleStats.net} ({capsuleStats.right} ✓ / {capsuleStats.wrong} ✕)
                    </span>
                  )}
                </div>
                <div style="display:flex; align-items:center; gap:0.25rem;" role="group" aria-label="Capsule script mode">
                  {(["ml", "en", "both"] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      class={`btn ${questionLang === mode ? "btn-primary" : ""}`}
                      data-lang-mode={mode}
                      aria-pressed={questionLang === mode}
                      style="font-size:0.74rem; padding:0.18rem 0.45rem;"
                      onClick={() => changeQuestionLang(mode)}
                    >
                      {mode.toUpperCase()}
                    </button>
                  ))}
                </div>
              </div>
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
              const stemMode: QuestionLangMode = picked ? "both" : questionLang;
              const resolvedStem = resolveQuestionText(pq.stem, stemMode);
              return (
                <article class="card" key={pq.question_id}>
                  <div style="display:flex; flex-wrap:wrap; gap:0.35rem; margin-bottom:0.4rem;">
                    <span class="badge badge-cite">{pq.question_paper_code} ({pq.year}) Q.{pq.qno}</span>
                    <span class="badge badge-gold">Proof p.{pq.page_from}</span>
                    {pq.repeat_count && pq.repeat_count >= 2 && (
                      <span class="badge badge-accent">🔥 Repeated {pq.repeat_count}x</span>
                    )}
                  </div>
                  <p lang={resolvedStem.primaryLang} style="margin:0 0 0.35rem; font-weight:600;">
                    {resolvedStem.primary}
                  </p>
                  {resolvedStem.secondary && (
                    <p
                      lang={resolvedStem.primaryLang === "ml" ? "en" : "ml"}
                      style="margin:0 0 0.6rem; color:var(--muted); font-size:0.93rem;"
                    >
                      {resolvedStem.secondary}
                    </p>
                  )}
                  <div class="controls mcq-options" style="flex-direction:column; align-items:stretch; margin-bottom:0.55rem;">
                    {(["A", "B", "C", "D"] as const).map((opt) => {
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
                      const resolvedOpt = resolveQuestionText(pq.options[opt], stemMode);
                      return (
                        <button
                          type="button"
                          key={opt}
                          class="btn mcq-opt"
                          aria-disabled={picked ? "true" : undefined}
                          style={`text-align:left; background:${bg}; border:${brd}; opacity:1; ${picked ? "cursor:default;" : ""}`}
                          onClick={() => {
                            if (capsuleAnswers[pq.question_id]) return;
                            setCapsuleAnswers((prev) => ({ ...prev, [pq.question_id]: opt }));
                            if (
                              pq.final_answer === "A" ||
                              pq.final_answer === "B" ||
                              pq.final_answer === "C" ||
                              pq.final_answer === "D"
                            ) {
                              const cor = pq.options[pq.final_answer];
                              recordQuestionAttempt({
                                question_id: pq.question_id,
                                lesson_id: "lesson-kerala-renaissance-foundations",
                                topic_id: "general-gk-world-history",
                                module_id: "general-gk-civics",
                                source_label: `${pq.question_paper_code} Q.${pq.qno} (${bookData.textbook_id} p.${pq.page_from})`,
                                stem_en: pq.stem.en ?? pq.stem.ml ?? "",
                                stem_ml: pq.stem.ml ?? pq.stem.en ?? "",
                                options: pq.options,
                                chosen_option: opt,
                                correct_option: pq.final_answer,
                                correct_text_en: cor?.en ?? cor?.ml ?? "",
                                correct_text_ml: cor?.ml ?? cor?.en ?? "",
                                explanation_en: pq.explanation?.en ?? "",
                                explanation_ml: pq.explanation?.ml ?? pq.explanation?.en ?? "",
                              });
                            }
                          }}
                        >
                          <strong>({opt})</strong>{" "}
                          <span lang={resolvedOpt.primaryLang}>{resolvedOpt.primary}</span>
                          {resolvedOpt.secondary ? ` · ${resolvedOpt.secondary}` : ""}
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
