import { listReviewQueue } from "../review-queue.ts";

const repoRoot = process.cwd();
const items = await listReviewQueue(repoRoot);
const openCount = items.filter((i) => i.status === "open" || i.status === "in_review").length;
const byType: Record<string, number> = {};
for (const item of items) {
  byType[item.queue_type] = (byType[item.queue_type] ?? 0) + 1;
}

console.log(
  JSON.stringify(
    {
      total: items.length,
      open_or_in_review: openCount,
      by_queue_type: byType,
      items: items.map((i) => ({
        item_id: i.item_id,
        queue_type: i.queue_type,
        entity_type: i.entity_type,
        entity_id: i.entity_id,
        status: i.status,
        reason: i.reason,
      })),
    },
    null,
    2,
  ),
);
