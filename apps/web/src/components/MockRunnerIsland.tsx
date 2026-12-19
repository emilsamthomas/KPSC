import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { computeHonestReadiness, type HonestReadinessReport } from "@kpsc/core/readiness";
import type { ReadinessMockAttempt } from "@kpsc/core/study-state";
import { getSafeTargetMetaForExam } from "../lib/examTargets.ts";
import {
  loadQuestionLang,
  resolveQuestionText,
  saveQuestionLang,
  type QuestionLangMode,
} from "../lib/questionLang.ts";
import { loadStudyState, recordQuestionAttemptsBatch, saveStudyState, toggleBookmark } from "../lib/studyEngine.ts";
import { readPreferredTargetExamId } from "../lib/targetExamBus.ts";
import ScorecardShareBar from "./ScorecardShareBar.tsx";

interface ExamProp {
  exam_id: string;
  title_en: string;
  title_ml: string;
  level: string;
  module_ids: string[];
}

interface BankQuestion {
  question_id: string;
  lesson_id: string;
  module_id: string;
  topic_id: string;
  difficulty?: "easy" | "medium" | "hard";
  last_appeared_year?: number | null;
  stem: { en?: string; ml?: string };
  options: Record<"A" | "B" | "C" | "D", { en?: string; ml?: string }>;
  correct_option: "A" | "B" | "C" | "D";
  explanation: { en?: string; ml?: string };
  distractor_notes?: Record<string, { en?: string; ml?: string }>;
  textbook_refs?: Array<{ textbook_id: string; chapter_no?: number; page_from?: number; page_to?: number }>;
  citation_ids?: string[];
}

interface PatternSection {
  section_id: string;
  title_en: string;
  title_ml: string;
  question_count: number;
  target_minutes: number;
  module_ids: string[];
}

interface OfficialPattern {
  pattern_id: string;
  exam_id: string;
  badge: string;
  title_en: string;
  title_ml: string;
  total_questions: number;
  duration_minutes: number;
  sections: PatternSection[];
}

interface AssignedQuestion extends BankQuestion {
  section_id: string;
  section_title: string;
  exam_qno: number;
  is_filler?: boolean;
}

interface Props {
  exams: ExamProp[];
}

const OFFICIAL_TIER1_PATTERNS: OfficialPattern[] = [
  {
    pattern_id: "ldc-full-100",
    exam_id: "sslc-prelims-ldc",
    badge: "Tier-1 Official Pattern",
    title_en: "LDC Full-Length Mock (100 Q · 75 min)",
    title_ml: "LDC ഫുൾ ലെങ്ത് മോക്ക് ടെസ്റ്റ് (100 ചോദ്യം · 75 മിനിറ്റ്)",
    total_questions: 100,
    duration_minutes: 75,
    sections: [
      {
        section_id: "gk-science",
        title_en: "GK, Renaissance & General Science",
        title_ml: "പൊതുവിജ്ഞാനം, നവോത്ഥാനം & ജനറൽ സയൻസ്",
        question_count: 50,
        target_minutes: 34,
        module_ids: [
          "indian-geography",
          "indian-history",
          "constitution-and-acts",
          "kerala-history-geography",
          "kerala-renaissance",
          "economy-india-kerala",
          "general-science",
          "environment-disaster",
          "general-gk-civics",
        ],
      },
      {
        section_id: "current-affairs",
        title_en: "Current Affairs",
        title_ml: "ആനുകാലിക സംഭവങ്ങൾ",
        question_count: 20,
        target_minutes: 11,
        module_ids: ["current-affairs"],
      },
      {
        section_id: "arithmetic-mental-ability",
        title_en: "Simple Arithmetic & Mental Ability",
        title_ml: "ലഘുഗണിതവും മാനസികശേഷിയും",
        question_count: 10,
        target_minutes: 14,
        module_ids: ["quantitative-aptitude", "mental-ability-reasoning"],
      },
      {
        section_id: "english-language",
        title_en: "General English",
        title_ml: "ജനറൽ ഇംഗ്ലീഷ്",
        question_count: 10,
        target_minutes: 8,
        module_ids: ["english-language"],
      },
      {
        section_id: "malayalam-language",
        title_en: "Malayalam",
        title_ml: "മലയാളം",
        question_count: 10,
        target_minutes: 8,
        module_ids: ["malayalam-language"],
      },
    ],
  },
  {
    pattern_id: "lgs-full-100",
    exam_id: "sslc-lgs",
    badge: "Tier-1 Official Pattern",
    title_en: "LGS Full-Length Mock (100 Q · 75 min)",
    title_ml: "LGS ഫുൾ ലെങ്ത് മോക്ക് ടെസ്റ്റ് (100 ചോദ്യം · 75 മിനിറ്റ്)",
    total_questions: 100,
    duration_minutes: 75,
    sections: [
      {
        section_id: "lgs-gk",
        title_en: "General Knowledge & Renaissance",
        title_ml: "പൊതുവിജ്ഞാനവും കേരള നവോത്ഥാനവും",
        question_count: 40,
        target_minutes: 30,
        module_ids: [
          "indian-history",
          "constitution-and-acts",
          "indian-geography",
          "kerala-history-geography",
          "kerala-renaissance",
        ],
      },
      {
        section_id: "lgs-ca",
        title_en: "Current Affairs",
        title_ml: "ആനുകാലിക സംഭവങ്ങൾ",
        question_count: 20,
        target_minutes: 15,
        module_ids: ["current-affairs"],
      },
      {
        section_id: "lgs-science",
        title_en: "General Science & Public Health",
        title_ml: "ജനറൽ സയൻസ് & പൊതുജനാരോഗ്യം",
        question_count: 20,
        target_minutes: 15,
        module_ids: ["general-science", "environment-disaster"],
      },
      {
        section_id: "lgs-arithmetic-reasoning",
        title_en: "Simple Arithmetic & Reasoning",
        title_ml: "ലഘുഗണിതവും മാനസികശേഷിയും",
        question_count: 20,
        target_minutes: 15,
        module_ids: ["quantitative-aptitude", "mental-ability-reasoning"],
      },
    ],
  },
  {
    pattern_id: "vfa-veo-full-100",
    exam_id: "village-field-assistant",
    badge: "Tier-1 Official Pattern",
    title_en: "VEO / VFA Full-Length Mock (100 Q · 75 min)",
    title_ml: "VEO / VFA ഫുൾ ലെങ്ത് മോക്ക് (100 ചോദ്യം · 75 മിനിറ്റ്)",
    total_questions: 100,
    duration_minutes: 75,
    sections: [
      {
        section_id: "vfa-gk-science",
        title_en: "GK, Renaissance & General Science",
        title_ml: "പൊതുവിജ്ഞാനം, നവോത്ഥാനം & ജനറൽ സയൻസ്",
        question_count: 50,
        target_minutes: 34,
        module_ids: [
          "indian-geography",
          "indian-history",
          "constitution-and-acts",
          "kerala-history-geography",
          "kerala-renaissance",
          "economy-india-kerala",
          "general-science",
          "environment-disaster",
          "general-gk-civics",
        ],
      },
      {
        section_id: "vfa-current-affairs",
        title_en: "Current Affairs",
        title_ml: "ആനുകാലിക സംഭവങ്ങൾ",
        question_count: 20,
        target_minutes: 11,
        module_ids: ["current-affairs"],
      },
      {
        section_id: "vfa-arithmetic-mental-ability",
        title_en: "Simple Arithmetic & Mental Ability",
        title_ml: "ലഘുഗണിതവും മാനസികശേഷിയും",
        question_count: 10,
        target_minutes: 14,
        module_ids: ["quantitative-aptitude", "mental-ability-reasoning"],
      },
      {
        section_id: "vfa-english",
        title_en: "General English",
        title_ml: "ജനറൽ ഇംഗ്ലീഷ്",
        question_count: 10,
        target_minutes: 8,
        module_ids: ["english-language"],
      },
      {
        section_id: "vfa-malayalam",
        title_en: "Malayalam",
        title_ml: "മലയാളം",
        question_count: 10,
        target_minutes: 8,
        module_ids: ["malayalam-language"],
      },
    ],
  },
  {
    pattern_id: "police-cpo-fire-full-100",
    exam_id: "police-cpo-fire-excise",
    badge: "Uniformed Services · Official Pattern",
    title_en: "Police CPO & Fire Rescue Mock (100 Q · 75 min)",
    title_ml: "സിവിൽ പോലീസ് ഓഫീസർ & ഫയർമാൻ മോക്ക് (100 ചോദ്യം · 75 മിനിറ്റ്)",
    total_questions: 100,
    duration_minutes: 75,
    sections: [
      {
        section_id: "cpo-part1-gk",
        title_en: "Part 1: General Knowledge",
        title_ml: "പൊതുവിജ്ഞാനം",
        question_count: 40,
        target_minutes: 30,
        module_ids: [
          "kerala-history-geography",
          "kerala-renaissance",
          "indian-history",
          "indian-geography",
          "economy-india-kerala",
          "general-science",
          "general-gk-civics",
        ],
      },
      {
        section_id: "cpo-part2-ca",
        title_en: "Part 2: Current Affairs",
        title_ml: "ആനുകാലികം",
        question_count: 10,
        target_minutes: 8,
        module_ids: ["current-affairs"],
      },
      {
        section_id: "cpo-part3-quant-reasoning",
        title_en: "Part 3: Arithmetic & Reasoning",
        title_ml: "ഗണിതവും മാനസികശേഷിയും",
        question_count: 10,
        target_minutes: 10,
        module_ids: ["quantitative-aptitude", "mental-ability-reasoning"],
      },
      {
        section_id: "cpo-part4-english",
        title_en: "Part 4: General English",
        title_ml: "ഇംഗ്ലീഷ്",
        question_count: 10,
        target_minutes: 7,
        module_ids: ["english-language"],
      },
      {
        section_id: "cpo-part5-regional",
        title_en: "Part 5: Malayalam",
        title_ml: "മലയാളം",
        question_count: 10,
        target_minutes: 7,
        module_ids: ["malayalam-language"],
      },
      {
        section_id: "cpo-part6-special-topics",
        title_en: "Part 6: Special Topics (Constitution & Acts)",
        title_ml: "പ്രത്യേക വിഷയങ്ങൾ (ഭരണഘടന & നിയമങ്ങൾ)",
        question_count: 20,
        target_minutes: 13,
        module_ids: ["constitution-and-acts", "kerala-schemes-governance"],
      },
    ],
  },
  {
    pattern_id: "civil-excise-full-100",
    exam_id: "civil-excise-officer",
    badge: "Uniformed Services · Official Pattern",
    title_en: "Civil Excise Officer Mock (100 Q · 75 min)",
    title_ml: "സിവിൽ എക്സൈസ് ഓഫീസർ മോക്ക് (100 ചോദ്യം · 75 മിനിറ്റ്)",
    total_questions: 100,
    duration_minutes: 75,
    sections: [
      {
        section_id: "ceo-part1-gk",
        title_en: "Part 1: General Knowledge & Science",
        title_ml: "പൊതുവിജ്ഞാനം & ശാസ്ത്രം",
        question_count: 40,
        target_minutes: 30,
        module_ids: [
          "kerala-history-geography",
          "kerala-renaissance",
          "indian-history",
          "indian-geography",
          "economy-india-kerala",
          "general-science",
          "general-gk-civics",
        ],
      },
      {
        section_id: "ceo-part2-ca",
        title_en: "Part 2: Current Affairs",
        title_ml: "ആനുകാലികം",
        question_count: 10,
        target_minutes: 8,
        module_ids: ["current-affairs"],
      },
      {
        section_id: "ceo-part3-quant",
        title_en: "Part 3: Arithmetic & Reasoning",
        title_ml: "ഗണിതവും മാനസികശേഷിയും",
        question_count: 10,
        target_minutes: 10,
        module_ids: ["quantitative-aptitude", "mental-ability-reasoning"],
      },
      {
        section_id: "ceo-part4-english",
        title_en: "Part 4: General English",
        title_ml: "ഇംഗ്ലീഷ്",
        question_count: 10,
        target_minutes: 7,
        module_ids: ["english-language"],
      },
      {
        section_id: "ceo-part5-regional",
        title_en: "Part 5: Malayalam",
        title_ml: "മലയാളം",
        question_count: 10,
        target_minutes: 7,
        module_ids: ["malayalam-language"],
      },
      {
        section_id: "ceo-part6-special",
        title_en: "Part 6: Excise, Constitution & Governance",
        title_ml: "എക്സൈസ്, ഭരണഘടന & നിയമങ്ങൾ",
        question_count: 20,
        target_minutes: 13,
        module_ids: ["constitution-and-acts", "kerala-schemes-governance"],
      },
    ],
  },
  {
    pattern_id: "si-police-full-100",
    exam_id: "sub-inspector-police",
    badge: "Uniformed Services · Degree Pattern",
    title_en: "Sub Inspector of Police (SI) Mock (100 Q · 75 min)",
    title_ml: "സബ് ഇൻസ്പെക്ടർ ഓഫ് പോലീസ് (SI) മോക്ക് (100 ചോദ്യം · 75 മിനിറ്റ്)",
    total_questions: 100,
    duration_minutes: 75,
    sections: [
      {
        section_id: "si-gk",
        title_en: "GK, Constitution, Economy & Sci-Tech",
        title_ml: "പൊതുവിജ്ഞാനം, ഭരണഘടന & ശാസ്ത്ര-സാങ്കേതികം",
        question_count: 50,
        target_minutes: 35,
        module_ids: [
          "kerala-history-geography",
          "kerala-renaissance",
          "indian-history",
          "indian-geography",
          "economy-india-kerala",
          "constitution-and-acts",
          "science-and-tech",
          "environment-disaster",
          "general-gk-civics",
        ],
      },
      {
        section_id: "si-quant",
        title_en: "Quantitative Aptitude & Reasoning",
        title_ml: "ഗണിതവും മാനസികശേഷിയും",
        question_count: 20,
        target_minutes: 18,
        module_ids: ["quantitative-aptitude", "mental-ability-reasoning"],
      },
      {
        section_id: "si-english",
        title_en: "General English",
        title_ml: "ജനറൽ ഇംഗ്ലീഷ്",
        question_count: 20,
        target_minutes: 14,
        module_ids: ["english-language"],
      },
      {
        section_id: "si-malayalam",
        title_en: "Malayalam",
        title_ml: "മലയാളം",
        question_count: 10,
        target_minutes: 8,
        module_ids: ["malayalam-language"],
      },
    ],
  },
];

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function fmtClock(totalSec: number): string {
  const m = Math.floor(Math.max(0, totalSec) / 60);
  const s = String(Math.max(0, totalSec) % 60).padStart(2, "0");
  return `${m}:${s}`;
}

function fmtDurationMs(ms: number): string {
  const sec = Math.max(0, Math.round(ms / 1000));
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}m ${s}s`;
}

const MOCK_DRAFT_KEY = "kpsc_active_mock_v1";
const MOCK_DRAFT_MAX_AGE_MS = 6 * 60 * 60 * 1000;

interface MockDraftPayload {
  mockTitle: string;
  selectedExamId: string;
  activeSections: PatternSection[];
  activeSectionId: string;
  sectionElapsed: Record<string, number>;
  questionMs?: Record<string, number>;
  questions: AssignedQuestion[];
  answers: Record<string, "A" | "B" | "C" | "D">;
  markedReview: Record<string, boolean>;
  riskyGuesses: Record<string, boolean>;
  secondsLeft: number;
  totalDurationSec: number;
  savedAt: string;
}

function readMockDraft(): MockDraftPayload | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(MOCK_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<MockDraftPayload>;
    if (
      !parsed ||
      !Array.isArray(parsed.questions) ||
      parsed.questions.length === 0 ||
      typeof parsed.secondsLeft !== "number" ||
      typeof parsed.savedAt !== "string"
    ) {
      return null;
    }
    const ageMs = Date.now() - Date.parse(parsed.savedAt);
    if (!Number.isFinite(ageMs) || ageMs < 0 || ageMs > MOCK_DRAFT_MAX_AGE_MS) {
      window.localStorage.removeItem(MOCK_DRAFT_KEY);
      return null;
    }
    return {
      mockTitle: parsed.mockTitle || "Interrupted KPSC Mock",
      selectedExamId: parsed.selectedExamId || "sslc-prelims-ldc",
      activeSections: Array.isArray(parsed.activeSections) ? parsed.activeSections : [],
      activeSectionId: parsed.activeSectionId || "all",
      sectionElapsed: parsed.sectionElapsed ?? {},
      questionMs: parsed.questionMs ?? {},
      questions: parsed.questions,
      answers: parsed.answers ?? {},
      markedReview: parsed.markedReview ?? {},
      riskyGuesses: parsed.riskyGuesses ?? {},
      secondsLeft: Math.max(1, parsed.secondsLeft),
      totalDurationSec: parsed.totalDurationSec || Math.max(60, parsed.questions.length * 45),
      savedAt: parsed.savedAt,
    };
  } catch {
    return null;
  }
}

function clearMockDraft(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(MOCK_DRAFT_KEY);
  } catch {
    // ignore storage errors
  }
}

export default function MockRunnerIsland({ exams }: Props) {
  const [pool, setPool] = useState<BankQuestion[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [savedDraft, setSavedDraft] = useState<MockDraftPayload | null>(null);
  const [selectedExamId, setSelectedExamId] = useState("sslc-prelims-ldc");
  const [qCount, setQCount] = useState(25);
  const [phase, setPhase] = useState<"setup" | "running" | "results">("setup");
  const [mockTitle, setMockTitle] = useState("");
  const [activeSections, setActiveSections] = useState<PatternSection[]>([]);
  const [activeSectionId, setActiveSectionId] = useState<string>("all");
  const [sectionElapsed, setSectionElapsed] = useState<Record<string, number>>({});
  const [questionMs, setQuestionMs] = useState<Record<string, number>>({});
  const [questions, setQuestions] = useState<AssignedQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<string, "A" | "B" | "C" | "D">>({});
  const [markedReview, setMarkedReview] = useState<Record<string, boolean>>({});
  const [riskyGuesses, setRiskyGuesses] = useState<Record<string, boolean>>({});
  const [showOmrPalette, setShowOmrPalette] = useState<boolean>(false);
  const [bookmarked, setBookmarked] = useState<Record<string, boolean>>({});
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [totalDurationSec, setTotalDurationSec] = useState(0);
  const [readinessAfter, setReadinessAfter] = useState<HonestReadinessReport | null>(null);
  const [autoSubmitted, setAutoSubmitted] = useState(false);
  const [showAllReview, setShowAllReview] = useState(false);
  const [reviewFilter, setReviewFilter] = useState<"all" | "wrong_or_skipped">("all");
  const [focusedIdx, setFocusedIdx] = useState(0);
  const [confirmEmptySubmit, setConfirmEmptySubmit] = useState(false);
  const [questionLang, setQuestionLang] = useState<QuestionLangMode>("ml");
  const activeSectionRef = useRef(activeSectionId);
  activeSectionRef.current = activeSectionId;
  const activeQuestionIdRef = useRef<string | null>(null);
  const lastQuestionTickRef = useRef<number>(Date.now());

  function flushActiveQuestionMs(nextQuestionId?: string | null) {
    const now = Date.now();
    const prevId = activeQuestionIdRef.current;
    const delta = Math.max(0, Math.min(120_000, now - lastQuestionTickRef.current));
    lastQuestionTickRef.current = now;
    if (prevId && delta > 0) {
      setQuestionMs((prev) => ({
        ...prev,
        [prevId]: (prev[prevId] ?? 0) + delta,
      }));
    }
    if (nextQuestionId !== undefined) {
      activeQuestionIdRef.current = nextQuestionId;
    }
  }

  function changeQuestionLang(next: QuestionLangMode) {
    setQuestionLang(next);
    saveQuestionLang(next);
  }

  useEffect(() => {
    setQuestionLang(loadQuestionLang("ml"));
    const map: Record<string, boolean> = {};
    for (const b of loadStudyState().bookmarks) map[b.question_id] = true;
    setBookmarked(map);
    setSavedDraft(readMockDraft());
  }, []);

  // Auto-save active mock progress to localStorage so refresh / Android tab-kill never wipes a 75-min test
  const latestDraftRef = useRef<MockDraftPayload | null>(null);
  useEffect(() => {
    if (phase !== "running" || questions.length === 0) {
      latestDraftRef.current = null;
      return;
    }
    const payload: MockDraftPayload = {
      mockTitle,
      selectedExamId,
      activeSections,
      activeSectionId,
      sectionElapsed,
      questionMs,
      questions,
      answers,
      markedReview,
      riskyGuesses,
      secondsLeft,
      totalDurationSec,
      savedAt: new Date().toISOString(),
    };
    latestDraftRef.current = payload;
  }, [
    phase,
    mockTitle,
    selectedExamId,
    activeSections,
    activeSectionId,
    sectionElapsed,
    questionMs,
    questions,
    answers,
    markedReview,
    riskyGuesses,
    secondsLeft,
    totalDurationSec,
  ]);

  useEffect(() => {
    if (phase !== "running" || questions.length === 0) return;
    const persist = () => {
      if (!latestDraftRef.current) return;
      try {
        window.localStorage.setItem(MOCK_DRAFT_KEY, JSON.stringify(latestDraftRef.current));
      } catch {
        // ignore quota errors
      }
    };
    persist();
    window.addEventListener("beforeunload", persist);
    window.addEventListener("pagehide", persist);
    return () => {
      window.removeEventListener("beforeunload", persist);
      window.removeEventListener("pagehide", persist);
    };
  }, [phase, answers, markedReview, riskyGuesses, activeSectionId, questions]);

  useEffect(() => {
    if (phase !== "running" || questions.length === 0) return;
    if (secondsLeft > 0 && secondsLeft % 5 !== 0) return;
    if (!latestDraftRef.current) return;
    try {
      window.localStorage.setItem(MOCK_DRAFT_KEY, JSON.stringify(latestDraftRef.current));
    } catch {
      // ignore quota errors
    }
  }, [phase, secondsLeft, questions.length]);

  function launchDailyCapsuleFromBank(bank: BankQuestion[]) {
    if (bank.length === 0) return;
    const now = new Date();
    const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    // Deterministic daily hash (FNV-1a -> Mulberry32)
    let seed = 2166136261;
    for (let i = 0; i < todayIso.length; i += 1) {
      seed ^= todayIso.charCodeAt(i);
      seed = Math.imul(seed, 16777619);
    }
    const rand = () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };

    // 1) Up to 3 ungraduated mistakes from Mistake Vault (if present in bank)
    const bankById = new Map(bank.map((q) => [q.question_id, q]));
    const st = loadStudyState();
    const selected: BankQuestion[] = [];
    const used = new Set<string>();
    for (const err of st.error_log) {
      if (selected.length >= 3) break;
      if (err.graduated) continue;
      const match = bankById.get(err.question_id);
      if (match && !used.has(match.question_id)) {
        selected.push(match);
        used.add(match.question_id);
      }
    }

    // 2) Deterministic rotation across modules for remaining slots up to 10
    const deterministicBank = [...bank].sort((a, b) => a.question_id.localeCompare(b.question_id));
    for (let i = deterministicBank.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rand() * (i + 1));
      const tmp = deterministicBank[i];
      deterministicBank[i] = deterministicBank[j];
      deterministicBank[j] = tmp;
    }
    const modCount = new Map<string, number>();
    for (const q of selected) {
      modCount.set(q.module_id, (modCount.get(q.module_id) ?? 0) + 1);
    }
    for (const q of deterministicBank) {
      if (selected.length >= 10) break;
      if (used.has(q.question_id)) continue;
      if ((modCount.get(q.module_id) ?? 0) >= 2) continue;
      selected.push(q);
      used.add(q.question_id);
      modCount.set(q.module_id, (modCount.get(q.module_id) ?? 0) + 1);
    }
    for (const q of deterministicBank) {
      if (selected.length >= 10) break;
      if (used.has(q.question_id)) continue;
      selected.push(q);
      used.add(q.question_id);
    }

    const picked: AssignedQuestion[] = selected.map((q, i) => ({
      ...q,
      section_id: "daily-capsule",
      section_title: `Daily 10-Q Capsule (${todayIso})`,
      exam_qno: i + 1,
    }));
    const durSec = 6 * 60;
    setMockTitle(`Daily KPSC Capsule · ${todayIso} (${picked.length} Q · 6 min)`);
    setActiveSections([
      {
        section_id: "daily-capsule",
        title_en: `Daily 10-Q Capsule (${todayIso})`,
        title_ml: "ദൈനംദിന 10 ചോദ്യ ക്യാപ്സ്യൂൾ",
        question_count: picked.length,
        target_minutes: 6,
        module_ids: [],
      },
    ]);
    setActiveSectionId("daily-capsule");
    setSectionElapsed({});
    setQuestionMs({});
    setQuestions(picked);
    setAnswers({});
    setMarkedReview({});
    setRiskyGuesses({});
    setShowOmrPalette(false);
    setAutoSubmitted(false);
    setShowAllReview(false);
    setReviewFilter("all");
    setFocusedIdx(0);
    setTotalDurationSec(durSec);
    setSecondsLeft(durSec);
    setPhase("running");
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  function launchTopicDrillFromBank(bank: BankQuestion[], topicId: string, drillCount = 10) {
    if (bank.length === 0) return;
    const topicMatches = bank.filter((q) => q.topic_id === topicId);
    const sameModuleId = topicMatches[0]?.module_id;
    let selected = shuffle(topicMatches).slice(0, drillCount);
    if (selected.length < drillCount && sameModuleId) {
      const used = new Set(selected.map((q) => q.question_id));
      const extras = shuffle(
        bank.filter((q) => q.module_id === sameModuleId && !used.has(q.question_id)),
      ).slice(0, drillCount - selected.length);
      selected = [...selected, ...extras];
    }
    if (selected.length === 0) {
      selected = shuffle(bank).slice(0, drillCount);
    }
    const label = topicId.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
    const picked: AssignedQuestion[] = selected.map((q, i) => ({
      ...q,
      section_id: "topic-drill",
      section_title: `Focused Drill: ${label}`,
      exam_qno: i + 1,
    }));
    const durMin = Math.max(5, Math.round((picked.length * 45) / 60));
    setMockTitle(`Weak-Topic Drill: ${label} (${picked.length} Q · ${durMin} min)`);
    setActiveSections([
      {
        section_id: "topic-drill",
        title_en: `Weak-Topic Drill (${label})`,
        title_ml: "ദുർബല വിഷയ ഡ്രിൽ",
        question_count: picked.length,
        target_minutes: durMin,
        module_ids: sameModuleId ? [sameModuleId] : [],
      },
    ]);
    setActiveSectionId("topic-drill");
    setSectionElapsed({});
    setQuestionMs({});
    setQuestions(picked);
    setAnswers({});
    setMarkedReview({});
    setRiskyGuesses({});
    setShowOmrPalette(false);
    setAutoSubmitted(false);
    setShowAllReview(false);
    setReviewFilter("all");
    setFocusedIdx(0);
    setTotalDurationSec(durMin * 60);
    setSecondsLeft(durMin * 60);
    setPhase("running");
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  useEffect(() => {
    if (phase === "results") {
      clearMockDraft();
      setSavedDraft(null);
    }
  }, [phase]);

  useEffect(() => {
    void (async () => {
      try {
        const params = new URLSearchParams(window.location.search);
        const examParam = params.get("exam");
        if (examParam && exams.some((e) => e.exam_id === examParam)) {
          setSelectedExamId(examParam);
        } else {
          const validIds = exams.map((e) => e.exam_id);
          const preferred = readPreferredTargetExamId(validIds);
          if (preferred) {
            setSelectedExamId(preferred);
          } else if (validIds.includes("degree-prelims")) {
            setSelectedExamId("degree-prelims");
          }
        }
        const paperParam = params.get("paper");
        if (paperParam) {
          const pRes = await fetch(`/data/papers/${encodeURIComponent(paperParam)}.json`);
          if (pRes.ok) {
            const pData = (await pRes.json()) as {
              paper_id: string;
              year: number;
              question_paper_code: string;
              questions: Array<{
                question_id: string;
                exam_qno: number;
                lesson_id: string;
                module_id: string;
                topic_id: string;
                stem: { en?: string; ml?: string };
                options: {
                  A: { en?: string; ml?: string };
                  B: { en?: string; ml?: string };
                  C: { en?: string; ml?: string };
                  D: { en?: string; ml?: string };
                };
                correct_option: string;
                key_status?: string;
                key_change_note?: string | null;
                explanation?: { en?: string; ml?: string } | null;
                distractor_notes?: Record<string, { en?: string; ml?: string }> | null;
                textbook_refs?: Array<{ textbook_id: string; chapter_no?: number; page_from?: number; page_to?: number }>;
              }>;
            };
            const validQs = (pData.questions ?? []).filter(
              (q) => q.correct_option === "A" || q.correct_option === "B" || q.correct_option === "C" || q.correct_option === "D",
            );
            if (validQs.length > 0) {
              const secDefs: PatternSection[] = [
                { section_id: "p-q1-25", title_en: "Q.1 – 25", title_ml: "ചോദ്യം 1 – 25", question_count: 25, target_minutes: 19, module_ids: [] },
                { section_id: "p-q26-50", title_en: "Q.26 – 50", title_ml: "ചോദ്യം 26 – 50", question_count: 25, target_minutes: 19, module_ids: [] },
                { section_id: "p-q51-75", title_en: "Q.51 – 75", title_ml: "ചോദ്യം 51 – 75", question_count: 25, target_minutes: 19, module_ids: [] },
                { section_id: "p-q76-100", title_en: "Q.76 – 100", title_ml: "ചോദ്യം 76 – 100", question_count: 25, target_minutes: 18, module_ids: [] },
              ];
              const assigned: AssignedQuestion[] = validQs.map((q, idx) => {
                const secIdx = Math.min(3, Math.floor(idx / 25));
                const sec = secDefs[secIdx];
                const rawExpEn = q.explanation?.en?.trim() || "";
                const rawExpMl = q.explanation?.ml?.trim() || "";
                const keyPrefixEn = q.key_change_note ? `${q.key_change_note} ` : "";
                const fallbackEn = `Official KPSC Final Answer Key: Option ${q.correct_option}.`;
                const fallbackMl = `ഔദ്യോഗിക അന്തിമ ഉത്തരസൂചിക: ഓപ്ഷൻ ${q.correct_option}.`;
                return {
                  question_id: q.question_id,
                  lesson_id: q.lesson_id,
                  module_id: q.module_id,
                  topic_id: q.topic_id,
                  stem: { en: q.stem.en || q.stem.ml || "", ml: q.stem.ml || q.stem.en || "" },
                  options: {
                    A: { en: q.options.A?.en || q.options.A?.ml || "", ml: q.options.A?.ml || q.options.A?.en || "" },
                    B: { en: q.options.B?.en || q.options.B?.ml || "", ml: q.options.B?.ml || q.options.B?.en || "" },
                    C: { en: q.options.C?.en || q.options.C?.ml || "", ml: q.options.C?.ml || q.options.C?.en || "" },
                    D: { en: q.options.D?.en || q.options.D?.ml || "", ml: q.options.D?.ml || q.options.D?.en || "" },
                  },
                  correct_option: q.correct_option as "A" | "B" | "C" | "D",
                  explanation: {
                    en: rawExpEn || `${keyPrefixEn}${fallbackEn}`.trim(),
                    ml: rawExpMl || fallbackMl,
                  },
                  ...(q.distractor_notes && Object.keys(q.distractor_notes).length > 0
                    ? { distractor_notes: q.distractor_notes }
                    : {}),
                  ...(Array.isArray(q.textbook_refs) && q.textbook_refs.length > 0
                    ? { textbook_refs: q.textbook_refs }
                    : {}),
                  citation_ids: [],
                  section_id: sec.section_id,
                  section_title: sec.title_en,
                  exam_qno: q.exam_qno || idx + 1,
                };
              });
              const activeSecs = secDefs.filter((s) => assigned.some((q) => q.section_id === s.section_id));
              setMockTitle(`Past Paper Mock: ${pData.question_paper_code} (${pData.year}) · ${assigned.length} Q`);
              setActiveSections(activeSecs);
              setActiveSectionId(activeSecs[0]?.section_id ?? "p-q1-25");
              setSectionElapsed({});
              setQuestionMs({});
              setQuestions(assigned);
              setAnswers({});
              setMarkedReview({});
              setRiskyGuesses({});
              setShowOmrPalette(false);
              setAutoSubmitted(false);
              setTotalDurationSec(75 * 60);
              setSecondsLeft(75 * 60);
              setPhase("running");
            }
          }
        }
        const res = await fetch("/data/practice-bank.json");
        if (!res.ok) {
          setLoadError(`Could not load verified question bank (HTTP ${res.status}).`);
          return;
        }
        const data = (await res.json()) as { questions?: BankQuestion[] };
        const bank = data.questions ?? [];
        setPool(bank);

        // Support ?mode=daily deterministic Daily 10-Q Capsule
        const modeParam = params.get("mode");
        if (!paperParam && modeParam === "daily" && bank.length > 0) {
          launchDailyCapsuleFromBank(bank);
          return;
        }

        // Support ?topic=<topic_id>&count=<n> focused weak-topic drills
        const topicParam = params.get("topic");
        if (!paperParam && topicParam && bank.length > 0) {
          const drillCount = Math.max(5, Math.min(30, Number(params.get("count") ?? 10) || 10));
          launchTopicDrillFromBank(bank, topicParam, drillCount);
          return;
        }

        // Support ?module=<module_id>&count=<n> sectional drills from Study Planner
        const moduleParam = params.get("module");
        if (!paperParam && moduleParam && bank.length > 0) {
          const drillCount = Math.max(5, Math.min(50, Number(params.get("count") ?? 15) || 15));
          const modQs = shuffle(bank.filter((q) => q.module_id === moduleParam)).slice(0, drillCount);
          const picked = (modQs.length > 0 ? modQs : shuffle(bank).slice(0, drillCount)).map((q, i) => ({
            ...q,
            section_id: "sectional-drill",
            section_title: `Sectional Drill: ${moduleParam}`,
            exam_qno: i + 1,
          }));
          const durMin = Math.max(5, Math.round((picked.length * 45) / 60));
          setMockTitle(`Sectional Drill: ${moduleParam} (${picked.length} Q · ${durMin} min)`);
          setActiveSections([
            {
              section_id: "sectional-drill",
              title_en: `Sectional Drill (${moduleParam})`,
              title_ml: "സെക്ഷണൽ ഡ്രിൽ",
              question_count: picked.length,
              target_minutes: durMin,
              module_ids: [moduleParam],
            },
          ]);
          setActiveSectionId("sectional-drill");
          setSectionElapsed({});
          setQuestions(picked);
          setAnswers({});
          setMarkedReview({});
          setRiskyGuesses({});
          setShowOmrPalette(false);
          setAutoSubmitted(false);
          setSecondsLeft(durMin * 60);
          setPhase("running");
        }
      } catch {
        setLoadError("Network error loading mock question bank. Please check connection and reload.");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  // Log mock attempts into unified Study Engine error log + auto-review cards in 1 batch write
  useEffect(() => {
    if (phase !== "results" || questions.length === 0) return;
    const batch = [];
    for (const q of questions) {
      const chosen = answers[q.question_id];
      if (!chosen) continue;
      batch.push({
        question_id: q.question_id,
        lesson_id: q.lesson_id,
        topic_id: q.topic_id,
        module_id: q.module_id,
        source_label: `${mockTitle} · Q${q.exam_qno}`,
        stem_en: q.stem.en ?? q.stem.ml ?? "",
        stem_ml: q.stem.ml ?? q.stem.en ?? "",
        options: q.options,
        chosen_option: chosen,
        correct_option: q.correct_option,
        correct_text_en: q.options[q.correct_option].en ?? q.options[q.correct_option].ml ?? "",
        correct_text_ml: q.options[q.correct_option].ml ?? q.options[q.correct_option].en ?? "",
        explanation_en: q.explanation.en ?? "",
        explanation_ml: q.explanation.ml ?? q.explanation.en ?? "",
        citation_ids: q.citation_ids,
      });
    }
    recordQuestionAttemptsBatch(batch);

    // Record completed timed mock in StudyEngineState.mock_attempts for Honest Readiness Score
    let correct = 0;
    let wrong = 0;
    for (const q of questions) {
      const chosen = answers[q.question_id];
      if (!chosen) continue;
      if (chosen === q.correct_option) correct += 1;
      else wrong += 1;
    }
    const attempted = correct + wrong;
    const netScore = Number((correct - wrong / 3).toFixed(2));
    const durSec = totalDurationSec > 0 ? totalDurationSec : Math.max(60, Math.round(questions.length * 45));
    const elapsedSec = Math.max(1, durSec - secondsLeft);
    const attempt: ReadinessMockAttempt = {
      exam_id: selectedExamId,
      completed_at: new Date().toISOString(),
      total_questions: questions.length,
      attempted,
      correct,
      wrong,
      net_score: netScore,
      max_score: questions.length,
      elapsed_seconds: elapsedSec,
      duration_seconds: durSec,
    };
    const latestState = loadStudyState();
    const nextAttempts = [...(latestState.mock_attempts ?? []), attempt].slice(-40);
    const isDailyCapsule = activeSections[0]?.section_id === "daily-capsule";
    const nowLocal = new Date();
    const todayLocalIso = `${nowLocal.getFullYear()}-${String(nowLocal.getMonth() + 1).padStart(2, "0")}-${String(nowLocal.getDate()).padStart(2, "0")}`;
    const nextCapsuleDates = isDailyCapsule
      ? Array.from(new Set([...(latestState.daily_capsule_completed_dates ?? []), todayLocalIso])).sort().slice(-365)
      : latestState.daily_capsule_completed_dates;
    const updatedState = {
      ...latestState,
      mock_attempts: nextAttempts,
      ...(nextCapsuleDates && nextCapsuleDates.length > 0
        ? { daily_capsule_completed_dates: nextCapsuleDates }
        : {}),
    };
    saveStudyState(updatedState);

    const examMeta = exams.find((e) => e.exam_id === selectedExamId) ?? exams[0];
    const topicIds = Array.from(new Set(questions.map((q) => q.topic_id)));
    const report = computeHonestReadiness(updatedState, {
      exam_id: selectedExamId,
      title_en: examMeta?.title_en ?? selectedExamId,
      topic_ids: topicIds,
    });
    setReadinessAfter(report);
  }, [phase]);

  // Main countdown + sectional pace tracker
  useEffect(() => {
    if (phase !== "running") return;
    const id = setInterval(() => {
      setSecondsLeft((s) => (s > 0 ? s - 1 : 0));
      const secId = activeSectionRef.current;
      setSectionElapsed((prev) => ({
        ...prev,
        [secId]: (prev[secId] ?? 0) + 1,
      }));
    }, 1000);
    return () => clearInterval(id);
  }, [phase]);

  // Auto-submit at 00:00
  useEffect(() => {
    if (phase === "running" && secondsLeft <= 0) {
      flushActiveQuestionMs(null);
      setAutoSubmitted(true);
      setPhase("results");
    }
  }, [phase, secondsLeft]);

  const activeExam = useMemo(
    () => exams.find((e) => e.exam_id === selectedExamId) ?? exams[0],
    [exams, selectedExamId],
  );

  function startOfficialPatternMock(pattern: OfficialPattern) {
    const usedIds = new Set<string>();
    const assigned: AssignedQuestion[] = [];
    let qno = 1;

    for (const sec of pattern.sections) {
      const modSet = new Set(sec.module_ids);
      const candidates = shuffle(pool.filter((q) => modSet.has(q.module_id) && !usedIds.has(q.question_id)));
      const primaryPicked = candidates.slice(0, sec.question_count);
      const deficit = Math.max(0, sec.question_count - primaryPicked.length);
      const fallbackPicked =
        deficit > 0
          ? shuffle(pool.filter((q) => !modSet.has(q.module_id) && !usedIds.has(q.question_id))).slice(0, deficit)
          : [];
      for (const q of primaryPicked) {
        usedIds.add(q.question_id);
        assigned.push({
          ...q,
          section_id: sec.section_id,
          section_title: sec.title_en,
          exam_qno: qno++,
          is_filler: false,
        });
      }
      for (const q of fallbackPicked) {
        usedIds.add(q.question_id);
        assigned.push({
          ...q,
          section_id: sec.section_id,
          section_title: sec.title_en,
          exam_qno: qno++,
          is_filler: true,
        });
      }
    }

    setSelectedExamId(pattern.exam_id);
    setMockTitle(pattern.title_en);
    setActiveSections(pattern.sections);
    setActiveSectionId(pattern.sections[0]?.section_id ?? "all");
    setSectionElapsed({});
    setQuestionMs({});
    setQuestions(assigned);
    setAnswers({});
    setMarkedReview({});
    setRiskyGuesses({});
    setShowOmrPalette(false);
    setAutoSubmitted(false);
    setShowAllReview(false);
    setReviewFilter("all");
    setTotalDurationSec(pattern.duration_minutes * 60);
    setSecondsLeft(pattern.duration_minutes * 60);
    setPhase("running");
  }

  function startQuickMock() {
    const modSet = new Set(activeExam?.module_ids ?? []);
    const matched = pool.filter((q) => modSet.size === 0 || modSet.has(q.module_id));
    const source = matched.length >= qCount ? matched : pool;
    const picked = shuffle(source)
      .slice(0, Math.min(qCount, source.length))
      .map((q, i) => ({
        ...q,
        section_id: "quick",
        section_title: activeExam?.title_en ?? "Quick Practice",
        exam_qno: i + 1,
      }));
    const durMin = Math.max(1, Math.round((picked.length * 45) / 60));
    setMockTitle(`${activeExam?.title_en ?? "KPSC"} — ${picked.length} Q Quick Mock`);
    setActiveSections([
      {
        section_id: "quick",
        title_en: "All Questions",
        title_ml: "എല്ലാ ചോദ്യങ്ങളും",
        question_count: picked.length,
        target_minutes: durMin,
        module_ids: activeExam?.module_ids ?? [],
      },
    ]);
    setActiveSectionId("quick");
    setSectionElapsed({});
    setQuestionMs({});
    setQuestions(picked);
    setAnswers({});
    setMarkedReview({});
    setRiskyGuesses({});
    setShowOmrPalette(false);
    setAutoSubmitted(false);
    const durSec = Math.max(60, Math.round(picked.length * 45));
    setTotalDurationSec(durSec);
    setSecondsLeft(durSec);
    setPhase("running");
  }

  const visibleQuestions = useMemo(() => {
    if (activeSectionId === "all") return questions;
    return questions.filter((q) => q.section_id === activeSectionId);
  }, [questions, activeSectionId]);

  useEffect(() => {
    setFocusedIdx(0);
  }, [activeSectionId, phase]);

  // Track active question dwell time (ms_spent) across focus changes and phase transitions
  useEffect(() => {
    if (phase !== "running") {
      flushActiveQuestionMs(null);
      return;
    }
    const activeQ = visibleQuestions[focusedIdx] ?? visibleQuestions[0] ?? null;
    flushActiveQuestionMs(activeQ?.question_id ?? null);
  }, [phase, activeSectionId, focusedIdx, visibleQuestions]);

  useEffect(() => {
    if (phase !== "running" || visibleQuestions.length === 0) return;

    function onKeyDown(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "SELECT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }

      const key = e.key.toLowerCase();
      const activeQ = visibleQuestions[focusedIdx] ?? visibleQuestions[0];
      if (!activeQ) return;

      const optMap: Record<string, "A" | "B" | "C" | "D"> = {
        a: "A",
        b: "B",
        c: "C",
        d: "D",
        "1": "A",
        "2": "B",
        "3": "C",
        "4": "D",
      };
      const chosen = optMap[key];
      if (chosen) {
        e.preventDefault();
        setAnswers((prev) => ({ ...prev, [activeQ.question_id]: chosen }));
        return;
      }

      if (e.key === "ArrowRight" || e.key === "ArrowDown" || key === "n") {
        e.preventDefault();
        const next = Math.min(visibleQuestions.length - 1, focusedIdx + 1);
        setFocusedIdx(next);
        const nextQ = visibleQuestions[next];
        if (nextQ) {
          document.getElementById(`mock-q-${nextQ.exam_qno}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
        }
        return;
      }

      if (e.key === "ArrowLeft" || e.key === "ArrowUp" || key === "p") {
        e.preventDefault();
        const prev = Math.max(0, focusedIdx - 1);
        setFocusedIdx(prev);
        const prevQ = visibleQuestions[prev];
        if (prevQ) {
          document.getElementById(`mock-q-${prevQ.exam_qno}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
        }
        return;
      }

      if (key === "f") {
        e.preventDefault();
        setMarkedReview((prev) => ({ ...prev, [activeQ.question_id]: !prev[activeQ.question_id] }));
        return;
      }

      if (key === "o") {
        e.preventDefault();
        setShowOmrPalette((v) => !v);
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [phase, visibleQuestions, focusedIdx]);

  const activeSectionMeta = useMemo(
    () => activeSections.find((s) => s.section_id === activeSectionId) ?? activeSections[0],
    [activeSections, activeSectionId],
  );

  const scoreSummary = useMemo(() => {
    let correct = 0;
    let wrong = 0;
    let skipped = 0;
    let riskyCorrect = 0;
    let riskyWrong = 0;
    const byTopic = new Map<
      string,
      { topic_id: string; module_id: string; lesson_id: string; correct: number; wrong: number; total: number }
    >();
    const bySection = new Map<
      string,
      { section_id: string; title: string; correct: number; wrong: number; total: number; fillerCount: number }
    >();

    for (const q of questions) {
      const picked = answers[q.question_id];
      const isRisky = Boolean(riskyGuesses[q.question_id]);
      const tEntry = byTopic.get(q.topic_id) ?? {
        topic_id: q.topic_id,
        module_id: q.module_id,
        lesson_id: q.lesson_id,
        correct: 0,
        wrong: 0,
        total: 0,
      };
      tEntry.total += 1;

      const sEntry = bySection.get(q.section_id) ?? {
        section_id: q.section_id,
        title: q.section_title,
        correct: 0,
        wrong: 0,
        total: 0,
        fillerCount: 0,
      };
      sEntry.total += 1;
      if (q.is_filler) sEntry.fillerCount += 1;

      if (!picked) {
        skipped += 1;
      } else if (picked === q.correct_option) {
        correct += 1;
        tEntry.correct += 1;
        sEntry.correct += 1;
        if (isRisky) riskyCorrect += 1;
      } else {
        wrong += 1;
        tEntry.wrong += 1;
        sEntry.wrong += 1;
        if (isRisky) riskyWrong += 1;
      }
      byTopic.set(q.topic_id, tEntry);
      bySection.set(q.section_id, sEntry);
    }

    const penaltyLost = Number((wrong / 3).toFixed(2));
    const net = Number((correct - wrong / 3).toFixed(2));
    const riskyNet = Number((riskyCorrect - riskyWrong / 3).toFixed(2));
    const normalized100 = questions.length > 0 ? Number(((net / questions.length) * 100).toFixed(2)) : 0;
    const accuracy = correct + wrong > 0 ? Math.round((correct / (correct + wrong)) * 100) : 0;
    const safeTargetMeta = getSafeTargetMetaForExam(selectedExamId);
    const safeTarget100 = safeTargetMeta.target;
    const safeTargetBasis = safeTargetMeta.basis;
    const weakTopics = Array.from(byTopic.values())
      .map((st) => ({
        ...st,
        net: Number((st.correct - st.wrong / 3).toFixed(2)),
        pct: Math.round((st.correct / st.total) * 100),
      }))
      .sort((a, b) => a.pct - b.pct || a.net - b.net);

    const sectionStats = Array.from(bySection.values()).map((st) => ({
      ...st,
      net: Number((st.correct - st.wrong / 3).toFixed(2)),
      pct: Math.round((st.correct / st.total) * 100),
      elapsedSec: sectionElapsed[st.section_id] ?? 0,
    }));
    const totalFillers = sectionStats.reduce((sum, s) => sum + s.fillerCount, 0);

    let timedAnsweredCount = 0;
    let totalTrackedMs = 0;
    let slowRightCount = 0;
    let fastWrongCount = 0;
    let sunkWrongCount = 0;
    let slowestQ: { exam_qno: number; ms: number; status: "correct" | "wrong" | "skipped" } | null = null;

    for (const q of questions) {
      const ms = questionMs[q.question_id] ?? 0;
      const picked = answers[q.question_id];
      const status: "correct" | "wrong" | "skipped" = !picked
        ? "skipped"
        : picked === q.correct_option
          ? "correct"
          : "wrong";
      if (ms > 0) {
        totalTrackedMs += ms;
        if (picked) timedAnsweredCount += 1;
        if (!slowestQ || ms > slowestQ.ms) {
          slowestQ = { exam_qno: q.exam_qno, ms, status };
        }
        if (status === "correct" && ms >= 60_000) slowRightCount += 1;
        if (status === "wrong" && ms <= 15_000) fastWrongCount += 1;
        if (status === "wrong" && ms >= 60_000) sunkWrongCount += 1;
      }
    }
    const avgMsPerAnswered =
      timedAnsweredCount > 0 ? Math.round(totalTrackedMs / timedAnsweredCount) : 0;

    return {
      correct,
      wrong,
      skipped,
      penaltyLost,
      net,
      normalized100,
      safeTarget100,
      safeTargetBasis,
      totalFillers,
      riskyCorrect,
      riskyWrong,
      riskyNet,
      accuracy,
      weakTopics,
      sectionStats,
      pacing: {
        timedAnsweredCount,
        avgMsPerAnswered,
        slowRightCount,
        fastWrongCount,
        sunkWrongCount,
        slowestQ,
      },
    };
  }, [questions, answers, riskyGuesses, selectedExamId, sectionElapsed, questionMs]);

  if (loading) {
    return (
      <section class="card">
        <p style="margin:0; color:var(--muted);">Loading verified question bank...</p>
      </section>
    );
  }

  if (loadError) {
    return (
      <section class="card">
        <p style="margin:0; color:var(--err-text); font-weight:600;">{loadError}</p>
      </section>
    );
  }

  function resumeSavedDraft() {
    if (!savedDraft) return;
    setSelectedExamId(savedDraft.selectedExamId);
    setMockTitle(savedDraft.mockTitle);
    setActiveSections(savedDraft.activeSections);
    setActiveSectionId(savedDraft.activeSectionId);
    setSectionElapsed(savedDraft.sectionElapsed);
    setQuestionMs(savedDraft.questionMs ?? {});
    setQuestions(savedDraft.questions);
    setAnswers(savedDraft.answers);
    setMarkedReview(savedDraft.markedReview);
    setRiskyGuesses(savedDraft.riskyGuesses);
    setShowOmrPalette(false);
    setAutoSubmitted(false);
    setShowAllReview(false);
    setReviewFilter("all");
    setTotalDurationSec(savedDraft.totalDurationSec);
    setSecondsLeft(savedDraft.secondsLeft);
    setPhase("running");
  }

  function discardSavedDraft() {
    clearMockDraft();
    setSavedDraft(null);
  }

  if (phase === "setup") {
    return (
      <section data-mock-setup="true">
        {savedDraft && (
          <div
            class="card"
            data-mock-resume="true"
            style="border:2px solid var(--primary); background:var(--primary-soft, var(--surface)); margin-bottom:1rem;"
          >
            <div style="display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:0.75rem;">
              <div>
                <span class="badge badge-primary">Interrupted Mock Saved</span>
                <h3 style="margin:0.35rem 0 0.2rem; font-size:1.05rem;">{savedDraft.mockTitle}</h3>
                <p style="margin:0; font-size:0.88rem; color:var(--muted);">
                  {Object.keys(savedDraft.answers).length}/{savedDraft.questions.length} answered · {fmtClock(savedDraft.secondsLeft)} remaining
                </p>
              </div>
              <div style="display:flex; gap:0.5rem; flex-wrap:wrap;">
                <button type="button" class="btn btn-primary" onClick={resumeSavedDraft}>
                  Resume Mock →
                </button>
                <button type="button" class="btn btn-secondary" onClick={discardSavedDraft}>
                  Discard
                </button>
              </div>
            </div>
          </div>
        )}
        <div
          class="card"
          data-daily-capsule-card="true"
          style="border-left:4px solid var(--accent); display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.75rem;"
        >
          <div style="min-width:0; flex:1 1 240px;">
            <span class="badge badge-accent">Daily Habit · 10 Q · 6 min</span>
            <h2 style="margin:0.35rem 0 0.2rem; font-size:1.05rem;">Today&apos;s Daily KPSC Capsule</h2>
            <p style="margin:0; font-size:0.86rem; color:var(--muted);">
              Rotates daily across high-yield KPSC topics + up to 3 due items from your Mistake Vault to keep your study streak alive.
            </p>
          </div>
          <button
            type="button"
            class="btn btn-primary"
            data-start-daily-capsule="true"
            disabled={pool.length === 0}
            onClick={() => launchDailyCapsuleFromBank(pool)}
          >
            🔥 Start Today&apos;s 10-Q Capsule →
          </button>
        </div>

        <div class="card">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:0.65rem; margin-bottom:0.6rem;">
            <div>
              <span class="badge badge-ok">
                Phase 1 Tier-1 Full-Length Mocks · {pool.length.toLocaleString()} Verified Questions Ready
              </span>
              <h2 style="margin:0.4rem 0 0.3rem;">Official Pattern Full-Length Mocks (100 Q · 75 min)</h2>
              <p style="margin:0; color:var(--muted); font-size:0.9rem;">
                Real KPSC section split, single 75-min clock (pace guide only — KPSC has no sectional cutoff/lock), auto-submit at 0:00, +1 / −1/3 marking, and weak-topic remediation.
              </p>
            </div>
            <div style="display:flex; align-items:center; gap:0.35rem; flex-wrap:wrap;" role="group" aria-label="Mock question language mode">
              <span style="font-size:0.82rem; font-weight:600; color:var(--muted);">Exam Script:</span>
              {(["ml", "en", "both"] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  class={`btn ${questionLang === mode ? "btn-primary" : "btn-secondary"}`}
                  data-lang-mode={mode}
                  aria-pressed={questionLang === mode}
                  style="font-size:0.78rem; padding:0.22rem 0.55rem;"
                  onClick={() => changeQuestionLang(mode)}
                >
                  {mode === "ml" ? "ML (Exam)" : mode === "en" ? "EN" : "Both"}
                </button>
              ))}
            </div>
          </div>
          <div class="grid" style="grid-template-columns: repeat(auto-fit, minmax(270px, 1fr));">
            {OFFICIAL_TIER1_PATTERNS.map((pat) => (
              <div
                key={pat.pattern_id}
                style="border:1.5px solid var(--border); border-radius:12px; padding:1rem; background:var(--surface); display:flex; flex-direction:column; justify-content:space-between; gap:0.65rem;"
              >
                <div>
                  <span class="badge badge-primary">{pat.badge}</span>
                  <h3 style="margin:0.45rem 0 0.2rem; font-size:1.02rem;">{pat.title_en}</h3>
                  <p lang="ml" style="margin:0 0 0.6rem; font-size:0.84rem; color:var(--muted);">
                    {pat.title_ml}
                  </p>
                  <ul style="margin:0; padding-left:1.1rem; font-size:0.83rem; color:var(--text);">
                    {pat.sections.map((s) => (
                      <li key={s.section_id} style="margin-bottom:0.2rem;">
                        <strong>{s.question_count} Q</strong> — {s.title_en} ({s.target_minutes} min guide)
                      </li>
                    ))}
                  </ul>
                </div>
                <button
                  type="button"
                  class="btn btn-primary"
                  onClick={() => startOfficialPatternMock(pat)}
                >
                  Start {pat.exam_id === "sslc-prelims-ldc"
                    ? "LDC"
                    : pat.exam_id === "sslc-lgs"
                      ? "LGS"
                      : pat.exam_id === "village-field-assistant"
                        ? "VEO/VFA"
                        : pat.exam_id === "police-cpo-fire-excise"
                          ? "Police CPO / Fire"
                          : pat.exam_id === "civil-excise-officer"
                            ? "Civil Excise"
                            : "SI Police"}{" "}
                  100-Q Mock →
                </button>
              </div>
            ))}
          </div>
        </div>

        <div class="card">
          <h3 style="margin:0 0 0.5rem;">Quick Custom Practice (15 / 25 / 50 / 100 Q)</h3>
          <div class="controls" style="align-items:flex-end;">
            <label style="flex:1; min-width:240px; font-weight:600; font-size:0.9rem;">
              Target KPSC Exam
              <select
                value={selectedExamId}
                onChange={(e) => setSelectedExamId((e.target as HTMLSelectElement).value)}
                style="display:block; width:100%; margin-top:0.3rem;"
              >
                {exams.map((ex) => (
                  <option key={ex.exam_id} value={ex.exam_id}>
                    {ex.title_en}
                  </option>
                ))}
              </select>
            </label>
            <label style="font-weight:600; font-size:0.9rem;">
              Questions
              <select
                value={String(qCount)}
                onChange={(e) => setQCount(Number((e.target as HTMLSelectElement).value))}
                style="display:block; margin-top:0.3rem;"
              >
                <option value="15">15 Qs (11 min)</option>
                <option value="25">25 Qs (19 min)</option>
                <option value="50">50 Qs (38 min)</option>
                <option value="100">100 Qs (75 min)</option>
              </select>
            </label>
            <button type="button" class="btn btn-secondary" onClick={startQuickMock}>
              Start Quick Mock
            </button>
          </div>
        </div>
      </section>
    );
  }

  if (phase === "running") {
    const answeredCount = Object.keys(answers).length;
    const secElapsed = sectionElapsed[activeSectionId] ?? 0;
    const secTargetSec = (activeSectionMeta?.target_minutes ?? 15) * 60;
    const overPace = secElapsed > secTargetSec;

    return (
      <section data-mock-running="true">
        <div
          class="card"
          style="position:sticky; top:0.5rem; z-index:20; border:2px solid var(--primary); box-shadow:0 6px 20px rgba(0,0,0,0.08);"
        >
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.65rem;">
            <div>
              <strong style="font-size:0.95rem;">{mockTitle}</strong>
              <div style="font-size:0.84rem; color:var(--muted); display:flex; flex-wrap:wrap; align-items:center; gap:0.35rem; margin-top:0.2rem;">
                <span>Answered: <strong>{answeredCount} / {questions.length}</strong></span>
                <span class="badge badge-cite" data-kpsc-scoring-pill="true" style="font-size:0.75rem;">+1 / −⅓ · Cancelled Qs excluded</span>
                <span>Auto-submit at 0:00 · Keys: <kbd>A–D</kbd>/<kbd>1–4</kbd>, <kbd>←/→</kbd>, <kbd>F</kbd> flag, <kbd>O</kbd> OMR</span>
              </div>
            </div>
            <div style="display:flex; align-items:center; gap:0.55rem; flex-wrap:wrap;">
              <div style="display:inline-flex; gap:0.2rem;" role="group" aria-label="Question language">
                {(["ml", "en", "both"] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    class={`btn ${questionLang === mode ? "btn-primary" : "btn-secondary"}`}
                    data-lang-mode={mode}
                    aria-pressed={questionLang === mode}
                    style="font-size:0.74rem; padding:0.2rem 0.45rem;"
                    onClick={() => changeQuestionLang(mode)}
                  >
                    {mode.toUpperCase()}
                  </button>
                ))}
              </div>
              {activeSectionMeta && (
                <span
                  class={`badge ${overPace ? "badge-warn" : ""}`}
                  style="font-size:0.82rem;"
                  title="Suggested pace guide only — real KPSC exams have no sectional timer or lock"
                >
                  Pace Guide (no lock): {fmtClock(secElapsed)} / {activeSectionMeta.target_minutes}:00
                </span>
              )}
              <span
                class={`badge ${secondsLeft < 300 ? "badge-warn" : "badge-primary"}`}
                style="font-size:1rem; padding:0.35rem 0.7rem;"
              >
                ⏱ {fmtClock(secondsLeft)}
              </span>
              <button
                type="button"
                class="btn btn-secondary"
                data-palette="true"
                onClick={() => setShowOmrPalette((v) => !v)}
              >
                {showOmrPalette ? "Hide OMR Grid" : `OMR Grid (${questions.length})`}
              </button>
              <button
                type="button"
                class="btn btn-primary"
                data-submit-mock-btn="true"
                onClick={() => {
                  if (answeredCount === 0) {
                    setConfirmEmptySubmit(true);
                    return;
                  }
                  setConfirmEmptySubmit(false);
                  flushActiveQuestionMs(null);
                  setPhase("results");
                }}
              >
                Submit Mock
              </button>
            </div>
          </div>

          {confirmEmptySubmit && answeredCount === 0 && (
            <div
              role="alert"
              data-empty-submit-guard="true"
              style="margin-top:0.65rem; padding:0.6rem 0.8rem; border-radius:8px; border:1px solid var(--warn-border); background:var(--warn-bg); color:var(--warn-text); display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:0.55rem;"
            >
              <span style="font-size:0.86rem; font-weight:600;">
                ⚠️ You haven&apos;t answered any questions yet (0 / {questions.length}). Are you sure you want to submit an empty mock?
              </span>
              <div style="display:flex; gap:0.4rem; flex-wrap:wrap;">
                <button
                  type="button"
                  class="btn btn-primary"
                  style="font-size:0.82rem; padding:0.28rem 0.65rem;"
                  onClick={() => setConfirmEmptySubmit(false)}
                >
                  Keep Taking Mock
                </button>
                <button
                  type="button"
                  class="btn"
                  data-confirm-empty-submit-btn="true"
                  style="font-size:0.82rem; padding:0.28rem 0.65rem;"
                  onClick={() => {
                    setConfirmEmptySubmit(false);
                    setPhase("results");
                  }}
                >
                  Submit Empty Mock Anyway
                </button>
              </div>
            </div>
          )}

          {showOmrPalette && (
            <div class="omr-grid" role="navigation" aria-label="OMR Question Palette">
              {questions.map((oq) => {
                const isAns = Boolean(answers[oq.question_id]);
                const isRev = Boolean(markedReview[oq.question_id]);
                return (
                  <button
                    key={oq.question_id}
                    type="button"
                    class={`omr-pill ${isRev ? "omr-pill-rev" : isAns ? "omr-pill-ans" : ""}`}
                    onClick={() => {
                      if (activeSectionId !== "all" && activeSectionId !== oq.section_id) {
                        setActiveSectionId(oq.section_id);
                      }
                      setTimeout(() => {
                        document.getElementById(`mock-q-${oq.exam_qno}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
                      }, 40);
                    }}
                    title={`Q${oq.exam_qno} (${isRev ? "Marked Review" : isAns ? "Answered" : "Unanswered"})`}
                  >
                    {oq.exam_qno}
                  </button>
                );
              })}
            </div>
          )}

          {activeSections.length > 1 && (
            <div style="display:flex; gap:0.45rem; flex-wrap:wrap; margin-top:0.75rem; padding-top:0.6rem; border-top:1px solid var(--border);">
              {activeSections.map((sec) => {
                const secQs = questions.filter((q) => q.section_id === sec.section_id);
                const secAns = secQs.filter((q) => Boolean(answers[q.question_id])).length;
                const isAct = activeSectionId === sec.section_id;
                return (
                  <button
                    key={sec.section_id}
                    type="button"
                    class={`btn ${isAct ? "btn-primary" : "btn-secondary"}`}
                    style="font-size:0.82rem; padding:0.35rem 0.65rem;"
                    onClick={() => setActiveSectionId(sec.section_id)}
                  >
                    {sec.title_en} ({secAns}/{secQs.length})
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {visibleQuestions.map((q, vIdx) => {
          const picked = answers[q.question_id];
          const isFocused = vIdx === focusedIdx;
          const resolvedStem = resolveQuestionText(q.stem, questionLang, q.module_id);
          return (
            <article
              id={`mock-q-${q.exam_qno}`}
              key={q.question_id}
              class="card"
              style={isFocused ? "border-left: 4px solid var(--primary);" : undefined}
              onClick={() => setFocusedIdx(vIdx)}
            >
              <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.4rem; margin-bottom:0.35rem;">
                <span class="badge">
                  Q{q.exam_qno} · {q.section_title}
                </span>
                <div style="display:flex; gap:0.35rem; flex-wrap:wrap;">
                  {q.is_filler && (
                    <span class="badge badge-pending" title="Padded from general bank because this section ran dry">
                      Mixed Filler ({q.module_id})
                    </span>
                  )}
                  {q.difficulty && <span class="badge">{q.difficulty.toUpperCase()}</span>}
                  {q.last_appeared_year && (
                    <span class="badge badge-primary">KPSC {q.last_appeared_year}</span>
                  )}
                </div>
              </div>
              <p
                lang={resolvedStem.primaryLang}
                style="font-weight:700; margin:0 0 0.25rem; font-size:1rem;"
              >
                {resolvedStem.primary}
              </p>
              {resolvedStem.secondary && (
                <p
                  lang={resolvedStem.primaryLang === "ml" ? "en" : "ml"}
                  style="margin:0 0 0.6rem; color:var(--muted); font-size:0.9rem;"
                >
                  {resolvedStem.secondary}
                </p>
              )}
              <div style="display:grid; gap:0.4rem; margin-top:0.35rem;">
                {(["A", "B", "C", "D"] as const).map((k) => {
                  const isSel = picked === k;
                  const resolvedOpt = resolveQuestionText(q.options[k], questionLang, q.module_id);
                  return (
                    <button
                      key={k}
                      type="button"
                      class={`btn mcq-opt ${isSel ? "btn-primary" : "btn-secondary"}`}
                      style="justify-content:flex-start; text-align:left; font-weight:500;"
                      onClick={() => {
                        flushActiveQuestionMs(q.question_id);
                        setFocusedIdx(vIdx);
                        setAnswers((prev) => ({
                          ...prev,
                          [q.question_id]: k,
                        }));
                      }}
                    >
                      <strong>({k})</strong>&nbsp;
                      <span lang={resolvedOpt.primaryLang}>{resolvedOpt.primary}</span>
                      {resolvedOpt.secondary ? ` — ${resolvedOpt.secondary}` : ""}
                    </button>
                  );
                })}
              </div>
              <div style="margin-top:0.55rem; display:flex; flex-wrap:wrap; gap:0.4rem;">
                {picked && (
                  <button
                    type="button"
                    class="btn btn-secondary"
                    style="font-size:0.78rem; padding:0.2rem 0.5rem;"
                    onClick={() =>
                      setAnswers((prev) => {
                        const copy = { ...prev };
                        delete copy[q.question_id];
                        return copy;
                      })
                    }
                  >
                    Clear Answer (avoid −1/3 penalty)
                  </button>
                )}
                <button
                  type="button"
                  class={`btn ${markedReview[q.question_id] ? "badge-gold" : "btn-secondary"}`}
                  style="font-size:0.78rem; padding:0.2rem 0.5rem;"
                  onClick={() =>
                    setMarkedReview((prev) => ({ ...prev, [q.question_id]: !prev[q.question_id] }))
                  }
                >
                  {markedReview[q.question_id] ? "🚩 Marked Review" : "⚑ Mark Review"}
                </button>
                <button
                  type="button"
                  class={`btn ${riskyGuesses[q.question_id] ? "badge-pending" : "btn-secondary"}`}
                  style="font-size:0.78rem; padding:0.2rem 0.5rem;"
                  onClick={() =>
                    setRiskyGuesses((prev) => ({ ...prev, [q.question_id]: !prev[q.question_id] }))
                  }
                >
                  {riskyGuesses[q.question_id] ? "🎲 Risky Guess Tagged" : "🎲 Tag Risky Guess"}
                </button>
              </div>
            </article>
          );
        })}
      </section>
    );
  }

  return (
    <section>
      <div class="card">
        <span class={`badge ${autoSubmitted ? "badge-warn" : "badge-ok"}`}>
          {autoSubmitted ? "Time Up — Auto-Submitted at 0:00" : "Mock Completed"} · {mockTitle}
        </span>
        <h2 style="margin:0.35rem 0 0.75rem;">
          Net KPSC Score: {scoreSummary.net} / {questions.length}
        </h2>
        <div class="kpi-row">
          <div class="kpi-box">
            <strong>{scoreSummary.correct}</strong>
            <span>Correct (+1)</span>
          </div>
          <div class="kpi-box">
            <strong>{scoreSummary.wrong}</strong>
            <span>Wrong (−{scoreSummary.penaltyLost} lost)</span>
          </div>
          <div class="kpi-box">
            <strong>{scoreSummary.normalized100}</strong>
            <span>Scaled / 100</span>
          </div>
          <div class="kpi-box">
            <strong>{scoreSummary.accuracy}%</strong>
            <span>Accuracy</span>
          </div>
        </div>

        <div style="margin-top:0.75rem; padding:0.75rem 0.9rem; border-radius:8px; background:var(--surface-alt); border:1px solid var(--border); font-size:0.9rem;">
          <div aria-live="polite">
            <strong>Cutoff &amp; Guessing-Risk Audit:</strong> Scaled score{" "}
            <strong>{scoreSummary.normalized100}/100</strong> vs Safe Target{" "}
            <span class={`badge ${scoreSummary.normalized100 >= scoreSummary.safeTarget100 ? "badge-ok" : "badge-pending"}`}>
              {scoreSummary.safeTarget100}+ ({scoreSummary.normalized100 >= scoreSummary.safeTarget100 ? "Safe Zone" : `${(scoreSummary.safeTarget100 - scoreSummary.normalized100).toFixed(1)} marks to Safe Target`})
            </span>
          </div>
          <div data-safe-target-basis="true" style="margin-top:0.25rem; color:var(--muted); font-size:0.82rem;">
            <strong>Target basis:</strong> {scoreSummary.safeTargetBasis}
          </div>
          {scoreSummary.totalFillers > 0 && (
            <div style="margin-top:0.35rem; color:var(--warn-text); font-size:0.84rem;">
              <strong>Note:</strong> {scoreSummary.totalFillers} question(s) in this mock were padded as mixed filler because a section ran short in the local bank.
            </div>
          )}
          <div style="margin-top:0.35rem; color:var(--muted); font-size:0.86rem;">
            Penalty lost to wrong answers: <strong>−{scoreSummary.penaltyLost} marks</strong>.
            {scoreSummary.riskyCorrect + scoreSummary.riskyWrong > 0
              ? ` Your ${scoreSummary.riskyCorrect + scoreSummary.riskyWrong} flagged risky guesses yielded ${scoreSummary.riskyCorrect} right / ${scoreSummary.riskyWrong} wrong (net ${scoreSummary.riskyNet >= 0 ? "+" : ""}${scoreSummary.riskyNet}).`
              : " Tip: Tag doubtful answers with 🎲 during mocks to measure if guessing helps or hurts your −1/3 net score."}{" "}
            <a href="/cutoffs/">Open Full Cutoff &amp; Simulator →</a>
          </div>
        </div>
        {readinessAfter && (
          <div
            data-readiness-impact="true"
            style="margin-top:0.75rem; padding:0.8rem 0.95rem; border-radius:8px; background:var(--surface-tint-accent); border:1px solid var(--ok-border); font-size:0.9rem;"
          >
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem;">
              <div>
                <strong>Honest Readiness Updated ({readinessAfter.exam_title}):</strong>{" "}
                <span class="badge badge-ok" style="font-size:0.9rem;">
                  {readinessAfter.score} / 100 · {readinessAfter.band_label}
                </span>
                {readinessAfter.confidence_cap_applied && (
                  <span style="margin-left:0.4rem; font-size:0.82rem; color:var(--muted);">
                    (Capped at 45 until 2 timed mocks &amp; 100 Qs · {readinessAfter.timed_mocks_completed}/2 mocks done)
                  </span>
                )}
              </div>
              <a href="/account/" class="btn btn-primary" style="text-decoration:none; font-size:0.84rem;">
                Open Readiness Dashboard →
              </a>
            </div>
            <div style="margin-top:0.35rem; font-size:0.85rem; color:var(--muted);">
              <strong>#1 Bottleneck:</strong> {readinessAfter.bottleneck.summary}{" "}
              <a href={readinessAfter.bottleneck.action_href} style="font-weight:700;">
                {readinessAfter.bottleneck.action_label} →
              </a>
            </div>
          </div>
        )}

        <div style="margin-top:0.85rem; display:flex; gap:0.5rem; flex-wrap:wrap;">
          {scoreSummary.weakTopics[0] && pool.length > 0 && (
            <button
              type="button"
              class="btn btn-primary"
              data-drill-weakest-topic="true"
              onClick={() => launchTopicDrillFromBank(pool, scoreSummary.weakTopics[0].topic_id, 10)}
            >
              ⚡ Drill Weakest Topic: {scoreSummary.weakTopics[0].topic_id.replace(/-/g, " ")} (10 Q)
            </button>
          )}
          <button type="button" class="btn btn-secondary" onClick={() => setPhase("setup")}>
            Take Another Mock
          </button>
          <a class="btn" href="/mistakes/">
            🎯 Drill Wrong Questions in Mistake Vault →
          </a>
          <a class="btn btn-secondary" href="/flashcards/">
            Revise with SM-2 Flashcards →
          </a>
        </div>
        <ScorecardShareBar
          payload={{
            title: mockTitle,
            subtitle: `KPSC Official +1 / −1/3 Mock · ${questions.length} Questions`,
            netScore: scoreSummary.net,
            maxScore: questions.length,
            scaled100: scoreSummary.normalized100,
            correct: scoreSummary.correct,
            wrong: scoreSummary.wrong,
            skipped: scoreSummary.skipped,
            penaltyLost: scoreSummary.penaltyLost,
            accuracy: scoreSummary.accuracy,
            safeTarget100: scoreSummary.safeTarget100,
            weakTopics: scoreSummary.weakTopics.slice(0, 3).map((w) => ({
              label: w.topic_id,
              pct: w.pct,
            })),
          }}
        />
      </div>

      {scoreSummary.pacing.timedAnsweredCount > 0 && (
        <div class="card" data-pacing-diagnosis="true">
          <h3 style="margin:0 0 0.45rem;">Pacing &amp; Throughput Diagnosis (Target: 45s / Q)</h3>
          <div class="kpi-row">
            <div class="kpi-box">
              <strong>{fmtDurationMs(scoreSummary.pacing.avgMsPerAnswered)}</strong>
              <span>Avg / Answered Q</span>
            </div>
            <div class="kpi-box">
              <strong>{scoreSummary.pacing.slowRightCount}</strong>
              <span>Slow-but-Right (≥60s)</span>
            </div>
            <div class="kpi-box">
              <strong>{scoreSummary.pacing.fastWrongCount}</strong>
              <span>Fast-Wrong (≤15s)</span>
            </div>
            <div class="kpi-box">
              <strong>{scoreSummary.pacing.sunkWrongCount}</strong>
              <span>Sunk-Cost Wrong (≥60s)</span>
            </div>
          </div>
          <p style="margin:0.55rem 0 0; font-size:0.86rem; color:var(--muted);">
            {scoreSummary.pacing.slowestQ
              ? `Longest dwell: Q${scoreSummary.pacing.slowestQ.exam_qno} (${fmtDurationMs(scoreSummary.pacing.slowestQ.ms)} · ${scoreSummary.pacing.slowestQ.status}). `
              : ""}
            {scoreSummary.pacing.fastWrongCount > 0
              ? "Fast-wrong answers (≤15s) usually signal impulsive traps — pause 5s on statement/negative stems. "
              : ""}
            {scoreSummary.pacing.sunkWrongCount > 0
              ? "Sunk-cost wrongs (≥60s) hurt both clock and −1/3 score — flag & skip after 45s."
              : "Keep arithmetic/reasoning drills under 45s per question to protect GK review buffer."}
          </p>
        </div>
      )}

      {scoreSummary.sectionStats.length > 1 && (
        <div class="card">
          <h3 style="margin:0 0 0.55rem;">Section-Wise Score &amp; Pace Breakdown</h3>
          <div style="overflow-x:auto;">
            <table style="width:100%; border-collapse:collapse; font-size:0.88rem;">
              <thead>
                <tr style="border-bottom:2px solid var(--border); text-align:left;">
                  <th style="padding:0.45rem;">Section</th>
                  <th style="padding:0.45rem;">Correct</th>
                  <th style="padding:0.45rem;">Wrong</th>
                  <th style="padding:0.45rem;">Net Score</th>
                  <th style="padding:0.45rem;">Time Spent</th>
                </tr>
              </thead>
              <tbody>
                {scoreSummary.sectionStats.map((s) => (
                  <tr key={s.section_id} style="border-bottom:1px solid var(--border);">
                    <td style="padding:0.45rem;">
                      <strong>{s.title}</strong>
                      {s.fillerCount > 0 && (
                        <span class="badge badge-pending" style="margin-left:0.4rem; font-size:0.72rem;">
                          {s.total - s.fillerCount}/{s.total} on-syllabus · {s.fillerCount} filler
                        </span>
                      )}
                    </td>
                    <td style="padding:0.45rem;">{s.correct} / {s.total}</td>
                    <td style="padding:0.45rem;">{s.wrong}</td>
                    <td style="padding:0.45rem;"><strong>{s.net}</strong></td>
                    <td style="padding:0.45rem;">{fmtClock(s.elapsedSec)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div class="card">
        <h3 style="margin:0 0 0.35rem;">Weak-Topic Ranking → Direct Lesson Remediation</h3>
        <p style="margin:0 0 0.7rem; color:var(--muted); font-size:0.88rem;">
          Topics ranked from lowest accuracy to highest. Open any weak topic to revise the exact SCERT-cited lesson and flashcards.
        </p>
        <ul style="margin:0; padding-left:0; list-style:none; display:grid; gap:0.5rem;">
          {scoreSummary.weakTopics.map((wt, idx) => (
            <li
              key={wt.topic_id}
              style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem; padding:0.6rem 0.75rem; border:1px solid var(--border); border-radius:8px; background:var(--surface);"
            >
              <div>
                <span class={`badge ${wt.pct < 50 ? "badge-warn" : wt.pct >= 80 ? "badge-ok" : ""}`}>
                  #{idx + 1} · {wt.pct}%
                </span>{" "}
                <strong>{wt.topic_id.replace(/-/g, " ")}</strong>{" "}
                <span style="color:var(--muted); font-size:0.85rem;">
                  ({wt.correct}/{wt.total} correct · Net {wt.net})
                </span>
              </div>
              <div style="display:flex; gap:0.4rem; flex-wrap:wrap;">
                {pool.length > 0 && (
                  <button
                    type="button"
                    class="btn btn-primary"
                    style="font-size:0.82rem; padding:0.3rem 0.65rem;"
                    onClick={() => launchTopicDrillFromBank(pool, wt.topic_id, 10)}
                  >
                    ⚡ Drill 10 Q
                  </button>
                )}
                <a class="btn btn-secondary" style="font-size:0.82rem; padding:0.3rem 0.65rem;" href={`/lessons/${wt.lesson_id}/`}>
                  Revise Lesson →
                </a>
              </div>
            </li>
          ))}
        </ul>
      </div>

      <div class="card">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem; margin-bottom:0.65rem;">
          <h3 style="margin:0;">Detailed Answer Review (with SCERT Source Citations)</h3>
          <div style="display:flex; gap:0.4rem; flex-wrap:wrap;">
            <button
              type="button"
              class={`btn ${reviewFilter === "all" ? "btn-primary" : "btn-secondary"}`}
              style="font-size:0.82rem; padding:0.3rem 0.65rem;"
              onClick={() => setReviewFilter("all")}
            >
              All ({questions.length})
            </button>
            <button
              type="button"
              class={`btn ${reviewFilter === "wrong_or_skipped" ? "btn-primary" : "btn-secondary"}`}
              style="font-size:0.82rem; padding:0.3rem 0.65rem;"
              onClick={() => setReviewFilter("wrong_or_skipped")}
            >
              Wrong &amp; Skipped ({scoreSummary.wrong + scoreSummary.skipped})
            </button>
          </div>
        </div>
        {(() => {
          const filteredReview =
            reviewFilter === "wrong_or_skipped"
              ? questions.filter((q) => answers[q.question_id] !== q.correct_option)
              : questions;
          const visibleReview = showAllReview ? filteredReview : filteredReview.slice(0, 50);
          return (
            <>
              {visibleReview.map((q) => {
                const picked = answers[q.question_id];
                const ok = picked === q.correct_option;
                const spentMs = questionMs[q.question_id] ?? 0;
                const distractorEntries = q.distractor_notes
                  ? Object.entries(q.distractor_notes).filter(([, note]) => Boolean(note?.en || note?.ml))
                  : [];
                return (
                  <div key={q.question_id} style="border-bottom:1px solid var(--border); padding:0.65rem 0;">
                    <div style="display:flex; gap:0.4rem; flex-wrap:wrap; align-items:center; margin-bottom:0.25rem;">
                      <span class={`badge ${ok ? "badge-ok" : picked ? "badge-warn" : ""}`}>
                        Q{q.exam_qno}: {ok ? "Correct" : picked ? `Wrong (${picked})` : "Skipped"} · Key: {q.correct_option}
                      </span>
                      {spentMs > 0 && (
                        <span
                          class={`badge ${spentMs >= 60_000 ? "badge-pending" : ""}`}
                          data-q-time-badge="true"
                          title="Time spent on this question"
                        >
                          ⏱ {fmtDurationMs(spentMs)}
                        </span>
                      )}
                      {q.last_appeared_year && <span class="badge badge-primary">KPSC {q.last_appeared_year}</span>}
                      <button
                        type="button"
                        class="badge"
                        style="cursor:pointer; margin-left:auto;"
                        onClick={() => {
                          const cor = q.options[q.correct_option];
                          const res = toggleBookmark({
                            question_id: q.question_id,
                            lesson_id: q.lesson_id,
                            topic_id: q.topic_id,
                            module_id: q.module_id,
                            source_label: `${mockTitle} · Q${q.exam_qno}`,
                            stem_en: q.stem.en ?? q.stem.ml ?? "",
                            stem_ml: q.stem.ml ?? q.stem.en ?? "",
                            options: q.options,
                            correct_option: q.correct_option,
                            correct_text_en: cor?.en ?? cor?.ml ?? "",
                            correct_text_ml: cor?.ml ?? cor?.en ?? "",
                            explanation_en: q.explanation.en ?? "",
                            explanation_ml: q.explanation.ml ?? q.explanation.en ?? "",
                            citation_ids: q.citation_ids,
                          });
                          setBookmarked((prev) => ({ ...prev, [q.question_id]: res.bookmarked }));
                        }}
                      >
                        {bookmarked[q.question_id] ? "🔖 Saved" : "🔖 Save"}
                      </button>
                    </div>
                    <p style="margin:0.2rem 0; font-weight:600; font-size:0.92rem;">{q.stem.ml || q.stem.en}</p>
                    {q.stem.en && q.stem.ml && q.stem.en !== q.stem.ml && (
                      <p style="margin:0.1rem 0 0.25rem; font-size:0.84rem; color:var(--muted);">{q.stem.en}</p>
                    )}
                    <p style="margin:0.2rem 0 0; font-size:0.84rem; color:var(--muted);">
                      {q.explanation.en || q.explanation.ml}
                    </p>
                    {q.explanation.ml && q.explanation.en && q.explanation.ml !== q.explanation.en && (
                      <p lang="ml" style="margin:0.15rem 0 0; font-size:0.82rem; color:var(--muted);">
                        {q.explanation.ml}
                      </p>
                    )}
                    {distractorEntries.length > 0 && (
                      <details data-distractor-notes="true" style="margin-top:0.4rem; font-size:0.82rem;">
                        <summary style="cursor:pointer; color:var(--accent); font-weight:600;">
                          Why other options are wrong ({distractorEntries.length} note{distractorEntries.length > 1 ? "s" : ""})
                        </summary>
                        <ul style="margin:0.35rem 0 0; padding-left:1.15rem; color:var(--muted);">
                          {distractorEntries.map(([optKey, note]) => (
                            <li key={optKey} style="margin-bottom:0.2rem;">
                              <strong>({optKey}):</strong> {note.en || note.ml}
                            </li>
                          ))}
                        </ul>
                      </details>
                    )}
                  </div>
                );
              })}
              {filteredReview.length > visibleReview.length && (
                <div style="margin-top:0.85rem; text-align:center;">
                  <button
                    type="button"
                    class="btn btn-primary"
                    onClick={() => setShowAllReview(true)}
                  >
                    Show All {filteredReview.length} Questions ({filteredReview.length - visibleReview.length} more)
                  </button>
                </div>
              )}
            </>
          );
        })()}
      </div>
    </section>
  );
}
