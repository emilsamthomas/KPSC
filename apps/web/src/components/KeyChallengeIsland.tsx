import { useEffect, useMemo, useState } from "preact/hooks";

interface TextbookSummary {
  textbook_id: string;
  board: string;
  class_level: number;
  subject: { en?: string; ml?: string };
  medium: string;
  edition_year: number;
  gdrive_url: string | null;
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
  edition_year: number;
  chapters?: TextbookChapter[];
  pages: Array<{ page_no: number; text_nfc: string }>;
}

interface PaperQuestionItem {
  question_id: string;
  number_by_series: Record<string, number>;
  exam_qno?: number;
  stem: { en?: string; ml?: string };
  options: {
    A: { en?: string; ml?: string };
    B: { en?: string; ml?: string };
    C: { en?: string; ml?: string };
    D: { en?: string; ml?: string };
  };
  provisional_answer?: string | null;
  final_answer?: string;
  textbook_refs?: Array<{ textbook_id: string; chapter_no: number; page_from: number; page_to: number }>;
  textbook_match_excerpt?: string;
}

export default function KeyChallengeIsland() {
  const [books, setBooks] = useState<TextbookSummary[]>([]);
  const [selectedBookId, setSelectedBookId] = useState("");
  const [bookDetail, setBookDetail] = useState<TextbookDetail | null>(null);
  const [bookQuery, setBookQuery] = useState("");

  const [examName, setExamName] = useState("");
  const [categoryNo, setCategoryNo] = useState("");
  const [qpCode, setQpCode] = useState("");
  const [alphaCode, setAlphaCode] = useState("A");
  const [qno, setQno] = useState("1");
  const [questionStem, setQuestionStem] = useState("");
  const [provisionalKey, setProvisionalKey] = useState("A");
  const [claimedKey, setClaimedKey] = useState("B");

  const [proofBookTitle, setProofBookTitle] = useState("");
  const [proofEditionYear, setProofEditionYear] = useState("2025");
  const [proofChapter, setProofChapter] = useState("");
  const [proofPageNo, setProofPageNo] = useState("");
  const [proofExcerpt, setProofExcerpt] = useState("");
  const [proofUrl, setProofUrl] = useState("https://samagra.kite.kerala.gov.in/");
  const [reasoning, setReasoning] = useState("");
  const [copied, setCopied] = useState(false);
  const [copyNote, setCopyNote] = useState("");
  const [loadError, setLoadError] = useState("");

  // Load textbook index + prefill from ?paper=...&qno=...
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const paramPaper = params.get("paper") ?? "";
    const paramQno = Number(params.get("qno") ?? "0");

    void (async () => {
      setLoadError("");
      const tbRes = await fetch("/data/textbooks/index.json").catch(() => null);
      let loadedBooks: TextbookSummary[] = [];
      if (tbRes && tbRes.ok) {
        const tbJson = (await tbRes.json()) as { textbooks: TextbookSummary[] };
        loadedBooks = tbJson.textbooks ?? [];
        setBooks(loadedBooks);
        if (loadedBooks[0] && !paramPaper) {
          setSelectedBookId(loadedBooks[0].textbook_id);
        }
      } else {
        setLoadError("Unable to load textbook index for proof search.");
      }

      if (paramPaper) {
        const pRes = await fetch(`/data/papers/${encodeURIComponent(paramPaper)}.json`).catch(() => null);
        if (pRes && pRes.ok) {
          const paperDoc = (await pRes.json()) as {
            paper_id: string;
            question_paper_code: string;
            category_numbers: string[];
            exam_ids: string[];
            questions: PaperQuestionItem[];
          };
          setExamName(paperDoc.exam_ids.join(", ").toUpperCase());
          setCategoryNo(paperDoc.category_numbers.join(", "));
          setQpCode(paperDoc.question_paper_code);
          const qItem =
            paperDoc.questions.find(
              (q, idx) => (q.number_by_series?.A ?? q.exam_qno ?? idx + 1) === paramQno,
            ) ?? paperDoc.questions[0];
          if (qItem) {
            const actualQno = qItem.number_by_series?.A ?? qItem.exam_qno ?? (paramQno || 1);
            setQno(String(actualQno));
            const stemStr = qItem.stem.en && qItem.stem.ml
              ? `${qItem.stem.en} / ${qItem.stem.ml}`
              : (qItem.stem.ml ?? qItem.stem.en ?? "");
            setQuestionStem(stemStr);
            if (qItem.provisional_answer) setProvisionalKey(qItem.provisional_answer);
            if (qItem.final_answer && qItem.final_answer !== qItem.provisional_answer) {
              setClaimedKey(qItem.final_answer === "CANCELLED" ? "CANCEL" : qItem.final_answer);
            }
            const ref0 = qItem.textbook_refs?.[0];
            if (ref0) {
              setSelectedBookId(ref0.textbook_id);
              const meta = loadedBooks.find((b) => b.textbook_id === ref0.textbook_id);
              if (meta) {
                const board = meta.board === "ncert" ? "NCERT" : "SCERT Kerala";
                setProofBookTitle(`${board} Std ${meta.class_level} ${meta.subject.en ?? meta.subject.ml}`);
                setProofEditionYear(String(meta.edition_year));
                if (meta.gdrive_url) setProofUrl(meta.gdrive_url);
              } else {
                setProofBookTitle(ref0.textbook_id);
              }
              setProofChapter(String(ref0.chapter_no));
              setProofPageNo(String(ref0.page_from));
            }
            if (qItem.textbook_match_excerpt) {
              setProofExcerpt(qItem.textbook_match_excerpt);
            }
            setBookQuery((qItem.stem.en ?? qItem.stem.ml ?? "").slice(0, 90));
          }
        }
      }
    })();
  }, []);

  // Fetch selected textbook pages for live phrase proof search
  useEffect(() => {
    if (!selectedBookId) return;
    void (async () => {
      const res = await fetch(`/data/textbooks/${encodeURIComponent(selectedBookId)}.json`).catch(() => null);
      if (res && res.ok) {
        const doc = (await res.json()) as TextbookDetail;
        setBookDetail(doc);
      } else {
        setLoadError(`Unable to load pages for textbook "${selectedBookId}".`);
        setBookDetail(null);
      }
    })();
  }, [selectedBookId]);

  const matchedPages = useMemo(() => {
    if (!bookDetail || !bookQuery.trim()) return [];
    const tokens = bookQuery
      .normalize("NFC")
      .toLowerCase()
      .split(/\s+/)
      .filter((t) => t.length >= 3)
      .slice(0, 8);
    if (tokens.length === 0) return [];
    return bookDetail.pages
      .map((pg) => {
        const hay = pg.text_nfc.normalize("NFC").toLowerCase();
        const hits = tokens.reduce((acc, tok) => acc + (hay.includes(tok) ? 1 : 0), 0);
        return { page_no: pg.page_no, hits, snippet: pg.text_nfc.slice(0, 260) };
      })
      .filter((p) => p.hits > 0)
      .sort((a, b) => b.hits - a.hits)
      .slice(0, 6);
  }, [bookDetail, bookQuery]);

  function applyMatchedPage(pgNo: number, snippet: string) {
    if (!bookDetail) return;
    const board = bookDetail.board === "ncert" ? "NCERT" : "SCERT Kerala";
    const meta = books.find((b) => b.textbook_id === bookDetail.textbook_id);
    setProofBookTitle(`${board} Std ${bookDetail.class_level} ${bookDetail.subject.en ?? bookDetail.subject.ml}`);
    setProofEditionYear(String(bookDetail.edition_year));
    const ch = (bookDetail.chapters ?? []).find((c) => pgNo >= c.page_start && pgNo <= c.page_end);
    setProofChapter(ch ? `${ch.chapter_no} — ${ch.title.en ?? ch.title.ml ?? ""}` : "1");
    setProofPageNo(String(pgNo));
    setProofExcerpt(snippet.replace(/\s+/g, " ").trim());
    if (meta?.gdrive_url) setProofUrl(meta.gdrive_url);
  }

  const formattedPacket = useMemo(() => {
    const claimedDesc =
      claimedKey === "CANCEL"
        ? "REQUEST CANCELLATION / DELETION (Question ambiguous or no correct option)"
        : `Claimed Correct Answer: Option ${claimedKey}`;
    return [
      "================================================================",
      "KERALA PSC PROVISIONAL ANSWER KEY — OBJECTION SUBMISSION PACKET",
      "================================================================",
      `Exam Name / Post   : ${examName || "[Enter Exam Name]"}`,
      `Category Number    : ${categoryNo || "[Enter Category No., e.g. 080/2026]"}`,
      `Question Paper Code: ${qpCode || "[Enter QP Code]"}`,
      `Booklet Alpha Code : ${alphaCode}`,
      `Question Number    : Q.${qno || "?"}`,
      "",
      "Question Statement:",
      questionStem || "[Paste Question Stem]",
      "",
      `Provisional Key Published by KPSC : Option ${provisionalKey}`,
      `${claimedDesc}`,
      "",
      "--- OFFICIAL TEXTBOOK EVIDENCE (TIER B / A PROOF) ---",
      `Textbook Title  : ${proofBookTitle || "[Select or enter SCERT / NCERT book]"}`,
      `Edition / Year  : ${proofEditionYear || "2025"}`,
      `Chapter         : ${proofChapter || "[Chapter No / Title]"}`,
      `Page Number     : Page ${proofPageNo || "?"}`,
      `Source / Proof  : ${proofUrl || "https://samagra.kite.kerala.gov.in/"}`,
      "",
      "Verbatim Excerpt from Official Text:",
      `"${proofExcerpt || "[Paste supporting lines from SCERT / NCERT textbook]"}"`,
      "",
      "Concise Reasoning for KPSC Expert Panel:",
      reasoning ||
        `As per ${proofBookTitle || "the official SCERT/NCERT textbook"} (p.${proofPageNo || "?"}), the stated fact confirms ${claimedKey === "CANCEL" ? "that this question contains an irreconcilable ambiguity warranting deletion" : `Option ${claimedKey} as the accurate answer rather than provisional Option ${provisionalKey}`}.`,
      "",
      "Submitted via KPSC Thulasi Profile Complaint Window (within 5-day official objection period).",
    ].join("\n");
  }, [
    examName, categoryNo, qpCode, alphaCode, qno, questionStem,
    provisionalKey, claimedKey, proofBookTitle, proofEditionYear,
    proofChapter, proofPageNo, proofExcerpt, proofUrl, reasoning,
  ]);

  async function handleCopy() {
    setCopyNote("");
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(formattedPacket);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
        return;
      }
    } catch {
      // Fallback below when Clipboard API rejects (e.g. unfocused tab or restricted WebView)
    }
    try {
      const ta = document.createElement("textarea");
      ta.value = formattedPacket;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      if (ok) {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
        return;
      }
    } catch {
      // Fall through to gentle manual-copy hint
    }
    setCopyNote("Clipboard access was blocked by the browser. Use Download .txt or copy directly from the preview box below.");
  }

  function handleDownloadTxt() {
    const blob = new Blob([formattedPacket], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `kpsc-key-objection-q${qno || "1"}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section>
      <div class="grid-2" style="align-items:start;">
        <div class="card">
          <h2 style="margin-top:0;">1. Question &amp; Provisional Key Details</h2>
          <div style="display:grid; gap:0.6rem;">
            <label style="font-size:0.86rem; font-weight:600;">
              Exam / Post Name
              <input type="text" value={examName} onInput={(e) => setExamName((e.target as HTMLInputElement).value)} placeholder="e.g. SSLC Prelims / LDC" style="width:100%; margin-top:0.2rem; padding:0.4rem 0.6rem; border:1px solid var(--border-subtle); border-radius:6px;" />
            </label>
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.5rem;">
              <label style="font-size:0.86rem; font-weight:600;">
                Category No.
                <input type="text" value={categoryNo} onInput={(e) => setCategoryNo((e.target as HTMLInputElement).value)} placeholder="e.g. 503/2023" style="width:100%; margin-top:0.2rem; padding:0.4rem 0.6rem; border:1px solid var(--border-subtle); border-radius:6px;" />
              </label>
              <label style="font-size:0.86rem; font-weight:600;">
                QP Code
                <input type="text" value={qpCode} onInput={(e) => setQpCode((e.target as HTMLInputElement).value)} placeholder="e.g. 080/2026-M" style="width:100%; margin-top:0.2rem; padding:0.4rem 0.6rem; border:1px solid var(--border-subtle); border-radius:6px;" />
              </label>
            </div>
            <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(110px, 1fr)); gap:0.45rem;">
              <label style="font-size:0.84rem; font-weight:600;">
                Alpha Code
                <select value={alphaCode} onChange={(e) => setAlphaCode((e.target as HTMLSelectElement).value)} style="width:100%; margin-top:0.2rem;">
                  {["A", "B", "C", "D"].map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
              <label style="font-size:0.84rem; font-weight:600;">
                Q. No.
                <input type="text" value={qno} onInput={(e) => setQno((e.target as HTMLInputElement).value)} style="width:100%; margin-top:0.2rem; padding:0.4rem; border:1px solid var(--border-subtle); border-radius:6px;" />
              </label>
              <label style="font-size:0.84rem; font-weight:600;">
                Provisional
                <select value={provisionalKey} onChange={(e) => setProvisionalKey((e.target as HTMLSelectElement).value)} style="width:100%; margin-top:0.2rem;">
                  {["A", "B", "C", "D"].map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
              <label style="font-size:0.84rem; font-weight:600;">
                Claimed Key
                <select value={claimedKey} onChange={(e) => setClaimedKey((e.target as HTMLSelectElement).value)} style="width:100%; margin-top:0.2rem;">
                  {["A", "B", "C", "D", "CANCEL"].map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
            </div>
            <label style="font-size:0.86rem; font-weight:600;">
              Question Statement
              <textarea rows={3} value={questionStem} onInput={(e) => setQuestionStem((e.target as HTMLTextAreaElement).value)} style="width:100%; margin-top:0.2rem; padding:0.45rem; border:1px solid var(--border-subtle); border-radius:6px; font:inherit;" />
            </label>
            <label style="font-size:0.86rem; font-weight:600;">
              Reasoning Note (Optional)
              <textarea rows={2} value={reasoning} onInput={(e) => setReasoning((e.target as HTMLTextAreaElement).value)} placeholder="State clearly why the textbook excerpt supports your claimed key..." style="width:100%; margin-top:0.2rem; padding:0.45rem; border:1px solid var(--border-subtle); border-radius:6px; font:inherit;" />
            </label>
          </div>
        </div>

        <div class="card">
          <h2 style="margin-top:0;">2. Attach SCERT / NCERT Page Proof ({books.length} Books)</h2>
          {loadError && (
            <p style="margin:0 0 0.55rem; color:var(--err-text); font-size:0.86rem;">{loadError}</p>
          )}
          <div style="display:grid; gap:0.55rem;">
            <label style="font-size:0.85rem; font-weight:600;">
              Search Inside Official SCERT / NCERT Library
              <select value={selectedBookId} onChange={(e) => setSelectedBookId((e.target as HTMLSelectElement).value)} style="width:100%; margin-top:0.2rem;">
                {books.map((b) => (
                  <option key={b.textbook_id} value={b.textbook_id}>
                    [{b.board === "ncert" ? "NCERT" : "SCERT"}] Std {b.class_level} · {b.subject.en ?? b.subject.ml} ({b.medium.toUpperCase()})
                  </option>
                ))}
              </select>
            </label>
            <input
              type="search"
              value={bookQuery}
              onInput={(e) => setBookQuery((e.target as HTMLInputElement).value)}
              placeholder="Search keywords in selected textbook to auto-fill page & excerpt..."
              style="width:100%;"
            />
            {matchedPages.length > 0 && (
              <div style="background:var(--surface-subtle); border:1px solid var(--border); border-radius:8px; padding:0.5rem;">
                <div style="font-size:0.78rem; font-weight:700; color:var(--muted); margin-bottom:0.35rem;">
                  Click any matched page to attach proof:
                </div>
                <div style="display:grid; gap:0.35rem;">
                  {matchedPages.map((m) => (
                    <button
                      type="button"
                      key={m.page_no}
                      class="btn"
                      style="justify-content:flex-start; text-align:left; font-size:0.8rem; font-weight:500; padding:0.35rem 0.5rem;"
                      onClick={() => applyMatchedPage(m.page_no, m.snippet)}
                    >
                      <span class="badge badge-cite">p.{m.page_no}</span>
                      <span>{m.snippet.slice(0, 95)}…</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(130px, 1fr)); gap:0.45rem;">
              <label style="font-size:0.84rem; font-weight:600;">
                Textbook Title
                <input type="text" value={proofBookTitle} onInput={(e) => setProofBookTitle((e.target as HTMLInputElement).value)} style="width:100%; margin-top:0.2rem; padding:0.4rem; border:1px solid var(--border-subtle); border-radius:6px;" />
              </label>
              <label style="font-size:0.84rem; font-weight:600;">
                Edition Year
                <input type="text" value={proofEditionYear} onInput={(e) => setProofEditionYear((e.target as HTMLInputElement).value)} style="width:100%; margin-top:0.2rem; padding:0.4rem; border:1px solid var(--border-subtle); border-radius:6px;" />
              </label>
            </div>
            <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(130px, 1fr)); gap:0.45rem;">
              <label style="font-size:0.84rem; font-weight:600;">
                Chapter No / Title
                <input type="text" value={proofChapter} onInput={(e) => setProofChapter((e.target as HTMLInputElement).value)} style="width:100%; margin-top:0.2rem; padding:0.4rem; border:1px solid var(--border-subtle); border-radius:6px;" />
              </label>
              <label style="font-size:0.84rem; font-weight:600;">
                Page No.
                <input type="text" value={proofPageNo} onInput={(e) => setProofPageNo((e.target as HTMLInputElement).value)} style="width:100%; margin-top:0.2rem; padding:0.4rem; border:1px solid var(--border-subtle); border-radius:6px;" />
              </label>
            </div>
            <label style="font-size:0.84rem; font-weight:600;">
              Supporting Text Excerpt
              <textarea rows={3} value={proofExcerpt} onInput={(e) => setProofExcerpt((e.target as HTMLTextAreaElement).value)} style="width:100%; margin-top:0.2rem; padding:0.45rem; border:1px solid var(--border-subtle); border-radius:6px; font:inherit;" />
            </label>
          </div>
        </div>
      </div>

      <article class="card">
        <div style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:0.5rem; margin-bottom:0.65rem;">
          <h2 style="margin:0;">3. Ready-to-Submit KPSC Thulasi Complaint Packet</h2>
          <div class="controls" style="margin-bottom:0;">
            <button type="button" class="btn btn-primary" onClick={() => void handleCopy()}>
              {copied ? "✅ Copied!" : "📋 Copy Packet"}
            </button>
            <button type="button" class="btn" onClick={handleDownloadTxt}>⬇ Download .txt</button>
            <button type="button" class="btn" onClick={() => window.print()}>🖨 Print / Save PDF</button>
          </div>
        </div>
        {copyNote && (
          <p role="status" style="margin:0 0 0.65rem; font-size:0.84rem; color:var(--warn-text); background:var(--warn-bg); border:1px solid var(--warn-border); border-radius:6px; padding:0.45rem 0.65rem;">
            {copyNote}
          </p>
        )}
        <pre style="white-space:pre-wrap; overflow-wrap:anywhere; word-break:break-word; max-width:100%; overflow-x:auto; background:var(--surface-subtle); border:1px solid var(--border); border-radius:8px; padding:1rem; font-size:0.86rem; line-height:1.55; margin:0;">
          {formattedPacket}
        </pre>
      </article>
    </section>
  );
}
