import { DatabaseSync } from "node:sqlite";
import { normalizeForSearchIndex } from "./text-norm.ts";

export interface TextbookFtsHit {
  textbook_id: string;
  class_level: number;
  subject_en: string;
  subject_ml: string;
  part: string;
  medium: string;
  page_no: number;
  chapter_no: number | null;
  ocr_confidence: number;
  review_status: string;
  snippet: string;
}

/**
 * Tokenizes arbitrary user input into safe FTS5 prefix/exact terms so punctuation,
 * boolean keywords, or empty queries never cause SQLite FTS5 syntax errors.
 */
export function buildSafeFtsMatchQuery(rawQuery: string): string | null {
  const norm = normalizeForSearchIndex(rawQuery);
  if (!norm) return null;
  const tokens = norm
    .split(/[^\p{L}\p{N}\u0D00-\u0D7F]+/u)
    .map((t) => t.trim())
    .filter((t) => t.length >= 1)
    .slice(0, 8);
  if (tokens.length === 0) return null;
  return tokens.map((t) => `"${t.replace(/"/g, "")}"`).join(" AND ");
}

/**
 * Searches indexed textbook pages in the M3 SQLite FTS5 database.
 */
export function searchTextbooksFts(
  dbPath: string,
  query: string,
  options: { medium?: "ml" | "en"; classLevel?: number; limit?: number } = {},
): TextbookFtsHit[] {
  const matchExpr = buildSafeFtsMatchQuery(query);
  if (!matchExpr) return [];

  const limit = Math.max(1, Math.min(options.limit ?? 30, 100));
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    const clauses = ["textbook_pages_fts MATCH ?"];
    const params: Array<string | number> = [matchExpr];
    if (options.medium) {
      clauses.push("m.medium = ?");
      params.push(options.medium);
    }
    if (typeof options.classLevel === "number") {
      clauses.push("m.class_level = ?");
      params.push(options.classLevel);
    }
    params.push(limit);

    const sql = `
      SELECT
        m.textbook_id,
        m.class_level,
        m.subject_en,
        m.subject_ml,
        m.part,
        m.medium,
        p.page_no,
        p.chapter_no,
        p.ocr_confidence,
        p.review_status,
        snippet(textbook_pages_fts, 4, '[', ']', '...', 24) AS snippet
      FROM textbook_pages_fts
      JOIN textbooks_meta m ON m.textbook_id = textbook_pages_fts.textbook_id
      JOIN textbook_pages p ON p.textbook_id = textbook_pages_fts.textbook_id AND p.page_no = textbook_pages_fts.page_no
      WHERE ${clauses.join(" AND ")}
      ORDER BY bm25(textbook_pages_fts)
      LIMIT ?
    `;
    const rows = db.prepare(sql).all(...params) as unknown as TextbookFtsHit[];
    return rows;
  } finally {
    db.close();
  }
}
