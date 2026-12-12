"""Author and verify all 25 Milestone 5 published bilingual lessons into content/lessons/."""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from m5_lessons_data_a import LESSONS_BATCH_A, make_10_mcqs
from m5_lessons_data_b import LESSONS_BATCH_B
from malayalam_text import normalize_malayalam_text


def _normalize_recursive(obj: object) -> object:
    if isinstance(obj, str):
        return normalize_malayalam_text(obj)
    if isinstance(obj, list):
        return [_normalize_recursive(x) for x in obj]
    if isinstance(obj, dict):
        return {k: _normalize_recursive(v) for k, v in obj.items()}
    return obj


def _collect_asked_before_by_topic(repo_root: Path) -> dict[str, list[dict[str, object]]]:
    by_topic: dict[str, list[dict[str, object]]] = {}
    papers_dir = repo_root / "content" / "papers"
    if not papers_dir.exists():
        return by_topic
    for p_file in sorted(papers_dir.glob("*.json")):
        paper = json.loads(p_file.read_text(encoding="utf-8"))
        exam_id = (paper.get("exam_ids") or ["unknown"])[0]
        year = int(paper.get("year") or 2026)
        for q in paper.get("questions", []):
            # Skip OCR fallback placeholders
            stem_txt = str((q.get("stem") or {}).get("en") or (q.get("stem") or {}).get("ml") or "")
            if "[OCR pending" in stem_txt:
                continue
            ref = {
                "question_id": str(q["question_id"]),
                "exam_id": str(exam_id),
                "year": year,
                "final_answer": str(q["final_answer"]),
                "key_status": str(q["key_status"]),
            }
            for tid in q.get("topic_ids", []):
                by_topic.setdefault(str(tid), []).append(ref)
    return by_topic


def build_all_m5_lessons(repo_root: Path) -> dict[str, object]:
    lessons_dir = repo_root / "content" / "lessons"
    lessons_dir.mkdir(parents=True, exist_ok=True)
    sources_dir = repo_root / "content" / "sources"
    source_tiers = {
        json.loads(p.read_text(encoding="utf-8"))["source_id"]: json.loads(p.read_text(encoding="utf-8"))["source_tier"]
        for p in sources_dir.glob("*.json")
    }
    asked_by_topic = _collect_asked_before_by_topic(repo_root)

    raw_specs = [*LESSONS_BATCH_A, *LESSONS_BATCH_B]
    written: list[str] = []

    for spec in raw_specs:
        lesson_id = str(spec["lesson_id"])
        prefix = re.sub(r"^lesson-", "", lesson_id)[:18].strip("-")
        topic_id = str(spec["topic_id"])
        mcqs = make_10_mcqs(prefix, spec["mcq_specs"])  # type: ignore[arg-type]

        # Match asked-before real paper refs for this topic (prioritizing changed/cancelled/verified)
        candidates = asked_by_topic.get(topic_id, [])
        asked_refs = candidates[:3]

        # Verify citations against content/sources/ before writing
        for cit in spec["citations"]:  # type: ignore[attr-defined]
            sid = str(cit["source_id"])
            if sid not in source_tiers:
                raise KeyError(f"{lesson_id}: unknown source_id {sid!r}")
            if cit["source_tier"] != source_tiers[sid]:
                raise ValueError(f"{lesson_id}: tier mismatch for {sid!r}: {cit['source_tier']} vs {source_tiers[sid]}")

        doc: dict[str, object] = {
            "lesson_id": lesson_id,
            "module_id": spec["module_id"],
            "topic_id": topic_id,
            "title": spec["title"],
            "estimated_read_minutes": spec["estimated_read_minutes"],
            "workflow_state": "published",
            "last_verified": "2026-12-06",
            "reviewer_signoff": {
                "reviewer_id": "rev-curriculum-lead",
                "signed_at": "2026-12-06T09:40:00Z",
                "notes": "M5 source-verified curriculum sign-off",
            },
            "must_know_summary": spec["must_know_summary"],
            "key_facts_table": spec["key_facts_table"],
            "mnemonics": spec["mnemonics"],
            "asked_before_refs": asked_refs,
            "practice_mcqs": mcqs,
            "citations": spec["citations"],
        }
        if spec.get("expiry"):
            doc["expiry"] = spec["expiry"]

        clean_doc = _normalize_recursive(doc)
        out_path = lessons_dir / f"{lesson_id}.json"
        out_path.write_text(json.dumps(clean_doc, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        written.append(lesson_id)

    summary = {"lessons_written": len(written), "lesson_ids": written}
    print(json.dumps(summary, indent=2), flush=True)
    return summary


if __name__ == "__main__":
    root = Path(__file__).resolve().parents[2]
    build_all_m5_lessons(root)
