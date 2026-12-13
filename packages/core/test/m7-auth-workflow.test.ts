import assert from "node:assert/strict";
import { cp, mkdtemp, readFile, rm } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createKpscHttpServer } from "../../../apps/api/src/server.ts";
import {
  approveWaitlistApplication,
  issueInviteCode,
  issueSingleUseResetCode,
  recoverUserAccount,
  redeemInviteCode,
  submitWaitlistApplication,
  verifySessionToken,
} from "../src/auth.ts";
import { createEmptyProgressSnapshot } from "../src/progress-sync.ts";
import type { LessonDocument } from "../src/types.ts";
import { validateRepository } from "../src/validator.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../..");

async function setupIsolatedRepo(prefix: string): Promise<string> {
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), prefix));
  await Promise.all([
    cp(path.join(repoRoot, "config"), path.join(tmpDir, "config"), { recursive: true }),
    cp(path.join(repoRoot, "schemas"), path.join(tmpDir, "schemas"), { recursive: true }),
    cp(path.join(repoRoot, "content", "sources"), path.join(tmpDir, "content", "sources"), {
      recursive: true,
    }),
    cp(path.join(repoRoot, "content", "modules"), path.join(tmpDir, "content", "modules"), {
      recursive: true,
    }),
    cp(path.join(repoRoot, "content", "textbooks"), path.join(tmpDir, "content", "textbooks"), {
      recursive: true,
    }),
    cp(path.join(repoRoot, "content", "exams"), path.join(tmpDir, "content", "exams"), {
      recursive: true,
    }),
  ]);
  return tmpDir;
}

test("M7 invite issuance, scrypt hashing, single-use guard, and recovery rotation leave zero plaintext secrets on disk", async () => {
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), "kpsc-m7-auth-"));
  try {
    await cp(path.join(repoRoot, "config"), path.join(tmpDir, "config"), { recursive: true });

    const invite = issueInviteCode(tmpDir, {
      issuedBy: "admin-root",
      targetRole: "member",
      maxUses: 1,
      expiresInDays: 7,
      note: "Batch 1 invite",
    });
    assert.match(invite.invite_code, /^KPSC-[A-Z0-9]{4}-[A-Z0-9]{4}$/);

    const redeemed = redeemInviteCode(tmpDir, {
      inviteCode: invite.invite_code,
      handle: "Anjali.KPSC",
      passphrase: "kerala-psc-passphrase",
    });
    assert.equal(redeemed.user.handle, "anjali.kpsc");
    assert.equal(redeemed.user.role, "member");
    assert.match(redeemed.recovery_code, /^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    assert.ok(verifySessionToken(tmpDir, redeemed.session_token));

    // Verify raw SQLite stores zero plaintext invite codes, passphrases, or recovery codes
    const db = new DatabaseSync(path.join(tmpDir, "storage", "auth", "kpsc_auth.sqlite"), {
      readOnly: true,
    });
    try {
      const inviteRows = db.prepare("SELECT code_hash, code_hint FROM invites").all() as Array<{
        code_hash: string;
        code_hint: string;
      }>;
      assert.equal(inviteRows.length, 1);
      assert.notEqual(inviteRows[0]!.code_hash, invite.invite_code);
      assert.equal(inviteRows[0]!.code_hash.length, 64);

      const userRow = db
        .prepare("SELECT password_hash, recovery_hash FROM users WHERE user_id = ?")
        .get(redeemed.user.user_id) as { password_hash: string; recovery_hash: string };
      assert.equal(userRow.password_hash.includes("kerala-psc-passphrase"), false);
      assert.equal(userRow.recovery_hash.includes(redeemed.recovery_code), false);
      assert.equal(userRow.password_hash.length, 128);
      assert.equal(userRow.recovery_hash.length, 128);
    } finally {
      db.close();
    }

    // Single-use invite must reject second redemption
    assert.throws(
      () =>
        redeemInviteCode(tmpDir, {
          inviteCode: invite.invite_code,
          handle: "second.user",
          passphrase: "another-valid-password",
        }),
      /usage limit|exhausted/i,
    );

    // Recovery rotates recovery code, bumps session_version, and invalidates old session tokens
    const recovered = recoverUserAccount(tmpDir, {
      handle: "anjali.kpsc",
      recoveryCode: redeemed.recovery_code,
      newPassphrase: "rotated-new-passphrase",
    });
    assert.notEqual(recovered.recovery_code, redeemed.recovery_code);
    assert.equal(recovered.user.session_version, 2);
    assert.equal(verifySessionToken(tmpDir, redeemed.session_token), null);
    assert.ok(verifySessionToken(tmpDir, recovered.session_token));

    // Single-use 15-min admin reset code works once and fails on replay
    const reset = issueSingleUseResetCode(tmpDir, { userId: redeemed.user.user_id, ttlMinutes: 15 });
    const recovered2 = recoverUserAccount(tmpDir, {
      handle: "anjali.kpsc",
      resetCode: reset.reset_code,
      newPassphrase: "third-passphrase-value",
    });
    assert.equal(recovered2.user.session_version, 3);
    assert.throws(
      () =>
        recoverUserAccount(tmpDir, {
          handle: "anjali.kpsc",
          resetCode: reset.reset_code,
          newPassphrase: "replay-should-fail",
        }),
      /invalid or expired/i,
    );
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
});

test("M7 live HTTP server ignores x-kpsc-role spoofing, honors Firebase __session cookies, prevents IDOR, and invalidates revoked users", async () => {
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), "kpsc-m7-http-"));
  await cp(path.join(repoRoot, "config"), path.join(tmpDir, "config"), { recursive: true });
  await cp(path.join(repoRoot, "content", "exams"), path.join(tmpDir, "content", "exams"), {
    recursive: true,
  });

  const adminInvite = issueInviteCode(tmpDir, { issuedBy: "bootstrap", targetRole: "admin" });
  const invA = issueInviteCode(tmpDir, { issuedBy: "bootstrap", targetRole: "member" });
  const invB = issueInviteCode(tmpDir, { issuedBy: "bootstrap", targetRole: "member" });

  const server = createKpscHttpServer(tmpDir);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // 1) Spoofed x-kpsc-role: admin must still receive 403 and Cache-Control: private, no-store
    for (const protectedPath of [
      "/api/admin/invites",
      "/api/reviewer/queue",
      "/api/mocks/list",
      "/api/textbooks/search?q=Kerala",
    ]) {
      const res = await fetch(`${baseUrl}${protectedPath}`, {
        headers: { "x-kpsc-role": "admin" },
      });
      assert.equal(res.status, 403, `Expected 403 on ${protectedPath} with spoofed header`);
      assert.equal(res.headers.get("cache-control"), "private, no-store");
    }

    // 2) Redeem invite via HTTP and test Firebase Hosting __session forwarding cookie
    const redeemRes = await fetch(`${baseUrl}/api/auth/redeem`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        invite_code: invA.invite_code,
        handle: "member.alpha",
        passphrase: "member-alpha-secret",
      }),
    });
    assert.equal(redeemRes.status, 201);
    const setCookies = redeemRes.headers.getSetCookie();
    assert.ok(setCookies.some((c) => c.startsWith("kpsc_session=")));
    const fbCookieLine = setCookies.find((c) => c.startsWith("__session="));
    assert.ok(fbCookieLine, "Expected __session cookie for Firebase Hosting rewrite parity");
    assert.ok(fbCookieLine.includes("HttpOnly"));
    const fbCookiePair = fbCookieLine.split(";")[0]!;
    const redeemBody = (await redeemRes.json()) as { user: { user_id: string } };
    const memberAId = redeemBody.user.user_id;

    // Request sending ONLY Cookie: __session=...
    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: fbCookiePair },
    });
    assert.equal(meRes.status, 200);
    const meJson = (await meRes.json()) as { authenticated: boolean; role: string };
    assert.equal(meJson.authenticated, true);
    assert.equal(meJson.role, "member");

    const mocksRes = await fetch(`${baseUrl}/api/mocks/list`, {
      headers: { Cookie: fbCookiePair },
    });
    assert.equal(mocksRes.status, 200);

    // 3) Create Member B and verify IDOR protection on /api/sync/progress
    const redeemB = await fetch(`${baseUrl}/api/auth/redeem`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        invite_code: invB.invite_code,
        handle: "member.beta",
        passphrase: "member-beta-secret",
      }),
    });
    assert.equal(redeemB.status, 201);
    const cookieB = redeemB.headers.getSetCookie().find((c) => c.startsWith("kpsc_session="))!.split(";")[0]!;
    const bodyB = (await redeemB.json()) as { user: { user_id: string } };

    const idorGet = await fetch(`${baseUrl}/api/sync/progress?user_id=${encodeURIComponent(memberAId)}`, {
      headers: { Cookie: cookieB },
    });
    assert.equal(idorGet.status, 403);

    const ownSnap = createEmptyProgressSnapshot(bodyB.user.user_id, "2026-12-13T10:00:00.000Z");
    const ownPost = await fetch(`${baseUrl}/api/sync/progress`, {
      method: "POST",
      headers: { Cookie: cookieB, "Content-Type": "application/json" },
      body: JSON.stringify({ snapshot: ownSnap }),
    });
    assert.equal(ownPost.status, 200);

    // 4) Admin revokes Member B -> existing cookie immediately drops back to public / 403
    const adminRedeem = await fetch(`${baseUrl}/api/auth/redeem`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        invite_code: adminInvite.invite_code,
        handle: "emil.admin",
        passphrase: "admin-super-secret",
      }),
    });
    const adminCookie = adminRedeem.headers.getSetCookie().find((c) => c.startsWith("kpsc_session="))!.split(";")[0]!;

    const revokeRes = await fetch(`${baseUrl}/api/admin/users/role`, {
      method: "POST",
      headers: { Cookie: adminCookie, "Content-Type": "application/json" },
      body: JSON.stringify({ user_id: bodyB.user.user_id, status: "revoked" }),
    });
    assert.equal(revokeRes.status, 200);

    const revokedMocks = await fetch(`${baseUrl}/api/mocks/list`, {
      headers: { Cookie: cookieB },
    });
    assert.equal(revokedMocks.status, 403);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await rm(tmpDir, { recursive: true, force: true });
  }
});

test("M7 waitlist application and admin approval flow issues valid single-use invites", async () => {
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), "kpsc-m7-waitlist-"));
  try {
    await cp(path.join(repoRoot, "config"), path.join(tmpDir, "config"), { recursive: true });
    const appEntry = submitWaitlistApplication(tmpDir, {
      handleOrName: "Rinju Aspirant",
      targetExamIds: ["degree-prelims", "sslc-prelims-ldc"],
      note: "Self-study batch",
    });
    assert.equal(appEntry.status, "pending");

    const approved = approveWaitlistApplication(tmpDir, {
      entryId: appEntry.entry_id,
      approvedBy: "admin-1",
      targetRole: "member",
    });
    assert.equal(approved.entry.status, "approved");
    assert.match(approved.invite.invite_code, /^KPSC-[A-Z0-9]{4}-[A-Z0-9]{4}$/);

    const redeemed = redeemInviteCode(tmpDir, {
      inviteCode: approved.invite.invite_code,
      handle: "rinju.member",
      passphrase: "rinju-strong-passphrase",
    });
    assert.equal(redeemed.user.role, "member");
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
});

test("M7 contributor workflow quarantines missing citations and requires reviewer sign-off before publish", async () => {
  const tmpDir = await setupIsolatedRepo("kpsc-m7-workflow-");
  const baseLessonRaw = await readFile(
    path.join(repoRoot, "content", "lessons", "lesson-kerala-renaissance-foundations.json"),
    "utf8",
  );
  const templateLesson = JSON.parse(baseLessonRaw) as LessonDocument;

  const contribInv = issueInviteCode(tmpDir, { issuedBy: "root", targetRole: "contributor" });
  const reviewerInv = issueInviteCode(tmpDir, { issuedBy: "root", targetRole: "reviewer" });
  const memberInv = issueInviteCode(tmpDir, { issuedBy: "root", targetRole: "member" });

  const server = createKpscHttpServer(tmpDir);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  async function redeemCookie(code: string, handle: string): Promise<string> {
    const res = await fetch(`${baseUrl}/api/auth/redeem`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ invite_code: code, handle, passphrase: "workflow-password-123" }),
    });
    assert.equal(res.status, 201);
    return res.headers.getSetCookie().find((c) => c.startsWith("kpsc_session="))!.split(";")[0]!;
  }

  try {
    const contribCookie = await redeemCookie(contribInv.invite_code, "writer.one");
    const reviewerCookie = await redeemCookie(reviewerInv.invite_code, "editor.one");
    const memberCookie = await redeemCookie(memberInv.invite_code, "reader.one");

    const draftLesson: LessonDocument = {
      ...templateLesson,
      lesson_id: "lesson-m7-workflow-demo",
      workflow_state: "draft",
      citations: templateLesson.citations.map((c, idx) =>
        idx === 0 ? { ...c, source_id: "broken-missing-source" } : c,
      ),
    };

    // Member cannot save drafts (403)
    const memberAttempt = await fetch(`${baseUrl}/api/contributor/drafts`, {
      method: "POST",
      headers: { Cookie: memberCookie, "Content-Type": "application/json" },
      body: JSON.stringify({ lesson: draftLesson }),
    });
    assert.equal(memberAttempt.status, 403);

    // Contributor saves broken draft and submits -> goes to unverified quarantine
    const saveBad = await fetch(`${baseUrl}/api/contributor/drafts`, {
      method: "POST",
      headers: { Cookie: contribCookie, "Content-Type": "application/json" },
      body: JSON.stringify({ lesson: draftLesson }),
    });
    assert.equal(saveBad.status, 200);

    const submitBad = await fetch(`${baseUrl}/api/contributor/drafts/submit`, {
      method: "POST",
      headers: { Cookie: contribCookie, "Content-Type": "application/json" },
      body: JSON.stringify({ lesson_id: draftLesson.lesson_id }),
    });
    assert.equal(submitBad.status, 200);
    const submitBadJson = (await submitBad.json()) as {
      ok: boolean;
      workflow_state: string;
      review_item: { item_id: string };
    };
    assert.equal(submitBadJson.ok, false);
    assert.equal(submitBadJson.workflow_state, "unverified");
    assert.equal(submitBadJson.review_item.item_id, `unv-${draftLesson.lesson_id}`);

    // Reopen unverified draft, fix citation, and resubmit -> source_check
    const reopen = await fetch(`${baseUrl}/api/contributor/drafts/reopen`, {
      method: "POST",
      headers: { Cookie: contribCookie, "Content-Type": "application/json" },
      body: JSON.stringify({ lesson_id: draftLesson.lesson_id }),
    });
    assert.equal(reopen.status, 200);

    const fixedDraft: LessonDocument = {
      ...templateLesson,
      lesson_id: "lesson-m7-workflow-demo",
      workflow_state: "draft",
    };
    await fetch(`${baseUrl}/api/contributor/drafts`, {
      method: "POST",
      headers: { Cookie: contribCookie, "Content-Type": "application/json" },
      body: JSON.stringify({ lesson: fixedDraft }),
    });

    const submitGood = await fetch(`${baseUrl}/api/contributor/drafts/submit`, {
      method: "POST",
      headers: { Cookie: contribCookie, "Content-Type": "application/json" },
      body: JSON.stringify({ lesson_id: fixedDraft.lesson_id }),
    });
    const submitGoodJson = (await submitGood.json()) as { ok: boolean; workflow_state: string };
    assert.equal(submitGoodJson.ok, true);
    assert.equal(submitGoodJson.workflow_state, "source_check");

    // Contributor MUST be blocked from self-approving or publishing
    const contribPublish = await fetch(`${baseUrl}/api/reviewer/drafts/publish`, {
      method: "POST",
      headers: { Cookie: contribCookie, "Content-Type": "application/json" },
      body: JSON.stringify({ lesson_id: fixedDraft.lesson_id }),
    });
    assert.equal(contribPublish.status, 403);

    // Reviewer records sign-off -> reviewer_approval, then publishes to content/lessons/
    const approveRes = await fetch(`${baseUrl}/api/reviewer/drafts/approve`, {
      method: "POST",
      headers: { Cookie: reviewerCookie, "Content-Type": "application/json" },
      body: JSON.stringify({ lesson_id: fixedDraft.lesson_id, notes: "Checked SCERT citations" }),
    });
    assert.equal(approveRes.status, 200);

    const publishRes = await fetch(`${baseUrl}/api/reviewer/drafts/publish`, {
      method: "POST",
      headers: { Cookie: reviewerCookie, "Content-Type": "application/json" },
      body: JSON.stringify({ lesson_id: fixedDraft.lesson_id }),
    });
    assert.equal(publishRes.status, 200);

    // Verify published file passes full repository validator cleanly
    const valReport = await validateRepository(tmpDir);
    assert.equal(valReport.ok, true, `Unexpected validation errors: ${valReport.errors.join("; ")}`);
    assert.equal(valReport.stats.lessons, 1);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await rm(tmpDir, { recursive: true, force: true });
  }
});

test("M7 static Astro pages exist and leak zero gated textbook prose or drafts", async () => {
  const distDir = path.join(repoRoot, "apps", "web", "dist");
  for (const rel of [
    "join/index.html",
    "library/index.html",
    "workspace/index.html",
    "mocks/index.html",
    "planner/index.html",
  ]) {
    const html = await readFile(path.join(distDir, rel), "utf8");
    assert.ok(html.length > 500, `Expected non-empty built HTML at ${rel}`);
    assert.equal(
      html.includes("The rapid spread of Bubonic Plague disrupted economic activity"),
      false,
      `Found textbook prose leak in ${rel}`,
    );
  }
});
