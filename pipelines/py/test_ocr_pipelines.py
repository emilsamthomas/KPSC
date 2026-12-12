"""Unit tests for Malayalam ZWJ-chillu normalization, search normalization, and OCR metrics."""

from __future__ import annotations

import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ingest_syllabi import _has_valid_script
from malayalam_text import normalize_for_search_index, normalize_malayalam_text
from ocr_spike import (
    LEGACY_FONT_PATTERNS,
    compute_accuracy_metrics,
    detect_cmap_corruption,
    evaluate_page_against_ground_truth,
    recommend_ocr_strategy,
    script_validity_ratio,
)


class MalayalamNormalizationTests(unittest.TestCase):
    def test_legacy_zwj_chillus_convert_to_atomic_chillus(self) -> None:
        legacy = "\u0D23\u0D4D\u200D \u0D28\u0D4D\u200D \u0D30\u0D4D\u200D \u0D32\u0D4D\u200D \u0D33\u0D4D\u200D \u0D15\u0D4D\u200D"
        self.assertEqual(normalize_malayalam_text(legacy), "ൺ ൻ ർ ൽ ൾ ൿ")

    def test_preserves_zwnj_display_and_normalizes_search(self) -> None:
        raw = "ചട്ടമ്പിസ്വാമിക\u0D33\u0D4D\u200D പിതാവ്\u200C Kerala 1888"
        self.assertEqual(normalize_malayalam_text(raw), "ചട്ടമ്പിസ്വാമികൾ പിതാവ്\u200C Kerala 1888")
        self.assertEqual(normalize_for_search_index(raw), "ചട്ടമ്പിസ്വാമികൾ പിതാവ് kerala 1888")

    def test_does_not_corrupt_real_conjuncts_without_zwj(self) -> None:
        sample = "സ്വാതന്ത്ര്യം വെള്ളം ചെന്നൈ എന്റെ കേരളം"
        self.assertEqual(normalize_malayalam_text(sample), sample)
        self.assertEqual(normalize_for_search_index(sample), sample)
        for conjunct in ["ന്ത", "ള്ള", "ന്ന", "ന്റ", "ണ്ട", "ക്ക"]:
            self.assertEqual(normalize_malayalam_text(conjunct), conjunct)
            self.assertEqual(normalize_for_search_index(conjunct), conjunct)


class OcrMetricsTests(unittest.TestCase):
    def test_separate_digits_options_and_proper_noun_metrics(self) -> None:
        ref = "1. A) Sree Narayana Guru B) Chattampi Swamikal 1888"
        hyp = "1. A) Sree Narayana Guru 18) Chattampi Swamikal 1888"
        metrics = compute_accuracy_metrics(
            ref,
            hyp,
            proper_nouns=["Sree Narayana Guru", "Chattampi Swamikal"],
        )
        self.assertGreater(metrics.digits_options_cer, 0.0)
        self.assertLess(metrics.digits_options_exact_match_rate, 1.0)
        self.assertEqual(metrics.proper_noun_accuracy, 1.0)
        self.assertEqual(metrics.proper_nouns_checked, 2)

        rec = recommend_ocr_strategy([metrics], avg_conf=90.0)
        self.assertIn("DUAL VERIFICATION", rec)

    def test_missing_ground_truth_reports_no_ground_truth_and_writes_draft(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            gt_dir = Path(tmp) / "ground_truth"
            gt_dir.mkdir()
            pdata = {
                "page": 1,
                "ocr_text": "കേരള നവോത്ഥാനം 1888",
                "selectable_text": "കേരള നവോത്ഥാനം 1888",
                "mean_confidence": 92.5,
                "low_conf_word_ratio": 0.0,
            }
            entry, metric = evaluate_page_against_ground_truth("scert-sample", pdata, gt_dir)
            self.assertIsNone(metric)
            self.assertEqual(entry["ground_truth_status"], "no ground truth")
            self.assertIsNone(entry["metrics"])
            self.assertTrue((gt_dir / "_drafts" / "scert-sample_page_1.txt").exists())

            # Adding matching ground truth enables scoring
            (gt_dir / "scert-sample_page_1.txt").write_text("കേരള നവോത്ഥാനം 1888", encoding="utf-8")
            entry2, metric2 = evaluate_page_against_ground_truth("scert-sample", pdata, gt_dir)
            self.assertIsNotNone(metric2)
            self.assertEqual(entry2["ground_truth_status"], "matched")
            self.assertEqual(metric2.cer, 0.0)

    def test_script_validity_distinguishes_unicode_from_gibberish(self) -> None:
        self.assertGreater(script_validity_ratio("കേരള നവോത്ഥാനം 1888"), 0.85)
        self.assertLess(script_validity_ratio("!@#$$%^&*()_+{}|:<>?~`"), 0.2)

    def test_detect_cmap_corruption_catches_fffd_and_doubled_vowels(self) -> None:
        broken = "സാാമൂൂഹ്യയശാാസ്ത്രംം സ്റ്റാാൻഡേ\ufffdർഡ്\ufffd പൊൊതുുവിിദ്യാാഭ്യാാസം " * 10
        fffd, dbl, corrupted = detect_cmap_corruption(broken)
        self.assertGreater(fffd, 5)
        self.assertGreater(dbl, 5)
        self.assertTrue(corrupted)

        clean = "സാമൂഹ്യശാസ്ത്രം സ്റ്റാൻഡേർഡ് പൊതുവിദ്യാഭ്യാസം കേരളം " * 10
        fffd2, dbl2, corrupted2 = detect_cmap_corruption(clean)
        self.assertEqual(fffd2, 0)
        self.assertEqual(dbl2, 0)
        self.assertFalse(corrupted2)

    def test_ingest_syllabi_rejects_cmap_corrupted_text(self) -> None:
        broken = "സാാമൂൂഹ്യയശാാസ്ത്രംം സ്റ്റാാൻഡേ\ufffdർഡ്\ufffd പൊൊതുുവിിദ്യാാഭ്യാാസം " * 10
        self.assertFalse(_has_valid_script(broken))
        self.assertTrue(_has_valid_script("Kerala Public Service Commission Degree Preliminary Examination 2025"))

    def test_legacy_font_patterns_match_kpsc_fonts_without_false_positives(self) -> None:
        for fname in ["SHREE-MAL7-0501", "SHREE-MAL-0501-Bold", "KeralaLite", "ML-TTKarthika"]:
            self.assertIsNotNone(LEGACY_FONT_PATTERNS.search(fname), f"expected legacy match: {fname}")
        for clean_font in ["SymbolMT", "CalisMTBol", "Helvetica", "NotoSansMalayalam"]:
            self.assertIsNone(LEGACY_FONT_PATTERNS.search(clean_font), f"unexpected match: {clean_font}")


if __name__ == "__main__":
    unittest.main()
