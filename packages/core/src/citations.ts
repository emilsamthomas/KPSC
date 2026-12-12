import { normalizeMalayalamText } from "./text-norm.ts";
import type {
  Citation,
  LessonDocument,
  ReviewItem,
  SourceDocument,
  SourceHierarchyConfig,
} from "./types.ts";

export interface CitationAuditResult {
  lesson_id: string;
  ok: boolean;
  should_quarantine_unverified: boolean;
  errors: string[];
  warnings: string[];
  staleness_flags: Array<{
    citation_id: string;
    status: "due_for_review" | "expired";
    reason: string;
  }>;
  secondary_citations: string[];
  quarantine_item?: ReviewItem;
}

/**
 * Normalizes Malayalam and English text to Unicode NFC with atomic chillu conversion.
 */
export function normalizeUnicodeNfc(input: string): string {
  return normalizeMalayalamText(input);
}

function parseIsoDay(isoDate: string): number {
  return Date.parse(`${isoDate}T00:00:00Z`);
}

function daysBetween(olderIso: string, newerIso: string): number {
  const msPerDay = 86_400_000;
  return Math.floor((parseIsoDay(newerIso) - parseIsoDay(olderIso)) / msPerDay);
}

/**
 * Evaluates whether a citation is stale or expired relative to the audit date.
 */
export function evaluateCitationStaleness(
  citation: Citation,
  hierarchy: SourceHierarchyConfig,
  referenceDateIso: string,
): { status: "fresh" | "due_for_review" | "expired"; reason?: string } {
  if (citation.expiry?.expires_at && parseIsoDay(referenceDateIso) > parseIsoDay(citation.expiry.expires_at)) {
    return {
      status: "expired",
      reason: `Citation ${citation.citation_id} expired on ${citation.expiry.expires_at}`,
    };
  }
  if (citation.expiry?.review_after && parseIsoDay(referenceDateIso) >= parseIsoDay(citation.expiry.review_after)) {
    return {
      status: "due_for_review",
      reason: `Citation ${citation.citation_id} passed review_after date ${citation.expiry.review_after}`,
    };
  }
  if (citation.expiry?.is_time_sensitive) {
    const ageDays = daysBetween(citation.last_verified, referenceDateIso);
    if (ageDays > hierarchy.staleness_policy.current_affairs_expiry_days) {
      return {
        status: "expired",
        reason: `Time-sensitive citation ${citation.citation_id} is ${ageDays} days old`,
      };
    }
    if (ageDays >= hierarchy.staleness_policy.current_affairs_review_days) {
      return {
        status: "due_for_review",
        reason: `Time-sensitive citation ${citation.citation_id} needs verification (${ageDays} days since last_verified)`,
      };
    }
  }
  return { status: "fresh" };
}

/**
 * Audits all facts, MCQs, source links, secondary flags, and freshness for a lesson.
 * Any missing or unverified source routes the lesson to the UNVERIFIED queue.
 */
export function evaluateCitationAudit(
  lesson: LessonDocument,
  sourceRegistry: Map<string, SourceDocument>,
  hierarchy: SourceHierarchyConfig,
  referenceDateIso: string,
): CitationAuditResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const stalenessFlags: CitationAuditResult["staleness_flags"] = [];
  const secondaryCitations: string[] = [];

  const citationMap = new Map<string, Citation>();
  for (const cit of lesson.citations) {
    citationMap.set(cit.citation_id, cit);

    const source = sourceRegistry.get(cit.source_id);
    if (!source) {
      errors.push(`Citation ${cit.citation_id} references unknown source_id "${cit.source_id}".`);
      continue;
    }

    if (source.verified_status === "unverified" || source.verified_status === "deprecated") {
      errors.push(
        `Citation ${cit.citation_id} points to ${source.verified_status} source "${cit.source_id}".`,
      );
    }

    if (cit.source_tier !== source.source_tier) {
      errors.push(
        `Citation ${cit.citation_id} tier "${cit.source_tier}" mismatches registered source tier "${source.source_tier}".`,
      );
    }

    const tierRule = hierarchy.tiers.find((t) => t.id === cit.source_tier);
    if (tierRule?.flag_secondary) {
      secondaryCitations.push(cit.citation_id);
      if (cit.is_secondary !== true) {
        warnings.push(`Citation ${cit.citation_id} uses Tier F and should explicitly set is_secondary: true.`);
      }
    }

    const staleness = evaluateCitationStaleness(cit, hierarchy, referenceDateIso);
    if (staleness.status !== "fresh" && staleness.reason) {
      stalenessFlags.push({
        citation_id: cit.citation_id,
        status: staleness.status,
        reason: staleness.reason,
      });
    }
  }

  for (const fact of lesson.key_facts_table) {
    if (!fact.citation_ids || fact.citation_ids.length === 0) {
      errors.push(`Fact "${fact.fact_id}" has no citations.`);
      continue;
    }
    for (const cid of fact.citation_ids) {
      if (!citationMap.has(cid)) {
        errors.push(`Fact "${fact.fact_id}" references missing citation_id "${cid}".`);
      }
    }
  }

  for (const mcq of lesson.practice_mcqs) {
    if (!mcq.citation_ids || mcq.citation_ids.length === 0) {
      errors.push(`MCQ "${mcq.mcq_id}" has no citations.`);
      continue;
    }
    for (const cid of mcq.citation_ids) {
      if (!citationMap.has(cid)) {
        errors.push(`MCQ "${mcq.mcq_id}" references missing citation_id "${cid}".`);
      }
    }
  }

  if (lesson.workflow_state === "published" && !lesson.reviewer_signoff) {
    errors.push(`Published lesson "${lesson.lesson_id}" lacks reviewer_signoff.`);
  }

  const shouldQuarantine = errors.length > 0;
  const result: CitationAuditResult = {
    lesson_id: lesson.lesson_id,
    ok: errors.length === 0,
    should_quarantine_unverified: shouldQuarantine,
    errors,
    warnings,
    staleness_flags: stalenessFlags,
    secondary_citations: secondaryCitations,
  };

  if (shouldQuarantine) {
    result.quarantine_item = {
      item_id: `unv-${lesson.lesson_id}`,
      queue_type: "unverified_citation",
      entity_type: "lesson",
      entity_id: lesson.lesson_id,
      status: "open",
      reason: errors.join(" "),
      details: { errors },
      created_at: `${referenceDateIso}T00:00:00Z`,
    };
  }

  return result;
}
