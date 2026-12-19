import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createKpscHttpServer } from "../../../apps/api/src/server.ts";
import {
  approveWaitlistApplication,
  closeAuthDbForTests,
  issueInviteCode,
  issueSingleUseResetCode,
  recoverUserAccount,
  redeemInviteCode,
  submitWaitlistApplication,
  updateUserAccess,
  verifySessionToken,
  verifySessionTokenSignatureAndPeekUid,
} from "../src/auth.ts";
import type { LessonDocument } from "../src/types.ts";
import { validateRepository } from "../src/validator.ts";
import {
  approveDraftSourceCheck,
  publishApprovedDraft,
  reopenUnverifiedDraft,
  saveLessonDraft,
  submitLessonDraft,
  triageReviewItem,
} from "../src/workflow.ts";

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

    const redeemed = await redeemInviteCode(tmpDir, {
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
    await assert.rejects(
      () =>
        redeemInviteCode(tmpDir, {
          inviteCode: invite.invite_code,
          handle: "second.user",
          passphrase: "another-valid-password",
        }),
      /usage limit|exhausted/i,
    );

    // Recovery rotates recovery code, bumps session_version, and invalidates old session tokens
    const recovered = await recoverUserAccount(tmpDir, {
      handle: "anjali.kpsc",
      recoveryCode: redeemed.recovery_code,
      newPassphrase: "rotated-new-passphrase",
    });
    assert.notEqual(recovered.recovery_code, redeemed.recovery_code);
    assert.equal(recovered.user.session_version, 2);
    assert.equal(verifySessionToken(tmpDir, redeemed.session_token), null);
    assert.ok(verifySessionToken(tmpDir, recovered.session_token));

    // verifySessionTokenSignatureAndPeekUid must accept valid signed token and reject forged/expired tokens
    assert.equal(
      verifySessionTokenSignatureAndPeekUid(tmpDir, recovered.session_token),
      recovered.user.user_id,
    );
    const forgedPayload = Buffer.from(
      JSON.stringify({ uid: "usr-forged-1234", role: "member", ver: 1, exp: Math.floor(Date.now() / 1000) + 3600 }),
      "utf8",
    ).toString("base64url");
    assert.equal(verifySessionTokenSignatureAndPeekUid(tmpDir, `${forgedPayload}.invalidsignature`), null);
    assert.equal(verifySessionTokenSignatureAndPeekUid(tmpDir, `${recovered.session_token}tampered`), null);

    // Single-use 15-min admin reset code works once and fails on replay
    const reset = issueSingleUseResetCode(tmpDir, { userId: redeemed.user.user_id, ttlMinutes: 15 });
    const recovered2 = await recoverUserAccount(tmpDir, {
      handle: "anjali.kpsc",
      resetCode: reset.reset_code,
      newPassphrase: "third-passphrase-value",
    });
    assert.equal(recovered2.user.session_version, 3);
    await assert.rejects(
      () =>
        recoverUserAccount(tmpDir, {
          handle: "anjali.kpsc",
          resetCode: reset.reset_code,
          newPassphrase: "replay-should-fail",
        }),
      /invalid or expired/i,
    );
  } finally {
    closeAuthDbForTests(tmpDir);
    await rm(tmpDir, { recursive: true, force: true });
  }
});

test("Lean Cloud Sync HTTP server enforces auth, __session cookies, IDOR, body caps, rightmost XFF rate limit, and error reports", async () => {
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), "kpsc-m7-http-"));
  await cp(path.join(repoRoot, "config"), path.join(tmpDir, "config"), { recursive: true });
  await cp(path.join(repoRoot, "content", "exams"), path.join(tmpDir, "content", "exams"), {
    recursive: true,
  });
  await cp(path.join(repoRoot, "content", "calendar"), path.join(tmpDir, "content", "calendar"), {
    recursive: true,
  });

  const server = createKpscHttpServer(tmpDir);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // 1) Spoofed x-kpsc-role: admin must still receive 403 and Cache-Control: private, no-store
    const spoofRes = await fetch(`${baseUrl}/api/sync/study-state`, {
      headers: { "x-kpsc-role": "admin" },
    });
    assert.equal(spoofRes.status, 403);
    assert.equal(spoofRes.headers.get("cache-control"), "private, no-store");

    // 2) Public self-registration sets kpsc_session & __session HttpOnly cookies
    const regARes = await fetch(`${baseUrl}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ handle: "member.alpha", passphrase: "member-alpha-secret" }),
    });
    assert.equal(regARes.status, 201);
    const cookiesA = regARes.headers.getSetCookie();
    assert.ok(cookiesA.some((c) => c.startsWith("kpsc_session=")));
    const fbCookieLine = cookiesA.find((c) => c.startsWith("__session="));
    assert.ok(fbCookieLine && fbCookieLine.includes("HttpOnly"));
    const fbCookieA = fbCookieLine.split(";")[0]!;
    const regABody = (await regARes.json()) as {
      user: { user_id: string };
      recovery_code: string;
    };

    const meRes = await fetch(`${baseUrl}/api/auth/me`, { headers: { Cookie: fbCookieA } });
    assert.equal(meRes.status, 200);
    const meJson = (await meRes.json()) as { authenticated: boolean; role: string };
    assert.equal(meJson.authenticated, true);
    assert.equal(meJson.role, "member");

    // 3) Sync Member A bookmark, then recover -> old __session cookie invalidated
    const syncA = await fetch(`${baseUrl}/api/sync/study-state`, {
      method: "POST",
      headers: { Cookie: fbCookieA, "Content-Type": "application/json" },
      body: JSON.stringify({
        state: {
          version: 1,
          profile: {
            exam_id: "sslc-prelims-ldc",
            exam_date: "2027-06-30",
            hours_per_day: 2,
            language: "bilingual",
            onboarded: true,
            updated_at: "2026-12-15T10:00:00.000Z",
          },
          bookmarks: [
            {
              question_id: "alpha-q1",
              lesson_id: "lesson-1",
              topic_id: "topic-1",
              module_id: "mod-1",
              stem_en: "Alpha question?",
              stem_ml: "",
              correct_option: "A",
              correct_text_en: "Ans",
              correct_text_ml: "",
              explanation_en: "Exp",
              explanation_ml: "",
              created_at: "2026-12-15T10:00:00.000Z",
            },
          ],
          error_log: [],
        },
      }),
    });
    assert.equal(syncA.status, 200);

    // /api/alerts/feed reads synced local study state from storage/sync/study-state-<uid>.json
    const alertsFeedRes = await fetch(`${baseUrl}/api/alerts/feed`, {
      headers: { Cookie: fbCookieA },
    });
    assert.equal(alertsFeedRes.status, 200);
    assert.equal(alertsFeedRes.headers.get("x-frame-options"), "SAMEORIGIN");
    assert.equal(alertsFeedRes.headers.get("referrer-policy"), "strict-origin-when-cross-origin");
    const alertsFeedJson = (await alertsFeedRes.json()) as { ok: boolean; alerts: unknown[] };
    assert.equal(alertsFeedJson.ok, true);
    assert.ok(Array.isArray(alertsFeedJson.alerts));

    const recARes = await fetch(`${baseUrl}/api/auth/recover`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        handle: "member.alpha",
        recovery_code: regABody.recovery_code,
        new_passphrase: "member-alpha-rotated-secret",
      }),
    });
    assert.equal(recARes.status, 200);
    const oldMeRes = await fetch(`${baseUrl}/api/auth/me`, { headers: { Cookie: fbCookieA } });
    const oldMeJson = (await oldMeRes.json()) as { authenticated: boolean };
    assert.equal(oldMeJson.authenticated, false);

    // 4) Member B cannot see or overwrite Member A's state, and revocation immediately blocks Member B
    const regBRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ handle: "member.beta", passphrase: "member-beta-secret" }),
    });
    assert.equal(regBRes.status, 201);
    const cookieB = regBRes.headers.getSetCookie().find((c) => c.startsWith("kpsc_session="))!.split(";")[0]!;
    const bodyB = (await regBRes.json()) as { user: { user_id: string } };

    const bGet = await fetch(`${baseUrl}/api/sync/study-state?user_id=${encodeURIComponent(regABody.user.user_id)}`, {
      headers: { Cookie: cookieB },
    });
    assert.equal(bGet.status, 200);
    const bGetJson = (await bGet.json()) as { has_cloud_state: boolean };
    assert.equal(bGetJson.has_cloud_state, false);

    updateUserAccess(tmpDir, { userId: bodyB.user.user_id, status: "revoked" });
    const revokedSync = await fetch(`${baseUrl}/api/sync/study-state`, {
      headers: { Cookie: cookieB },
    });
    assert.equal(revokedSync.status, 403);

    // 5) /api/error-reports accepts valid report, returns 400 on malformed JSON, and 413 over 64 KB
    const errOk = await fetch(`${baseUrl}/api/error-reports`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        entity_type: "lesson",
        entity_id: "lesson-kerala-renaissance-foundations",
        reason: "Date formatting minor typo in fact #2",
      }),
    });
    assert.equal(errOk.status, 201);

    const errBadJson = await fetch(`${baseUrl}/api/error-reports`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "https://kpsc-self-study.web.app" },
      body: "{not-valid-json",
    });
    assert.equal(errBadJson.status, 400);
    assert.equal(errBadJson.headers.get("access-control-allow-origin"), "https://kpsc-self-study.web.app");

    const errHuge = await fetch(`${baseUrl}/api/error-reports`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "https://kpsc-self-study.web.app" },
      body: JSON.stringify({
        entity_type: "lesson",
        entity_id: "lesson-kerala-renaissance-foundations",
        reason: "x".repeat(70_000),
      }),
    });
    assert.equal(errHuge.status, 413);
    assert.equal(errHuge.headers.get("access-control-allow-origin"), "https://kpsc-self-study.web.app");

    // 6) Rate limiter reads rightmost X-Forwarded-For IP (ignoring changing leftmost spoofs) & includes CORS header on 429
    let got429 = false;
    for (let i = 0; i < 12; i++) {
      const loginFail = await fetch(`${baseUrl}/api/auth/login`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://kpsc-self-study.web.app",
          "X-Forwarded-For": `198.51.100.${i + 1}, 203.0.113.55`,
        },
        body: JSON.stringify({ handle: "member.alpha", passphrase: "wrong-password-123" }),
      });
      if (loginFail.status === 429) {
        assert.equal(loginFail.headers.get("access-control-allow-origin"), "https://kpsc-self-study.web.app");
        got429 = true;
        break;
      }
      assert.equal(loginFail.status, 401);
    }
    assert.equal(got429, true, "Expected 429 after repeated failures sharing rightmost X-Forwarded-For IP");

    // Disallowed origin must never receive Access-Control-Allow-Origin on 429
    const evil429 = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "https://evil.example",
        "X-Forwarded-For": "203.0.113.55",
      },
      body: JSON.stringify({ handle: "member.alpha", passphrase: "wrong-password-123" }),
    });
    assert.equal(evil429.status, 429);
    assert.equal(evil429.headers.get("access-control-allow-origin"), null);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    closeAuthDbForTests(tmpDir);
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

    const redeemed = await redeemInviteCode(tmpDir, {
      inviteCode: approved.invite.invite_code,
      handle: "rinju.member",
      passphrase: "rinju-strong-passphrase",
    });
    assert.equal(redeemed.user.role, "member");
  } finally {
    closeAuthDbForTests(tmpDir);
    await rm(tmpDir, { recursive: true, force: true });
  }
});

test("M7 contributor workflow quarantines missing citations, requires reviewer sign-off, and triages mismatched review filenames", async () => {
  const tmpDir = await setupIsolatedRepo("kpsc-m7-workflow-");
  const baseLessonRaw = await readFile(
    path.join(repoRoot, "content", "lessons", "lesson-kerala-renaissance-foundations.json"),
    "utf8",
  );
  const templateLesson = JSON.parse(baseLessonRaw) as LessonDocument;

  try {
    const draftLesson: LessonDocument = {
      ...templateLesson,
      lesson_id: "lesson-m7-workflow-demo",
      workflow_state: "draft",
      citations: templateLesson.citations.map((c, idx) =>
        idx === 0 ? { ...c, source_id: "broken-missing-source" } : c,
      ),
    };

    // Member cannot save drafts (ForbiddenRoleError)
    await assert.rejects(() =>
      saveLessonDraft(tmpDir, { actorId: "reader.one", actorRole: "member", lesson: draftLesson }),
    );

    // Contributor saves broken draft and submits -> unverified quarantine
    await saveLessonDraft(tmpDir, { actorId: "writer.one", actorRole: "contributor", lesson: draftLesson });
    const submitBad = await submitLessonDraft(tmpDir, {
      actorId: "writer.one",
      actorRole: "contributor",
      lessonId: draftLesson.lesson_id,
    });
    assert.equal(submitBad.ok, false);
    assert.equal(submitBad.workflow_state, "unverified");
    assert.equal(submitBad.review_item.item_id, `unv-${draftLesson.lesson_id}`);

    // Reopen unverified draft, fix citation, resubmit -> source_check
    await reopenUnverifiedDraft(tmpDir, {
      actorId: "writer.one",
      actorRole: "contributor",
      lessonId: draftLesson.lesson_id,
    });
    const fixedDraft: LessonDocument = {
      ...templateLesson,
      lesson_id: "lesson-m7-workflow-demo",
      workflow_state: "draft",
    };
    await saveLessonDraft(tmpDir, { actorId: "writer.one", actorRole: "contributor", lesson: fixedDraft });
    const submitGood = await submitLessonDraft(tmpDir, {
      actorId: "writer.one",
      actorRole: "contributor",
      lessonId: fixedDraft.lesson_id,
    });
    assert.equal(submitGood.ok, true);
    assert.equal(submitGood.workflow_state, "source_check");

    // Contributor MUST be blocked from approving or publishing
    await assert.rejects(() =>
      publishApprovedDraft(tmpDir, {
        reviewerId: "writer.one",
        reviewerRole: "contributor",
        lessonId: fixedDraft.lesson_id,
      }),
    );

    // Reviewer approves and publishes to content/lessons/
    await approveDraftSourceCheck(tmpDir, {
      reviewerId: "editor.one",
      reviewerRole: "reviewer",
      lessonId: fixedDraft.lesson_id,
      notes: "Checked SCERT citations",
    });
    await publishApprovedDraft(tmpDir, {
      reviewerId: "editor.one",
      reviewerRole: "reviewer",
      lessonId: fixedDraft.lesson_id,
    });

    // triageReviewItem matches item_id inside JSON even when filename differs from item_id
    const reviewDir = path.join(tmpDir, "content", "queues", "review");
    await mkdir(reviewDir, { recursive: true });
    await writeFile(
      path.join(reviewDir, "mismatch-filename.json"),
      JSON.stringify(
        {
          item_id: "err-internal-999",
          queue_type: "user_error_report",
          entity_type: "lesson",
          entity_id: fixedDraft.lesson_id,
          status: "open",
          reason: "Typo check",
          created_at: "2026-12-15T00:00:00Z",
        },
        null,
        2,
      ),
      "utf8",
    );
    const triaged = await triageReviewItem(tmpDir, {
      reviewerId: "editor.one",
      reviewerRole: "reviewer",
      itemId: "err-internal-999",
      status: "resolved",
      resolutionNote: "Fixed in published lesson",
    });
    assert.equal(triaged.status, "resolved");

    const valReport = await validateRepository(tmpDir);
    assert.equal(valReport.ok, true, `Unexpected validation errors: ${valReport.errors.join("; ")}`);
    assert.equal(valReport.stats.lessons, 1);
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
});

test("M7 static Astro pages verify active study routes and removal of orphan join/workspace pages", async () => {
  const distDir = path.join(repoRoot, "apps", "web", "dist");
  for (const rel of [
    "library/index.html",
    "mocks/index.html",
    "planner/index.html",
    "mistakes/index.html",
    "app/index.html",
  ]) {
    const html = await readFile(path.join(distDir, rel), "utf8");
    assert.ok(html.length > 500, `Expected non-empty built HTML at ${rel}`);
  }
  for (const orphan of ["join/index.html", "workspace/index.html"]) {
    await assert.rejects(() => stat(path.join(distDir, orphan)), `Expected removed orphan route ${orphan} to be absent`);
  }
});
