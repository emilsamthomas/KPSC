import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  exportFullBackupJson,
  exportStudyStateJson,
  isQuestionBookmarked,
  loadStudyState,
  MISTAKE_GRADUATION_STREAK,
  parseFullBackupJson,
  recordMistakeDrillAttempt,
  recordQuestionAttempt,
  recordQuestionAttemptsBatch,
  removeMistakeEntry,
  reopenGraduatedMistake,
  STUDY_STORAGE_KEY,
  toggleBookmark,
  updateBookmarkNote,
} from "../../../apps/web/src/lib/studyEngine.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../..");

function installMockLocalStorage(): Map<string, string> {
  const store = new Map<string, string>();
  (globalThis as unknown as { localStorage: unknown }).localStorage = {
    getItem(k: string) {
      return store.get(k) ?? null;
    },
    setItem(k: string, v: string) {
      store.set(k, v);
    },
  };
  return store;
}

const SAMPLE_OPTIONS = {
  A: { en: "1888 Aruvippuram", ml: "1888 അരുവിപ്പുറം" },
  B: { en: "1903 SNDP Yogam", ml: "1903 എസ്.എൻ.ഡി.പി" },
  C: { en: "1924 Vaikom", ml: "1924 വൈക്കം" },
  D: { en: "1936 Temple Entry", ml: "1936 ക്ഷേത്രപ്രവേശനം" },
};

test("Mistake Vault 2-in-a-row graduation, bookmarks, and full backup JSON roundtrip", () => {
  const store = installMockLocalStorage();

  // 1. Log a wrong attempt with 4 options and source_label
  recordQuestionAttempt({
    question_id: "q-test-001",
    lesson_id: "lesson-kerala-renaissance-foundations",
    topic_id: "kerala-renaissance-reformers",
    module_id: "kerala-renaissance",
    source_label: "080/2026 Q14",
    stem_en: "In which year was the Aruvippuram installation performed?",
    stem_ml: "അരുവിപ്പുറം പ്രതിഷ്ഠ നടന്ന വർഷം?",
    options: SAMPLE_OPTIONS,
    chosen_option: "B",
    correct_option: "A",
    correct_text_en: "1888 Aruvippuram",
    correct_text_ml: "1888 അരുവിപ്പുറം",
    explanation_en: "Sree Narayana Guru performed the Aruvippuram Shivapratishta in 1888.",
    explanation_ml: "1888-ൽ ശിവരാത്രി ദിനത്തിലാണ് അരുവിപ്പുറം പ്രതിഷ്ഠ നടന്നത്.",
  });

  let s = loadStudyState();
  assert.equal(s.error_log.length, 1);
  const firstErr = s.error_log[0]!;
  assert.equal(firstErr.source_label, "080/2026 Q14");
  assert.equal(firstErr.options?.A.en, "1888 Aruvippuram");
  assert.equal(firstErr.graduated, false);
  assert.equal(firstErr.consecutive_correct, 0);

  // 2. First right drill -> streak 1/2, not graduated yet
  const d1 = recordMistakeDrillAttempt("q-test-001", "A");
  assert.equal(d1.isCorrect, true);
  assert.equal(d1.streak, 1);
  assert.equal(d1.graduatedNow, false);

  // 3. Wrong drill resets streak to 0
  const dWrong = recordMistakeDrillAttempt("q-test-001", "C");
  assert.equal(dWrong.isCorrect, false);
  assert.equal(dWrong.streak, 0);
  assert.equal(dWrong.state.error_log[0]?.wrong_count, 2);

  // 4. Two right drills in a row graduate the mistake
  const r1 = recordMistakeDrillAttempt("q-test-001", "A");
  assert.equal(r1.streak, 1);
  assert.equal(r1.graduatedNow, false);

  const r2 = recordMistakeDrillAttempt("q-test-001", "A");
  assert.equal(r2.streak, MISTAKE_GRADUATION_STREAK);
  assert.equal(r2.graduatedNow, true);
  assert.equal(r2.state.error_log[0]?.graduated, true);

  // 5. Reopen graduated mistake resets streak and active state
  s = reopenGraduatedMistake("q-test-001");
  assert.equal(s.error_log[0]?.graduated, false);
  assert.equal(s.error_log[0]?.consecutive_correct, 0);

  // 6. Bookmarks + personal notes
  const bm1 = toggleBookmark({
    question_id: "q-test-001",
    lesson_id: "lesson-kerala-renaissance-foundations",
    topic_id: "kerala-renaissance-reformers",
    module_id: "kerala-renaissance",
    source_label: "080/2026 Q14",
    stem_en: "In which year was the Aruvippuram installation performed?",
    stem_ml: "അരുവിപ്പുറം പ്രതിഷ്ഠ നടന്ന വർഷം?",
    options: SAMPLE_OPTIONS,
    correct_option: "A",
    correct_text_en: "1888 Aruvippuram",
    correct_text_ml: "1888 അരുവിപ്പുറം",
    explanation_en: "Sree Narayana Guru, 1888.",
    explanation_ml: "1888",
  });
  assert.equal(bm1.bookmarked, true);
  assert.equal(isQuestionBookmarked("q-test-001"), true);

  s = updateBookmarkNote("q-test-001", "Remember SCERT Std 10 Ch.4 p.52");
  assert.equal(s.bookmarks[0]?.note, "Remember SCERT Std 10 Ch.4 p.52");

  // 7. Full v2 backup roundtrip (including SM-2 & extras) + v1 compatibility
  const backupJson = exportFullBackupJson(s, {
    sm2_snapshot: { version: 1, sm2_states: { "card-1": { repetitions: 3 } } },
    selected_exams: ["sslc-prelims-ldc"],
  });
  store.delete(STUDY_STORAGE_KEY);
  const parsedV2 = parseFullBackupJson(backupJson);
  assert.equal(parsedV2.ok, true);
  if (parsedV2.ok) {
    assert.equal(parsedV2.state.bookmarks.length, 1);
    assert.equal(parsedV2.state.bookmarks[0]?.note, "Remember SCERT Std 10 Ch.4 p.52");
    assert.deepEqual(parsedV2.extras.selected_exams, ["sslc-prelims-ldc"]);
    assert.ok(parsedV2.extras.sm2_snapshot);
  }

  const v1Json = exportStudyStateJson(s);
  const parsedV1 = parseFullBackupJson(v1Json);
  assert.equal(parsedV1.ok, true);

  // 8. Remove mistake entry
  s = removeMistakeEntry("q-test-001");
  assert.equal(s.error_log.length, 0);
});

test("Installable App PNG icons, manifest shortcuts, SW v6 (no offline packs), /mistakes & /app routes", async () => {
  const pubDir = path.join(repoRoot, "apps", "web", "public");

  // Verify PNG icons exist, start with PNG signature, and fit tight mobile budget
  for (const iconName of ["icon-192.png", "icon-512.png", "icon-512-maskable.png"]) {
    const p = path.join(pubDir, iconName);
    const info = await stat(p);
    assert.ok(info.size > 1000 && info.size < 80 * 1024, `${iconName} unexpected size: ${info.size}`);
    const bytes = await readFile(p);
    assert.equal(bytes[0], 0x89);
    assert.equal(bytes[1], 0x50);
    assert.equal(bytes[2], 0x4e);
    assert.equal(bytes[3], 0x47);
  }

  // Verify manifest has raster icons, maskable icon, shortcuts, screenshots, id
  const manifest = JSON.parse(await readFile(path.join(pubDir, "manifest.webmanifest"), "utf8")) as {
    id?: string;
    icons: Array<{ src: string; sizes: string; type: string; purpose?: string }>;
    shortcuts: Array<{ name: string; url: string }>;
    screenshots: Array<{ src: string; sizes: string }>;
  };
  assert.equal(manifest.id, "/");
  assert.ok(manifest.icons.some((i) => i.sizes === "192x192" && i.type === "image/png"));
  assert.ok(manifest.icons.some((i) => i.sizes === "512x512" && i.type === "image/png" && i.purpose === "any"));
  assert.ok(manifest.icons.some((i) => i.sizes === "512x512" && i.purpose === "maskable"));
  assert.ok(manifest.shortcuts.length >= 4);
  assert.ok(manifest.shortcuts.some((s) => s.url.startsWith("/mistakes/")));
  assert.ok(manifest.screenshots.length >= 1);

  // Verify Service Worker v10+ removes offline packs & lazy-caches practice-bank.json (not precached)
  const swSrc = await readFile(path.join(pubDir, "sw.js"), "utf8");
  const swVerMatch = swSrc.match(/kpsc-shell-v(\d+)/);
  assert.ok(swVerMatch && Number(swVerMatch[1]) >= 10, "Expected sw.js cache version >= v10");
  assert.ok(!swSrc.includes("OFFLINE_PACK_CACHE"));
  assert.ok(!swSrc.includes("kpsc-offline-pack"));
  assert.ok(!swSrc.includes('"/data/practice-bank.json"'));
  assert.ok(swSrc.includes('"/app/"') && swSrc.includes('"/mistakes/"'));

  // Verify Planner replaced legacy offline-pack downloader
  const plannerSrc = await readFile(
    path.join(repoRoot, "apps", "web", "src", "components", "StudyPlannerIsland.tsx"),
    "utf8",
  );
  assert.ok(!plannerSrc.includes("OFFLINE_CACHE_NAME"));
  assert.ok(!plannerSrc.includes("handleDownloadOfflinePack"));
  assert.ok(plannerSrc.includes("/app/") && plannerSrc.includes("/mistakes/"));

  // Verify built HTML outputs, stylesheet injection, and sitemap
  const distDir = path.join(repoRoot, "apps", "web", "dist");
  for (const route of ["", "mistakes", "app"]) {
    const htmlPath = route ? path.join(distDir, route, "index.html") : path.join(distDir, "index.html");
    const info = await stat(htmlPath);
    assert.ok(info.size > 1000 && info.size < 200 * 1024, `/${route}/index.html size ${info.size} out of bounds`);
    const html = await readFile(htmlPath, "utf8");
    const cssMatch = html.match(/<link[^>]+rel="stylesheet"[^>]+href="(\/_astro\/[^"]+\.css)"/);
    assert.ok(cssMatch, `Missing external stylesheet link in /${route}/index.html`);
    const cssInfo = await stat(path.join(distDir, cssMatch[1]!.slice(1)));
    assert.ok(cssInfo.size > 5000, `External stylesheet ${cssMatch[1]} unexpectedly small: ${cssInfo.size}`);
  }

  const sitemap = await readFile(path.join(pubDir, "sitemap.xml"), "utf8");
  assert.ok(sitemap.includes("/mistakes/"));
  assert.ok(sitemap.includes("/app/"));
});

test("recordQuestionAttemptsBatch logs mistakes and graduation/remove clean up err:* auto-cards", () => {
  installMockLocalStorage();

  const afterBatch = recordQuestionAttemptsBatch([
    {
      question_id: "q-batch-1",
      lesson_id: "lesson-1",
      topic_id: "topic-1",
      module_id: "mod-1",
      stem_en: "Batch Wrong Q?",
      stem_ml: "",
      options: SAMPLE_OPTIONS,
      chosen_option: "B",
      correct_option: "A",
      correct_text_en: "1888 Aruvippuram",
      correct_text_ml: "",
      explanation_en: "Exp 1",
      explanation_ml: "",
    },
    {
      question_id: "q-batch-2",
      lesson_id: "lesson-1",
      topic_id: "topic-1",
      module_id: "mod-1",
      stem_en: "Batch Wrong Q2?",
      stem_ml: "",
      options: SAMPLE_OPTIONS,
      chosen_option: "C",
      correct_option: "D",
      correct_text_en: "1936 Temple Entry",
      correct_text_ml: "",
      explanation_en: "Exp 2",
      explanation_ml: "",
    },
  ]);

  assert.equal(afterBatch.error_log.length, 2);
  assert.ok(afterBatch.auto_cards.some((c) => c.card_id === "err:q-batch-1"));
  assert.ok(afterBatch.auto_cards.some((c) => c.card_id === "err:q-batch-2"));

  // Graduating q-batch-1 removes its err:q-batch-1 auto-card
  recordMistakeDrillAttempt("q-batch-1", "A");
  const gradRes = recordMistakeDrillAttempt("q-batch-1", "A");
  assert.equal(gradRes.graduatedNow, true);
  assert.equal(
    gradRes.state.auto_cards.some((c) => c.card_id === "err:q-batch-1"),
    false,
  );

  // Removing q-batch-2 removes both error_log entry and err:q-batch-2 auto-card
  const afterRemove = removeMistakeEntry("q-batch-2");
  assert.equal(afterRemove.error_log.some((e) => e.question_id === "q-batch-2"), false);
  assert.equal(afterRemove.auto_cards.some((c) => c.card_id === "err:q-batch-2"), false);
});
