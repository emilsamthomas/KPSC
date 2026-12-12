import path from "node:path";
import { fileURLToPath } from "node:url";
import { validateRepository } from "../validator.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../../..");

const report = await validateRepository(repoRoot);

console.log(
  `KPSC Self-Study Validation: checked ${report.checkedFiles} files ` +
    `(sources=${report.stats.sources}, textbooks=${report.stats.textbooks}, ` +
    `modules=${report.stats.modules}, lessons=${report.stats.lessons}, ` +
    `exams=${report.stats.exams}, papers=${report.stats.papers}, ` +
    `queues=${report.stats.reviewItems})`,
);

if (report.warnings.length > 0) {
  console.warn("\nWarnings:");
  for (const w of report.warnings) {
    console.warn(`  - ${w}`);
  }
}

if (report.quarantinedItems.length > 0) {
  console.warn(`\nQuarantined to UNVERIFIED (${report.quarantinedItems.length}):`);
  for (const q of report.quarantinedItems) {
    console.warn(`  - ${q.entity_id}: ${q.reason}`);
  }
}

if (!report.ok) {
  console.error("\nValidation Errors:");
  for (const e of report.errors) {
    console.error(`  - ${e}`);
  }
  process.exit(1);
}

console.log("\nAll schemas, citations, access rules, and i18n parity checks passed.");
