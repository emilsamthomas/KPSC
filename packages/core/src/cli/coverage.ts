import path from "node:path";
import { fileURLToPath } from "node:url";
import { computeCoverageMatrix } from "../coverage.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../../..");

const matrix = await computeCoverageMatrix(repoRoot);

console.log(
  `KPSC Coverage Matrix — Exams: ${matrix.totals.exams_total} ` +
    `(ingested=${matrix.totals.exams_ingested}, pending=${matrix.totals.exams_pending}) | ` +
    `Modules: ${matrix.totals.modules_total} (special_topics=${matrix.totals.special_topics_count}, topics=${matrix.totals.topics_total})`,
);
console.log("");

for (const exam of matrix.exams) {
  console.log(
    `- [${exam.syllabus_source.toUpperCase()} | scoring:${exam.scoring_status}] ${exam.exam_id} ` +
      `(${exam.level}) — lines=${exam.summary.total_lines}, lessons=${exam.summary.lines_with_lessons}, ` +
      `textbook_mapped=${exam.summary.lines_with_textbooks}, pq_tagged=${exam.summary.lines_with_questions}`,
  );
}
