import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { evaluateCitationAudit } from "../src/citations.ts";
import { normalizeMalayalamText } from "../src/text-norm.ts";
import { verifyI18nParity } from "../src/i18n.ts";
import type { LessonDocument, SourceDocument, SourceHierarchyConfig } from "../src/types.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../..");

async function loadHierarchy(): Promise<SourceHierarchyConfig> {
  const raw = await readFile(path.join(repoRoot, "config", "source-hierarchy.json"), "utf8");
  return JSON.parse(raw) as SourceHierarchyConfig;
}

function makeRegistry(): Map<string, SourceDocument> {
  return new Map<string, SourceDocument>([
    [
      "scert-sample",
      {
        source_id: "scert-sample",
        source_tier: "B_textbook",
        kind: "textbook",
        title: { en: "SCERT Sample Textbook" },
        publisher: "SCERT Kerala",
        url: "https://scert.kerala.gov.in/",
        accessed_at: "2026-11-28",
        last_verified: "2026-11-28",
        verified_status: "verified",
      },
    ],
    [
      "unverified-src",
      {
        source_id: "unverified-src",
        source_tier: "F_secondary",
        kind: "secondary_reference",
        title: { en: "Pending Source" },
        publisher: "Unknown",
        url: "https://example.org/",
        accessed_at: "2026-11-28",
        last_verified: "2026-11-28",
        verified_status: "unverified",
        notes: "Awaiting verification",
      },
    ],
  ]);
}

function makeLesson(overrides: Partial<LessonDocument> = {}): LessonDocument {
  return {
    lesson_id: "sample-lesson",
    module_id: "kerala-renaissance",
    topic_id: "kerala-renaissance-overview",
    title: { en: "Sample Topic", ml: "മാതൃകാ പാഠം" },
    estimated_read_minutes: 6,
    workflow_state: "draft",
    last_verified: "2026-11-28",
    must_know_summary: {
      en: ["Line 1 summary text"],
      ml: ["വരി 1 സംഗ്രഹം"],
    },
    key_facts_table: [
      {
        fact_id: "fact-1",
        label: { en: "Fact", ml: "വസ്തുത" },
        detail: { en: "Verified detail", ml: "സാക്ഷ്യപ്പെടുത്തിയ വിവരം" },
        citation_ids: ["cit-1"],
      },
    ],
    mnemonics: [
      {
        target_concept: { en: "Concept", ml: "ആശയം" },
        hook: { en: "Hook EN", ml: "സൂത്രം ML" },
      },
    ],
    asked_before_refs: [],
    practice_mcqs: [
      {
        mcq_id: "mcq-1",
        stem: { en: "Question?", ml: "ചോദ്യം?" },
        options: {
          A: { en: "Opt A", ml: "ഓപ്ഷൻ A" },
          B: { en: "Opt B", ml: "ഓപ്ഷൻ B" },
          C: { en: "Opt C", ml: "ഓപ്ഷൻ C" },
          D: { en: "Opt D", ml: "ഓപ്ഷൻ D" },
        },
        correct_option: "A",
        explanation: { en: "Reason", ml: "കാരണം" },
        citation_ids: ["cit-1"],
      },
    ],
    citations: [
      {
        citation_id: "cit-1",
        source_id: "scert-sample",
        source_tier: "B_textbook",
        url: "https://scert.kerala.gov.in/",
        accessed_at: "2026-11-28",
        last_verified: "2026-11-28",
        location: { textbook_id: "scert-kl-10", chapter_no: 1, page_from: 10 },
      },
    ],
    ...overrides,
  };
}

test("citation audit passes for fully cited lesson and flags expired facts", async () => {
  const hierarchy = await loadHierarchy();
  const registry = makeRegistry();

  const clean = evaluateCitationAudit(makeLesson(), registry, hierarchy, "2026-11-28");
  assert.equal(clean.ok, true);
  assert.equal(clean.should_quarantine_unverified, false);

  const expiredLesson = makeLesson({
    citations: [
      {
        citation_id: "cit-1",
        source_id: "scert-sample",
        source_tier: "B_textbook",
        url: "https://scert.kerala.gov.in/",
        accessed_at: "2025-01-01",
        last_verified: "2025-01-01",
        expiry: {
          is_time_sensitive: true,
          expires_at: "2026-01-01",
          status: "fresh",
        },
        location: { document_section: "Monthly Bulletin" },
      },
    ],
  });
  const expiredAudit = evaluateCitationAudit(expiredLesson, registry, hierarchy, "2026-11-28");
  assert.equal(expiredAudit.staleness_flags.length, 1);
  assert.equal(expiredAudit.staleness_flags[0]?.status, "expired");
});

test("missing or unverified citations trigger UNVERIFIED quarantine item", async () => {
  const hierarchy = await loadHierarchy();
  const registry = makeRegistry();

  const uncited = makeLesson({
    key_facts_table: [
      {
        fact_id: "fact-uncited",
        label: { en: "Claim", ml: "വാദം" },
        detail: { en: "No source", ml: "ഉറവിടമില്ല" },
        citation_ids: [],
      },
    ],
  });
  const resUncited = evaluateCitationAudit(uncited, registry, hierarchy, "2026-11-28");
  assert.equal(resUncited.ok, false);
  assert.equal(resUncited.should_quarantine_unverified, true);
  assert.equal(resUncited.quarantine_item?.queue_type, "unverified_citation");

  const pointingToUnverified = makeLesson({
    citations: [
      {
        citation_id: "cit-1",
        source_id: "unverified-src",
        source_tier: "F_secondary",
        is_secondary: true,
        url: "https://example.org/",
        accessed_at: "2026-11-28",
        last_verified: "2026-11-28",
        location: { document_section: "Section 1" },
      },
    ],
  });
  const resUnvSrc = evaluateCitationAudit(pointingToUnverified, registry, hierarchy, "2026-11-28");
  assert.equal(resUnvSrc.ok, false);
  assert.equal(resUnvSrc.should_quarantine_unverified, true);
});

test("Unicode NFC preserves Malayalam chillu letters and i18n parity catches missing keys", () => {
  const chilluSample = "കേരളം മുൻപന്തിയിൽ നിൽക്കുന്നു";
  assert.equal(normalizeMalayalamText(chilluSample), chilluSample);

  const parityOk = verifyI18nParity({ a: "Hi", b: { c: "Yes" } }, { a: "ഹായ്", b: { c: "അതെ" } });
  assert.equal(parityOk.ok, true);

  const parityMissing = verifyI18nParity({ a: "Hi", extra: "Missing" }, { a: "ഹായ്" });
  assert.equal(parityMissing.ok, false);
  assert.deepEqual(parityMissing.missingInMl, ["extra"]);
});
