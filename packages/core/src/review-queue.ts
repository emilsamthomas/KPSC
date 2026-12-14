import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { hasPermission } from "./access.ts";
import { normalizeForSearchIndex, normalizeMalayalamText } from "./text-norm.ts";
import type { AccessRulesConfig, ReviewItem, RoleName, TextbookDocument } from "./types.ts";

export class ForbiddenRoleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ForbiddenRoleError";
  }
}

export async function loadAccessRules(repoRoot: string): Promise<AccessRulesConfig> {
  const raw = await readFile(path.join(repoRoot, "config", "access-rules.json"), "utf8");
  return JSON.parse(raw) as AccessRulesConfig;
}

export async function listReviewQueue(
  repoRoot: string,
  filter: { queueType?: string; status?: string } = {},
): Promise<ReviewItem[]> {
  const queueRoot = path.join(repoRoot, "content", "queues");
  const items: ReviewItem[] = [];

  async function walk(dir: string): Promise<void> {
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return;
      throw err;
    }
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(full);
      } else if (entry.isFile() && entry.name.endsWith(".json")) {
        const item = JSON.parse(await readFile(full, "utf8")) as ReviewItem;
        if (filter.queueType && item.queue_type !== filter.queueType) continue;
        if (filter.status && item.status !== filter.status) continue;
        items.push(item);
      }
    }
  }

  await walk(queueRoot);
  return items;
}

export interface ApplyOcrCorrectionInput {
  role: RoleName;
  textbookId: string;
  pageNo: number;
  correctedText: string;
  reviewerId: string;
}

export async function applyOcrCorrection(
  repoRoot: string,
  input: ApplyOcrCorrectionInput,
): Promise<{ textbookId: string; pageNo: number; remainingFlagged: number }> {
  const accessRules = await loadAccessRules(repoRoot);
  if (
    !hasPermission(accessRules, input.role, "ocr_queue:verify") ||
    !hasPermission(accessRules, input.role, "review_queue:resolve")
  ) {
    throw new ForbiddenRoleError(
      `Role "${input.role}" lacks ocr_queue:verify / review_queue:resolve permission.`,
    );
  }

  const cleanBookId = typeof input.textbookId === "string" ? input.textbookId.trim() : "";
  if (!/^[a-z0-9-]+$/.test(cleanBookId)) {
    throw new Error(`Invalid textbookId "${input.textbookId}".`);
  }
  if (!Number.isInteger(input.pageNo) || input.pageNo < 1) {
    throw new Error(`Invalid pageNo "${input.pageNo}".`);
  }

  const normalized = normalizeMalayalamText(input.correctedText).trim();
  if (!normalized) {
    throw new Error("Corrected text cannot be empty.");
  }

  // 1. Save human-verified ground truth text
  const gtDir = path.join(repoRoot, "storage", "incoming", "ground_truth");
  await mkdir(gtDir, { recursive: true });
  await writeFile(path.join(gtDir, `${cleanBookId}_page_${input.pageNo}.txt`), normalized + "\n", "utf8");

  // 2. Update content/textbooks/<textbookId>.json
  const tbPath = path.join(repoRoot, "content", "textbooks", `${cleanBookId}.json`);
  const book = JSON.parse(await readFile(tbPath, "utf8")) as TextbookDocument;
  const pageObj = (book.pages ?? []).find((p) => p.page_no === input.pageNo);
  if (!pageObj) {
    throw new Error(`Page ${input.pageNo} not found in textbook ${cleanBookId}.`);
  }
  pageObj.text_nfc = normalized;
  pageObj.extraction_method = "manual_corrected";
  pageObj.ocr_confidence = 1.0;
  pageObj.review_status = "verified";
  await writeFile(tbPath, JSON.stringify(book, null, 2) + "\n", "utf8");

  // 3. Update SQLite FTS5 index if built
  const ftsPath = path.join(repoRoot, "storage", "fts", "kpsc_library.sqlite");
  if (existsSync(ftsPath)) {
    const db = new DatabaseSync(ftsPath);
    try {
      db.prepare(
        `UPDATE textbook_pages
         SET text_nfc = ?, extraction_method = 'manual_corrected', ocr_confidence = 1.0, review_status = 'verified'
         WHERE textbook_id = ? AND page_no = ?`,
      ).run(normalized, cleanBookId, input.pageNo);

      db.prepare(`DELETE FROM textbook_pages_fts WHERE textbook_id = ? AND page_no = ?`).run(
        cleanBookId,
        input.pageNo,
      );
      db.prepare(
        `INSERT INTO textbook_pages_fts (textbook_id, page_no, subject_en, subject_ml, text_nfc, norm_text)
         VALUES (?, ?, ?, ?, ?, ?)`,
      ).run(
        cleanBookId,
        input.pageNo,
        book.subject.en,
        book.subject.ml,
        normalized,
        normalizeForSearchIndex(normalized),
      );
    } finally {
      db.close();
    }
  }

  // 4. Update review queue item status if all flagged pages in that book are now verified
  const remainingFlagged = (book.pages ?? []).filter((p) => p.review_status === "flagged").length;
  const reviewPath = path.join(repoRoot, "content", "queues", "review", `ocr-${cleanBookId}.json`);
  try {
    const rev = JSON.parse(await readFile(reviewPath, "utf8")) as ReviewItem;
    rev.assigned_reviewer_id = input.reviewerId;
    if (remainingFlagged === 0) {
      rev.status = "resolved";
      rev.resolved_at = new Date().toISOString();
      rev.resolution_note = `All flagged pages manually verified by ${input.reviewerId}.`;
    } else {
      rev.status = "in_review";
      rev.resolution_note = `Verified p.${input.pageNo}; ${remainingFlagged} flagged page(s) remaining.`;
    }
    await writeFile(reviewPath, JSON.stringify(rev, null, 2) + "\n", "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
  }

  return { textbookId: cleanBookId, pageNo: input.pageNo, remainingFlagged };
}
