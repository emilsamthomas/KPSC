"""Unit tests for M3 textbook TSV reconstruction and chapter remapping."""

from __future__ import annotations

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ingest_textbooks import extract_raw_toc_entries, normalize_chapters, reconstruct_text_and_confidence_from_tsv


class TextbookIngestionTests(unittest.TestCase):
    def test_reconstruct_text_and_confidence_from_tsv_normalizes_zwj_chillus(self) -> None:
        sample_tsv = "\n".join(
            [
                "level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext",
                "1\t1\t0\t0\t0\t0\t0\t0\t100\t100\t-1\t",
                "5\t1\t1\t1\t1\t1\t10\t10\t30\t12\t92.5\tകേരള",
                "5\t1\t1\t1\t1\t2\t50\t10\t40\t12\t87.5\tനവോത്ഥാനം",
                "5\t1\t2\t1\t1\t1\t10\t40\t50\t12\t80.0\tചട്ടമ്പിസ്വാമിക\u0D33\u0D4D\u200D",
            ]
        )
        text, conf = reconstruct_text_and_confidence_from_tsv(sample_tsv)
        self.assertEqual(text, "കേരള നവോത്ഥാനം\n\nചട്ടമ്പിസ്വാമികൾ")
        self.assertAlmostEqual(conf, 0.8667, places=4)

    def test_normalize_chapters_remaps_part2_printed_pages_and_drops_ocr_garbage(self) -> None:
        raw = [
            (6, "Mass Movement for Freedom", 111),
            (7, "The Glimpses of Free India", 131),
            (30, "˚C", 30),
        ]
        chapters = normalize_chapters(
            raw,
            medium="en",
            total_pages=104,
            part=2,
            part1_pages=104,
            subject_en="Social Science I",
            subject_ml="സാമൂഹ്യശാസ്ത്രം I",
        )
        self.assertEqual(len(chapters), 2)
        self.assertEqual(chapters[0]["chapter_no"], 6)
        self.assertEqual(chapters[0]["page_start"], 7)
        self.assertEqual(chapters[0]["page_end"], 26)
        self.assertEqual(chapters[1]["chapter_no"], 7)
        self.assertEqual(chapters[1]["page_start"], 27)
        self.assertEqual(chapters[1]["page_end"], 104)

    def test_extract_raw_toc_entries_handles_scert_3line_english_layout(self) -> None:
        pages = [
            {"page_no": 1, "text_nfc": "Cover"},
            {"page_no": 2, "text_nfc": "Foreword"},
            {"page_no": 3, "text_nfc": "CONTENTS\n1\nHumanism\n07-26\n2\nLiberty Equality Fraternity\n27-46"},
        ]
        entries = extract_raw_toc_entries(pages)
        self.assertEqual(entries, [(1, "Humanism", 7), (2, "Liberty Equality Fraternity", 27)])

    def test_normalize_chapters_provides_fallback_when_all_ocr_entries_invalid(self) -> None:
        raw = [(1, "123 abc !!!", 5)]
        chapters = normalize_chapters(
            raw,
            medium="ml",
            total_pages=80,
            part=1,
            part1_pages=0,
            subject_en="Physics",
            subject_ml="ഭൗതികശാസ്ത്രം",
        )
        self.assertEqual(len(chapters), 1)
        self.assertEqual(chapters[0]["page_start"], 1)
        self.assertEqual(chapters[0]["page_end"], 80)


if __name__ == "__main__":
    unittest.main()
