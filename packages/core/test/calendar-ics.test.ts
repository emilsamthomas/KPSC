import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { buildExamCalendarIcs, type ExamCalendarDocument } from "../src/calendar-ics.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../..");

test("exam-calendar.json entries all carry keralapsc.gov.in source & verify URLs, quota, qualifications, expected cycles, and export valid ICS", async () => {
  const raw = await readFile(path.join(repoRoot, "content", "calendar", "exam-calendar.json"), "utf8");
  const doc = JSON.parse(raw) as ExamCalendarDocument;
  assert.ok(doc.entries.length >= 8);
  assert.ok(Array.isArray(doc.expected_cycles) && doc.expected_cycles.length >= 12);

  for (const entry of doc.entries) {
    assert.match(entry.notification_pdf_url, /^https:\/\/(www\.)?keralapsc\.gov\.in\//);
    assert.match(entry.source_url, /^https:\/\/(www\.)?keralapsc\.gov\.in\//);
    assert.match(entry.verify_url, /^https:\/\/(www\.)?keralapsc\.gov\.in\//);
    assert.ok(entry.last_date || entry.exam_date, `${entry.entry_id} must have a last_date or exam_date`);
    assert.ok(["general", "nca", "by_transfer", "special"].includes(entry.quota_type));
    assert.equal(typeof entry.is_general_direct, "boolean");
    assert.ok(entry.qualifications?.education?.en && entry.qualifications?.age_limit);
  }

  for (const cycle of doc.expected_cycles) {
    assert.equal(cycle.quota_type, "general");
    assert.ok(cycle.last_exam_date && cycle.next_expected_window);
    assert.ok(cycle.rank_list_validity?.duration_label && cycle.rank_list_validity?.estimated_expiry_window);
    assert.match(cycle.official_reference_url, /^https:\/\/(www\.)?keralapsc\.gov\.in\//);
  }

  const ics = buildExamCalendarIcs(doc.entries, "2026-12-16T00:00:00Z");
  assert.ok(ics.startsWith("BEGIN:VCALENDAR\r\n"));
  assert.ok(ics.includes("END:VCALENDAR\r\n"));
  assert.ok(ics.includes("DTSTART;VALUE=DATE:20261216"));
  assert.ok(ics.includes("DTSTART;VALUE=DATE:20270211"));
  assert.ok(ics.includes("Verify on keralapsc.gov.in"));
  assert.ok(ics.includes("Quota: General / Direct Recruitment"));
});
