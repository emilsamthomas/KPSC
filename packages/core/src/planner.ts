import type { WeakTopicInsight } from "./mock-engine.ts";
import type { ExamConfig, LessonDocument } from "./types.ts";

export interface StudyPlanBlock {
  block_type: "sm2_review" | "weak_topic_remediation" | "syllabus_lesson" | "mock_revision";
  minutes: number;
  title_en: string;
  title_ml: string;
  target_topic_ids: string[];
  lesson_ids: string[];
}

export interface StudyPlanDay {
  day_index: number;
  date_iso: string;
  total_minutes: number;
  blocks: StudyPlanBlock[];
}

export interface StudyPlanResult {
  generated_for_exams: string[];
  start_date: string;
  exam_date?: string;
  days_until_exam: number | null;
  hours_per_day: number;
  total_days: number;
  unfinished_topic_count: number;
  days: StudyPlanDay[];
}

export interface StudyPlanInput {
  targetExams: ExamConfig[];
  lessons: LessonDocument[];
  completedLessonIds: string[];
  weakTopics: WeakTopicInsight[];
  dueFlashcardsCount: number;
  hoursPerDay: number;
  startDateIso: string;
  examDateIso?: string;
  daysCount?: number;
}

function addDaysIsoDate(startIso: string, offsetDays: number): string {
  const ms = Date.parse(`${startIso}T00:00:00Z`);
  const safe = Number.isNaN(ms) ? Date.now() : ms;
  return new Date(safe + offsetDays * 86_400_000).toISOString().slice(0, 10);
}

/**
 * Generates an adaptive daily/weekly KPSC study schedule balancing SM-2 due reviews,
 * weak-area remediation, unfinished exam syllabus lessons, and periodic mock drills.
 */
export function generateStudyPlan(input: StudyPlanInput): StudyPlanResult {
  const safeDaysRaw = typeof input.daysCount === "number" && Number.isFinite(input.daysCount) ? input.daysCount : 7;
  const safeHoursRaw =
    typeof input.hoursPerDay === "number" && Number.isFinite(input.hoursPerDay) ? input.hoursPerDay : 2;
  const daysCount = Math.max(1, Math.min(30, Math.round(safeDaysRaw)));
  const dailyMinutes = Math.max(30, Math.min(720, Math.round(safeHoursRaw * 60)));
  const completedSet = new Set(Array.isArray(input.completedLessonIds) ? input.completedLessonIds : []);

  const publishedLessons = input.lessons
    .filter((l) => l.workflow_state === "published")
    .sort((a, b) => a.lesson_id.localeCompare(b.lesson_id));

  const lessonByTopic = new Map<string, LessonDocument[]>();
  for (const lesson of publishedLessons) {
    const arr = lessonByTopic.get(lesson.topic_id) ?? [];
    arr.push(lesson);
    lessonByTopic.set(lesson.topic_id, arr);
  }

  // Collect priority unfinished lessons matched to target exam syllabus lines first
  const priorityTopicIds: string[] = [];
  const seenTopics = new Set<string>();
  for (const exam of input.targetExams) {
    for (const unit of exam.syllabus_units) {
      for (const line of unit.lines) {
        for (const tid of line.topic_ids) {
          if (!seenTopics.has(tid)) {
            seenTopics.add(tid);
            priorityTopicIds.push(tid);
          }
        }
      }
    }
  }

  const unfinishedLessons: LessonDocument[] = [];
  const pushedLessons = new Set<string>();
  for (const tid of priorityTopicIds) {
    for (const l of lessonByTopic.get(tid) ?? []) {
      if (!completedSet.has(l.lesson_id) && !pushedLessons.has(l.lesson_id)) {
        unfinishedLessons.push(l);
        pushedLessons.add(l.lesson_id);
      }
    }
  }
  // Fall back to remaining published unfinished lessons if target exam had pending skeleton lines
  for (const l of publishedLessons) {
    if (!completedSet.has(l.lesson_id) && !pushedLessons.has(l.lesson_id)) {
      unfinishedLessons.push(l);
      pushedLessons.add(l.lesson_id);
    }
  }

  const urgentWeak = input.weakTopics.filter((w) => w.status === "weak" || w.status === "needs_review");

  let daysUntilExam: number | null = null;
  if (input.examDateIso) {
    const diff = Date.parse(`${input.examDateIso}T00:00:00Z`) - Date.parse(`${input.startDateIso}T00:00:00Z`);
    if (!Number.isNaN(diff)) {
      daysUntilExam = Math.max(0, Math.round(diff / 86_400_000));
    }
  }

  const days: StudyPlanDay[] = [];
  let lessonCursor = 0;
  let weakCursor = 0;

  for (let i = 0; i < daysCount; i++) {
    const blocks: StudyPlanBlock[] = [];
    let remaining = dailyMinutes;

    // 1. Spaced Repetition (SM-2) review block
    if (input.dueFlashcardsCount > 0 || i > 0) {
      const sm2Mins = Math.min(remaining, Math.max(15, Math.round(dailyMinutes * 0.25)));
      if (sm2Mins > 0) {
        blocks.push({
          block_type: "sm2_review",
          minutes: sm2Mins,
          title_en:
            i === 0 && input.dueFlashcardsCount > 0
              ? `SM-2 Flashcard Queue (${input.dueFlashcardsCount} due)`
              : "Daily SM-2 Flashcard Recall",
          title_ml: "SM-2 ഫ്ലാഷ്കാർഡ് ആവർത്തന പരിശീലനം",
          target_topic_ids: [],
          lesson_ids: [],
        });
        remaining -= sm2Mins;
      }
    }

    // 2. Weak topic remediation (if any identified)
    if (urgentWeak.length > 0 && remaining >= 20) {
      const targetWeak = urgentWeak[weakCursor % urgentWeak.length]!;
      weakCursor++;
      const remMins = Math.min(remaining, Math.max(20, Math.round(dailyMinutes * 0.3)));
      blocks.push({
        block_type: "weak_topic_remediation",
        minutes: remMins,
        title_en: `Weak Area Drill: ${targetWeak.topic_id} (${Math.round(targetWeak.accuracy * 100)}%)`,
        title_ml: `ദുർബല വിഷയ പരിശീലനം: ${targetWeak.topic_id}`,
        target_topic_ids: [targetWeak.topic_id],
        lesson_ids: targetWeak.recommended_lesson_ids,
      });
      remaining -= remMins;
    }

    // 3. Mock test / past paper drill every 3rd/7th day
    if ((i + 1) % 3 === 0 && remaining >= 25) {
      const mockMins = Math.min(remaining, Math.max(25, Math.round(dailyMinutes * 0.35)));
      blocks.push({
        block_type: "mock_revision",
        minutes: mockMins,
        title_en: "Timed KPSC Mock & Final-Key Error Review",
        title_ml: "മോക്ക് ടെസ്റ്റ് & ഉത്തരസൂചിക വിശകലനം",
        target_topic_ids: [],
        lesson_ids: [],
      });
      remaining -= mockMins;
    }

    // 4. Syllabus lesson progression filling remaining study budget
    if (remaining > 0) {
      const assigned: LessonDocument[] = [];
      if (unfinishedLessons.length > 0) {
        const l = unfinishedLessons[lessonCursor % unfinishedLessons.length]!;
        lessonCursor++;
        assigned.push(l);
      }
      blocks.push({
        block_type: "syllabus_lesson",
        minutes: remaining,
        title_en: assigned[0]
          ? `Study Lesson: ${assigned[0].title.en}`
          : "Syllabus Revision & Textbook Cross-Check",
        title_ml: assigned[0]
          ? `പാഠഭാഗം: ${assigned[0].title.ml}`
          : "സിലബസ് ആവർത്തനവും പാഠപുസ്തക പരിശോധനയും",
        target_topic_ids: assigned.map((l) => l.topic_id),
        lesson_ids: assigned.map((l) => l.lesson_id),
      });
    }

    days.push({
      day_index: i + 1,
      date_iso: addDaysIsoDate(input.startDateIso, i),
      total_minutes: blocks.reduce((acc, b) => acc + b.minutes, 0),
      blocks,
    });
  }

  return {
    generated_for_exams: input.targetExams.map((e) => e.exam_id),
    start_date: input.startDateIso,
    ...(input.examDateIso ? { exam_date: input.examDateIso } : {}),
    days_until_exam: daysUntilExam,
    hours_per_day: input.hoursPerDay,
    total_days: days.length,
    unfinished_topic_count: unfinishedLessons.length,
    days,
  };
}
