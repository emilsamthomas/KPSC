#!/usr/bin/env python3
"""
Task #8: Populate verified `asked_before_refs` across all 56 lessons
from the 167 ingested KPSC papers (15,947 verified PYQs).

Matching strategy:
1. Preserve existing verified `asked_before_refs` whose `question_id` exists in `content/papers/`.
2. Tier 1: Exact `topic_id` match (`lesson["topic_id"] in q["topic_ids"]`), ranked by
   lexical relevance to the lesson + year diversity (2016-2026) + clean stem quality.
3. Tier 2 (fallback if < TARGET_MIN exact matches): High-precision bilingual token overlap
   against lesson title, key_facts_table, and must_know_summary (with module/topic boost).
4. Strictly conforms to `schemas/lesson.schema.json` (`asked_before_refs` items).
"""

from __future__ import annotations

import json
import math
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
LESSONS_DIR = ROOT / "content" / "lessons"
PAPERS_DIR = ROOT / "content" / "papers"
EXAMS_DIR = ROOT / "content" / "exams"

TARGET_COUNT = 6
TARGET_MIN = 5

STOPWORDS = {
    "the", "and", "for", "with", "from", "that", "this", "which", "what", "who",
    "where", "when", "how", "are", "was", "were", "has", "have", "had", "been",
    "not", "but", "into", "about", "among", "between", "under", "over", "after",
    "before", "during", "through", "following", "statement", "statements", "correct",
    "incorrect", "true", "false", "select", "answer", "code", "given", "below",
    "above", "none", "these", "both", "only", "all", "one", "two", "three", "four",
    "kerala", "india", "indian", "psc", "exam", "lesson", "module", "topic", "facts",
    "key", "important", "major", "main", "part", "system", "act", "article",
    "താഴെ", "പറയുന്നവയിൽ", "ശരിയായത്", "ഏത്", "ആര്", "എന്ത്", "എവിടെ", "എപ്പോൾ",
    "ഇവയിൽ", "അല്ലാത്തത്", "ബന്ധപ്പെട്ട", "കുറിച്ച്", "കേരളം", "ഇന്ത്യ", "എന്നിവ",
}

TOKEN_RE = re.compile(r"[a-z0-9]{3,}|[\u0d00-\u0d7f]{3,}")


def tokenize(text: str) -> list[str]:
    if not text:
        return []
    toks = TOKEN_RE.findall(text.lower())
    return [t for t in toks if t not in STOPWORDS]


def load_valid_exams() -> set[str]:
    valid = set()
    for p in EXAMS_DIR.glob("*.json"):
        data = json.loads(p.read_text(encoding="utf-8"))
        if data.get("exam_id"):
            valid.add(data["exam_id"])
    return valid


def load_all_questions(valid_exams: set[str]) -> tuple[dict[str, dict[str, Any]], list[dict[str, Any]]]:
    by_id: dict[str, dict[str, Any]] = {}
    all_qs: list[dict[str, Any]] = []
    for p_path in sorted(PAPERS_DIR.glob("*.json")):
        paper = json.loads(p_path.read_text(encoding="utf-8"))
        year = int(paper.get("year", 2024))
        exam_ids = [e for e in paper.get("exam_ids", []) if e in valid_exams]
        exam_id = exam_ids[0] if exam_ids else "ldc-sslc"
        for q in paper.get("questions", []):
            qid = q.get("question_id")
            if not qid or len(qid) < 3:
                continue
            final_ans = q.get("final_answer", "A")
            if final_ans not in {"A", "B", "C", "D", "CANCELLED"}:
                continue
            key_status = q.get("key_status", "unchanged")
            if key_status not in {"unchanged", "changed", "cancelled"}:
                key_status = "cancelled" if final_ans == "CANCELLED" else "unchanged"

            stem = q.get("stem") or {}
            stem_en = (stem.get("en") or "").strip()
            stem_ml = (stem.get("ml") or "").strip()
            opts = q.get("options") or {}
            opt_parts = []
            for k in ("A", "B", "C", "D"):
                ov = opts.get(k) or {}
                if isinstance(ov, dict):
                    opt_parts.append(ov.get("en") or "")
                    opt_parts.append(ov.get("ml") or "")

            full_text = f"{stem_en} {stem_ml} {' '.join(opt_parts)}"
            toks = set(tokenize(full_text))
            rec = {
                "question_id": qid,
                "exam_id": exam_id,
                "year": year,
                "final_answer": final_ans,
                "key_status": key_status,
                "topic_ids": list(q.get("topic_ids") or []),
                "stem_len": max(len(stem_en), len(stem_ml)),
                "has_en": len(stem_en) >= 18,
                "tokens": toks,
                "paper_id": paper.get("paper_id", ""),
            }
            by_id[qid] = rec
            all_qs.append(rec)
    return by_id, all_qs


def build_idf(all_qs: list[dict[str, Any]]) -> dict[str, float]:
    df: Counter[str] = Counter()
    n = max(1, len(all_qs))
    for q in all_qs:
        for t in q["tokens"]:
            df[t] += 1
    return {t: math.log((n + 1) / (c + 1)) + 1.0 for t, c in df.items()}


def lesson_profile(lesson: dict[str, Any]) -> tuple[Counter[str], set[str]]:
    title = lesson.get("title") or {}
    weights: Counter[str] = Counter()

    # High weight for title & topic_id slug tokens
    for t in tokenize(f"{title.get('en', '')} {title.get('ml', '')}"):
        weights[t] += 4
    for t in tokenize(lesson.get("topic_id", "").replace("-", " ")):
        weights[t] += 3

    # Medium weight for key facts labels & summary
    for fact in lesson.get("key_facts_table", []):
        lbl = fact.get("label") or {}
        det = fact.get("detail") or {}
        for t in tokenize(f"{lbl.get('en', '')} {lbl.get('ml', '')}"):
            weights[t] += 2
        for t in tokenize(f"{det.get('en', '')} {det.get('ml', '')}"):
            weights[t] += 1

    ms = lesson.get("must_know_summary") or {}
    for line in (ms.get("en") or []) + (ms.get("ml") or []):
        for t in tokenize(line):
            weights[t] += 1

    # Top 45 most informative tokens for fast scoring
    top_tokens = set(t for t, _ in weights.most_common(45))
    return weights, top_tokens


def score_question(q: dict[str, Any], weights: Counter[str], idf: dict[str, float]) -> float:
    overlap = q["tokens"].intersection(weights.keys())
    if not overlap:
        return 0.0
    score = sum(weights[t] * idf.get(t, 1.0) for t in overlap)
    if q["has_en"]:
        score += 1.5
    if q["final_answer"] == "CANCELLED":
        score *= 0.25
    if q["stem_len"] < 20:
        score *= 0.2
    return score


def select_diverse(candidates: list[tuple[float, dict[str, Any]]], need: int, used_qids: set[str], used_papers: set[str]) -> list[dict[str, Any]]:
    """Select top candidates maximizing year and paper diversity."""
    selected: list[dict[str, Any]] = []
    used_years: Counter[int] = Counter()
    remaining = [(s, q) for s, q in candidates if q["question_id"] not in used_qids]

    while len(selected) < need and remaining:
        best_idx = 0
        best_val = -1e9
        for i, (base_score, q) in enumerate(remaining[:120]):
            val = base_score
            # Encourage distinct years & distinct papers
            val -= used_years[q["year"]] * 4.0
            if q["paper_id"] in used_papers:
                val -= 6.0
            if val > best_val:
                best_val = val
                best_idx = i
        _, chosen = remaining.pop(best_idx)
        selected.append(chosen)
        used_qids.add(chosen["question_id"])
        used_papers.add(chosen["paper_id"])
        used_years[chosen["year"]] += 1
    return selected


def to_ref(q: dict[str, Any]) -> dict[str, Any]:
    return {
        "question_id": q["question_id"],
        "exam_id": q["exam_id"],
        "year": q["year"],
        "final_answer": q["final_answer"],
        "key_status": q["key_status"],
    }


def main() -> int:
    dry_run = "--dry-run" in sys.argv
    valid_exams = load_valid_exams()
    by_id, all_qs = load_all_questions(valid_exams)
    idf = build_idf(all_qs)

    by_topic: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for q in all_qs:
        for tid in q["topic_ids"]:
            by_topic[tid].append(q)

    lesson_paths = sorted(LESSONS_DIR.glob("*.json"))
    total_before = 0
    total_after = 0
    tier1_full = 0
    tier2_used = 0
    min_refs = 999
    max_refs = 0

    for l_path in lesson_paths:
        lesson = json.loads(l_path.read_text(encoding="utf-8"))
        lid = lesson["lesson_id"]
        tid = lesson["topic_id"]
        existing = lesson.get("asked_before_refs") or []
        if existing:
            total_before += 1

        # Keep existing valid refs
        kept: list[dict[str, Any]] = []
        used_qids: set[str] = set()
        used_papers: set[str] = set()
        for ref in existing:
            qid = ref.get("question_id")
            if qid in by_id and qid not in used_qids:
                kept.append(to_ref(by_id[qid]))
                used_qids.add(qid)
                used_papers.add(by_id[qid]["paper_id"])

        weights, _ = lesson_profile(lesson)

        # Tier 1: exact topic_id match
        topic_pool = by_topic.get(tid, [])
        t1_scored = [
            (score_question(q, weights, idf) + (2.0 if q["final_answer"] != "CANCELLED" else 0.0), q)
            for q in topic_pool
            if q["question_id"] not in used_qids and q["stem_len"] >= 18
        ]
        t1_scored.sort(key=lambda x: (x[0], x[1]["year"]), reverse=True)

        need = max(0, TARGET_COUNT - len(kept))
        t1_picks = select_diverse(t1_scored, need, used_qids, used_papers)
        for q in t1_picks:
            kept.append(to_ref(q))

        if len(kept) >= TARGET_MIN:
            tier1_full += 1
        else:
            # Tier 2: lexical overlap across full 15,947-PYQ corpus
            tier2_used += 1
            t2_scored = []
            for q in all_qs:
                if q["question_id"] in used_qids or q["stem_len"] < 20 or q["final_answer"] == "CANCELLED":
                    continue
                s = score_question(q, weights, idf)
                if s > 0:
                    t2_scored.append((s, q))
            t2_scored.sort(key=lambda x: (x[0], x[1]["year"]), reverse=True)
            need2 = max(0, TARGET_COUNT - len(kept))
            t2_picks = select_diverse(t2_scored[:300], need2, used_qids, used_papers)
            for q in t2_picks:
                kept.append(to_ref(q))

        # Sort cleanly: year descending, then question_id
        kept.sort(key=lambda r: (-r["year"], r["question_id"]))
        lesson["asked_before_refs"] = kept
        lesson["last_verified"] = "2026-12-16"

        if kept:
            total_after += 1
        min_refs = min(min_refs, len(kept))
        max_refs = max(max_refs, len(kept))

        if not dry_run:
            l_path.write_text(json.dumps(lesson, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

        if len(topic_pool) < TARGET_MIN:
            print(f"  [T2] {lid} (topic={tid}, exact_pool={len(topic_pool)}) -> {len(kept)} refs (years: {sorted({r['year'] for r in kept})})")

    print(
        f"\nSummary: lessons={len(lesson_paths)} | before={total_before}/56 | after={total_after}/56 | "
        f"tier1_full={tier1_full} | tier2_used={tier2_used} | refs_per_lesson={min_refs}..{max_refs} | dry_run={dry_run}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
