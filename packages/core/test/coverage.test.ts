import assert from "node:assert/strict";
import { mkdtemp, cp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { computeCoverageMatrix } from "../src/coverage.ts";
import { verifyLessonFile } from "../src/cli/verify-lesson.ts";
import { validateRepository } from "../src/validator.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../..");

test("coverage matrix discovers all configured exams with confirmed scoring and excludes unverified lessons from content_ready_pct", async () => {
  const matrix = await computeCoverageMatrix(repoRoot);
  assert.equal(matrix.totals.exams_total, 18);
  assert.equal(matrix.totals.exams_ingested, 18);
  assert.equal(matrix.totals.exams_pending, 0);
  assert.equal(matrix.totals.special_topics_count, 15);
  const ingested = matrix.exams.filter((e) => e.syllabus_source === "official_pdf");
  const pending = matrix.exams.filter((e) => e.syllabus_source === "pending");
  assert.ok(matrix.exams.every((e) => e.scoring_status === "confirmed" && e.scoring_rule?.negative_fraction === 0.3333));
  assert.ok(ingested.every((e) => e.summary.total_lines > 0 && e.summary.syllabus_mapped_pct === 100));
  assert.ok(pending.every((e) => e.summary.total_lines === 0 && e.summary.syllabus_mapped_pct === 0 && e.summary.content_ready_pct === 0));
  assert.ok(matrix.totals.published_verified_lessons >= 31);
});

test("verifyLessonFile stamps verified_by and verified_at and increments published_verified_lessons", async () => {
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), "kpsc-verify-lesson-"));
  try {
    await cp(path.join(repoRoot, "content"), path.join(tmpDir, "content"), { recursive: true });
    await cp(path.join(repoRoot, "config"), path.join(tmpDir, "config"), { recursive: true });
    await cp(path.join(repoRoot, "schemas"), path.join(tmpDir, "schemas"), { recursive: true });

    const baseline = await computeCoverageMatrix(tmpDir);
    const lessonFile = path.join(tmpDir, "content", "lessons", "lesson-kerala-renaissance-foundations.json");
    const { readFile } = await import("node:fs/promises");
    const rawLesson = JSON.parse(await readFile(lessonFile, "utf8"));
    delete rawLesson.verified_by;
    delete rawLesson.verified_at;
    for (const m of rawLesson.practice_mcqs) delete m.confidence;
    await writeFile(lessonFile, `${JSON.stringify(rawLesson, null, 2)}\n`, "utf8");

    const beforeMatrix = await computeCoverageMatrix(tmpDir);
    assert.equal(beforeMatrix.totals.published_verified_lessons, baseline.totals.published_verified_lessons - 1);

    const stamped = await verifyLessonFile(
      tmpDir,
      "lesson-kerala-renaissance-foundations",
      "emilsamthomas",
      "2026-12-12T12:00:00Z",
    );
    assert.equal(stamped.verified_by, "emilsamthomas");
    assert.equal(stamped.verified_at, "2026-12-12T12:00:00Z");
    assert.equal(stamped.verified_mcqs, rawLesson.practice_mcqs.length);

    const validation = await validateRepository(tmpDir, { referenceDateIso: "2026-12-12" });
    assert.equal(validation.ok, true, validation.errors.join("; "));

    const matrix = await computeCoverageMatrix(tmpDir);
    assert.equal(matrix.totals.published_verified_lessons, baseline.totals.published_verified_lessons);
    const deg = matrix.exams.find((e) => e.exam_id === "degree-prelims");
    assert.ok(
      deg &&
        deg.summary.published_lessons > 0 &&
        deg.summary.verified_lessons === deg.summary.published_lessons &&
        deg.summary.topics_with_verified_lessons >= 1 &&
        deg.summary.content_ready_pct > 0,
    );
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
});

test("adding a new exam config updates coverage matrix and validation with zero code changes", async () => {
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), "kpsc-dummy-exam-"));
  try {
    await cp(path.join(repoRoot, "content"), path.join(tmpDir, "content"), { recursive: true });
    await cp(path.join(repoRoot, "config"), path.join(tmpDir, "config"), { recursive: true });
    await cp(path.join(repoRoot, "schemas"), path.join(tmpDir, "schemas"), { recursive: true });

    const dummyExam = {
      exam_id: "dummy-zero-code-exam",
      title: { en: "Dummy Zero-Code Test Exam", ml: "ഡമ്മി സീറോ-കോഡ് പരീക്ഷ" },
      syllabus_source: "official_pdf",
      category_numbers: ["999/2026"],
      level: "sslc",
      volume_tier: "tier1_high",
      stages: ["prelims"],
      pattern: {
        status: "confirmed",
        total_questions: 100,
        total_marks: 100,
        duration_minutes: 75,
        medium_options: ["ml", "en"],
        sections: [
          {
            section_id: "sec-1",
            title: { en: "Core", ml: "കോർ" },
            question_count: 100,
            marks: 100,
          },
        ],
      },
      scoring: {
        status: "confirmed",
        marks_per_question: 1,
        negative_marking: {
          enabled: true,
          penalty_per_wrong: 0.3333,
          penalty_fraction_label: "1/3",
        },
        cancelled_question_policy: "exclude_and_rescale",
        rounding_precision: 2,
      },
      syllabus_source_ids: ["kpsc-official-portal"],
      syllabus_units: [
        {
          unit_id: "u1",
          title: { en: "Kerala Renaissance", ml: "കേരള നവോത്ഥാനം" },
          marks_weight: 20,
          lines: [
            {
              syllabus_line_id: "dummy-line-1",
              text: { en: "Social Reformers", ml: "സാമൂഹിക പരിഷ്കർത്താക്കൾ" },
              topic_ids: ["kerala-renaissance-reformers"],
              textbook_refs: [
                {
                  textbook_id: "scert-sample-10",
                  chapter_no: 1,
                  page_from: 10,
                  page_to: 14,
                },
              ],
            },
          ],
        },
      ],
    };

    await writeFile(
      path.join(tmpDir, "content", "exams", "dummy-zero-code-exam.json"),
      JSON.stringify(dummyExam, null, 2),
      "utf8",
    );

    const validation = await validateRepository(tmpDir, { referenceDateIso: "2026-11-28" });
    assert.equal(validation.ok, true, validation.errors.join("; "));

    const matrix = await computeCoverageMatrix(tmpDir);
    assert.equal(matrix.totals.exams_total, 19);
    const found = matrix.exams.find((e) => e.exam_id === "dummy-zero-code-exam");
    assert.ok(found);
    assert.equal(found.summary.total_lines, 1);
    assert.equal(found.summary.lines_with_textbooks, 1);
    assert.deepEqual(found.referenced_module_ids, ["kerala-renaissance"]);
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
});
