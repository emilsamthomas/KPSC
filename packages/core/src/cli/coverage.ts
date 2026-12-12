import path from "node:path";
import { fileURLToPath } from "node:url";
import { computeCoverageMatrix } from "../coverage.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../../..");

const matrix = await computeCoverageMatrix(repoRoot);

console.log(
  `KPSC Coverage Matrix — Exams: ${matrix.totals.exams_total} ` +
    `(ingested=${matrix.totals.exams_ingested}, pending=${matrix.totals.exams_pending}) | ` +
    `Modules: ${matrix.totals.modules_total} (special_topics=${matrix.totals.special_topics_count}, topics=${matrix.totals.topics_total}) | ` +
    `Verified Lessons: ${matrix.totals.published_verified_lessons} (${matrix.totals.topics_with_verified_lessons}/${matrix.totals.topics_total} topics)`,
);
console.log("");

for (const exam of matrix.exams) {
  console.log(
    `- [${exam.syllabus_source.toUpperCase()} | scoring:${exam.scoring_status}] ${exam.exam_id} ` +
      `(${exam.level}) — syllabus_mapped=${exam.summary.syllabus_mapped_pct}% (${exam.summary.lines_with_topics}/${exam.summary.total_lines} lines), ` +
      `content_ready=${exam.summary.content_ready_pct}% (${exam.summary.topics_with_verified_lessons}/${exam.summary.exam_topics_total} topics), ` +
      `textbook_mapped=${exam.summary.lines_with_textbooks}, pq_tagged=${exam.summary.lines_with_questions}`,
  );
}
