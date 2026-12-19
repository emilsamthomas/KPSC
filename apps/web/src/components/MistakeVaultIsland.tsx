import type { UserProgressSnapshot } from "@kpsc/core/progress-sync";
import { useEffect, useMemo, useState } from "preact/hooks";
import { exportTextFile } from "../lib/exportFile.ts";
import {
  loadQuestionLang,
  resolveQuestionText,
  saveQuestionLang,
  type QuestionLangMode,
} from "../lib/questionLang.ts";
import {
  exportUnifiedBackupJson,
  loadUnifiedProgress,
  restoreUnifiedBackupJson,
} from "../lib/unifiedProgress.ts";
import {
  computeStreak,
  createDefaultStudyState,
  MISTAKE_GRADUATION_STREAK,
  recordMistakeDrillAttempt,
  removeMistakeEntry,
  reopenGraduatedMistake,
  todayDateStr,
  toggleBookmark,
  updateBookmarkNote,
  type BookmarkedQuestion,
  type ErrorLogEntry,
  type StudyEngineState,
} from "../lib/studyEngine.ts";

type VaultTab = "active" | "bookmarks" | "backup";

function optLabel(opt?: { en?: string; ml?: string }): string {
  if (!opt) return "";
  if (opt.en && opt.ml && opt.en !== opt.ml) return `${opt.en} · ${opt.ml}`;
  return opt.en || opt.ml || "";
}

export default function MistakeVaultIsland() {
  const [state, setState] = useState<StudyEngineState>(() => createDefaultStudyState());
  const [sm2Snap, setSm2Snap] = useState<UserProgressSnapshot | null>(null);
  const [hydrated, setHydrated] = useState(false);

  const [tab, setTab] = useState<VaultTab>("active");
  const [subTab, setSubTab] = useState<"bookmarks" | "graduated">("bookmarks");
  const [moduleFilter, setModuleFilter] = useState("all");
  const [questionLang, setQuestionLang] = useState<QuestionLangMode>("ml");
  const [drillMode, setDrillMode] = useState<"guided" | "list">("guided");
  const [drillIndex, setDrillIndex] = useState(0);
  const [pickedById, setPickedById] = useState<Record<string, string>>({});
  const [sessionLatchedGraduated, setSessionLatchedGraduated] = useState<Record<string, boolean>>({});
  const [revealedFlash, setRevealedFlash] = useState<Record<string, boolean>>({});
  const [revealedBookmarks, setRevealedBookmarks] = useState<Record<string, boolean>>({});
  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);

  // Backup/Restore UI
  const [pasteJson, setPasteJson] = useState("");
  const [backupStatus, setBackupStatus] = useState<string | null>(null);

  function changeQuestionLang(next: QuestionLangMode) {
    setQuestionLang(next);
    saveQuestionLang(next);
  }

  useEffect(() => {
    setQuestionLang(loadQuestionLang("ml"));
    void loadUnifiedProgress().then((bundle) => {
      setState(bundle.studyState);
      setSm2Snap(bundle.sm2Snapshot);
      setHydrated(true);
    });
    const h = window.location.hash.replace("#", "");
    if (h === "bookmarks") setTab("bookmarks");
    else if (h === "backup") setTab("backup");
  }, []);

  const activeMistakes = useMemo(
    () => state.error_log.filter((e) => !e.graduated),
    [state.error_log],
  );
  const drillDeckMistakes = useMemo(
    () => state.error_log.filter((e) => !e.graduated || Boolean(sessionLatchedGraduated[e.question_id])),
    [state.error_log, sessionLatchedGraduated],
  );
  const graduatedMistakes = useMemo(
    () => state.error_log.filter((e) => Boolean(e.graduated)),
    [state.error_log],
  );
  const bookmarkedIds = useMemo(
    () => new Set(state.bookmarks.map((b) => b.question_id)),
    [state.bookmarks],
  );

  const modules = useMemo(() => {
    const s = new Set<string>();
    for (const e of activeMistakes) s.add(e.module_id);
    for (const b of state.bookmarks) s.add(b.module_id);
    return Array.from(s).sort();
  }, [activeMistakes, state.bookmarks]);

  const filteredActive = useMemo(
    () =>
      moduleFilter === "all"
        ? drillDeckMistakes
        : drillDeckMistakes.filter((e) => e.module_id === moduleFilter),
    [drillDeckMistakes, moduleFilter],
  );

  const filteredBookmarks = useMemo(
    () =>
      moduleFilter === "all"
        ? state.bookmarks
        : state.bookmarks.filter((b) => b.module_id === moduleFilter),
    [state.bookmarks, moduleFilter],
  );

  const streakDays = useMemo(() => computeStreak(state.daily_log), [state.daily_log]);
  const sm2ReviewedCount = sm2Snap ? Object.keys(sm2Snap.sm2_states).length : 0;

  const safeDrillIdx =
    filteredActive.length === 0 ? 0 : Math.min(drillIndex, filteredActive.length - 1);
  const currentMistake = filteredActive[safeDrillIdx];

  function handleDrillAnswer(entry: ErrorLogEntry, chosen: string) {
    if (pickedById[entry.question_id]) return;
    const res = recordMistakeDrillAttempt(entry.question_id, chosen);
    setState(res.state);
    setPickedById((prev) => ({ ...prev, [entry.question_id]: chosen }));
    if (res.graduatedNow) {
      setSessionLatchedGraduated((prev) => ({ ...prev, [entry.question_id]: true }));
      setFeedbackBanner(
        `🎓 Mastered & Graduated! "${entry.stem_en.slice(0, 70)}…" cleared after ${MISTAKE_GRADUATION_STREAK} consecutive correct answers.`,
      );
    } else if (res.isCorrect) {
      setFeedbackBanner(
        `✅ Correct! Mastery streak ${res.streak}/${MISTAKE_GRADUATION_STREAK} — get it right 1 more time to graduate.`,
      );
    } else {
      setFeedbackBanner(`❌ Missed — mastery streak reset to 0/${MISTAKE_GRADUATION_STREAK}. Keep it in your vault.`);
    }
  }

  function handleToggleBookmarkFromEntry(entry: ErrorLogEntry) {
    const res = toggleBookmark({
      question_id: entry.question_id,
      lesson_id: entry.lesson_id,
      topic_id: entry.topic_id,
      module_id: entry.module_id,
      source_label: entry.source_label,
      stem_en: entry.stem_en,
      stem_ml: entry.stem_ml,
      options: entry.options,
      correct_option: entry.correct_option,
      correct_text_en: entry.correct_text_en,
      correct_text_ml: entry.correct_text_ml,
      explanation_en: entry.explanation_en,
      explanation_ml: entry.explanation_ml,
      citation_ids: entry.citation_ids,
    });
    setState(res.state);
  }

  function handleBookmarkToggle(bm: BookmarkedQuestion) {
    const res = toggleBookmark({
      question_id: bm.question_id,
      lesson_id: bm.lesson_id,
      topic_id: bm.topic_id,
      module_id: bm.module_id,
      source_label: bm.source_label,
      stem_en: bm.stem_en,
      stem_ml: bm.stem_ml,
      options: bm.options,
      correct_option: bm.correct_option,
      correct_text_en: bm.correct_text_en,
      correct_text_ml: bm.correct_text_ml,
      explanation_en: bm.explanation_en,
      explanation_ml: bm.explanation_ml,
      citation_ids: bm.citation_ids,
    });
    setState(res.state);
  }

  async function handleExportFullBackup() {
    const { json, bundle } = await exportUnifiedBackupJson();
    const mode = await exportTextFile(
      `kpsc-full-progress-backup-${todayDateStr()}.json`,
      json,
      "application/json",
      "Save or Share KPSC Progress Backup",
    );
    const sm2Count = bundle.sm2Snapshot ? Object.keys(bundle.sm2Snapshot.sm2_states).length : sm2ReviewedCount;
    setBackupStatus(
      `✅ ${mode === "native" ? "Ready to save/share" : "Downloaded"} complete backup (${activeMistakes.length} active mistakes, ${graduatedMistakes.length} graduated, ${state.bookmarks.length} bookmarks, ${sm2Count} SM-2 cards).`,
    );
  }

  async function applyBackupPayload(raw: string) {
    const res = await restoreUnifiedBackupJson(raw);
    if (!res.ok) {
      setBackupStatus(`❌ Restore failed: ${res.error}`);
      return;
    }
    setState(res.state);
    if (res.sm2Snapshot) {
      setSm2Snap(res.sm2Snapshot);
    }
    setPasteJson("");
    setBackupStatus(
      `✅ Full progress restored! Loaded ${res.state.error_log.length} mistake log entries, ${res.state.bookmarks.length} bookmarks, and SM-2 card schedules.`,
    );
  }

  function handleFileRestore(e: Event) {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      void applyBackupPayload(String(reader.result ?? ""));
    };
    reader.readAsText(file);
  }

  function renderMistakeCard(entry: ErrorLogEntry, idxLabel?: string) {
    const streak = entry.consecutive_correct ?? 0;
    const picked = pickedById[entry.question_id];
    const hasOptions = Boolean(entry.options && entry.options.A && entry.options.B);
    const isSaved = bookmarkedIds.has(entry.question_id);
    const flashRevealed = Boolean(revealedFlash[entry.question_id]);
    const stemMode: QuestionLangMode = picked || flashRevealed ? "both" : questionLang;
    const resolvedStem = resolveQuestionText(
      { en: entry.stem_en, ml: entry.stem_ml },
      stemMode,
      entry.module_id,
    );

    return (
      <article class="card" key={entry.question_id} style="border-left:4px solid var(--accent);">
        <div style="display:flex; flex-wrap:wrap; gap:0.4rem; align-items:center; justify-content:space-between; margin-bottom:0.55rem;">
          <div style="display:flex; flex-wrap:wrap; gap:0.4rem; align-items:center;">
            {idxLabel && <span class="badge">{idxLabel}</span>}
            {entry.source_label && <span class="badge badge-accent">{entry.source_label}</span>}
            <span class="badge">{entry.module_id}</span>
            <span class={`badge ${entry.graduated ? "badge-ok" : streak >= 1 ? "badge-gold" : "badge-pending"}`}>
              {entry.graduated
                ? `🎓 Mastered (${streak}/${MISTAKE_GRADUATION_STREAK})`
                : `Streak: ${streak}/${MISTAKE_GRADUATION_STREAK}`}
            </span>
          </div>
          <div style="display:flex; flex-wrap:wrap; gap:0.35rem;">
            <button
              type="button"
              class="btn"
              style="padding:0.25rem 0.55rem; font-size:0.8rem;"
              onClick={() => handleToggleBookmarkFromEntry(entry)}
            >
              {isSaved ? "🔖 Saved" : "🔖 Save"}
            </button>
            <button
              type="button"
              class="btn"
              style="padding:0.25rem 0.55rem; font-size:0.8rem;"
              onClick={() => setState(removeMistakeEntry(entry.question_id))}
              title="Remove from Mistake Vault"
            >
              ✕ Remove
            </button>
          </div>
        </div>

        <p lang={resolvedStem.primaryLang} style="margin:0 0 0.25rem; font-weight:600;">
          {resolvedStem.primary}
        </p>
        {resolvedStem.secondary && (
          <p
            lang={resolvedStem.primaryLang === "ml" ? "en" : "ml"}
            style="margin:0 0 0.7rem; color:var(--muted);"
          >
            {resolvedStem.secondary}
          </p>
        )}

        {hasOptions && entry.options ? (
          <div class="controls mcq-options" style="flex-direction:column; align-items:stretch;">
            {(["A", "B", "C", "D"] as const).map((opt) => {
              const isPicked = picked === opt;
              const isCorrect = entry.correct_option === opt;
              let bg = "var(--surface)";
              let border = "1px solid var(--border-subtle)";
              if (picked) {
                if (isCorrect) {
                  bg = "var(--ok-bg)";
                  border = "1px solid var(--ok-border)";
                } else if (isPicked) {
                  bg = "var(--err-bg)";
                  border = "1px solid var(--err-border)";
                }
              }
              const resolvedOpt = resolveQuestionText(entry.options![opt], stemMode, entry.module_id);
              return (
                <button
                  type="button"
                  class="btn mcq-opt"
                  key={opt}
                  aria-disabled={picked ? "true" : undefined}
                  style={`text-align:left; background:${bg}; border:${border}; opacity:1; ${picked ? "cursor:default;" : ""}`}
                  onClick={() => handleDrillAnswer(entry, opt)}
                >
                  <strong>({opt})</strong>{" "}
                  <span lang={resolvedOpt.primaryLang}>{resolvedOpt.primary}</span>
                  {resolvedOpt.secondary ? ` · ${resolvedOpt.secondary}` : ""}
                </button>
              );
            })}
          </div>
        ) : (
          <div style="margin:0.6rem 0;">
            {!flashRevealed ? (
              <button
                type="button"
                class="btn btn-primary"
                onClick={() => setRevealedFlash((prev) => ({ ...prev, [entry.question_id]: true }))}
              >
                Reveal Answer &amp; Check Mastery
              </button>
            ) : (
              <div style="display:flex; flex-wrap:wrap; gap:0.5rem;">
                <button
                  type="button"
                  class="btn btn-primary"
                  onClick={() => handleDrillAnswer(entry, entry.correct_option)}
                >
                  ✅ Got It Right (+1 streak)
                </button>
                <button
                  type="button"
                  class="btn"
                  onClick={() => handleDrillAnswer(entry, "__WRONG__")}
                >
                  ❌ Still Missed It (Reset 0/{MISTAKE_GRADUATION_STREAK})
                </button>
              </div>
            )}
          </div>
        )}

        {(picked || flashRevealed) && (
          <div style="margin-top:0.65rem; padding:0.65rem 0.8rem; background:var(--surface-subtle); border:1px solid var(--border); border-radius:8px; font-size:0.88rem;">
            <div>
              <strong>Official Key ({entry.correct_option}):</strong> {entry.correct_text_en}
              {entry.correct_text_ml && entry.correct_text_ml !== entry.correct_text_en && (
                <span lang="ml" style="color:var(--muted);"> · {entry.correct_text_ml}</span>
              )}
            </div>
            {entry.explanation_en && <p style="margin:0.35rem 0 0;">{entry.explanation_en}</p>}
            {entry.explanation_ml && entry.explanation_ml !== entry.explanation_en && (
              <p lang="ml" style="margin:0.25rem 0 0; color:var(--muted);">{entry.explanation_ml}</p>
            )}
            <div style="margin-top:0.5rem;">
              <a href={`/lessons/${entry.lesson_id}/`} class="badge badge-cite" style="text-decoration:none;">
                Revise Source Lesson →
              </a>
            </div>
          </div>
        )}
      </article>
    );
  }

  return (
    <section>
      {/* KPI Overview */}
      <section class="card" aria-live="polite">
        <div class="grid" style="grid-template-columns:repeat(auto-fit, minmax(150px, 1fr));">
          <div style="border:1px solid var(--border); border-radius:8px; padding:0.7rem;">
            <div style="font-size:0.8rem; color:var(--muted);">Active Mistakes</div>
            <div style="font-size:1.45rem; font-weight:800; color:var(--warn-text);">
              {hydrated ? activeMistakes.length : "—"}
            </div>
          </div>
          <div style="border:1px solid var(--border); border-radius:8px; padding:0.7rem;">
            <div style="font-size:0.8rem; color:var(--muted);">Graduated (2x Right)</div>
            <div style="font-size:1.45rem; font-weight:800; color:var(--ok-text);">
              {hydrated ? graduatedMistakes.length : "—"}
            </div>
          </div>
          <div style="border:1px solid var(--border); border-radius:8px; padding:0.7rem;">
            <div style="font-size:0.8rem; color:var(--muted);">Saved Bookmarks</div>
            <div style="font-size:1.45rem; font-weight:800; color:var(--accent);">
              {hydrated ? state.bookmarks.length : "—"}
            </div>
          </div>
          <div style="border:1px solid var(--border); border-radius:8px; padding:0.7rem;">
            <div style="font-size:0.8rem; color:var(--muted);">Study Streak · SM-2</div>
            <div style="font-size:1.45rem; font-weight:800;">
              {hydrated ? `${streakDays}d · ${sm2ReviewedCount}` : "—"}
            </div>
          </div>
        </div>
      </section>

      {/* Main Vault Navigation */}
      <div class="card">
        <div class="controls" style="margin-bottom:0.7rem;">
          <button
            type="button"
            class={`btn ${tab === "active" ? "btn-primary" : ""}`}
            onClick={() => {
              setTab("active");
              setFeedbackBanner(null);
            }}
          >
            🎯 Active Mistake Re-Drill ({activeMistakes.length})
          </button>
          <button
            type="button"
            class={`btn ${tab === "bookmarks" ? "btn-primary" : ""}`}
            onClick={() => {
              setTab("bookmarks");
              setFeedbackBanner(null);
            }}
          >
            🔖 Bookmarks &amp; Graduated ({state.bookmarks.length + graduatedMistakes.length})
          </button>
          <button
            type="button"
            class={`btn ${tab === "backup" ? "btn-primary" : ""}`}
            onClick={() => {
              setTab("backup");
              setFeedbackBanner(null);
            }}
          >
            💾 Backup &amp; Restore JSON
          </button>
        </div>

        {tab !== "backup" && (
          <div class="controls" style="margin-bottom:0; justify-content:space-between; align-items:center;">
            {modules.length > 0 && (
              <select
                aria-label="Filter mistakes or bookmarks by subject module"
                value={moduleFilter}
                onChange={(e) => {
                  setModuleFilter((e.target as HTMLSelectElement).value);
                  setDrillIndex(0);
                }}
              >
                <option value="all">All Subjects ({modules.length})</option>
                {modules.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            )}

            <div style="display:flex; align-items:center; gap:0.35rem; flex-wrap:wrap;" role="group" aria-label="Question script mode">
              <span style="font-size:0.8rem; font-weight:600; color:var(--muted);">Script:</span>
              {(["ml", "en", "both"] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  class={`btn ${questionLang === mode ? "btn-primary" : ""}`}
                  data-lang-mode={mode}
                  aria-pressed={questionLang === mode}
                  style="font-size:0.76rem; padding:0.2rem 0.5rem;"
                  onClick={() => changeQuestionLang(mode)}
                >
                  {mode === "ml" ? "ML" : mode === "en" ? "EN" : "Both"}
                </button>
              ))}
            </div>

            {tab === "active" && activeMistakes.length > 0 && (
              <div style="display:flex; gap:0.4rem;">
                <button
                  type="button"
                  class={`btn ${drillMode === "guided" ? "btn-primary" : ""}`}
                  style="font-size:0.84rem;"
                  onClick={() => setDrillMode("guided")}
                >
                  Guided Card Drill
                </button>
                <button
                  type="button"
                  class={`btn ${drillMode === "list" ? "btn-primary" : ""}`}
                  style="font-size:0.84rem;"
                  onClick={() => setDrillMode("list")}
                >
                  Full Queue ({filteredActive.length})
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {tab === "active" && feedbackBanner && (
        <div class="card" role="status" data-mistake-feedback="true" style="background:var(--surface-tint-ok); border-color:var(--ok-border); font-weight:600; font-size:0.9rem;">
          {feedbackBanner}
        </div>
      )}

      {/* TAB 1: Active Mistakes Re-Drill */}
      {tab === "active" && (
        filteredActive.length === 0 ? (
          <section class="card">
            <h2 style="margin-top:0;">Your Active Mistake Vault Is Clear!</h2>
            <p style="color:var(--muted);">
              Every wrong answer from <a href="/papers/">Past Papers</a>, <a href="/mocks/">Timed Mocks</a>, <a href="/drills/">Statement Traps</a>, <a href="/practice/">Topic Practice</a>, or <a href="/lessons/">Lessons</a> enters this re-drill queue automatically. Get any mistake right <strong>{MISTAKE_GRADUATION_STREAK} times in a row</strong> to graduate it.
            </p>
            <div class="controls" style="margin-bottom:0;">
              <a href="/papers/" class="btn btn-primary">Solve 154 Past Papers →</a>
              <a href="/mocks/" class="btn">Take a Timed Mock</a>
              <a href="/drills/" class="btn">Drill Statement Traps</a>
            </div>
          </section>
        ) : drillMode === "guided" && currentMistake ? (
          <div>
            {renderMistakeCard(currentMistake, `Drill ${safeDrillIdx + 1} of ${filteredActive.length}`)}
            <div class="card" style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:0.5rem;">
              <button
                type="button"
                class="btn"
                disabled={safeDrillIdx <= 0}
                onClick={() => setDrillIndex(Math.max(0, safeDrillIdx - 1))}
              >
                ← Previous Mistake
              </button>
              <button
                type="button"
                class="btn btn-primary"
                onClick={() => {
                  const curId = currentMistake.question_id;
                  const wasLatched = Boolean(sessionLatchedGraduated[curId]);
                  setFeedbackBanner(null);
                  setPickedById((prev) => {
                    const copy = { ...prev };
                    delete copy[curId];
                    return copy;
                  });
                  if (wasLatched) {
                    setSessionLatchedGraduated((prev) => {
                      const copy = { ...prev };
                      delete copy[curId];
                      return copy;
                    });
                    setDrillIndex((i) => (i >= filteredActive.length - 1 ? 0 : i));
                  } else {
                    setDrillIndex((i) => (i + 1 >= filteredActive.length ? 0 : i + 1));
                  }
                }}
              >
                Next Mistake →
              </button>
            </div>
          </div>
        ) : (
          <div>
            {filteredActive.map((e, i) => renderMistakeCard(e, `#${i + 1}`))}
          </div>
        )
      )}

      {/* TAB 2: Saved Bookmarks & Graduated Mastery */}
      {tab === "bookmarks" && (
        <div>
          <div class="card">
            <div class="controls" style="margin-bottom:0;">
              <button
                type="button"
                class={`btn ${subTab === "bookmarks" ? "btn-primary" : ""}`}
                onClick={() => setSubTab("bookmarks")}
              >
                🔖 Saved Bookmarks ({filteredBookmarks.length})
              </button>
              <button
                type="button"
                class={`btn ${subTab === "graduated" ? "btn-primary" : ""}`}
                onClick={() => setSubTab("graduated")}
              >
                🎓 Graduated Mistakes ({graduatedMistakes.length})
              </button>
            </div>
          </div>

          {subTab === "bookmarks" ? (
            filteredBookmarks.length === 0 ? (
              <section class="card">
                <h2 style="margin-top:0;">No Saved Bookmarks Yet</h2>
                <p style="margin:0; color:var(--muted);">
                  Tap <strong>🔖 Save</strong> on any tricky question in <a href="/papers/">Past Papers</a>, <a href="/drills/">Statement Drills</a>, <a href="/practice/">Practice</a>, <a href="/mocks/">Mocks</a>, or <a href="/lessons/">Lessons</a> to keep high-yield revision items right here.
                </p>
              </section>
            ) : (
              filteredBookmarks.map((bm) => {
                const shown = Boolean(revealedBookmarks[bm.question_id]);
                return (
                  <article class="card" key={bm.question_id}>
                    <div style="display:flex; flex-wrap:wrap; justify-content:space-between; gap:0.4rem; margin-bottom:0.5rem;">
                      <div style="display:flex; flex-wrap:wrap; gap:0.35rem;">
                        {bm.source_label && <span class="badge badge-accent">{bm.source_label}</span>}
                        <span class="badge">{bm.module_id}</span>
                        <span class="badge badge-cite">Key: {bm.correct_option}</span>
                      </div>
                      <button
                        type="button"
                        class="btn"
                        style="padding:0.25rem 0.55rem; font-size:0.8rem;"
                        onClick={() => handleBookmarkToggle(bm)}
                      >
                        ✕ Unsave
                      </button>
                    </div>
                    <p style="margin:0 0 0.25rem; font-weight:600;">{bm.stem_en}</p>
                    {bm.stem_ml && bm.stem_ml !== bm.stem_en && (
                      <p lang="ml" style="margin:0 0 0.6rem; color:var(--muted);">{bm.stem_ml}</p>
                    )}

                    <div style="display:flex; flex-wrap:wrap; gap:0.45rem; margin-bottom:0.55rem;">
                      <button
                        type="button"
                        class="btn"
                        style="font-size:0.84rem;"
                        onClick={() =>
                          setRevealedBookmarks((prev) => ({
                            ...prev,
                            [bm.question_id]: !prev[bm.question_id],
                          }))
                        }
                      >
                        {shown ? "Hide Answer" : "Reveal Answer & Explanation"}
                      </button>
                      <a href={`/lessons/${bm.lesson_id}/`} class="btn" style="font-size:0.84rem;">
                        Source Lesson →
                      </a>
                    </div>

                    {shown && (
                      <div style="padding:0.6rem 0.75rem; background:var(--surface-subtle); border-radius:8px; border:1px solid var(--border); font-size:0.88rem; margin-bottom:0.55rem;">
                        <strong>({bm.correct_option}) {bm.correct_text_en}</strong>
                        {bm.explanation_en && <p style="margin:0.3rem 0 0;">{bm.explanation_en}</p>}
                        {bm.explanation_ml && bm.explanation_ml !== bm.explanation_en && (
                          <p lang="ml" style="margin:0.2rem 0 0; color:var(--muted);">{bm.explanation_ml}</p>
                        )}
                      </div>
                    )}

                    <label style="display:block; font-size:0.82rem; font-weight:600; color:var(--muted);">
                      Personal Study Note:
                      <input
                        type="text"
                        value={bm.note ?? ""}
                        placeholder="Add a mnemonic, SCERT page hint, or trap warning..."
                        onChange={(e) =>
                          setState(updateBookmarkNote(bm.question_id, (e.target as HTMLInputElement).value))
                        }
                        style="width:100%; margin-top:0.2rem; padding:0.38rem 0.55rem; border:1px solid var(--border-subtle); border-radius:6px;"
                      />
                    </label>
                  </article>
                );
              })
            )
          ) : graduatedMistakes.length === 0 ? (
            <section class="card">
              <p style="margin:0; color:var(--muted);">
                Answer any active mistake right <strong>{MISTAKE_GRADUATION_STREAK} times in a row</strong> to graduate it into this mastery hall.
              </p>
            </section>
          ) : (
            graduatedMistakes.map((g) => (
              <article class="card" key={g.question_id}>
                <div style="display:flex; flex-wrap:wrap; justify-content:space-between; gap:0.4rem; margin-bottom:0.45rem;">
                  <div style="display:flex; flex-wrap:wrap; gap:0.35rem;">
                    <span class="badge badge-ok">🎓 Mastered</span>
                    {g.source_label && <span class="badge">{g.source_label}</span>}
                    <span class="badge">{g.module_id}</span>
                  </div>
                  <button
                    type="button"
                    class="btn"
                    style="font-size:0.82rem; padding:0.25rem 0.6rem;"
                    onClick={() => {
                      setState(reopenGraduatedMistake(g.question_id));
                      setTab("active");
                    }}
                  >
                    ↻ Re-Drill Again
                  </button>
                </div>
                <p style="margin:0 0 0.25rem; font-weight:600;">{g.stem_en}</p>
                <div style="font-size:0.88rem; color:var(--ok-text);">
                  Key ({g.correct_option}): {g.correct_text_en}
                </div>
              </article>
            ))
          )}
        </div>
      )}

      {/* TAB 3: Full Progress Backup & Restore */}
      {tab === "backup" && (
        <section class="card">
          <h2 style="margin-top:0;">1-Tap Full Progress Backup &amp; Restore</h2>
          <p style="margin-top:0; font-size:0.92rem; color:var(--muted);">
            Save or transfer your entire study record across devices with zero account needed: study profile, streaks, daily logs, topic accuracy, active &amp; graduated mistakes, personal bookmarks, SM-2 flashcard schedules, selected exams, and Mains rubrics.
          </p>

          {backupStatus && (
            <div
              role={backupStatus.startsWith("❌") ? "alert" : "status"}
              data-backup-status="true"
              style={
                backupStatus.startsWith("❌")
                  ? "margin:0 0 0.75rem; padding:0.6rem 0.75rem; border-radius:8px; border:1px solid var(--err-border); background:var(--err-bg); color:var(--err-text); font-size:0.88rem; font-weight:600;"
                  : "margin:0 0 0.75rem; padding:0.6rem 0.75rem; border-radius:8px; border:1px solid var(--ok-border); background:var(--ok-bg); color:var(--ok-text); font-size:0.88rem; font-weight:600;"
              }
            >
              {backupStatus}
            </div>
          )}

          <div class="controls">
            <button type="button" class="btn btn-primary" onClick={() => void handleExportFullBackup()}>
              ⬇ Download Full Progress Backup (.json)
            </button>
            <label class="btn" style="cursor:pointer;">
              ⬆ Restore from Backup File (.json)
              <input
                type="file"
                accept="application/json,.json"
                style="display:none;"
                onChange={handleFileRestore}
              />
            </label>
          </div>

          <div style="margin-top:0.85rem; padding-top:0.75rem; border-top:1px solid var(--border);">
            <label style="display:block; font-size:0.86rem; font-weight:600; margin-bottom:0.35rem;">
              Or paste exported JSON directly:
            </label>
            <textarea
              rows={3}
              value={pasteJson}
              onInput={(e) => setPasteJson((e.target as HTMLTextAreaElement).value)}
              placeholder='Paste JSON starting with { "version": 2, ... }'
              style="width:100%; padding:0.5rem; border:1px solid var(--border-subtle); border-radius:8px; font:inherit; font-size:0.84rem;"
            />
            <div style="margin-top:0.45rem;">
              <button
                type="button"
                class="btn"
                disabled={!pasteJson.trim()}
                onClick={() => void applyBackupPayload(pasteJson)}
              >
                Restore Pasted JSON
              </button>
            </div>
          </div>
        </section>
      )}
    </section>
  );
}
