"""M4 Past-Paper & Dual Answer-Key Ingestion Pipeline (Ephemeral Google Drive Streaming).

Reads official KPSC paper + provisional/final key triplets directly from Google Drive
via `open_drive_object_temp` (zero persistent local PDFs), reconciles provisional vs.
final keys, parses digital + OCR (Tesseract --psm 3) question pages per-page based on
font inspection, tags syllabus topics, matches against SCERT FTS5 textbook pages, groups
canonical repeated questions, and emits Human-Review Queue items (`key_mismatch` &
`low_confidence_parse`).
"""

from __future__ import annotations

import argparse
import concurrent.futures
import hashlib
import json
import os
import re
import shutil
import sqlite3
import subprocess
import sys
import tempfile
from datetime import date, datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from gdrive_storage import load_manifest, open_drive_object_temp
from ingest_textbooks import reconstruct_text_and_confidence_from_tsv
from malayalam_text import normalize_for_search_index, normalize_malayalam_text
from ocr_spike import LEGACY_FONT_PATTERNS, detect_cmap_corruption, refresh_windows_path

KEY_ROW_RE = re.compile(
    r"(?<!\d)(\d{1,3})\s+"
    r"([A-Da-dXx*]|Deleted|Cancelled)\s+"
    r"([A-Da-dXx*]|Deleted|Cancelled)\s+"
    r"([A-Da-dXx*]|Deleted|Cancelled)\s+"
    r"([A-Da-dXx*]|Deleted|Cancelled)(?!\w)"
)

OPTION_SPLIT_RE = re.compile(
    r"(?:^|\s)\(?([A-Da-d])\)[\s.]+"
)

MONTH_MAP = {
    "jan": 1,
    "feb": 2,
    "mar": 3,
    "apr": 4,
    "may": 5,
    "jun": 6,
    "jul": 7,
    "aug": 8,
    "sep": 9,
    "oct": 10,
    "nov": 11,
    "dec": 12,
}

PAPER_SPECS = [
    {
        "paper_id": "university-board-assistant-2026-091-m",
        "exam_ids": ["university-board-assistant"],
        "drive_stem": "university-board-assistant_2026_091-2026-m",
        "paper_source_id": "kpsc-qp-university-board-assistant-2026-091-2026-m",
        "provisional_key_source_id": "kpsc-key-university-board-assistant-2026-091-2026-m-provisional",
        "final_key_source_id": "kpsc-key-university-board-assistant-2026-091-2026-m-final",
        "default_code": "91/26-M",
        "default_categories": ["454/2025"],
        "default_date": "2026-10-14",
        "medium": "bilingual",
        "first_question_page": 4,
        "last_question_page": 37,
    },
    {
        "paper_id": "sslc-lgs-2026-062-m",
        "exam_ids": ["sslc-lgs"],
        "drive_stem": "sslc-lgs_2026_062-2026-m",
        "paper_source_id": "kpsc-qp-sslc-lgs-2026-062-2026-m",
        "provisional_key_source_id": "kpsc-key-sslc-lgs-2026-062-2026-m-provisional",
        "final_key_source_id": "kpsc-key-sslc-lgs-2026-062-2026-m-final",
        "default_code": "062-2026-M",
        "default_categories": ["196/2025", "201/2025", "408/2025"],
        "default_date": "2026-07-01",
        "medium": "ml",
        "first_question_page": 3,
        "last_question_page": 23,
    },
]

STOPWORDS = {
    "which",
    "following",
    "statements",
    "statement",
    "regarding",
    "correct",
    "incorrect",
    "about",
    "below",
    "given",
    "choose",
    "select",
    "among",
    "these",
    "only",
    "option",
    "answer",
    "match",
    "list",
    "pairs",
    "between",
    "considered",
    "താഴെ",
    "പറയുന്നവയിൽ",
    "ശരിയായ",
    "അല്ലാത്തത്",
    "കണ്ടെത്തുക",
    "ഏതാണ്",
    "തിരഞ്ഞെടുക്കുക",
    "കൊടുത്തിരിക്കുന്നവയിൽ",
}

TOPIC_RULES: list[tuple[str, re.Pattern[str]]] = [
    ("kerala-renaissance-reformers", re.compile(r"\b(?:narayana guru|daiva dasakam|chattampi|ayyankali|vagbhatananda|mannathu|kelappan|sahodaran)\b|നാരായണ ഗുരു|അയ്യങ്കാളി|ചട്ടമ്പി|വാഗ്ഭടാനന്ദൻ|സഹോദരൻ", re.I)),
    ("kerala-renaissance-organizations-agitations", re.compile(r"\b(?:sndp|nss|vaikom|guruvayur|temple entry|paliam|malayali memorial|ezhava memorial|channar)\b|വൈക്കം|ഗുരുവായൂർ|ക്ഷേത്രപ്രവേശന|മലയാളി മെമ്മോറിയൽ", re.I)),
    ("kerala-renaissance-press-literature", re.compile(r"\b(?:swadeshabhimani|mitavadi|kerala kaumudi|athmopadesa)\b|നവോത്ഥാന|സ്വദേശാഭിമാനി|മിതവാദി", re.I)),
    ("indian-history-freedom-movement", re.compile(r"\b(?:gandhi|rowlatt|swaraj|ghadar|subhas|azad hind|ann(?:ie)? besant|home rule|forward bloc|quit india|non[- ]cooperation|civil disobedience|congress|tagore|anandamath|nil darpan)\b|ജാലിയൻവാലാബാഗ്|ഗാന്ധി|സ്വരാജ്|ഹോം റൂൾ|റൗലറ്റ്|ഗദ്ദർ|സുഭാഷ്", re.I)),
    ("indian-history-british-revolt-1857", re.compile(r"\b(?:1857|revolt|east india|plassey|buxar|permanent settlement|ryotwari|mahalwari|doctrine of lapse|dalhousie|curzon|cornwallis)\b|വൈസ്രോയി|ബംഗാൾ വിഭജനം", re.I)),
    ("indian-history-ancient", re.compile(r"\b(?:harappa|indus valley|maurya|ashoka|gupta|vedic|buddh\w*|jain\w*)\b|മോഹൻജൊദാരോ|ഹരപ്പ|മൗര്യ|അശോകൻ", re.I)),
    ("indian-history-medieval", re.compile(r"\b(?:mughal|akbar|delhi sultanate|maratha|shivaji|vijayanagara)\b|ഭക്തി|മുഗൾ|അക്ബർ|ശിവജി", re.I)),
    ("constitution-fundamental-rights-dpsp-duties", re.compile(r"\b(?:fundamental rights|dpsp|directive principles|fundamental duties|writ|habeas corpus|article\s+(?:1[2-9]|2\d|3\d|4\d|5[01]))\b|മൗലികാവകാശ|നിർദ്ദേശക തത്വ", re.I)),
    ("constitution-union-state-judiciary", re.compile(r"\b(?:parliament|lok sabha|rajya sabha|president|governor|supreme court|high court|election commission|cag|attorney general|amendment|constitution\w*)\b|ഭരണഘടന|പാർലമെന്റ്|സുപ്രീം കോടതി|ഗവർണർ|രാഷ്ട്രപതി|തിരഞ്ഞെടുപ്പ് കമ്മീഷൻ", re.I)),
    ("constitution-key-acts-rti-rights-cyber", re.compile(r"\b(?:right to information|rti|consumer protection|pocso|human rights|lokpal|cyber|it act)\b|വിവരാവകാശ|ഉപഭോക്തൃ|മനുഷ്യാവകാശ", re.I)),
    ("lsg-kerala-panchayati-raj-act", re.compile(r"\b(?:panchayat|municipality|grama sabha|73rd|74th|local self|ombudsman)\b|പഞ്ചായത്ത്|മുനിസിപ്പാലിറ്റി|ഗ്രാമസഭ|തദ്ദേശ", re.I)),
    ("kerala-history-european-formation", re.compile(r"\b(?:marthanda varma|pazhassi|velu thampi|kundara|aikya kerala|travancore|cochin|colachel)\b|തിരുവിതാംകൂർ|മാർത്താണ്ഡവർമ്മ|പഴശ്ശി|വേലുത്തമ്പി|ഐക്യകേരളം", re.I)),
    ("kerala-geography-physiography-rivers", re.compile(r"\b(?:periyar|bharathapuzha|pamba|chaliyar|kabini|vembanad|ashtamudi|anamudi|palakkad gap)\b|ഇടുക്കി|വയനാട്|പെരിയാർ|ഭാരതപ്പുഴ|പമ്പ|വേമ്പനാട്|ആനമുടി|ജില്ല", re.I)),
    ("indian-geography-rivers-climate", re.compile(r"\b(?:monsoon|ganga|brahmaputra|godavari|krishna|kaveri|narmada|tapi|alluvial|black soil|laterite)\b|മൺസൂൺ|ഗംഗ|ബ്രഹ്മപുത്ര|ഗോദാവരി|കാവേരി|നർമ്മദ", re.I)),
    ("indian-geography-physiography", re.compile(r"\b(?:himalaya\w*|western ghats|deccan|eastern ghats|coastal plain\w*|mountain pass)\b|ഹിമാലയം|പശ്ചിമഘട്ടം|ഡെക്കാൻ", re.I)),
    ("economy-planning-niti-banking", re.compile(r"\b(?:rbi|reserve bank|repo rate|niti aayog|five year plan|monetary policy|inflation|gdp)\b|നാണയപ്പെരുപ്പം|റിസർവ് ബാങ്ക്|നിതി ആയോഗ്|പഞ്ചവത്സര", re.I)),
    ("economy-public-finance-gst", re.compile(r"\b(?:gst|finance commission|fiscal|budget|taxation|customs duty)\b|ബജറ്റ്|ധനകാര്യ കമ്മീഷൻ|നികുതി", re.I)),
    ("environment-biodiversity-kerala-parks", re.compile(r"\b(?:silent valley|eravikulam|periyar tiger|biosphere|national park|ramsar|wetland|endemic|biodiversity)\b|സൈലന്റ് വാലി|ഇരവികുളം|റാംസർ|ജൈവവൈവിധ്യ", re.I)),
    ("environment-climate-disaster-management", re.compile(r"\b(?:kyoto|paris agreement|ozone|greenhouse|ndma|disaster|cyclone|tsunami)\b|ഓസോൺ|ഹരിതഗൃഹ|ദുരന്തനിവാരണ", re.I)),
    ("science-tech-space-atomic-defence", re.compile(r"\b(?:isro|chandrayaan|aditya|pslv|gslv|drdo|missile|nuclear|atomic)\b|ചന്ദ്രയാൻ|ബഹിരാകാശ", re.I)),
    ("general-science-physics", re.compile(r"\b(?:newton|ohm|refraction|reflection|lens|wavelength|decibel|volt|watt|magnet\w*|pressure|momentum)\b|വേഗത|ബലം|പ്രകാശം|ശബ്ദം|വൈദ്യുതി|ലെൻസ്", re.I)),
    ("general-science-chemistry", re.compile(r"\b(?:ph\s+value|acid|base|alloy|polymer|isotope|periodic table|noble gas|brass|bronze)\b|ആസിഡ്|ലോഹം|ആവർത്തനപ്പട്ടിക|രസതന്ത്രം", re.I)),
    ("general-science-biology", re.compile(r"\b(?:vitamin|deficiency|enzyme|hormone|photosynthesis|chromosome|mitochondria|hemoglobin|virus|bacteria)\b|വിറ്റാമിൻ|ഹോർമോൺ|രക്തം|ഹൃദയം|കോശം|രോഗം", re.I)),
    ("english-grammar-tenses-voice", re.compile(r"\b(?:grammatically correct|passive voice|reported speech|tense|preposition|question tag|conditional|scarcely|neither)\b", re.I)),
    ("english-vocabulary-idioms-comprehension", re.compile(r"\b(?:most nearly means|antonym|synonym|idiom|phrasal verb|one word|correctly spelt|spelling)\b", re.I)),
    ("malayalam-grammar-sandhi-samasam", re.compile(r"സന്ധി|സമാസം|വിഭക്തി|പിരിച്ചെഴുതുക|ശരിയായ പദം|വാക്യശുദ്ധി|പര്യായ|വിപരീതപദ|നാനാർത്ഥം|ശൈലി|ഒറ്റപ്പദം|പ്രത്യയ", re.I)),
    ("malayalam-literature-awards", re.compile(r"എഴുത്തച്ഛൻ|വള്ളത്തോൾ|കുമാരനാശാൻ|ഉള്ളൂർ|ബഷീർ|തകഴി|ജ്ഞാനപീഠം|വയലാർ|ഓടക്കുഴൽ|കൃതി|ആത്മകഥ", re.I)),
    ("quant-percentage-profit-interest", re.compile(r"\b(?:percent\w*|profit|loss|compound interest|simple interest|discount)\b|ശതമാനം|ലാഭം|നഷ്ടം|പലിശ", re.I)),
    ("quant-ratio-time-work-distance", re.compile(r"\b(?:ratio|average|time and work|speed|distance|train|km/h|m/s)\b|ശരാശരി|അംശബന്ധം|വേഗത|ദൂരം", re.I)),
    ("quant-number-system-simplification", re.compile(r"\b(?:hcf|lcm|square root|cube root|remainder|prime|fraction|simplify)\b|ലാസാഗു|ഉസാഘ|ഭിന്നസംഖ്യ|വർഗ്ഗമൂലം", re.I)),
    ("reasoning-coding-blood-direction", re.compile(r"\b(?:coded as|blood relation|brother|sister|facing north|south|east|west|directions)\b|വടക്ക്|തെക്ക്|കിഴക്ക്|പടിഞ്ഞാറ്|രക്തബന്ധം", re.I)),
    ("reasoning-clock-calendar-syllogism", re.compile(r"\b(?:calendar|leap year|day of the week|monday|tuesday|wednesday|thursday|friday|clock|angle between hands|syllogism)\b|കലണ്ടർ|ക്ലോക്ക്|അധിവർഷം", re.I)),
    ("reasoning-series-analogy-odd-one", re.compile(r"\b(?:odd one out|next number|missing term|series|analogy)\b|ഒറ്റയാൻ|ശ്രേണി", re.I)),
    ("general-gk-world-history", re.compile(r"\b(?:french revolution|russian revolution|united nations|unesco|unicef|world war)\b|ഐക്യരാഷ്ട്രസഭ|ലോകമഹായുദ്ധം|ഫ്രഞ്ച് വിപ്ലവം", re.I)),
    ("current-affairs-india-world-monthly", re.compile(r"(?<![-/])\b(?:2025|2026)\b(?!\s*[-–/]\s*[mM])|\b(?:nobel|padma|olympic\w*|summit|g20|brics)\b|നോബൽ|ഒളിമ്പിക്|അവാർഡ്", re.I)),
]


def _normalize_key_token(token: str) -> str:
    up = token.strip().upper()
    if up in {"X", "*", "DELETED", "CANCELLED"}:
        return "CANCELLED"
    if up in {"A", "B", "C", "D"}:
        return up
    raise ValueError(f"Unsupported key token: {token!r}")


def _parse_indian_date_to_iso(raw: str, fallback_iso: str) -> str:
    m = re.search(r"(\d{1,2})[-/]([A-Za-z]{3})[-/](\d{4})", raw)
    if not m:
        return fallback_iso
    day = int(m.group(1))
    mon = MONTH_MAP.get(m.group(2).lower())
    year = int(m.group(3))
    if not mon:
        return fallback_iso
    return date(year, mon, day).isoformat()


def parse_answer_key_text(text: str, default_date: str = "2026-01-01") -> dict[str, object]:
    """Parse KPSC provisional or final answer key layout table into metadata + 1..N series dict."""
    code_m = re.search(r"Question Paper Code:\s*([^\r\n]+)", text, re.I)
    cat_m = re.search(r"Category Code:\s*([^\r\n]+)", text, re.I)
    date_m = re.search(r"Date Of Test:\s*([^\r\n]+)", text, re.I)
    med_m = re.search(r"Question Paper Medium:\s*([^\r\n]+)", text, re.I)

    answers: dict[int, dict[str, str]] = {}
    for ln in text.splitlines():
        for m in KEY_ROW_RE.finditer(ln):
            qno = int(m.group(1))
            if 1 <= qno <= 200:
                answers[qno] = {
                    "A": _normalize_key_token(m.group(2)),
                    "B": _normalize_key_token(m.group(3)),
                    "C": _normalize_key_token(m.group(4)),
                    "D": _normalize_key_token(m.group(5)),
                }

    cats = re.findall(r"\d{1,4}/\d{4}", cat_m.group(1)) if cat_m else []
    exam_date = _parse_indian_date_to_iso(date_m.group(1), default_date) if date_m else default_date
    return {
        "question_paper_code": code_m.group(1).strip() if code_m else "",
        "category_numbers": list(dict.fromkeys(cats)),
        "exam_date": exam_date,
        "medium_label": med_m.group(1).strip() if med_m else "",
        "answers": answers,
    }


def reconcile_keys(
    provisional_answers: dict[int, dict[str, str]],
    final_answers: dict[int, dict[str, str]],
    series: str = "A",
) -> list[dict[str, object]]:
    """Reconcile provisional vs. final KPSC answer keys strictly on `final_answer` authority."""
    total = max(max(final_answers.keys(), default=0), max(provisional_answers.keys(), default=0))
    reconciled: list[dict[str, object]] = []
    for qno in range(1, total + 1):
        prov_row = provisional_answers.get(qno, {})
        fin_row = final_answers.get(qno, {})
        prov_raw = prov_row.get(series)
        prov_ans = None if prov_raw in (None, "CANCELLED") else prov_raw
        final_ans = fin_row.get(series)
        if not final_ans:
            raise ValueError(f"Missing final key for Q{qno} series {series}")

        if final_ans == "CANCELLED":
            key_status = "cancelled"
            note = (
                f"Cancelled in final KPSC key (provisional Series {series} was {prov_raw or 'N/A'})."
            )
        elif prov_ans is not None and prov_ans != final_ans:
            key_status = "changed"
            note = f"Revised in final KPSC key from provisional {prov_ans} to final {final_ans}."
        else:
            key_status = "unchanged"
            note = None

        reconciled.append(
            {
                "qno": qno,
                "provisional_answer": prov_ans,
                "final_answer": final_ans,
                "key_status": key_status,
                "key_change_note": note,
            }
        )
    return reconciled


def _page_has_legacy_font(pdffonts_bin: str, pdf_path: Path, page_no: int) -> bool:
    res = subprocess.run(
        [pdffonts_bin, "-f", str(page_no), "-l", str(page_no), str(pdf_path)],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        check=False,
    )
    if res.returncode != 0:
        return True
    for line in res.stdout.splitlines()[2:]:
        cols = line.split()
        if not cols:
            continue
        raw_name = cols[0]
        clean_name = raw_name.split("+", 1)[1] if "+" in raw_name else raw_name
        if LEGACY_FONT_PATTERNS.search(clean_name):
            return True
    return False


def _ocr_single_page(args: tuple[int, str, str]) -> tuple[int, str, float]:
    page_no, png_path, tesseract_bin = args
    res = subprocess.run(
        [tesseract_bin, png_path, "stdout", "-l", "mal+eng", "--psm", "3", "tsv"],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        check=True,
    )
    txt, conf = reconstruct_text_and_confidence_from_tsv(res.stdout)
    return page_no, txt, conf


def extract_paper_pages_hybrid(
    pdf_path: Path,
    first_page: int,
    last_page: int,
) -> list[dict[str, object]]:
    """Extract question pages via digital pdftotext OR per-page Tesseract --psm 3 when legacy fonts are present."""
    refresh_windows_path()
    pdftotext_bin = shutil.which("pdftotext")
    pdftoppm_bin = shutil.which("pdftoppm")
    pdffonts_bin = shutil.which("pdffonts")
    tesseract_bin = shutil.which("tesseract")
    if not pdftotext_bin or not pdftoppm_bin or not pdffonts_bin or not tesseract_bin:
        raise RuntimeError("Poppler (pdftotext/pdftoppm/pdffonts) and Tesseract binaries must be on PATH.")

    digital_pages: dict[int, dict[str, object]] = {}
    ocr_needed_pages: list[int] = []

    for pno in range(first_page, last_page + 1):
        has_legacy = _page_has_legacy_font(pdffonts_bin, pdf_path, pno)
        raw_txt = subprocess.run(
            [pdftotext_bin, "-enc", "UTF-8", "-f", str(pno), "-l", str(pno), str(pdf_path), "-"],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            check=False,
        ).stdout
        _, _, corrupted = detect_cmap_corruption(raw_txt)
        clean = normalize_malayalam_text(raw_txt).strip()
        if not has_legacy and not corrupted and len(re.sub(r"\s+", "", clean)) >= 30:
            digital_pages[pno] = {
                "page_no": pno,
                "text": clean,
                "method": "pdf_text",
                "confidence": 1.0,
            }
        else:
            ocr_needed_pages.append(pno)

    if ocr_needed_pages:
        print(
            f"  OCR --psm 3 on {len(ocr_needed_pages)} page(s) of {pdf_path.name} ({ocr_needed_pages[0]}..{ocr_needed_pages[-1]})...",
            flush=True,
        )
        with tempfile.TemporaryDirectory(prefix="kpsc-paper-ocr-") as tmp:
            tmp_dir = Path(tmp)
            tasks: list[tuple[int, str, str]] = []
            # Render contiguous spans efficiently
            prefix = tmp_dir / "pg"
            subprocess.run(
                [
                    pdftoppm_bin,
                    "-png",
                    "-r",
                    "220",
                    "-f",
                    str(ocr_needed_pages[0]),
                    "-l",
                    str(ocr_needed_pages[-1]),
                    str(pdf_path),
                    str(prefix),
                ],
                check=True,
                capture_output=True,
            )
            needed_set = set(ocr_needed_pages)
            for png in sorted(tmp_dir.glob("pg-*.png")):
                pnum = int(png.stem.split("-")[-1])
                if pnum in needed_set:
                    tasks.append((pnum, str(png), tesseract_bin))
            workers = min(4, max(1, os.cpu_count() or 2))
            with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
                for pnum, txt, conf in pool.map(_ocr_single_page, tasks):
                    digital_pages[pnum] = {
                        "page_no": pnum,
                        "text": txt,
                        "method": "ocr_tesseract",
                        "confidence": conf,
                    }

    return [digital_pages[pno] for pno in range(first_page, last_page + 1) if pno in digital_pages]


def _clean_page_lines(raw_text: str, paper_code: str) -> list[str]:
    cleaned: list[str] = []
    code_prefix = paper_code.split("-")[0].strip() if paper_code else ""
    for line in raw_text.splitlines():
        s = normalize_malayalam_text(line).strip()
        if not s:
            continue
        low = s.lower()
        if "space for rough work" in low:
            continue
        if s in {"A", "B", "C", "D"}:
            continue
        if re.fullmatch(r"-\s*\d{1,3}\s*-", s) or re.fullmatch(r"\d{1,3}", s):
            if int(re.sub(r"\D", "", s)) <= 45:
                continue
        if code_prefix and (low.startswith(code_prefix.lower()) and len(s) < 20):
            continue
        if re.fullmatch(r"(?:062|91)[/-]20?26\s*[-–]?\s*[A-Za-z]?", s):
            continue
        cleaned.append(s)
    return cleaned


def _split_stem_and_options(block_lines: list[str]) -> tuple[str, dict[str, str]]:
    joined = "\n".join(block_lines)
    # Match (A) ... (B) ... (C) ... (D) ... OR A) ... d) ...
    matches = list(re.finditer(r"(?m)(?:^|\s)\(?([A-Da-d])\)\s+", joined))
    if not matches:
        return joined.strip(), {}

    # Pick the last contiguous sequence starting with 'A'/'a' so sub-options (a),(b),(c),(d) in statements stay in stem!
    selected: list[re.Match[str]] = []
    candidate_starts = [idx for idx, m in enumerate(matches) if m.group(1).upper() == "A"]
    for start_idx in reversed(candidate_starts):
        seq: list[re.Match[str]] = []
        expected = ["A", "B", "C", "D"]
        pos = 0
        for m in matches[start_idx:]:
            ch = m.group(1).upper()
            if pos < 4 and ch == expected[pos]:
                seq.append(m)
                pos += 1
        if len(seq) >= 2:
            # Prefer uppercase A) if both (a) statement and A) options exist
            selected = seq
            break
    if not selected:
        selected = matches[:4]

    stem = joined[: selected[0].start()].strip()
    options: dict[str, str] = {}
    for i, m in enumerate(selected):
        key = m.group(1).upper()
        end = selected[i + 1].start() if i + 1 < len(selected) else len(joined)
        val = " ".join(joined[m.end() : end].split()).strip()
        if val and key not in options:
            options[key] = val
    return " ".join(stem.split()).strip(), options


def parse_numbered_questions(
    page_records: list[dict[str, object]],
    paper_code: str,
    expected_count: int = 100,
) -> dict[int, dict[str, object]]:
    """Parse numbered questions 1..expected_count monotonically, keeping sub-statements inside stems."""
    parsed: dict[int, dict[str, object]] = {}
    current_qno: int | None = None
    current_lines: list[str] = []
    current_confs: list[float] = []
    highest_seen = 0

    def flush_current() -> None:
        if current_qno is None:
            return
        stem, opts = _split_stem_and_options(current_lines)
        mean_conf = sum(current_confs) / len(current_confs) if current_confs else 0.5
        parsed[current_qno] = {
            "qno": current_qno,
            "stem_raw": stem,
            "options_raw": opts,
            "confidence": round(mean_conf, 4),
        }

    for rec in page_records:
        page_conf = float(rec.get("confidence") or 0.0)
        lines = _clean_page_lines(str(rec.get("text") or ""), paper_code)
        for ln in lines:
            m = re.match(r"^(\d{1,3})\s*[.)]\s*(.*)$", ln)
            if m:
                cand_no = int(m.group(1))
                rest = m.group(2).strip()
                if highest_seen < cand_no <= expected_count:
                    # Guard against inner numbered statements like "1. ... 2. ... 3. ..." inside Q2:
                    # only advance when current question is empty OR already has option markers (A)/(B).
                    already_has_options = current_qno is None or any(
                        re.search(r"(?:^|\s)\(?[A-Da-d]\)\s+", prev_ln) for prev_ln in current_lines
                    )
                    if already_has_options or cand_no > highest_seen + 3:
                        flush_current()
                        current_qno = cand_no
                        highest_seen = cand_no
                        current_lines = [rest] if rest else []
                        current_confs = [page_conf]
                        continue
            if current_qno is not None:
                current_lines.append(ln)
                current_confs.append(page_conf)

    flush_current()
    return parsed


def _to_optional_bilingual(text: str, fallback: str) -> dict[str, str]:
    clean = normalize_malayalam_text(" ".join(text.split())).strip()
    if not clean:
        return {"en": fallback}
    mal_chars = len(re.findall(r"[\u0D00-\u0D7F]", clean))
    lat_chars = len(re.findall(r"[A-Za-z]", clean))
    if mal_chars >= 2 and mal_chars >= lat_chars * 0.25:
        return {"ml": clean}
    return {"en": clean}


def tag_question_topics(text: str, valid_topic_ids: set[str]) -> list[str]:
    """Deterministically map a bilingual question stem+options to valid module topic_ids."""
    norm_txt = normalize_malayalam_text(text)
    matched: list[str] = []
    for topic_id, pattern in TOPIC_RULES:
        if topic_id in valid_topic_ids and pattern.search(norm_txt):
            matched.append(topic_id)
            if len(matched) >= 2:
                break
    if not matched:
        if len(re.findall(r"[\u0D00-\u0D7F]", norm_txt)) >= 12:
            fallback = "malayalam-vocabulary-proverbs"
        else:
            fallback = "general-gk-world-history"
        if fallback in valid_topic_ids:
            matched.append(fallback)
        else:
            matched.append(sorted(valid_topic_ids)[0])
    return matched


def _sanitize_fts_tokens(text: str) -> list[str]:
    norm = normalize_for_search_index(text)
    tokens: list[str] = []
    for tok in re.findall(r"[\w\u0D00-\u0D7F]+", norm):
        if len(tok) >= 4 and tok.lower() not in STOPWORDS and not tok.isdigit():
            tokens.append(tok)
    return list(dict.fromkeys(tokens))[:8]


def match_question_to_textbook(
    fts_conn: sqlite3.Connection | None,
    textbooks_by_id: dict[str, dict[str, object]],
    stem_text: str,
    answer_text: str,
) -> tuple[list[dict[str, object]], bool, str | None]:
    """Match a question + final answer against SCERT FTS5 pages and validate bounds."""
    if fts_conn is None:
        return [], False, None
    tokens = _sanitize_fts_tokens(f"{stem_text} {answer_text}")
    if len(tokens) < 3:
        return [], False, None

    fts_query = " OR ".join(f'"{t}"' for t in tokens[:6])
    try:
        rows = fts_conn.execute(
            """
            SELECT textbook_id, page_no, text_nfc, bm25(textbook_pages_fts) AS rank_score
            FROM textbook_pages_fts
            WHERE textbook_pages_fts MATCH ?
            ORDER BY rank_score
            LIMIT 3
            """,
            (fts_query,),
        ).fetchall()
    except sqlite3.Error:
        return [], False, None

    token_set = set(t.lower() for t in tokens)
    for tb_id, page_no, page_text, _rank in rows:
        tb_doc = textbooks_by_id.get(str(tb_id))
        if not tb_doc:
            continue
        pno = int(page_no)
        total_pages = int(tb_doc.get("total_pages") or 0)
        if pno < 1 or (total_pages and pno > total_pages):
            continue
        matched_ch = next(
            (ch for ch in tb_doc.get("chapters", []) if int(ch["page_start"]) <= pno <= int(ch["page_end"])),
            None,
        )
        if not matched_ch:
            continue

        page_norm = normalize_for_search_index(str(page_text))
        hits = sum(1 for tok in token_set if tok in page_norm)
        coverage = hits / max(1, len(token_set))
        if hits >= 3 and coverage >= 0.40:
            excerpt = " ".join(str(page_text).split())[:190]
            ref = {
                "textbook_id": str(tb_id),
                "chapter_no": int(matched_ch["chapter_no"]),
                "page_from": pno,
                "page_to": pno,
            }
            return [ref], True, excerpt
    return [], False, None


def _question_tokens_for_grouping(q: dict[str, object]) -> set[str]:
    stem_obj = q.get("stem") or {}
    stem_txt = str(stem_obj.get("ml") or stem_obj.get("en") or "")
    opts = q.get("options") or {}
    opt_txts = " ".join(str(v.get("ml") or v.get("en") or "") for v in opts.values() if isinstance(v, dict))
    norm = normalize_for_search_index(f"{stem_txt} {opt_txts}")
    return {
        tok
        for tok in re.findall(r"[\w\u0D00-\u0D7F]+", norm)
        if len(tok) >= 3 and tok.lower() not in STOPWORDS
    }


def assign_canonical_groups(papers: list[dict[str, object]], threshold: float = 0.72) -> int:
    """Assign deterministic `canonical_group_id` (`cg-...`) linking repeated questions across papers."""
    entries: list[tuple[dict[str, object], set[str]]] = []
    for paper in papers:
        for q in paper.get("questions", []):  # type: ignore[union-attr]
            entries.append((q, _question_tokens_for_grouping(q)))

    assigned_groups: list[tuple[str, set[str]]] = []
    repeated_group_ids: set[str] = set()

    for q, toks in entries:
        stem_obj = q.get("stem") or {}
        stem_txt = str(stem_obj.get("ml") or stem_obj.get("en") or "")
        is_placeholder = "[OCR pending" in stem_txt or len(toks) < 4
        best_gid: str | None = None
        best_sim = 0.0
        if not is_placeholder:
            for gid, g_toks in assigned_groups:
                if not g_toks:
                    continue
                inter = len(toks & g_toks)
                union = len(toks | g_toks)
                sim = inter / union if union else 0.0
                if sim >= threshold and sim > best_sim:
                    best_sim = sim
                    best_gid = gid

        if best_gid is not None:
            q["canonical_group_id"] = best_gid
            repeated_group_ids.add(best_gid)
        else:
            raw_sig = f"{q.get('question_id')}:{stem_txt}"
            digest = hashlib.sha256(raw_sig.encode("utf-8")).hexdigest()[:10]
            gid = f"cg-{digest}"
            q["canonical_group_id"] = gid
            if not is_placeholder:
                assigned_groups.append((gid, toks))

    return len(repeated_group_ids)


def _load_valid_topics(repo_root: Path) -> set[str]:
    topic_ids: set[str] = set()
    for mod_file in (repo_root / "content" / "modules").rglob("*.json"):
        mod = json.loads(mod_file.read_text(encoding="utf-8"))
        for topic in mod.get("topics", []):
            if topic.get("topic_id"):
                topic_ids.add(str(topic["topic_id"]))
    return topic_ids


def _load_textbooks_map(repo_root: Path) -> dict[str, dict[str, object]]:
    tb_map: dict[str, dict[str, object]] = {}
    for tb_file in (repo_root / "content" / "textbooks").glob("*.json"):
        doc = json.loads(tb_file.read_text(encoding="utf-8"))
        tb_map[str(doc["textbook_id"])] = doc
    return tb_map


def _emit_review_queues(repo_root: Path, paper: dict[str, object]) -> dict[str, int]:
    review_dir = repo_root / "content" / "queues" / "review"
    review_dir.mkdir(parents=True, exist_ok=True)
    paper_id = str(paper["paper_id"])
    questions: list[dict[str, object]] = list(paper["questions"])  # type: ignore[arg-type]

    key_diffs = [
        {
            "question_id": q["question_id"],
            "qno_series_a": (q["number_by_series"] or {}).get("A"),  # type: ignore[index]
            "provisional_answer": q.get("provisional_answer"),
            "final_answer": q["final_answer"],
            "key_status": q["key_status"],
            "note": q.get("key_change_note") or "",
        }
        for q in questions
        if q["key_status"] in {"changed", "cancelled"}
    ]
    kd_path = review_dir / f"paper-keydiff-{paper_id}.json"
    if key_diffs:
        item = {
            "item_id": f"rev-keydiff-{paper_id}",
            "queue_type": "key_mismatch",
            "entity_type": "question",
            "entity_id": paper_id,
            "status": "open",
            "reason": (
                f"{len(key_diffs)} provisional vs. final answer-key difference(s) "
                f"detected in {paper['question_paper_code']} ({paper_id})."
            ),
            "details": {"paper_id": paper_id, "diffs": key_diffs},
            "created_at": f"{date.today().isoformat()}T00:00:00Z",
        }
        kd_path.write_text(json.dumps(item, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    flagged = [
        {
            "question_id": q["question_id"],
            "qno_series_a": (q["number_by_series"] or {}).get("A"),  # type: ignore[index]
            "parse_confidence": q["parse_confidence"],
            "stem_preview": str((q["stem"] or {}).get("ml") or (q["stem"] or {}).get("en") or "")[:90],
        }
        for q in questions
        if q["review_status"] == "flagged" or float(q["parse_confidence"]) < 0.80
    ]
    parse_path = review_dir / f"paper-parse-{paper_id}.json"
    if flagged:
        item = {
            "item_id": f"rev-parse-{paper_id}",
            "queue_type": "low_confidence_parse",
            "entity_type": "question",
            "entity_id": paper_id,
            "status": "open",
            "reason": (
                f"{len(flagged)} parsed question(s) in {paper_id} have parse_confidence < 0.80 "
                f"or incomplete option boundaries requiring reviewer verification."
            ),
            "details": {
                "paper_id": paper_id,
                "flagged_count": len(flagged),
                "flagged_sample": flagged[:25],
            },
            "created_at": f"{date.today().isoformat()}T00:00:00Z",
        }
        parse_path.write_text(json.dumps(item, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    elif parse_path.exists():
        parse_path.unlink()

    return {"key_diffs": len(key_diffs), "flagged_parse": len(flagged)}


def ingest_papers(repo_root: Path) -> dict[str, object]:
    refresh_windows_path()
    pdftotext_bin = shutil.which("pdftotext")
    if not pdftotext_bin:
        raise RuntimeError("Poppler pdftotext must be installed on PATH.")

    manifest = load_manifest(repo_root)
    manifest_objs: dict[str, dict[str, object]] = manifest.get("objects") or {}  # type: ignore[assignment]
    valid_topic_ids = _load_valid_topics(repo_root)
    textbooks_by_id = _load_textbooks_map(repo_root)

    fts_path = repo_root / "storage" / "fts" / "kpsc_library.sqlite"
    fts_conn = sqlite3.connect(str(fts_path)) if fts_path.exists() else None

    papers_dir = repo_root / "content" / "papers"
    papers_dir.mkdir(parents=True, exist_ok=True)
    built_papers: list[dict[str, object]] = []
    summaries: list[dict[str, object]] = []

    try:
        for spec in PAPER_SPECS:
            stem = str(spec["drive_stem"])
            paper_key = f"papers/{stem}.pdf"
            prov_key = f"keys/{stem}_provisional.pdf"
            final_key = f"keys/{stem}_final.pdf"
            for req_key in (paper_key, prov_key, final_key):
                if req_key not in manifest_objs:
                    raise KeyError(f"Required Drive object {req_key!r} missing from config/gdrive-manifest.json")

            print(f"[ingest-papers] Streaming {spec['paper_id']} from Google Drive...", flush=True)
            with open_drive_object_temp(repo_root, prov_key) as prov_pdf:
                prov_txt = subprocess.run(
                    [pdftotext_bin, "-layout", "-enc", "UTF-8", str(prov_pdf), "-"],
                    capture_output=True,
                    text=True,
                    encoding="utf-8",
                    errors="replace",
                    check=True,
                ).stdout
            with open_drive_object_temp(repo_root, final_key) as fin_pdf:
                fin_txt = subprocess.run(
                    [pdftotext_bin, "-layout", "-enc", "UTF-8", str(fin_pdf), "-"],
                    capture_output=True,
                    text=True,
                    encoding="utf-8",
                    errors="replace",
                    check=True,
                ).stdout

            prov_parsed = parse_answer_key_text(prov_txt, str(spec["default_date"]))
            fin_parsed = parse_answer_key_text(fin_txt, str(spec["default_date"]))
            reconciled = reconcile_keys(
                prov_parsed["answers"],  # type: ignore[arg-type]
                fin_parsed["answers"],  # type: ignore[arg-type]
                series="A",
            )

            with open_drive_object_temp(repo_root, paper_key) as qp_pdf:
                page_records = extract_paper_pages_hybrid(
                    qp_pdf,
                    int(spec["first_question_page"]),
                    int(spec["last_question_page"]),
                )

            qp_code = str(fin_parsed.get("question_paper_code") or spec["default_code"]).strip()
            parsed_questions = parse_numbered_questions(page_records, qp_code, expected_count=len(reconciled))

            questions_out: list[dict[str, object]] = []
            direct_tb_hits = 0
            for key_rec in reconciled:
                qno = int(key_rec["qno"])
                q_raw = parsed_questions.get(qno)
                if q_raw and q_raw.get("stem_raw"):
                    stem_raw = str(q_raw["stem_raw"])
                    opts_raw: dict[str, str] = dict(q_raw.get("options_raw") or {})
                    base_conf = float(q_raw.get("confidence") or 0.75)
                else:
                    stem_raw = f"[OCR pending human review: Question {qno} of {qp_code}]"
                    opts_raw = {}
                    base_conf = 0.0

                missing_opts = sum(1 for lbl in ("A", "B", "C", "D") if not opts_raw.get(lbl))
                parse_conf = round(max(0.0, min(1.0, base_conf - 0.12 * missing_opts)), 4)
                review_status = "flagged" if (parse_conf < 0.80 or missing_opts > 0) else "pending"

                stem_obj = _to_optional_bilingual(stem_raw, f"Question {qno}")
                options_obj: dict[str, dict[str, str]] = {}
                for lbl in ("A", "B", "C", "D"):
                    raw_opt = opts_raw.get(lbl, "")
                    options_obj[lbl] = _to_optional_bilingual(raw_opt, f"[Option {lbl} pending verification]")

                combined_txt = f"{stem_raw} " + " ".join(opts_raw.values())
                topic_ids = tag_question_topics(combined_txt, valid_topic_ids)

                ans_lbl = str(key_rec["final_answer"])
                ans_text = opts_raw.get(ans_lbl, "") if ans_lbl in ("A", "B", "C", "D") else ""
                tb_refs, direct_hit, tb_excerpt = match_question_to_textbook(
                    fts_conn, textbooks_by_id, stem_raw, ans_text
                )
                if direct_hit:
                    direct_tb_hits += 1

                q_entry: dict[str, object] = {
                    "question_id": f"{spec['paper_id']}-q{qno:03d}",
                    "number_by_series": {"A": qno},
                    "stem": stem_obj,
                    "options": options_obj,
                    "provisional_answer": key_rec["provisional_answer"],
                    "final_answer": key_rec["final_answer"],
                    "key_status": key_rec["key_status"],
                    "topic_ids": topic_ids,
                    "direct_from_textbook": direct_hit,
                    "parse_confidence": parse_conf,
                    "review_status": review_status,
                }
                if key_rec.get("key_change_note"):
                    q_entry["key_change_note"] = str(key_rec["key_change_note"])
                if tb_refs:
                    q_entry["textbook_refs"] = tb_refs
                if tb_excerpt:
                    q_entry["textbook_match_excerpt"] = tb_excerpt
                questions_out.append(q_entry)

            changed_cnt = sum(1 for q in questions_out if q["key_status"] == "changed")
            cancelled_cnt = sum(1 for q in questions_out if q["key_status"] == "cancelled")
            cats = fin_parsed.get("category_numbers") or spec["default_categories"]
            exam_date = str(fin_parsed.get("exam_date") or spec["default_date"])
            exam_year = int(exam_date.split("-")[0])

            paper_doc: dict[str, object] = {
                "paper_id": spec["paper_id"],
                "exam_ids": spec["exam_ids"],
                "category_numbers": cats,
                "year": exam_year,
                "exam_date": exam_date,
                "question_paper_code": qp_code,
                "series_variants": ["A", "B", "C", "D"],
                "medium": spec["medium"],
                "sources": {
                    "paper_source_id": spec["paper_source_id"],
                    "provisional_key_source_id": spec["provisional_key_source_id"],
                    "final_key_source_id": spec["final_key_source_id"],
                },
                "summary": {
                    "total_questions": len(questions_out),
                    "changed_count": changed_cnt,
                    "cancelled_count": cancelled_cnt,
                },
                "questions": questions_out,
            }
            built_papers.append(paper_doc)
            summaries.append(
                {
                    "paper_id": spec["paper_id"],
                    "total_questions": len(questions_out),
                    "changed_count": changed_cnt,
                    "cancelled_count": cancelled_cnt,
                    "direct_from_textbook": direct_tb_hits,
                    "flagged_count": sum(1 for q in questions_out if q["review_status"] == "flagged"),
                }
            )

        repeated_groups = assign_canonical_groups(built_papers)
        for paper_doc in built_papers:
            out_path = papers_dir / f"{paper_doc['paper_id']}.json"
            out_path.write_text(json.dumps(paper_doc, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
            _emit_review_queues(repo_root, paper_doc)

        result = {
            "ingested_at": datetime.now().isoformat(),
            "papers_ingested": len(built_papers),
            "repeated_canonical_groups": repeated_groups,
            "papers": summaries,
        }
        print(json.dumps(result, indent=2, ensure_ascii=False), flush=True)
        return result
    finally:
        if fts_conn is not None:
            fts_conn.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.parse_args()
    root = Path(__file__).resolve().parents[2]
    ingest_papers(root)
