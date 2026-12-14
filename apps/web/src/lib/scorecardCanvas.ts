export interface ScorecardPayload {
  title: string;
  subtitle?: string;
  netScore: number;
  maxScore: number;
  scaled100: number;
  correct: number;
  wrong: number;
  skipped: number;
  penaltyLost: number;
  accuracy: number;
  safeTarget100?: number;
  weakTopics: Array<{ label: string; pct: number }>;
  dateIso?: string;
}

export function buildScorecardShareText(p: ScorecardPayload): string {
  const safeTarget = p.safeTarget100 ?? 65;
  const cutoffLine =
    p.scaled100 >= safeTarget
      ? `Safe Zone (${p.scaled100.toFixed(1)}/100 vs ${safeTarget}+ cutoff)`
      : `${(safeTarget - p.scaled100).toFixed(1)} marks below ${safeTarget}+ Safe Target`;
  const weakLine =
    p.weakTopics.length > 0
      ? p.weakTopics
          .slice(0, 3)
          .map((w) => `${w.label} (${w.pct}%)`)
          .join(", ")
      : "Balanced accuracy across topics";
  return [
    "KPSC Self-Study OMR Scorecard",
    `Exam: ${p.title}`,
    `Net Score: ${p.netScore}/${p.maxScore} (${p.scaled100.toFixed(1)}/100) · Accuracy: ${p.accuracy}%`,
    `Right: ${p.correct} | Wrong: ${p.wrong} (-${p.penaltyLost}) | Skipped: ${p.skipped}`,
    `Cutoff Check: ${cutoffLine}`,
    `Focus Areas: ${weakLine}`,
    "കേരള പി.എസ്.സി സൗജന്യ പഠന & മോക്ക് ടെസ്റ്റ്: https://kpsc-self-study.web.app",
  ].join("\n");
}
