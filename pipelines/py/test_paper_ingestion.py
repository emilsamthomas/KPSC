"""Unit tests for M4 dual-key reconciliation, KPSC table parser, topic tagging, and canonical grouping."""

from __future__ import annotations

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ingest_papers import (
    assign_canonical_groups,
    parse_answer_key_text,
    parse_numbered_questions,
    reconcile_keys,
    tag_question_topics,
)


class PaperIngestionTests(unittest.TestCase):
    def test_parse_answer_key_text_handles_two_columns_and_cancelled_markers(self) -> None:
        sample = """
        FINAL ANSWER KEY
        Question Paper Code:91/26 - M
        Question Paper Medium:Malayalam
        Category Code:454/2025
        Date Of Test:14-Oct-2026
        Q No. A B C D Q No. A B C D
         1 B C B A 51 B A C D
         2 B B B B 52 * C B A
         3 X A A A 53 Deleted B A C
        """
        parsed = parse_answer_key_text(sample)
        self.assertEqual(parsed["question_paper_code"], "91/26 - M")
        self.assertEqual(parsed["category_numbers"], ["454/2025"])
        self.assertEqual(parsed["exam_date"], "2026-10-14")
        answers = parsed["answers"]
        self.assertEqual(answers[1]["A"], "B")
        self.assertEqual(answers[3]["A"], "CANCELLED")
        self.assertEqual(answers[52]["A"], "CANCELLED")
        self.assertEqual(answers[53]["A"], "CANCELLED")

    def test_reconcile_keys_detects_changed_cancelled_and_unchanged(self) -> None:
        prov = {
            1: {"A": "B"},
            2: {"A": "A"},
            3: {"A": "C"},
        }
        fin = {
            1: {"A": "B"},
            2: {"A": "D"},
            3: {"A": "CANCELLED"},
        }
        rec = reconcile_keys(prov, fin, series="A")
        self.assertEqual(rec[0]["key_status"], "unchanged")
        self.assertEqual(rec[0]["final_answer"], "B")
        self.assertEqual(rec[1]["key_status"], "changed")
        self.assertEqual(rec[1]["provisional_answer"], "A")
        self.assertEqual(rec[1]["final_answer"], "D")
        self.assertEqual(rec[2]["key_status"], "cancelled")
        self.assertEqual(rec[2]["final_answer"], "CANCELLED")

    def test_parse_numbered_questions_keeps_inner_statements_inside_parent_stem(self) -> None:
        page_text = """
        1. Sree Narayana Guru's Daiva Dasakam is a universal prayer.
        A) Option one
        B) Option two
        C) Option three
        d) Option four
        2. Which statements are correct?
        1. Rabindranath Tagore wrote Gora.
        2. Bankim Chandra wrote Anandamath.
        3. Dinabandhu Mitra wrote Nil Darpan.
        A) 1 and 2 only
        B) 1 and 3 only
        C) 2 and 3 only
        d) 1, 2 and 3
        """
        parsed = parse_numbered_questions([{"page_no": 4, "text": page_text, "confidence": 1.0}], "91/26", 2)
        self.assertEqual(sorted(parsed.keys()), [1, 2])
        self.assertIn("Nil Darpan", parsed[2]["stem_raw"])
        self.assertEqual(parsed[2]["options_raw"]["B"], "1 and 3 only")
        self.assertEqual(parsed[2]["options_raw"]["D"], "1, 2 and 3")

    def test_assign_canonical_groups_links_repeated_questions_across_papers(self) -> None:
        p1 = {
            "paper_id": "paper-1",
            "questions": [
                {
                    "question_id": "p1-q1",
                    "stem": {"en": "Who composed Daiva Dasakam, a universal prayer beyond caste and creed?"},
                    "options": {
                        "A": {"en": "Chattampi Swamikal"},
                        "B": {"en": "Sree Narayana Guru"},
                        "C": {"en": "Ayyankali"},
                        "D": {"en": "Vagbhatananda"},
                    },
                },
                {
                    "question_id": "p1-q2",
                    "stem": {"en": "Which river flows westwards through Palakkad district in Kerala?"},
                    "options": {
                        "A": {"en": "Bharathapuzha"},
                        "B": {"en": "Periyar"},
                        "C": {"en": "Pamba"},
                        "D": {"en": "Kaveri"},
                    },
                },
            ],
        }
        p2 = {
            "paper_id": "paper-2",
            "questions": [
                {
                    "question_id": "p2-q1",
                    "stem": {"en": "Who wrote Daiva Dasakam, a universal prayer beyond caste and creed?"},
                    "options": {
                        "A": {"en": "Chattampi Swamikal"},
                        "B": {"en": "Sree Narayana Guru"},
                        "C": {"en": "Ayyankali"},
                        "D": {"en": "Vagbhatananda"},
                    },
                }
            ],
        }
        repeated_count = assign_canonical_groups([p1, p2])
        self.assertEqual(repeated_count, 1)
        self.assertEqual(p1["questions"][0]["canonical_group_id"], p2["questions"][0]["canonical_group_id"])
        self.assertNotEqual(p1["questions"][0]["canonical_group_id"], p1["questions"][1]["canonical_group_id"])

    def test_tag_question_topics_maps_bilingual_questions_to_valid_topics(self) -> None:
        valid = {
            "kerala-renaissance-reformers",
            "malayalam-grammar-sandhi-samasam",
            "general-gk-world-history",
        }
        t1 = tag_question_topics("Sree Narayana Guru wrote Daiva Dasakam.", valid)
        self.assertEqual(t1[0], "kerala-renaissance-reformers")
        t2 = tag_question_topics("താഴെ പറയുന്നവയിൽ ശരിയായ സന്ധി ഏത്?", valid)
        self.assertEqual(t2[0], "malayalam-grammar-sandhi-samasam")


if __name__ == "__main__":
    unittest.main()
