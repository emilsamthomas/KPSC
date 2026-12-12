"""Pre-M3 OCR Spike evaluator: classifies PDFs and measures Malayalam+English OCR accuracy.

Checks PDFs in storage/incoming/ (textbooks/ and papers/):
1. Classifies each PDF as selectable_unicode, legacy_font_encoded, scanned_image, or mixed.
2. Runs Poppler pdftoppm (300 DPI) + Tesseract (mal+eng) with TSV confidence scoring.
3. Applies NFC + ZWJ-chillu -> atomic chillu normalization via malayalam_text.
4. Measures CER, WER, separate digits/option-labels (A-D / എ-ഡി) error rate,
   and proper-noun accuracy against ground-truth transcripts (if supplied or selectable-text baseline).
"""

from __future__ import annotations

import csv
import io
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from dataclasses import asdict, dataclass
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from malayalam_text import normalize_for_search_index, normalize_malayalam_text

LEGACY_FONT_PATTERNS = re.compile(
    r"^(?:ML-TT|FML-TT|MLW-TT|ML-NILA|SHREE-|KeralaLite|ISM|Karthika|Revathi|AnjaliOld|Akruti|Thoolika|Manorama|Panchari)",
    re.IGNORECASE,
)

DOUBLED_MAL_GLYPH_PATTERN = re.compile(
    r"([\u0D02\u0D03\u0D3E-\u0D4D\u0D57])\1"
)

DIGIT_OPTION_PATTERN = re.compile(
    r"(?:\b[A-Da-d]\)|\([A-Da-d]\)|[എബിസിഡി]\)|\([എബിസിഡി]\)|\b\d+(?:[./-]\d+)*\b)"
)


def refresh_windows_path() -> None:
    if os.name != "nt":
        return
    try:
        import winreg

        parts: list[str] = []
        for hive, subkey in [
            (winreg.HKEY_LOCAL_MACHINE, r"SYSTEM\CurrentControlSet\Control\Session Manager\Environment"),
            (winreg.HKEY_CURRENT_USER, r"Environment"),
        ]:
            try:
                with winreg.OpenKey(hive, subkey) as key:
                    val, _ = winreg.QueryValueEx(key, "Path")
                    if val:
                        parts.extend(str(val).split(";"))
            except FileNotFoundError:
                pass
        existing = os.environ.get("PATH", "").split(";")
        merged = [p for p in dict.fromkeys([*existing, *parts]) if p]
        os.environ["PATH"] = ";".join(merged)
    except Exception:
        pass


def levenshtein(seq_a: list[str] | str, seq_b: list[str] | str) -> int:
    if len(seq_a) < len(seq_b):
        return levenshtein(seq_b, seq_a)
    if len(seq_b) == 0:
        return len(seq_a)
    prev = list(range(len(seq_b) + 1))
    for i, item_a in enumerate(seq_a):
        curr = [i + 1]
        for j, item_b in enumerate(seq_b):
            insertions = prev[j + 1] + 1
            deletions = curr[j] + 1
            substitutions = prev[j] + (item_a != item_b)
            curr.append(min(insertions, deletions, substitutions))
        prev = curr
    return prev[-1]


def script_validity_ratio(text: str) -> float:
    stripped = re.sub(r"\s+", "", text)
    if not stripped:
        return 0.0
    valid = len(re.findall(r"[\u0D00-\u0D7FA-Za-z0-9]", stripped))
    return valid / len(stripped)


@dataclass
class PdfClassification:
    file_name: str
    category: str
    page_count: int
    encoding_type: str  # selectable_unicode | legacy_font_encoded | scanned_image | mixed
    legacy_fonts_detected: list[str]
    all_fonts: list[str]
    selectable_char_count: int
    valid_script_ratio: float
    fffd_count: int = 0
    doubled_glyph_count: int = 0
    cmap_corrupted: bool = False


@dataclass
class AccuracyMetrics:
    cer: float
    wer: float
    digits_options_cer: float
    digits_options_exact_match_rate: float
    proper_noun_accuracy: float | None
    proper_nouns_checked: int
    ref_chars: int
    ref_words: int


def compute_accuracy_metrics(
    reference_raw: str,
    hypothesis_raw: str,
    proper_nouns: list[str] | None = None,
) -> AccuracyMetrics:
    ref = normalize_malayalam_text(" ".join(reference_raw.split()))
    hyp = normalize_malayalam_text(" ".join(hypothesis_raw.split()))

    cer = levenshtein(ref, hyp) / max(1, len(ref))
    ref_words = ref.split()
    hyp_words = hyp.split()
    wer = levenshtein(ref_words, hyp_words) / max(1, len(ref_words))

    ref_do = DIGIT_OPTION_PATTERN.findall(ref)
    hyp_do = DIGIT_OPTION_PATTERN.findall(hyp)
    ref_do_str = " ".join(ref_do)
    hyp_do_str = " ".join(hyp_do)
    digits_options_cer = (
        0.0
        if not ref_do_str and not hyp_do_str
        else levenshtein(ref_do_str, hyp_do_str) / max(1, len(ref_do_str))
    )
    if not ref_do:
        do_exact = 1.0
    else:
        matched = max(0, len(ref_do) - levenshtein(ref_do, hyp_do))
        do_exact = matched / len(ref_do)

    proper_acc: float | None = None
    checked = 0
    if proper_nouns:
        hyp_norm_search = normalize_for_search_index(hyp)
        hits = 0
        for pn in proper_nouns:
            pn_norm = normalize_for_search_index(pn)
            if pn_norm:
                checked += 1
                if pn_norm in hyp_norm_search:
                    hits += 1
        proper_acc = hits / checked if checked > 0 else None

    return AccuracyMetrics(
        cer=round(cer, 4),
        wer=round(wer, 4),
        digits_options_cer=round(digits_options_cer, 4),
        digits_options_exact_match_rate=round(do_exact, 4),
        proper_noun_accuracy=round(proper_acc, 4) if proper_acc is not None else None,
        proper_nouns_checked=checked,
        ref_chars=len(ref),
        ref_words=len(ref_words),
    )


def detect_cmap_corruption(text: str) -> tuple[int, int, bool]:
    """Detect broken PDF ToUnicode CMaps (U+FFFD replacement chars and doubled Malayalam glyphs)."""
    fffd_count = text.count("\ufffd")
    doubled_count = len(DOUBLED_MAL_GLYPH_PATTERN.findall(text))
    mal_chars = len(re.findall(r"[\u0D00-\u0D7F]", text))
    corrupted = fffd_count > 5 or (mal_chars > 100 and (doubled_count / max(1, mal_chars)) >= 0.03)
    return fffd_count, doubled_count, corrupted


def classify_pdf(pdf_path: Path, category: str) -> PdfClassification:
    refresh_windows_path()
    pdfinfo_bin = shutil.which("pdfinfo")
    pdffonts_bin = shutil.which("pdffonts")
    pdftotext_bin = shutil.which("pdftotext")
    if not pdfinfo_bin or not pdffonts_bin or not pdftotext_bin:
        raise RuntimeError("Poppler binaries (pdfinfo, pdffonts, pdftotext) are required on PATH.")

    info_out = subprocess.run(
        [pdfinfo_bin, str(pdf_path)], capture_output=True, text=True, encoding="utf-8", errors="replace", check=True
    ).stdout
    pages_match = re.search(r"Pages:\s+(\d+)", info_out)
    page_count = int(pages_match.group(1)) if pages_match else 0

    fonts_out = subprocess.run(
        [pdffonts_bin, str(pdf_path)], capture_output=True, text=True, encoding="utf-8", errors="replace", check=True
    ).stdout
    font_lines = [ln.strip() for ln in fonts_out.splitlines()[2:] if ln.strip()]
    all_fonts = sorted({re.sub(r"^[A-Z]{6}\+", "", ln.split()[0]) for ln in font_lines})
    legacy_fonts = [f for f in all_fonts if LEGACY_FONT_PATTERNS.search(f)]

    # Sample first 20 pages for fast, accurate text-layer inspection
    sample_last = min(20, max(1, page_count))
    text_out = subprocess.run(
        [pdftotext_bin, "-enc", "UTF-8", "-f", "1", "-l", str(sample_last), str(pdf_path), "-"],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        check=True,
    ).stdout
    compact = re.sub(r"\s+", "", text_out)
    ratio = script_validity_ratio(text_out)
    fffd_count, doubled_count, cmap_corrupted = detect_cmap_corruption(text_out)

    if cmap_corrupted or legacy_fonts:
        encoding_type = "mixed"
    elif len(compact) < max(20, sample_last * 15):
        encoding_type = "scanned_image"
    elif ratio < 0.65:
        encoding_type = "legacy_font_encoded"
    else:
        # Check per-page validity across the first sampled pages so mixed bilingual PDFs
        # (e.g. clean English pages + legacy-font Malayalam facing pages) are caught accurately.
        has_bad_page = False
        has_good_page = False
        for pno in range(1, sample_last + 1):
            pg_txt = subprocess.run(
                [pdftotext_bin, "-enc", "UTF-8", "-f", str(pno), "-l", str(pno), str(pdf_path), "-"],
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                check=False,
            ).stdout
            stripped_pg = re.sub(r"\s+", "", pg_txt)
            if len(stripped_pg) < 40:
                continue
            pg_ratio = script_validity_ratio(pg_txt)
            _, _, pg_corrupt = detect_cmap_corruption(pg_txt)
            pua_ratio = len(re.findall(r"[\uf000-\uf8ff]", stripped_pg)) / len(stripped_pg)
            if pg_ratio < 0.65 or pg_corrupt or pua_ratio >= 0.05:
                has_bad_page = True
            else:
                has_good_page = True
        if has_bad_page and has_good_page:
            encoding_type = "mixed"
        elif has_bad_page:
            encoding_type = "legacy_font_encoded"
        elif len(all_fonts) > 0 and ratio >= 0.75:
            encoding_type = "selectable_unicode"
        else:
            encoding_type = "mixed"

    return PdfClassification(
        file_name=pdf_path.name,
        category=category,
        page_count=page_count,
        encoding_type=encoding_type,
        legacy_fonts_detected=legacy_fonts,
        all_fonts=all_fonts,
        selectable_char_count=len(compact),
        valid_script_ratio=round(ratio, 4),
        fffd_count=fffd_count,
        doubled_glyph_count=doubled_count,
        cmap_corrupted=cmap_corrupted,
    )


def ocr_pdf_pages(pdf_path: Path, first_page: int, last_page: int) -> list[dict[str, object]]:
    refresh_windows_path()
    pdftoppm_bin = shutil.which("pdftoppm")
    tesseract_bin = shutil.which("tesseract")
    pdftotext_bin = shutil.which("pdftotext")
    if not pdftoppm_bin or not tesseract_bin or not pdftotext_bin:
        raise RuntimeError("Poppler and Tesseract binaries are required on PATH.")

    results: list[dict[str, object]] = []
    with tempfile.TemporaryDirectory() as tmp:
        tmp_dir = Path(tmp)
        prefix = tmp_dir / "page"
        subprocess.run(
            [pdftoppm_bin, "-png", "-r", "300", "-f", str(first_page), "-l", str(last_page), str(pdf_path), str(prefix)],
            check=True,
            capture_output=True,
        )
        pngs = sorted(
            tmp_dir.glob("page-*.png"),
            key=lambda p: int(p.stem.split("-")[-1]),
        )
        for png in pngs:
            idx = int(png.stem.split("-")[-1])
            txt_res = subprocess.run(
                [tesseract_bin, str(png), "stdout", "-l", "mal+eng", "--psm", "6"],
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                check=True,
            )
            tsv_res = subprocess.run(
                [tesseract_bin, str(png), "stdout", "-l", "mal+eng", "--psm", "6", "tsv"],
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                check=True,
            )
            confs: list[float] = []
            reader = csv.DictReader(io.StringIO(tsv_res.stdout), delimiter="\t")
            for row in reader:
                if row.get("text", "").strip() and row.get("conf", "-1") != "-1":
                    try:
                        confs.append(float(row["conf"]))
                    except ValueError:
                        pass

            selectable_page = subprocess.run(
                [pdftotext_bin, "-enc", "UTF-8", "-f", str(idx), "-l", str(idx), str(pdf_path), "-"],
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                check=False,
            ).stdout

            normalized_ocr = normalize_malayalam_text(txt_res.stdout)
            normalized_sel = normalize_malayalam_text(selectable_page)
            results.append(
                {
                    "page": idx,
                    "ocr_text": normalized_ocr,
                    "search_index_text": normalize_for_search_index(normalized_ocr),
                    "selectable_text": normalized_sel,
                    "mean_confidence": round(sum(confs) / len(confs), 2) if confs else 0.0,
                    "low_conf_word_ratio": round(
                        sum(1 for c in confs if c < 70.0) / len(confs), 4
                    )
                    if confs
                    else 1.0,
                    "word_count": len(confs),
                }
            )
    return results


def recommend_ocr_strategy(paper_metrics: list[AccuracyMetrics], avg_conf: float) -> str:
    if not paper_metrics:
        return (
            "Ground truth transcripts not provided; inspect word confidence and spot-check output before choosing single vs dual OCR."
        )
    worst_do_cer = max(m.digits_options_cer for m in paper_metrics)
    worst_cer = max(m.cer for m in paper_metrics)
    if worst_do_cer > 0.01 or worst_cer > 0.03 or avg_conf < 85.0:
        return (
            "RECOMMEND DUAL VERIFICATION: Do NOT rely on single-pass Tesseract alone for question papers/answer keys. "
            "Add a second verification pass (crop-targeted option/key OCR or VLM/dual-engine cross-check) plus mandatory human review for digits, option labels (A-D), and proper nouns."
        )
    return (
        "Tesseract mal+eng passed accuracy thresholds on this sample, with mandatory human-review gating retained for low-confidence lines (<70%) and key mismatches."
    )


def evaluate_page_against_ground_truth(
    pdf_stem: str,
    pdata: dict[str, object],
    gt_dir: Path,
) -> tuple[dict[str, object], AccuracyMetrics | None]:
    """Compare OCR output strictly against manual files in storage/incoming/ground_truth/.

    When no matching ground-truth file exists, writes an editable OCR draft to
    storage/incoming/ground_truth/_drafts/ and reports "no ground truth" with metrics=None.
    """
    page_num = int(pdata["page"])  # type: ignore[arg-type]
    gt_file = gt_dir / f"{pdf_stem}_page_{page_num}.txt"
    pn_file = gt_dir / f"{pdf_stem}_page_{page_num}_nouns.json"
    nouns = json.loads(pn_file.read_text(encoding="utf-8")) if pn_file.exists() else None

    entry: dict[str, object] = {
        "page": page_num,
        "mean_confidence": pdata["mean_confidence"],
        "low_conf_word_ratio": pdata["low_conf_word_ratio"],
        "ocr_preview": str(pdata["ocr_text"])[:500],
    }

    if not gt_file.exists():
        drafts_dir = gt_dir / "_drafts"
        drafts_dir.mkdir(parents=True, exist_ok=True)
        draft_path = drafts_dir / f"{pdf_stem}_page_{page_num}.txt"
        draft_path.write_text(str(pdata["ocr_text"]), encoding="utf-8")
        entry["ground_truth_status"] = "no ground truth"
        entry["expected_ground_truth_path"] = str(gt_file)
        entry["draft_exported_to"] = str(draft_path)
        entry["metrics"] = None
        return entry, None

    ref_text = gt_file.read_text(encoding="utf-8")
    m = compute_accuracy_metrics(ref_text, str(pdata["ocr_text"]), nouns)
    entry["ground_truth_status"] = "matched"
    entry["ground_truth_path"] = str(gt_file)
    entry["metrics"] = asdict(m)
    return entry, m


def _summarize_metrics(items: list[AccuracyMetrics]) -> dict[str, object] | str:
    if not items:
        return "no ground truth"
    noun_scores = [m.proper_noun_accuracy for m in items if m.proper_noun_accuracy is not None]
    return {
        "pages_scored": len(items),
        "mean_cer": round(sum(m.cer for m in items) / len(items), 4),
        "mean_wer": round(sum(m.wer for m in items) / len(items), 4),
        "mean_digits_options_cer": round(sum(m.digits_options_cer for m in items) / len(items), 4),
        "mean_digits_options_exact_match": round(
            sum(m.digits_options_exact_match_rate for m in items) / len(items), 4
        ),
        "mean_proper_noun_accuracy": round(sum(noun_scores) / len(noun_scores), 4)
        if noun_scores
        else "no proper nouns list",
    }


def run_spike(repo_root: Path) -> dict[str, object]:
    incoming = repo_root / "storage" / "incoming"
    gt_dir = incoming / "ground_truth"
    gt_dir.mkdir(parents=True, exist_ok=True)
    textbooks = sorted((incoming / "textbooks").glob("*.pdf"))
    papers = sorted((incoming / "papers").glob("*.pdf"))
    syllabi = sorted((incoming / "syllabi").glob("*.pdf"))
    keys = sorted((incoming / "keys").glob("*.pdf"))

    classifications = [
        *[asdict(classify_pdf(p, "textbook")) for p in textbooks],
        *[asdict(classify_pdf(p, "paper")) for p in papers],
        *[asdict(classify_pdf(p, "syllabus")) for p in syllabi],
        *[asdict(classify_pdf(p, "key")) for p in keys],
    ]

    if not textbooks or not papers:
        return {
            "status": "awaiting_pdfs",
            "classifications": classifications,
            "missing": {
                "textbooks_needed": 0 if textbooks else 1,
                "papers_needed": 0 if papers else 1,
            },
        }

    # Prefer Std 10 Social Science I Part 1 ML (pages 7..11 contain rich TOC + Ch 1 Malayalam prose)
    preferred_tb = incoming / "textbooks" / "scert-kl-std10-social1-part1-ml.pdf"
    scert_pdf = preferred_tb if preferred_tb.exists() else textbooks[0]
    scert_clf = classify_pdf(scert_pdf, "textbook")
    if scert_clf.page_count >= 11:
        scert_first, scert_last = 7, 11
    else:
        scert_first, scert_last = 1, min(5, scert_clf.page_count)
    scert_pages = ocr_pdf_pages(scert_pdf, scert_first, scert_last)

    # Benchmark all downloaded papers (testing question pages 3..7 where body Qs appear) and dual keys
    paper_pages: list[dict[str, object]] = []
    paper_metric_objs: list[AccuracyMetrics] = []
    metrics_out: dict[str, list[dict[str, object]]] = {"scert": [], "paper": [], "key": []}
    for p_pdf in papers:
        p_clf = classify_pdf(p_pdf, "paper")
        p_first = 3 if p_clf.page_count >= 6 else 1
        p_last = min(p_first + 3, p_clf.page_count)
        extracted_p = ocr_pdf_pages(p_pdf, p_first, p_last)
        for pdata in extracted_p:
            pdata["file_name"] = p_pdf.name
            entry, metric_obj = evaluate_page_against_ground_truth(p_pdf.stem, pdata, gt_dir)
            entry["file_name"] = p_pdf.name
            metrics_out["paper"].append(entry)
            if metric_obj is not None:
                paper_metric_objs.append(metric_obj)
        paper_pages.extend(extracted_p)

    scert_metric_objs: list[AccuracyMetrics] = []
    for pdata in scert_pages:
        pdata["file_name"] = scert_pdf.name
        entry, metric_obj = evaluate_page_against_ground_truth(scert_pdf.stem, pdata, gt_dir)
        entry["file_name"] = scert_pdf.name
        metrics_out["scert"].append(entry)
        if metric_obj is not None:
            scert_metric_objs.append(metric_obj)

    key_pages: list[dict[str, object]] = []
    for k_pdf in keys:
        k_clf = classify_pdf(k_pdf, "key")
        extracted_k = ocr_pdf_pages(k_pdf, 1, min(2, k_clf.page_count))
        for kdata in extracted_k:
            kdata["file_name"] = k_pdf.name
            entry, _ = evaluate_page_against_ground_truth(k_pdf.stem, kdata, gt_dir)
            entry["file_name"] = k_pdf.name
            metrics_out["key"].append(entry)
        key_pages.extend(extracted_k)

    all_confs = [float(p["mean_confidence"]) for p in (*scert_pages, *paper_pages, *key_pages)]
    avg_conf = sum(all_confs) / len(all_confs) if all_confs else 0.0
    result = {
        "status": "completed",
        "scert_benchmark_file": scert_pdf.name,
        "scert_page_range": [scert_first, scert_last],
        "classifications": classifications,
        "scert_pages_tested": len(scert_pages),
        "paper_pages_tested": len(paper_pages),
        "key_pages_tested": len(key_pages),
        "average_confidence": round(avg_conf, 2),
        "summary": {
            "scert": _summarize_metrics(scert_metric_objs),
            "paper": _summarize_metrics(paper_metric_objs),
        },
        "metrics": metrics_out,
        "recommendation": recommend_ocr_strategy(paper_metric_objs, avg_conf),
    }
    (incoming / "OCR_SPIKE_RESULTS.json").write_text(
        json.dumps(result, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    return result


if __name__ == "__main__":
    root = Path(__file__).resolve().parents[2]
    print(json.dumps(run_spike(root), indent=2, ensure_ascii=False))
