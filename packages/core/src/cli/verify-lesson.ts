import { execSync } from "node:child_process";
import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { evaluateCitationAudit } from "../citations.ts";
import type { LessonDocument, SourceDocument, SourceHierarchyConfig } from "../types.ts";
import { validateMcqOptionIntegrity } from "../validator.ts";

async function collectJsonFiles(dirPath: string): Promise<string[]> {
  const out: string[] = [];
  let entries;
  try {
    entries = await readdir(dirPath, { withFileTypes: true });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return out;
    throw err;
  }
  for (const e of entries) {
    const full = path.join(dirPath, e.name);
    if (e.isDirectory()) {
      out.push(...(await collectJsonFiles(full)));
    } else if (e.isFile() && e.name.endsWith(".json")) {
      out.push(full);
    }
  }
  return out;
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const defaultRepoRoot = path.resolve(__dirname, "../../../..");

function parseArgs(argv: string[]): { target?: string; reviewer?: string } {
  let target: string | undefined;
  let reviewer: string | undefined;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === "--reviewer" && argv[i + 1]) {
      reviewer = argv[++i]!.trim();
    } else if (arg.startsWith("--reviewer=")) {
      reviewer = arg.slice("--reviewer=".length).trim();
    } else if (!arg.startsWith("--") && !target) {
      target = arg.trim();
    }
  }
  return { target, reviewer };
}

function defaultReviewerName(): string {
  try {
    const gitName = execSync("git config user.name", { encoding: "utf8" }).trim();
    if (gitName.length >= 2) return gitName;
  } catch {
    // ignore
  }
  return process.env.USER ?? process.env.USERNAME ?? "reviewer";
}

export async function verifyLessonFile(
  repoRoot: string,
  target: string,
  reviewerName?: string,
  nowIso?: string,
): Promise<{
  filePath: string;
  lesson_id: string;
  verified_by: string;
  verified_at: string;
  verified_mcqs: number;
}> {
  const lessonsDir = path.join(repoRoot, "content", "lessons");
  const candidatePath = target.endsWith(".json")
    ? path.isAbsolute(target)
      ? target
      : path.resolve(repoRoot, target)
    : path.join(lessonsDir, `${target}.json`);

  const raw = await readFile(candidatePath, "utf8");
  const lesson = JSON.parse(raw) as LessonDocument;

  const sourcesDir = path.join(repoRoot, "content", "sources");
  const sourceFiles = await collectJsonFiles(sourcesDir);
  const sourcesById = new Map<string, SourceDocument>();
  for (const f of sourceFiles) {
    const src = JSON.parse(await readFile(f, "utf8")) as SourceDocument;
    sourcesById.set(src.source_id, src);
  }
  const hierarchy = JSON.parse(
    await readFile(path.join(repoRoot, "config", "source-hierarchy.json"), "utf8"),
  ) as SourceHierarchyConfig;

  const verifiedAt = (nowIso ?? new Date().toISOString()).replace(/\.\d{3}Z$/, "Z");
  const audit = evaluateCitationAudit(lesson, sourcesById, hierarchy, verifiedAt.slice(0, 10));
  if (!audit.ok) {
    throw new Error(`Citation audit failed for ${lesson.lesson_id}: ${audit.errors.join("; ")}`);
  }
  const optionErrs: string[] = [];
  for (const mcq of lesson.practice_mcqs) {
    optionErrs.push(...validateMcqOptionIntegrity(mcq, lesson.lesson_id));
  }
  if (optionErrs.length > 0) {
    throw new Error(`MCQ option integrity failed for ${lesson.lesson_id}: ${optionErrs.join("; ")}`);
  }

  const verifiedBy = (reviewerName && reviewerName.trim().length >= 2
    ? reviewerName.trim()
    : defaultReviewerName());

  lesson.verified_by = verifiedBy;
  lesson.verified_at = verifiedAt;
  lesson.last_verified = verifiedAt.slice(0, 10);

  let verifiedMcqs = 0;
  for (const mcq of lesson.practice_mcqs) {
    if (mcq.confidence !== "quarantined") {
      mcq.confidence = "verified";
      verifiedMcqs += 1;
    }
  }

  await writeFile(candidatePath, `${JSON.stringify(lesson, null, 2)}\n`, "utf8");
  return {
    filePath: candidatePath,
    lesson_id: lesson.lesson_id,
    verified_by: verifiedBy,
    verified_at: verifiedAt,
    verified_mcqs: verifiedMcqs,
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { target, reviewer } = parseArgs(process.argv.slice(2));
  if (!target) {
    console.error("Usage: npm run verify -- <lesson-id-or-json-path> [--reviewer <name>]");
    process.exit(1);
  }
  const result = await verifyLessonFile(defaultRepoRoot, target, reviewer);
  console.log(
    `Verified ${result.lesson_id} — verified_by="${result.verified_by}", verified_at="${result.verified_at}", verified_mcqs=${result.verified_mcqs}`,
  );
}
