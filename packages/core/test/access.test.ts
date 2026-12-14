import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  authorizeRoute,
  canTransitionWorkflow,
  getEffectivePermissions,
  hasPermission,
} from "../src/access.ts";
import type { AccessRulesConfig } from "../src/types.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../..");

async function loadRules(): Promise<AccessRulesConfig> {
  const raw = await readFile(path.join(repoRoot, "config", "access-rules.json"), "utf8");
  return JSON.parse(raw) as AccessRulesConfig;
}

test("role inheritance resolves cumulative permissions accurately", async () => {
  const rules = await loadRules();
  const publicPerms = getEffectivePermissions(rules, "public");
  const memberPerms = getEffectivePermissions(rules, "member");
  const reviewerPerms = getEffectivePermissions(rules, "reviewer");

  assert.equal(publicPerms.has("lessons:read"), true);
  assert.equal(publicPerms.has("mock_tests:full"), true);
  assert.equal(publicPerms.has("textbook_library:read_search"), true);
  assert.equal(publicPerms.has("study_plan:personalized"), true);
  assert.equal(memberPerms.has("lessons:read"), true);
  assert.equal(memberPerms.has("mock_tests:full"), true);
  assert.equal(memberPerms.has("lessons:approve_publish"), false);
  assert.equal(hasPermission(rules, "reviewer", "lessons:approve_publish"), true);
  assert.equal(reviewerPerms.has("invites:issue_revoke"), false);
  assert.equal(hasPermission(rules, "admin", "invites:issue_revoke"), true);
});

test("route authorization enforces open public study access and fail-closed API defaults", async () => {
  const rules = await loadRules();

  assert.equal(authorizeRoute(rules, "public", "web", "/lessons/demo").allowed, true);
  assert.equal(authorizeRoute(rules, "public", "web", "/mocks/ldc-1").allowed, true);
  assert.equal(authorizeRoute(rules, "public", "web", "/library").allowed, true);
  assert.equal(authorizeRoute(rules, "public", "web", "/planner").allowed, true);
  assert.equal(authorizeRoute(rules, "public", "api", "/api/health").allowed, true);
  assert.equal(authorizeRoute(rules, "public", "api", "/api/auth/me").allowed, true);
  assert.equal(authorizeRoute(rules, "public", "api", "/api/auth/register").allowed, true);
  assert.equal(authorizeRoute(rules, "public", "api", "/api/error-reports").allowed, true);
  assert.equal(authorizeRoute(rules, "public", "api", "/api/sync/study-state").allowed, false);
  assert.equal(authorizeRoute(rules, "member", "api", "/api/sync/study-state").allowed, true);

  // Fail closed on unmatched API routes regardless of role
  assert.equal(authorizeRoute(rules, "admin", "api", "/api/undocumented").allowed, false);
});

test("workflow transitions block publishing without reviewer sign-off and complete citations", async () => {
  const rules = await loadRules();

  const contribPublish = canTransitionWorkflow(
    rules,
    "contributor",
    "reviewer_approval",
    "published",
    { hasAllCitations: true, hasReviewerSignoff: true },
  );
  assert.equal(contribPublish.allowed, false);

  const reviewerNoCitations = canTransitionWorkflow(
    rules,
    "reviewer",
    "reviewer_approval",
    "published",
    { hasAllCitations: false, hasReviewerSignoff: true },
  );
  assert.equal(reviewerNoCitations.allowed, false);

  const reviewerNoSignoff = canTransitionWorkflow(
    rules,
    "reviewer",
    "reviewer_approval",
    "published",
    { hasAllCitations: true, hasReviewerSignoff: false },
  );
  assert.equal(reviewerNoSignoff.allowed, false);

  const validPublish = canTransitionWorkflow(
    rules,
    "reviewer",
    "reviewer_approval",
    "published",
    { hasAllCitations: true, hasReviewerSignoff: true },
  );
  assert.equal(validPublish.allowed, true);
});
