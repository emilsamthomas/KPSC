import { useMemo, useState } from "preact/hooks";

interface ExamMeta {
  exam_id: string;
  title_en: string;
  module_ids: string[];
}

interface LessonMeta {
  lesson_id: string;
  module_id: string;
  title_en: string;
  minutes: number;
}

interface Props {
  exams: ExamMeta[];
  lessons: LessonMeta[];
}

interface PlanBlock {
  type: "Lesson" | "Current Affairs" | "Past Papers" | "Flashcards" | "Timed Mock";
  title: string;
  minutes: number;
  href: string;
}

interface DayPlan {
  dayLabel: string;
  dateIso: string;
  totalMinutes: number;
  blocks: PlanBlock[];
}

export default function StudyPlannerIsland({ exams, lessons }: Props) {
  const [examId, setExamId] = useState(exams[0]?.exam_id ?? "");
  const [hoursPerDay, setHoursPerDay] = useState(2);
  const [generated, setGenerated] = useState(true);

  const selectedExam = useMemo(
    () => exams.find((e) => e.exam_id === examId) ?? exams[0],
    [exams, examId],
  );

  const days = useMemo<DayPlan[]>(() => {
    if (!generated) return [];
    const modSet = new Set(selectedExam?.module_ids ?? []);
    const relevantLessons = lessons.filter((l) => modSet.size === 0 || modSet.has(l.module_id));
    const pool = relevantLessons.length > 0 ? relevantLessons : lessons;
    const totalMins = Math.max(60, Math.round(hoursPerDay * 60));
    const caMins = Math.min(25, Math.round(totalMins * 0.2));
    const fcMins = Math.min(20, Math.round(totalMins * 0.15));
    const practiceMins = Math.min(35, Math.round(totalMins * 0.25));
    const lessonBudget = Math.max(20, totalMins - caMins - fcMins - practiceMins);

    const out: DayPlan[] = [];
    const today = new Date();
    let cursor = 0;

    for (let d = 0; d < 7; d++) {
      const dt = new Date(today.getTime() + d * 86400000);
      const dateIso = dt.toISOString().slice(0, 10);
      const blocks: PlanBlock[] = [];

      // 1-2 syllabus lessons
      let used = 0;
      while (used < lessonBudget && pool.length > 0) {
        const l = pool[cursor % pool.length];
        cursor += 1;
        const dur = Math.min(Math.max(l.minutes, 15), lessonBudget - used || 20);
        blocks.push({
          type: "Lesson",
          title: l.title_en,
          minutes: dur,
          href: `/lessons/${l.lesson_id}`,
        });
        used += dur;
        if (blocks.length >= 2) break;
      }

      blocks.push({
        type: "Current Affairs",
        title: d % 2 === 0 ? "Daily Current Affairs Feed (PIB & Akashvani)" : "Static CA 2026–27 (4 Dossiers)",
        minutes: caMins,
        href: "/current-affairs",
      });

      blocks.push({
        type: d === 6 ? "Timed Mock" : "Past Papers",
        title: d === 6 ? `Full Timed Mock — ${selectedExam?.title_en ?? "KPSC"}` : "25 Official Past Paper Questions + SCERT Refs",
        minutes: practiceMins,
        href: d === 6 ? "/mocks" : "/papers",
      });

      blocks.push({
        type: "Flashcards",
        title: "SM-2 Spaced-Repetition Flashcard Review",
        minutes: fcMins,
        href: "/flashcards",
      });

      out.push({
        dayLabel: `Day ${d + 1}`,
        dateIso,
        totalMinutes: blocks.reduce((s, b) => s + b.minutes, 0),
        blocks,
      });
    }
    return out;
  }, [generated, selectedExam, lessons, hoursPerDay]);

  return (
    <section>
      <div class="card">
        <span class="badge badge-ok">Public Planner · Instant Schedule</span>
        <h2 style="margin:0.35rem 0 0.75rem;">Customize Your 7-Day KPSC Study Plan</h2>
        <div class="controls" style="align-items:flex-end;">
          <label style="flex:1; min-width:240px; font-weight:600; font-size:0.9rem;">
            Target Exam
            <select
              value={examId}
              onChange={(e) => {
                setExamId((e.target as HTMLSelectElement).value);
                setGenerated(true);
              }}
              style="display:block; width:100%; margin-top:0.25rem;"
            >
              {exams.map((ex) => (
                <option key={ex.exam_id} value={ex.exam_id}>
                  {ex.title_en}
                </option>
              ))}
            </select>
          </label>
          <label style="font-weight:600; font-size:0.9rem;">
            Daily Study Hours
            <select
              value={hoursPerDay}
              onChange={(e) => {
                setHoursPerDay(Number((e.target as HTMLSelectElement).value));
                setGenerated(true);
              }}
              style="display:block; margin-top:0.25rem;"
            >
              <option value={1}>1 hour / day</option>
              <option value={2}>2 hours / day</option>
              <option value={3}>3 hours / day</option>
              <option value={4}>4 hours / day</option>
              <option value={6}>6 hours / day (Intensive)</option>
            </select>
          </label>
        </div>
      </div>

      <div class="grid-2">
        {days.map((day) => (
          <article class="card" key={day.dateIso} style="margin-bottom:0;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.55rem;">
              <strong>{day.dayLabel} · {day.dateIso}</strong>
              <span class="badge badge-accent">{day.totalMinutes} min</span>
            </div>
            <ul style="list-style:none; margin:0; padding:0; display:grid; gap:0.45rem;">
              {day.blocks.map((b, i) => (
                <li key={i} class="subtopic-card" style="margin-bottom:0; display:flex; justify-content:space-between; align-items:center; gap:0.5rem;">
                  <div>
                    <span class="badge badge-cite" style="margin-right:0.35rem;">{b.type}</span>
                    <a href={b.href} style="font-weight:600; text-decoration:none;">{b.title}</a>
                  </div>
                  <span style="font-size:0.82rem; color:var(--muted); white-space:nowrap;">{b.minutes}m</span>
                </li>
              ))}
            </ul>
          </article>
        ))}
      </div>
    </section>
  );
}
