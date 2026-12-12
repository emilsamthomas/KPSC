import path from "node:path";
import { fileURLToPath } from "node:url";
import { computePaperAnalytics } from "../paper-analytics.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../../..");

const report = await computePaperAnalytics(repoRoot);
if (process.argv.includes("--json")) {
  console.log(JSON.stringify(report, null, 2));
} else {
  const { totals } = report;
  console.log(
    `KPSC Paper Analytics — Papers: ${totals.papers_total} | Questions: ${totals.questions_total} | Key Changed: ${totals.changed_total} | Cancelled: ${totals.cancelled_total} | Direct Textbook Hits: ${totals.direct_from_textbook_total} (${(totals.direct_from_textbook_rate * 100).toFixed(1)}%) | Repeated Groups: ${totals.repeated_groups_total}`,
  );
  for (const p of report.papers) {
    console.log(
      `  - ${p.paper_id} [${p.question_paper_code}] (${p.exam_date}): ${p.total_questions} Qs, changed=${p.changed_count}, cancelled=${p.cancelled_count}, direct_tb=${p.direct_from_textbook_count}, flagged=${p.flagged_count}`,
    );
  }
  console.log("\nTop Topics:");
  for (const t of report.topic_weightage.slice(0, 8)) {
    console.log(`  - ${t.topic_id}: ${t.question_count} (${t.share_percent}%) [tb=${t.direct_textbook_hits}]`);
  }
}
