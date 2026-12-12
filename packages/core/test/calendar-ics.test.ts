import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { buildExamCalendarIcs, type ExamCalendarDocument } from "../src/calendar-ics.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../..");

test("exam-calendar.json entries all carry keralapsc.gov.in source & verify URLs and export valid ICS", async () => {
  const raw = await readFile(path.join(repoRoot, "content", "calendar", "exam-calendar.json"), "utf8");
  const doc = JSON.parse(raw) as ExamCalendarDocument;
  assert.ok(doc.entries.length >= 5);
  for (const entry of doc.entries) {
    assert.match(entry.source_url, /^https:\/\/(www\.)?keralapsc\.gov\.in\//);
    assert.match(entry.verify_url, /^https:\/\/(www\.)?keralapsc\.gov\.in\//);
    assert.ok(entry.last_date || entry.exam_date, `${entry.entry_id} must have a last_date or exam_date`);
  }

  const ics = buildExamCalendarIcs(doc.entries, "2026-12-12T00:00:00Z");
  assert.ok(ics.startsWith("BEGIN:VCALENDAR\r\n"));
  assert.ok(ics.includes("END:VCALENDAR\r\n"));
  assert.ok(ics.includes("DTSTART;VALUE=DATE:20261216"));
  assert.ok(ics.includes("DTSTART;VALUE=DATE:20270211"));
  assert.ok(ics.includes("Verify on keralapsc.gov.in"));
});
