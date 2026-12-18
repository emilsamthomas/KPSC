import { useEffect, useState } from "preact/hooks";
import { isLessonCompleted, toggleLessonCompleted } from "../lib/idb-progress.ts";
import AudioBriefingPlayer, { type AudioItem } from "./AudioBriefingPlayer.tsx";

interface Props {
  lessonTitleEn: string;
  lessonId?: string;
}

function collectAudioFromDom(): AudioItem[] {
  if (typeof document === "undefined") return [];
  const items: AudioItem[] = [];
  const summaryLis = document.querySelectorAll("#lesson-must-know li");
  summaryLis.forEach((li, i) => {
    const enDiv = li.querySelector("div:first-child");
    const mlDiv = li.querySelector('[lang="ml"]');
    const textEn = enDiv?.textContent?.trim() ?? "";
    const textMl = mlDiv?.textContent?.trim() ?? "";
    if (textEn) {
      items.push({ id: `sum-${i}`, label: `Must Know ${i + 1}`, text_en: textEn, text_ml: textMl });
    }
  });
  const factRows = document.querySelectorAll("#lesson-key-facts tbody tr");
  factRows.forEach((tr, i) => {
    const tds = tr.querySelectorAll("td");
    if (tds.length < 2) return;
    const lblEn = tds[0].querySelector("strong")?.textContent?.trim() ?? "";
    const lblMl = tds[0].querySelector('[lang="ml"]')?.textContent?.trim() ?? "";
    const detEn = tds[1].querySelector("div:first-child")?.textContent?.trim() ?? "";
    const detMl = tds[1].querySelector('[lang="ml"]')?.textContent?.trim() ?? "";
    if (lblEn || detEn) {
      items.push({
        id: `fact-${i}`,
        label: lblEn || `Key Fact ${i + 1}`,
        text_en: `${lblEn}: ${detEn}`.trim(),
        text_ml: lblMl || detMl ? `${lblMl}: ${detMl}`.trim() : "",
      });
    }
  });
  const mnemonicItems = document.querySelectorAll("#lesson-mnemonics li, [data-mnemonic-item]");
  mnemonicItems.forEach((el, i) => {
    const enText = el.querySelector("strong")?.textContent?.trim() ?? "";
    const mlEl = el.querySelector('[lang="ml"]');
    const mlText = mlEl?.textContent?.trim() ?? "";
    const fullText = el.textContent?.replace(mlText, "").trim() ?? "";
    if (fullText) {
      items.push({
        id: `mnem-${i}`,
        label: `Memory Hook ${i + 1}`,
        text_en: fullText || enText,
        text_ml: mlText,
      });
    }
  });
  return items;
}

const LESSON_STUDY_MODE_KEY = "kpsc_lesson_study_mode_v1";

export default function LessonStudyToolbarIsland({ lessonTitleEn, lessonId }: Props) {
  const [mode, setMode] = useState<"deep" | "cram">("deep");
  const [showAudio, setShowAudio] = useState(false);
  const [audioItems, setAudioItems] = useState<AudioItem[]>([]);
  const [completed, setCompleted] = useState(false);

  useEffect(() => {
    if (lessonId) setCompleted(isLessonCompleted(lessonId));
    try {
      const saved = window.localStorage.getItem(LESSON_STUDY_MODE_KEY);
      if (saved === "cram" || saved === "deep") {
        setMode(saved);
      }
    } catch {
      // ignore storage errors
    }
  }, [lessonId]);

  function selectMode(next: "deep" | "cram") {
    setMode(next);
    try {
      window.localStorage.setItem(LESSON_STUDY_MODE_KEY, next);
    } catch {
      // ignore storage errors
    }
  }

  useEffect(() => {
    const root = document.getElementById("lesson-study-root");
    if (root) {
      root.setAttribute("data-study-mode", mode);
    }
  }, [mode]);

  function toggleAudio() {
    if (!showAudio && audioItems.length === 0) {
      setAudioItems(collectAudioFromDom());
    }
    setShowAudio((v) => !v);
  }

  function handleToggleCompleted() {
    if (!lessonId) return;
    setCompleted(toggleLessonCompleted(lessonId));
  }

  return (
    <section class="card no-print" style="padding:0.65rem 0.85rem; margin-bottom:0.85rem;">
      <div class="lesson-toolbar-grid">
        <button
          type="button"
          class={`btn ${mode === "deep" ? "btn-primary" : ""}`}
          style="padding:0.32rem 0.65rem; font-size:0.83rem; justify-content:center;"
          onClick={() => selectMode("deep")}
        >
          📘 Deep Study
        </button>
        <button
          type="button"
          class={`btn ${mode === "cram" ? "btn-primary" : ""}`}
          style="padding:0.32rem 0.65rem; font-size:0.83rem; justify-content:center;"
          onClick={() => selectMode("cram")}
        >
          ⚡ 5-Min Cram
        </button>
        <button
          type="button"
          class={`btn ${showAudio ? "btn-primary" : ""}`}
          style="padding:0.32rem 0.65rem; font-size:0.83rem; justify-content:center;"
          data-read-aloud="true"
          aria-label="Toggle Bilingual Read-Aloud"
          onClick={toggleAudio}
        >
          🔊 {showAudio ? "Hide Audio" : "Read Aloud"}
        </button>
        {lessonId ? (
          <button
            type="button"
            class={`btn ${completed ? "btn-primary" : ""}`}
            data-mark-lesson-complete="true"
            style={`padding:0.32rem 0.65rem; font-size:0.83rem; justify-content:center; ${completed ? "background:#0f5132; border-color:#0f5132; color:#fff;" : ""}`}
            onClick={handleToggleCompleted}
          >
            {completed ? "✓ Topic Completed" : "○ Mark Topic Done"}
          </button>
        ) : (
          <button
            type="button"
            class="btn"
            style="padding:0.32rem 0.65rem; font-size:0.83rem; justify-content:center;"
            onClick={() => window.print()}
          >
            🖨 Print
          </button>
        )}
        {lessonId && (
          <button
            type="button"
            class="btn lesson-toolbar-print"
            style="padding:0.32rem 0.65rem; font-size:0.83rem; justify-content:center;"
            onClick={() => window.print()}
          >
            🖨 Print Cheat-Sheet
          </button>
        )}
      </div>

      {mode === "cram" && (
        <p style="margin:0.5rem 0 0; font-size:0.83rem; color:var(--gold-text); background:var(--gold-bg); border:1px solid var(--gold-border); border-radius:6px; padding:0.35rem 0.6rem;">
          ⚡ <strong>5-Min Cram Mode Active:</strong> Showing Must-Know Summary, Top 5 High-Yield Facts, Mnemonics, and Practice MCQs (extended rows, citations &amp; archive links hidden).
        </p>
      )}

      {showAudio && (
        <div style="margin-top:0.65rem;">
          <AudioBriefingPlayer title={`${lessonTitleEn} — Quick Audio Briefing`} items={audioItems} compact />
        </div>
      )}
    </section>
  );
}
